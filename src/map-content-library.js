import { cleanAuthorFile } from './author-prose.js';
import { withFileWriteLock } from './file-write-lock.js';
import { createContentReleases, canonicalContent } from './content-releases.js';
import { packSha256 } from './region-pack-resources.js';
import { nextAuthorPlaceId, validateContentFile } from './content-file.js';
import { checkCollectionFiles, indexPublications, componentKey, samePublicationContent } from './portable-components.js';
import { copyPublications } from './publication-copy.js';
import { installDownloadedFile } from './downloaded-publication.js';

const copy = value => structuredClone(value);
const catalogName = 'living-japan-author-catalog.json';
const blank = () => ({ format: 'living-japan-author-catalog', schemaVersion: 2, maps: [] });
const workKey = (authorId, workId) => JSON.stringify([authorId, workId]);
const snapshot = geometry => geometry ? { authorId:geometry.authorId, name:geometry.name, baseBoardId:geometry.baseBoardId,
  release:geometry.release ? {version:geometry.release.version,hash:geometry.release.hash} : null, withdrawnIds:[...(geometry.withdrawnIds || [])] } : null;
const workOf = map => map?.works.find(work => workKey(work.authorId, work.workId) === map.selected);
const ownedGeometry = (map, authorId) => map.geometries.find(geometry => geometry.authorId === authorId);
function geometryOf(map, work = workOf(map)) {
  if (!map) return null;
  if (work) return ownedGeometry(map, work.authorId) || work.mapSnapshot || null;
  const choice = map.mapSelection;
  return choice?.snapshot || ownedGeometry(map, choice?.authorId) || map.geometries[0] || null;
}
function rememberGeometry(map, geometry) {
  const own = geometry && ownedGeometry(map, geometry.authorId);
  map.mapSelection = geometry && own?.release?.hash === geometry.release?.hash
    ? { authorId: geometry.authorId } : geometry ? { snapshot: snapshot(geometry) } : null;
}
function summarize(map) {
  const geometry = geometryOf(map);
  map.name = geometry?.name || map.name || map.mapId;
  map.baseBoardId = geometry?.baseBoardId || map.baseBoardId || map.mapId;
}
// LJ-INDEPENDENT-MAP-AUTHORS-20261119: geometry belongs to its author; sparse foreign works pin an immutable first-use snapshot.
function normalizeIndex(value) {
  const index = copy(value);
  for (const map of index.maps) {
    map.works ||= [];
    if (!Array.isArray(map.geometries)) {
      map.geometries = map.release ? [{ authorId: map.owner, name: map.name, baseBoardId: map.baseBoardId,
        release: copy(map.release), withdrawnIds: [...(map.withdrawnIds || [])] }] : [];
      map.mapSelection = map.geometries.length ? { authorId: map.owner } : null;
      const prior = map.geometries[0];
      for (const work of map.works) if (!ownedGeometry(map, work.authorId) && !work.mapSnapshot && prior)
        work.mapSnapshot = snapshot(prior);
      delete map.owner; delete map.release; delete map.withdrawnIds;
    }
    summarize(map);
  }
  index.schemaVersion = 2;
  return index;
}
function checked(input, knownBoards) {
  let file = input;
  if (typeof input === 'string') {
    try { file = JSON.parse(input.replace(/^\uFEFF/, '')); }
    catch { throw new Error('作者文件不是有效的 JSON'); }
  }
  const result = validateContentFile(file, { knownBoards });
  if (!result.valid) throw Object.assign(new Error(result.errors.map(issue => issue.path + ' ' + issue.message).join('\n')), { issues: result.errors });
  return copy(file);
}
export function createMapContentLibrary({ transportFor, knownBoards, onActiveChange, readHighWater,
  validatePlacement, placementKey, copyWithPublicBase, loadBundledPlaces } = {}) {
  const indexFile = transportFor(catalogName);
  const bundledFiles = new Map();
  const releases = createContentReleases(filename => {
    const storage = transportFor(filename);
    return { ...storage, read: () => bundledFiles.has(filename) ? copy(bundledFiles.get(filename)) : storage.read() };
  });
  const releaseCache = new Map();
  let bundledWork, bundledPreparation;
  let lastPlacement = null;
  function cacheRelease(hash, value) {
    releaseCache.delete(hash); releaseCache.set(hash, value);
    while (releaseCache.size > 2) releaseCache.delete(releaseCache.keys().next().value);
  }
  // LJ-OFFICIAL-PLACE-WORK: the published work shares the normal author identity; only account choices are saved.
  function prepareBundle() {
    if (!loadBundledPlaces) return;
    bundledPreparation ??= (async () => {
      const { work, favoriteIds, previousReleaseHashes = [] } = await loadBundledPlaces();
      const file = installableFile(work), hash = await releases.hash(file), plan = await releases.planAuthor(file);
      const key = workKey(file.authorId, file.workId);
      const entry = { authorId: file.authorId, workId: file.workId, title: file.title, version: file.version,
        hash, indexHash: plan.indexHash, proseVersion: 1 };
      bundledFiles.set('living-japan-author-release-' + hash + '.json', plan.manifest);
      for (const [id, body] of plan.bodies) bundledFiles.set('living-japan-content-block-' + id + '.json', body);
      bundledWork = { mapId:file.mapId, key, entry, favoriteIds, previousReleaseHashes, highWater:file.places.at(-1)?.id };
      return bundledWork;
    })();
    return bundledPreparation;
  }
  async function withBundle(index) {
    const bundle = await prepareBundle();
    if (!bundle) return index;
    let map = index.maps.find(row => row.mapId === bundle.mapId);
    if (!map) {
      map = { mapId:bundle.mapId, baseBoardId:bundle.mapId, name:bundle.mapId,
        selected:bundle.key, mapSelection:null, geometries:[], works:[] };
      index.maps.push(map);
    }
    const slot = map.works.findIndex(work => workKey(work.authorId, work.workId) === bundle.key);
    if (slot === -1) {
      map.works.push({ ...bundle.entry, bundled:true });
    } else {
      // LJ-R8-BUNDLE: project an exact official predecessor and retain its stored history.
      const installed = map.works[slot];
      if (installed.version <= bundle.entry.version && bundle.previousReleaseHashes.includes(installed.hash)) {
        const { previous = [], ...prior } = installed;
        map.works[slot] = { ...bundle.entry, bundled:true, installedBase:installed,
          mapSnapshot:installed.mapSnapshot, previous:[...previous, prior] };
      }
    }
    if (bundle.highWater && !(map.highWater >= bundle.highWater)) map.highWater = bundle.highWater;
    return index;
  }
  function bundledFavoriteIds(work) {
    if (!work || !bundledWork || work.mapId !== bundledWork.mapId || workKey(work.authorId, work.workId) !== bundledWork.key) return [];
    const ids = new Set(work.places.map(row => row.id));
    return bundledWork.favoriteIds.filter(id => ids.has(id));
  }
  async function readIndex() {
    const value = await indexFile.read();
    if (value == null) return blank();
    if (value.format !== 'living-japan-author-catalog' || ![1, 2].includes(value.schemaVersion) || !Array.isArray(value.maps))
      throw new Error('无法读取作者文件目录');
    return normalizeIndex(value);
  }
  const authorEntries = index => index.maps.flatMap(map => map.works.flatMap(work => [work,...(work.previous || [])]));
  const needsCleaning = index => index.pendingAuthorCleanup?.length || authorEntries(index).some(entry => entry.proseVersion !== 1);
  let tail = Promise.resolve();
  function serialized(run) {
    const result = tail.then(() => withFileWriteLock(catalogName, run));
    tail = result.catch(() => {});
    return result;
  }
  async function persist(index) {
    const account = { ...index, maps:index.maps.map(map => ({ ...map, works:map.works.flatMap(work => work.bundled ? (work.installedBase ? [work.installedBase] : []) : [work]) })) };
    await indexFile.write(account);
    if (JSON.stringify(await indexFile.read()) !== JSON.stringify(account)) throw new Error('作者文件目录未保存，请重试');
  }
  async function cleanIndex(index) {
    if (!needsCleaning(index)) return index;
    const retired = new Map((index.pendingAuthorCleanup || []).map(ref => [ref.type+ref.hash,ref]));
    const retire = (type,hash) => retired.set(type+hash,{type,hash});
    const updated = new Map();
    for (const entry of authorEntries(index)) {
      if (entry.proseVersion === 1) continue;
      const oldHash = entry.hash;
      let next = updated.get(oldHash);
      if (!next) {
        const original = await releases.read(entry), clean = cleanAuthorFile(original);
        next = { hash:oldHash, indexHash:entry.indexHash };
        if (clean !== original || !entry.indexHash) {
          const previousBlocks = await releases.storageRefs(entry);
          const file = canonicalContent(clean), hash = await releases.hash(file), plan = await releases.planAuthor(file);
          if (!plan) throw new Error('旧地点作者记录没有指向地点作品');
          await releases.save(file,hash,plan);
          next = {hash,indexHash:plan.indexHash};
          if (hash !== oldHash) retire('release',oldHash);
          for (const id of previousBlocks) if (!plan.bodies.has(id)) retire('block',id);
        }
        updated.set(oldHash,next);
      }
      if (oldHash !== next.hash) entry.sourceHashes = [...new Set([...(entry.sourceHashes || []),oldHash])];
      Object.assign(entry,next,{proseVersion:1});
    }
    if (updated.size) {
      releaseCache.clear(); lastPlacement=null;
      if (retired.size) index.pendingAuthorCleanup = [...retired.values()];
      await persist(index);
    }
    if (retired.size) {
      const retained = new Set(), protectedBlocks = new Set();
      const protect = entry => {if(entry?.hash)retained.add(entry.hash);};
      for (const map of index.maps) {
        for (const geometry of map.geometries) {
          protect(geometry.release);
          for (const previous of geometry.release?.previous || []) protect(previous);
        }
        protect(map.mapSelection?.snapshot?.release);
        for (const work of map.works) for(const revision of [work,...(work.previous || [])]){
          protect(revision);protect(revision.mapSnapshot?.release);
        }
      }
      for(const hash of retained) for(const id of await releases.storageRefs({hash})) protectedBlocks.add(id);
      for(const ref of retired.values()){
        if (!(ref.type === 'release' ? retained : protectedBlocks).has(ref.hash)) await releases.clearRetired(ref);
      }
      delete index.pendingAuthorCleanup;
      await persist(index);
    }
    return index;
  }
  async function list() {
    const index = await readIndex();
    return withBundle(needsCleaning(index) ? await serialized(async()=>cleanIndex(await readIndex())) : index);
  }
  async function readRelease(entry, { verify = false, runtime = false } = {}) {
    if (!entry) return null;
    const compact = runtime && Boolean(entry.indexHash), key = compact ? 'index:' + entry.indexHash : entry.hash;
    let pending = !verify && releaseCache.get(key);
    if (!pending) {
      pending = releases.read(entry, { runtime: compact }).then(file => {
        if (!compact) return checked(file, knownBoards);
        const places = file.places.map(({ authorBodyRef, ...row }) => authorBodyRef ? { ...row, body: '' } : row);
        checked({ ...file, places }, knownBoards);
        return file;
      });
      cacheRelease(key, pending);
    } else cacheRelease(key, pending);
    try { return copy(await pending); }
    catch (error) { if (releaseCache.get(key) === pending) releaseCache.delete(key); lastPlacement = null; throw error; }
  }
  async function validatePair(file, index, context) {
    if (!validatePlacement) return undefined;
    const work = context.work && index.maps.find(map => map.mapId === file.mapId)?.works.find(row => row.authorId === context.work.authorId && row.workId === context.work.workId);
    const key = JSON.stringify([context.baseBoardId, context.geometry?.release?.hash, work?.hash,
      context.withdrawnIds, !!context.work?.places.some(row => row.authorBodyRef), await placementKey?.(context)]);
    if (lastPlacement?.key === key) return copy(lastPlacement.value);
    const value = await validatePlacement(file, index, context);
    lastPlacement = { key, value:copy(value) };
    return value;
  }
  async function active(mapId, index, options) {
    const map = (index || await list()).maps.find(item => item.mapId === mapId);
    if (!map?.selected) return null;
    const work = workOf(map);
    if (!work) throw new Error('当前选择的作者文件记录缺失');
    return readRelease(work, options);
  }
  async function resolveSelection(mapId, index, options) {
    const current = index || await list(), map = current.maps.find(item => item.mapId === mapId);
    const geometry = geometryOf(map);
    const [work, mapFile] = await Promise.all([active(mapId,current,options),readRelease(geometry?.release)]);
    return { work, mapFile,
      geometry: snapshot(geometry), baseBoardId: geometry?.baseBoardId || map?.baseBoardId || mapId,
      withdrawnIds: [...(geometry?.withdrawnIds || [])] };
  }
  const mapFile = async (mapId, index) => {
    const map = (index || await list()).maps.find(item => item.mapId === mapId);
    return readRelease(geometryOf(map)?.release);
  };
  async function versionEntry({ type, mapId, authorId, workId, version, hash }) {
    const map = (await list()).maps.find(item => item.mapId === mapId);
    if (!map) return null;
    const record = type === 'map' ? ownedGeometry(map, authorId)?.release
      : type === 'places' ? map.works.find(work => work.authorId === authorId && work.workId === workId) : null;
    if (!record) return null;
    const matches = entry => (version === undefined || entry.version === version) && (hash === undefined || entry.hash === hash || entry.sourceHashes?.includes(hash));
    return matches(record) ? record : record.previous?.findLast(matches);
  }
  const readVersion = async args => readRelease(await versionEntry(args));
  const verifyVersion = async args => readRelease(await versionEntry(args), { verify:true });
  async function prepareSelection(mapId, index, options) {
    const current = index || await list(), pair = await resolveSelection(mapId, current, options);
    return { ...pair, resolved:(pair.work || pair.mapFile) ? await validatePair(pair.work || pair.mapFile, current, pair) : undefined };
  }
  function transaction(mapId, edit) {
    const run = async () => {
      const previous = await withBundle(await cleanIndex(await readIndex())), next = copy(previous), changed = await edit(next);
      if (changed === false || changed?.sameVersionModified) return changed;
      next.maps.forEach(summarize);
      const selection = index => {
        const map = index.maps.find(item => item.mapId === mapId);
        return JSON.stringify([geometryOf(map)?.release?.hash, workOf(map)?.hash]);
      };
      let attempted = false;
      const commit = async () => { attempted = true; await persist(next); };
      try {
        if (selection(previous) !== selection(next) && onActiveChange) {
          if (await onActiveChange(mapId, next, commit, changed?.resolved) === false) return false;
        } else await commit();
      } catch (error) {
        if (attempted) await persist(previous);
        throw error;
      }
      return true;
    };
    return serialized(run);
  }
  function installableFile(input) {
    const validated = cleanAuthorFile(checked(input, knownBoards));
    if (!['living-japan-map', 'living-japan-author-places'].includes(validated.format))
      throw new Error('该文件可校验；对应的本地启用功能留待后续版本');
    return canonicalContent(validated);
  }
  function installedRelease(map, file) {
    if (!map) return null;
    if (file.format === 'living-japan-map') return ownedGeometry(map, file.authorId)?.release;
    return map.works.find(work => workKey(work.authorId, work.workId) === workKey(file.authorId, file.workId));
  }
  // LJ-008: both preflight and locked installation use the same version decision.
  function installDecision(file, existing, hash) {
    if (existing?.hash === hash) return { duplicate: true };
    if (existing?.version !== file.version) return { duplicate: false };
    return { sameVersionModified: true, version: file.version, currentHash: existing.hash };
  }
  async function inspectInstall(input) {
    const file = installableFile(input);
    const index = await list();
    return installDecision(file, installedRelease(index.maps.find(item => item.mapId === file.mapId), file), await releases.hash(file));
  }
  async function preflightCollection(collection, inputs) {
    const status = checkCollectionFiles(collection, inputs);
    const offered = indexPublications(inputs);
    return Promise.all(status.map(async ref => {
      if (!ref.available || !['map', 'places'].includes(ref.type)) return ref;
      const file = offered.get(componentKey(ref) + '@' + ref.version).file;
      return { ...ref, ...await inspectInstall(file) };
    }));
  }
  async function install(input, { allowOverwriteSameVersion = false, expectedSameVersionHash } = {}) {
    const file = installableFile(input), hash = await releases.hash(file);
    return transaction(file.mapId, async index => {
      let map = index.maps.find(item => item.mapId === file.mapId);
      const isMap = file.format === 'living-japan-map';
      if (!isMap && !knownBoards.includes(file.mapId) && !map?.geometries.length)
        throw new Error('请先安装此作者文件所需的地图 ' + file.mapId);
      if (!map) {
        map = { mapId: file.mapId, baseBoardId: isMap ? file.baseBoardId : file.mapId,
          selected: null, mapSelection: null, geometries: [], works: [] };
        index.maps.push(map);
      }
      const geometry = ownedGeometry(map, file.authorId);
      const existing = installedRelease(map, file);
      const decision = installDecision(file, existing, hash);
      if (decision.duplicate) return false;
      if (existing && file.version < existing.version) throw new Error('不能用旧版本替换当前已安装版本');
      if (decision.sameVersionModified && (!allowOverwriteSameVersion ||
        expectedSameVersionHash !== undefined && expectedSameVersionHash !== decision.currentHash)) return decision;
      const plan = isMap ? null : await releases.planAuthor(file);
      map.highWater = file.places.reduce((maximum, row) => row.id > maximum ? row.id : maximum, map.highWater || '00003');
      const revision = { version: file.version, hash, ...(plan ? { indexHash: plan.indexHash,proseVersion:1 } : {}) };
      if (existing) revision.previous = [...(existing.previous || []), { version: existing.version, hash: existing.hash,
        ...(existing.indexHash ? { indexHash: existing.indexHash,proseVersion:existing.proseVersion } : {}),
        ...(existing.sourceHashes ? {sourceHashes:existing.sourceHashes} : {}),
        ...(!isMap ? {mapSnapshot:snapshot(geometry || existing.mapSnapshot || geometryOf(map,existing))} : {withdrawnIds:[...(geometry?.withdrawnIds || [])]}) }];
      let context;
      if (isMap) {
        const prior = await readRelease(existing), current = new Set(file.places.map(row => row.id));
        const withdrawn = new Set([...(geometry?.withdrawnIds || []), ...(file.withdrawnIds || [])]);
        for (const row of prior?.places || []) if (!current.has(row.id)) withdrawn.add(row.id);
        for (const id of current) withdrawn.delete(id);
        const nextGeometry = { authorId: file.authorId, name: file.mapName, baseBoardId: file.baseBoardId,
          release: revision, withdrawnIds: [...withdrawn].sort() };
        const selectedWork = workOf(map);
        const work = selectedWork?.authorId === file.authorId ? await readRelease(selectedWork, { runtime: true }) : null;
        context = { mapFile: file, work, geometry: nextGeometry, baseBoardId: nextGeometry.baseBoardId, withdrawnIds: nextGeometry.withdrawnIds };
        if (geometry) Object.assign(geometry, nextGeometry); else map.geometries.push(nextGeometry);
        if (!map.mapSelection) map.mapSelection = { authorId: file.authorId };
      } else {
        const selectedGeometry = geometry || existing?.mapSnapshot || geometryOf(map);
        const entry = { authorId: file.authorId, workId: file.workId, title: file.title, ...revision,
          ...(!geometry && selectedGeometry ? { mapSnapshot: snapshot(selectedGeometry) } : {}) };
        const mapFile = await readRelease(selectedGeometry?.release);
        context = { mapFile, work: releases.runtimeWork(plan.manifest), geometry: snapshot(selectedGeometry), baseBoardId: selectedGeometry?.baseBoardId || map.baseBoardId,
          withdrawnIds: [...(selectedGeometry?.withdrawnIds || [])] };
        if (existing) { delete existing.sourceHashes; delete existing.bundled; delete existing.installedBase; Object.assign(existing, entry); } else map.works.push(entry);
      }
      const resolved = await validatePair(file, index, context);
      await releases.save(file, hash, plan);
      if (plan) cacheRelease('index:' + plan.indexHash, Promise.resolve(copy(context.work)));
      else cacheRelease(hash, Promise.resolve(copy(file)));
      // The edited file may be unselected: mount only a resolution for the actual active pair.
      const chosen = workOf(map), effective = geometryOf(map);
      const applies = isMap ? effective?.authorId === file.authorId && effective?.release?.hash === hash
        : chosen?.authorId === file.authorId && chosen?.workId === file.workId;
      return { resolved: applies ? resolved : undefined };
    });
  }
  function select(mapId, authorId, workId) {
    return transaction(mapId, async index => {
      const map = index.maps.find(item => item.mapId === mapId);
      if (!map) throw new Error('该地图尚未安装作者文件');
      const priorWork = map.selected, priorGeometry = geometryOf(map);
      if (authorId === null && workId === null) {
        map.selected = null; rememberGeometry(map, priorGeometry);
      } else if (workId === null) {
        const geometry = ownedGeometry(map, authorId);
        if (!geometry) throw new Error('请从本地图已安装的制图作者中选择');
        map.selected = null; map.mapSelection = { authorId };
      } else {
        const key = workKey(authorId, workId);
        const work = map.works.find(item => workKey(item.authorId, item.workId) === key);
        if (!work) throw new Error('请从本地图已安装的作者作品中选择');
        map.selected = key; rememberGeometry(map, geometryOf(map, work));
      }
      const geometry = geometryOf(map);
      if (map.selected === priorWork && geometry?.release?.hash === priorGeometry?.release?.hash) return false;
      const chosen = workOf(map), work = chosen ? await readRelease(chosen, { runtime: true }) : null, mapFile = await readRelease(geometry?.release);
      const context = { mapFile, work, geometry: snapshot(geometry), baseBoardId: geometry?.baseBoardId || map.baseBoardId,
        withdrawnIds: [...(geometry?.withdrawnIds || [])] };
      const resolved = (work || mapFile) ? await validatePair(work || mapFile, index, context) : null;
      return { resolved };
    });
  }
  async function draftFile(mapId, authorId, workId) {
    if (![mapId, authorId, workId].every(value => typeof value === 'string' && value.trim())) throw new Error('草稿缺少地图、作者或作品标识');
    const key = await packSha256(new TextEncoder().encode(JSON.stringify([mapId, authorId, workId])));
    return transportFor('living-japan-author-draft-' + key + '.json');
  }
  async function saveDraft(file) {
    const storage = await draftFile(file.mapId, file.authorId, file.workId);
    if (file.format !== 'living-japan-author-places') throw new Error('这里保存的是作者文件');
    await storage.write(copy(file));
  }
  async function reservePlaceIds(mapId, count = 1) {
    if (!Number.isSafeInteger(count) || count < 1) throw new Error('请填写有效的分配数量');
    const ids = [];
    await transaction(mapId, async index => {
      let map = index.maps.find(item => item.mapId === mapId);
      if (!map) {
        if (!knownBoards.includes(mapId)) throw new Error('请先安装需要分配短 ID 的地图');
        map = { mapId, baseBoardId: mapId, selected: null, mapSelection: null, geometries: [], works: [] }; index.maps.push(map);
      }
      const baseHighWater = await readHighWater(map.baseBoardId);
      if (!/^[0-9A-T][0-9A-Z]{4}$/.test(baseHighWater) || baseHighWater < '00003') throw new Error('底图缺少有效的发号记录');
      let last = map.highWater > baseHighWater ? map.highWater : baseHighWater;
      for (let i = 0; i < count; i++) { last = nextAuthorPlaceId(last); ids.push(last); }
      map.highWater = last; return true;
    });
    return ids;
  }
  async function matchingRevision(record, file) {
    if (!record) return null;
    const hash = await releases.hash(canonicalContent(cleanAuthorFile(file)));
    const candidates = [record,...(record.previous || []).slice().reverse()].filter(item=>item.version===file.version);
    const exact = candidates.find(item=>item.hash===hash);
    if (exact) return exact;
    for (const candidate of candidates) if (samePublicationContent(await readRelease(candidate),file)) return candidate;
    return null;
  }
  async function copyFromInstalled(args) {
    const input = { ...args, knownBoards };
    const withdrawn = new Set([...(args.withdrawnIds || []),...(args.sourceMap?.withdrawnIds || [])]);
    if (!input.sourceMap && input.sourceWork) {
      const source = input.sourceWork, map = (await list()).maps.find(item => item.mapId === source.mapId);
      const work = map?.works.find(item => item.authorId === source.authorId && item.workId === source.workId);
      const revision = await matchingRevision(work,source);
      const geometry = revision ? (revision === work ? geometryOf(map,work) : revision.mapSnapshot) : null;
      if (geometry?.release) {
        input.sourceMap = await readRelease(geometry.release);
        input.sourceBaseBoardId = geometry.baseBoardId;
        for (const id of geometry.withdrawnIds || []) withdrawn.add(id);
      } else if (knownBoards.includes(source.mapId)) input.sourceBaseBoardId ||= source.mapId;
      else throw new Error('请提供该作者稿对应的地图版本文件（地图 ID：' + source.mapId + '）');
    } else if (input.sourceMap) {
      const source = input.sourceMap, map = (await list()).maps.find(item=>item.mapId===source.mapId);
      const geometry = map && ownedGeometry(map,source.authorId), revision = await matchingRevision(geometry?.release,source);
      const knownWithdrawals = revision === geometry?.release ? geometry?.withdrawnIds : revision?.withdrawnIds;
      for (const id of knownWithdrawals || []) withdrawn.add(id);
    }
    input.withdrawnIds = [...withdrawn];
    return copyWithPublicBase ? copyWithPublicBase(input) : copyPublications(input);
  }
  return { list, active, mapFile, resolveSelection, prepareSelection, readVersion, verifyVersion, install, inspectInstall, preflightCollection, select, saveDraft, reservePlaceIds,
    readAuthorBody: releases.readBody, bundledFavoriteIds,
    readDraft: async (mapId, authorId, workId) => (await draftFile(mapId, authorId, workId)).read(),
    validate: file => validateContentFile(file, { knownBoards }),
    exportFile: file => JSON.stringify(cleanAuthorFile(checked(file, knownBoards)), null, 2),
    copyPublications: copyFromInstalled,
    installDownloaded: (bytes, expectedSha256, options) => installDownloadedFile(bytes, expectedSha256, input => install(input, options)),
  };
}
