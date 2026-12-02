import { packSha256 } from './region-pack-resources.js';
import { validateComponentFile, samePublicationContent } from './portable-components.js';
import { MATERIAL_REGIONS } from './material-catalog.js';
import { withFileWriteLock } from './file-write-lock.js';
import { cleanMaterialFragment } from './material-leaf-import.js';
import { compactWorkSourceIds, sharedMaterialId, verifySharedIds } from './material-identifiers.js';

const digest = text => packSha256(new TextEncoder().encode(text));
const same = samePublicationContent;
const clone = structuredClone;
const empty = () => ({ version: 2, works: [] });
const sourceKey = row => JSON.stringify([row.authorId, row.workId]);
const workVersion = (work, version) => work.versions.find(item => item.version === version);
const previousVersion = (work, version) => workVersion(work, version) || work.versions.filter(v => !version || v.version < version).sort((a,b) => b.version-a.version)[0];
function mergeLeafBatch(previous, next) {
  if (!previous) return next;
  const selected = new Set(next.fragments.map(f => f.categoryId));
  const incoming = new Map(next.fragments.map(f => [f.id,f]));
  for (const old of previous.fragments) {
    if (incoming.has(old.id) && incoming.get(old.id).categoryId !== old.categoryId) throw new Error('正文段号已属于另一个词条：' + old.id);
  }
  const merge = (oldRows, newRows, key = r => r.id) => [...new Map([...(oldRows || []), ...(newRows || [])].map(r => [key(r),r])).values()];
  const fragments = merge(previous.fragments, next.fragments).filter(f => !selected.has(f.categoryId) || incoming.has(f.id));
  return { ...previous, ...next, categories:merge(previous.categories,next.categories), fragments,
    ...(previous.regions || next.regions ? {regions:merge(previous.regions,next.regions)} : {}),
    bindings:merge(previous.bindings,next.bindings,b => JSON.stringify([b.entityId,b.categoryId])) };
}

// LJ-SHARED-MATERIALS: receipts store body references; only an explicitly adopted release enters this board.
export function createSharedMaterials({ mapId, transportFor, bundledRelease, bundledConditions, otherBundledReleases = [] }) {
  const catalogName = 'living-japan-material-receipts-' + mapId + '.json';
  const catalog = transportFor(catalogName);
  const bodyFile = hash => transportFor('living-japan-material-body-' + hash + '.json');
  let queue = Promise.resolve(), index = empty();
  const loaded = new Map(), inFlight = new Map();
  let bundledPreparation;
  const bundledWorks = new Map(), bundledBodies = new Map();
  const workKey = file => digest(JSON.stringify([mapId, file.authorId, file.workId]));

  // LJ-JAPAN-OFFICIAL-EV: share the receipt identity with the installed edition and preserve the user's selection.
  function worksFor(source) {
    const works = new Map(source.works.map(work => [sourceKey(work), work]));
    for (const [key, bundled] of bundledWorks) {
      const existing = works.get(key), version = bundled.versions[0];
      if (!existing) works.set(key, bundled);
      else if (!workVersion(existing, version.version)) {
        const autoAdvance = existing.versions.length === 0 && existing.active !== null && existing.active < version.version;
        works.set(key, { ...existing, ...(autoAdvance ? { active: version.version } : {}), versions:[version, ...existing.versions] });
      }
    }
    return [...works.values()];
  }

  function saveWork(source, info) {
    const previous = source.works.find(work => sourceKey(work) === sourceKey(info));
    if (previous) return previous;
    const { key, authorId, workId, active } = info;
    const work = { key, authorId, workId, active, versions: [] };
    source.works.push(work);
    return work;
  }

  async function prepareRelease(file) {
    if (file?.format !== 'living-japan-materials' || file.mapId !== mapId) throw new Error('请选择属于当前地图的词条作品');
    if (Array.isArray(file.categories) && Array.isArray(file.fragments)) {
      const layers = new Map(file.categories.map(c=>[c?.id,c?.layer]));
      file = {...file,fragments:file.fragments.map(f=>f && typeof f==='object' ? cleanMaterialFragment(f,layers.get(f.categoryId)) : f)};
    }
    const result = validateComponentFile(file);
    if (!result.valid) throw new Error(result.errors.map(e => e.path + ' ' + e.message).join('\n'));
    const { fragments, ...meta } = file;
    const bodies = new Map(), rows = [];
    for (const {body, ...fragment} of fragments) {
      const hash = await digest(body);
      rows.push({ ...fragment, bodyRef: { hash, hasText: Boolean(body.trim()) } });
      bodies.set(hash, body);
    }
    return { header: compactWorkSourceIds({ ...meta, fragments: rows }), bodies };
  }

  function prepareBundle() {
    bundledPreparation ??= (async () => {
      for (const file of [bundledRelease, ...otherBundledReleases].filter(Boolean)) {
        const { header, bodies } = await prepareRelease(file);
        if (file === bundledRelease && bundledConditions && (bundledConditions.schemaVersion !== 1 ||
          bundledConditions.authorId !== header.authorId || bundledConditions.workId !== header.workId ||
          bundledConditions.version !== header.version)) {
          throw new Error('内置节庆条件与采用的正式作品编号或版本不一致');
        }
        bundledWorks.set(sourceKey(header), { key:await workKey(header), authorId:header.authorId,
          workId:header.workId, active:header.version, versions:[header] });
        for (const [hash, body] of bodies) bundledBodies.set(hash, body);
      }
    })();
    return bundledPreparation;
  }
  async function saveIndex(candidate) {
    await catalog.write(candidate);
    const saved = await catalog.read();
    if (!same(saved, candidate)) throw new Error('词条收稿目录写入后核对失败');
    index = saved;
  }
  async function writeBody(hash, text) {
    const file = bodyFile(hash);
    if (await file.read() === text) return;
    await file.write(text);
    if (await file.read() !== text) throw new Error('词条正文写入后核对失败');
  }
  function validateIndex(saved) {
    if (saved != null && (![1,2].includes(saved.version) || !Array.isArray(saved.works))) throw new Error('词条收稿目录无法读取');
    return saved ?? empty();
  }
  async function readCurrent() {
    const saved = validateIndex(await catalog.read());
    if (saved.version === 2) { index = saved; return; }
    // A redirect holds only a checksum, so another board that shares the former body can finish its own migration.
    const replacements = new Map();
    for (const work of saved.works) {
      for (const [position, version] of work.versions.entries()) {
        const layers = new Map(version.categories.map(c=>[c.id,c.layer]));
        const fragments = [];
        for (const old of version.fragments) {
          const hash = old.bodyRef.hash;
          const blob = await bodyFile(hash).read();
          const redirected = typeof blob !== 'string' && /^[a-f0-9]{64}$/.test(blob?.cleanHash || '');
          const previousText = redirected ? await bodyFile(blob.cleanHash).read() : blob;
          if (typeof previousText !== 'string' || await digest(previousText) !== (redirected ? blob.cleanHash : hash)) throw new Error('词条正文缺失或与收稿目录不符');
          const layer=layers.get(old.categoryId), recovered=redirected ? blob.compiled?.[layer] : null;
          const fields=recovered ? {...recovered,...old,conditions:{...recovered.conditions,...old.conditions},
            ...(recovered.calendar || old.calendar ? {calendar:{...recovered.calendar,...old.calendar}} : {}),
            pendingCondition:Boolean(recovered.pendingCondition || old.pendingCondition)} : old;
          const {body:text,...fragment} = cleanMaterialFragment({...fields,body:previousText},layer);
          const newHash = await digest(text);
          if (newHash !== hash) {
            await writeBody(newHash,text);
            if(!redirected && !replacements.has(hash)){
              const compiled={};
              for(const kind of ['TN','EV','EX','IN']){
                const {body,...rules}=cleanMaterialFragment({body:previousText},kind);
                if(Object.keys(rules).length)compiled[kind]=rules;
              }
              replacements.set(hash,{cleanHash:newHash,...(Object.keys(compiled).length?{compiled}:{})});
            }
          }
          fragments.push({...fragment,bodyRef:{hash:newHash,hasText:Boolean(text.trim())}});
        }
        work.versions[position] = await compactWorkSourceIds({...version,fragments});
      }
    }
    verifySharedIds(saved.works);
    // Redirect before publishing the new index: a retry can follow either the old or the new body reference.
    for (const [hash,redirect] of replacements) {
      const storage=bodyFile(hash);
      await storage.write(redirect);
      if (!same(await storage.read(),redirect)) throw new Error('旧词条正文清理核对失败');
    }
    await saveIndex({...saved,version:2});
  }
  async function load() {
    await prepareBundle();
    const saved = validateIndex(await catalog.read());
    if(saved.version===2){index=saved;return;}
    await withFileWriteLock(catalogName,readCurrent);
  }
  function edit(fn) {
    const job = queue.then(async () => {
      await prepareBundle();
      return withFileWriteLock(catalogName, async () => {
        await readCurrent();
        const next = clone(index), result = await fn(next);
        if (!same(next, index)) await saveIndex(next);
        return result;
      });
    });
    queue = job.catch(() => {});
    return job;
  }
  async function receive(file, { incremental = false } = {}) {
    const prepared = await prepareRelease(file);
    return edit(async next => {
      const effective = worksFor(next).find(row => sourceKey(row) === sourceKey(file));
      const old = effective && workVersion(effective, file.version);
      const header = incremental && effective ? mergeLeafBatch(previousVersion(effective, file.version), prepared.header) : prepared.header;
      if (old && !same(old, header)) throw new Error('同一版本已有不同内容，请更换作品版本号后收取');
      if (old) return { key: effective.key, version: file.version, duplicate: true };
      const work = saveWork(next, effective || { key: await workKey(file), authorId: file.authorId, workId: file.workId, active: null });
      const knownHashes = new Set(next.works.flatMap(w => w.versions.flatMap(v => v.fragments.map(f => f.bodyRef.hash))));
      work.versions.push(header);
      verifySharedIds(worksFor(next));
      for (const [hash, body] of prepared.bodies) {
        if (knownHashes.has(hash)) continue;
        await writeBody(hash,body);
      }
      return { key: work.key, version: file.version, duplicate: false };
    });
  }
  function difference(work, release) {
    const old = workVersion(work, work.active);
    const current = new Map((old?.fragments || []).map(f => [f.id, f]));
    const latest = new Map(release.fragments.map(f => [f.id, f]));
    return { added: [...latest.keys()].filter(k => !current.has(k)), removed: [...current.keys()].filter(k => !latest.has(k)),
      updated: [...latest].filter(([k,v]) => current.has(k) && !same(v, current.get(k))).map(([k]) => k) };
  }
  function reviewedConditions(work, version) {
    return bundledRelease && sourceKey(work) === sourceKey(bundledRelease) && version === bundledRelease.version ? bundledConditions : null;
  }
  function applyReviewedFragment(fragment, change) {
    if (!change) return fragment;
    return { ...fragment,
      ...(change.conditions ? { conditions: { ...fragment.conditions, ...change.conditions } } : {}),
      ...(change.calendar ? { calendar: { ...fragment.calendar, ...change.calendar } } : {}),
      ...(typeof change.dateTrigger === 'boolean' ? { dateTrigger: change.dateTrigger } : {}),
      ...(change.eventPreview ? { eventPreview: { ...change.eventPreview } } : {}),
      regionId: change.regionId ?? fragment.regionId };
  }
  function list() {
    return worksFor(index).flatMap(work => work.versions.map(v => {
      const reviewed = reviewedConditions(work, v.version);
      return {
        key: work.key, workId: work.workId, authorId: work.authorId, title: v.title, version: v.version, active: work.active === v.version,
        fragments: v.fragments.map(raw => {
          const f = applyReviewedFragment(raw, reviewed?.fragments?.[raw.id]);
          return { id: f.id, categoryId:f.categoryId, runtimeId:sharedMaterialId(work.key,f.id,'fragment'), termId:sharedMaterialId(work.key,f.categoryId,'category'), title: f.title, path: f.sourcePath, regionId:f.regionId, conditions: f.conditions, calendar:f.calendar, pending: Boolean(f.pendingCondition) };
        }),
        ...difference(work, v),
      };
    }));
  }
  async function previousFragments(authorId, workId, version) {
    await queue;
    await load();
    const work = worksFor(index).find(row => row.authorId === authorId && row.workId === workId);
    if (!work) return [];
    const previous = previousVersion(work, version);
    return (previous?.fragments || []).map(f => ({id:f.id,categoryId:f.categoryId,title:f.title,sourcePath:f.sourcePath,bodyHash:f.bodyRef.hash}));
  }
  async function adopt(key, version, validate, regions) {
    return edit(async next => {
      const work = worksFor(next).find(w => w.key === key);
      if (!work || (version !== null && !workVersion(work, version))) throw new Error('找不到要采用的词条作品版本');
      if (work.active !== version) saveWork(next, work).active = version;
      if (validate) await validate(registration(next, regions));
    });
  }
  function registration(source = index, availableRegions = MATERIAL_REGIONS) {
    const library = { categories:{}, regions:{}, fragments:{}, places:{}, bindings:{} };
    const regionIds = new Set(availableRegions.map(r => r.id));
    for (const work of worksFor(source)) {
      const v = workVersion(work, work.active);
      if (!v) continue;
      const conditions = reviewedConditions(work, v.version);
      const idFor = (id, kind='category') => sharedMaterialId(work.key,id,kind);
      const regionFor = id => id === '@any' || regionIds.has(id) ? id : idFor(id,'region');
      for (const r of v.regions || []) if (!regionIds.has(r.id)) {
        const id = regionFor(r.id);
        library.regions[id] = { ...r, id, parentId: r.parentId ? regionFor(r.parentId) : null };
      }
      for (const c of v.categories) {
        const id = idFor(c.id);
        const activationKeywords = conditions?.categories?.[c.id]?.activationKeywords;
        library.categories[id] = { ...c, ...(activationKeywords ? { activationKeywords } : {}), id, canOwnBody:false, parentId:c.parentId ? idFor(c.parentId) : null };
      }
      for (const f of v.fragments) {
        const id = idFor(f.id,'fragment');
        const { bodyRef, ...raw } = f;
        const fragment = applyReviewedFragment(raw, conditions?.fragments?.[f.id]);
        const bundledBody = bundledBodies.get(bodyRef.hash);
        const sharedBodyRef = bundledBody === undefined ? bodyRef : { ...bodyRef, charCount: bundledBody.trim().length };
        library.fragments[id] = { ...fragment, ...(conditions ? { officialJapanEvent: true, officialEventSourceId:f.id } : {}), id, categoryId:idFor(f.categoryId), regionId:regionFor(fragment.regionId), sharedBodyRef };
      }
      for (const b of v.bindings || []) {
        const id = JSON.stringify([b.entityId,idFor(b.categoryId)]);
        library.bindings[id] = { ...b, id, shared:true, categoryId:idFor(b.categoryId) };
      }
    }
    return library;
  }
  async function body(ref) {
    if (bundledBodies.has(ref.hash)) return bundledBodies.get(ref.hash);
    if (loaded.has(ref.hash)) return loaded.get(ref.hash);
    if (!inFlight.has(ref.hash)) inFlight.set(ref.hash, (async () => {
      const text = await bodyFile(ref.hash).read();
      if (typeof text !== 'string' || await digest(text) !== ref.hash) throw new Error('词条正文缺失或与收稿目录不符');
      loaded.set(ref.hash, text);
      return text;
    })().finally(() => inFlight.delete(ref.hash)));
    return inFlight.get(ref.hash);
  }
  async function ensureBodies(ids, data, sync) {
    const fresh = {}, prefix = 'LJ_FRAGMENT_';
    for (const id of new Set(ids)) {
      if (!id.startsWith(prefix)) continue;
      const f = data.sharedMaterials?.fragments?.[decodeURIComponent(id.slice(prefix.length))];
      if (!f || Object.hasOwn(data.sharedMaterialBodies || {}, f.sharedBodyRef.hash)) continue;
      const hash=f.sharedBodyRef.hash, text=await body(f.sharedBodyRef);
      if (!Object.hasOwn(data.sharedMaterialBodies || {},hash)) fresh[hash]=text;
    }
    if (!Object.keys(fresh).length) return false;
    Object.assign(data.sharedMaterialBodies ||= {}, fresh);
    sync?.(data,{shared:fresh});
    return true;
  }
  return { load, list, previousFragments, receive, adopt, registration, ensureBodies };
}
