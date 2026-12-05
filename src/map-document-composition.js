import { validatePlaceReferences } from './content-file.js';
import { normalizeSurfacePlaceEntity, registeredAliasesOf, searchableFullPlaceNames } from './place-surface-names.js';
import { isWorkPlaceId, legacyOfficialExclusiveId } from './place-numbers.js';

// LJ-R48-WORK-PLACE-LAYERS: sparse authored fields compose low to high, with union semantics for exclusive entries.
function mergeWorkRows(layers, mapWithdrawals) {
  const rows = new Map(), withdrawn = new Set(mapWithdrawals);
  for (const work of layers) {
    for (const id of work.withdrawnPlaceIds || []) {
      rows.delete(id);
      withdrawn.add(id);
    }
    for (const patch of work.places) {
      if (mapWithdrawals.has(patch.id)) continue;
      withdrawn.delete(patch.id);
      const prior = rows.get(patch.id);
      const row = { ...prior, ...patch };
      if (Object.hasOwn(patch,'body')) delete row.authorBodyRef;
      if (patch.authorBodyRef) delete row.body;
      if (Object.hasOwn(patch,'parentId') && !Object.hasOwn(patch,'livingAreaSourceAdminId')) delete row.livingAreaSourceAdminId;
      if (patch.exclusiveEntries || patch.withdrawnExclusiveEntryIds || patch.withdrawnLegacyOfficialEntries) {
        const idOf = entry => legacyOfficialExclusiveId(entry.legacyOfficialEntry) || entry.id;
        const entries = new Map((prior?.exclusiveEntries || []).map(entry => [idOf(entry),entry]));
        const removed = new Set([...(patch.withdrawnExclusiveEntryIds || []),...(patch.withdrawnLegacyOfficialEntries || []).map(legacyOfficialExclusiveId)]);
        for (const [key,entry] of entries) if (removed.has(key) || removed.has(entry.id)) entries.delete(key);
        for (const entry of patch.exclusiveEntries || []) {
          const key = idOf(entry);
          entries.set(key,entry);
        }
        row.exclusiveEntries = [...entries.values()];
      }
      rows.set(row.id,row);
    }
  }
  return { rows, withdrawn };
}
function searchIdentity(row) {
  return JSON.stringify([row.name,registeredAliasesOf(row),searchableFullPlaceNames(row),row.type,row.typeId,row.subtype,
    row.regionCode,row.coordinates,spatialParentIds(row)]);
}
function workSettings(layers) {
  return layers.reduce((settings, work) => {
    if (!work.defaultSettings) return settings;
    return { ...settings, ...work.defaultSettings,
      ...(work.defaultSettings.layers ? { layers:{...settings?.layers,...work.defaultSettings.layers} } : {}) };
  },undefined);
}
export async function composeMapPlaces({
  mapFile,
  work,
  works = work ? [work] : [],
  basePlace,
  withdrawnIds = [],
  knownWorkPlaceIds = [],
  protectAdministrative = false,
  regionScope,
}) {
  const geography = new Map((mapFile?.places || []).map((row) => [row.id, row]));
  const { rows:author, withdrawn } = mergeWorkRows(works,new Set(withdrawnIds));
  const inactive = new Set(knownWorkPlaceIds);
  const authoredParent = new Set();
  const places = [],
    ids = [...new Set([...geography.keys(), ...author.keys()])].filter((id) => !withdrawn.has(id));
  const references = new Map();
  const resolve = (id) => {
    if (withdrawn.has(id) || isWorkPlaceId(id)) return null;
    if (!references.has(id)) references.set(id, Promise.resolve(basePlace(id)));
    return references.get(id);
  };
  for (let start = 0; start < ids.length; start += 48) {
    const page = await Promise.all(
      ids.slice(start, start + 48).map(async (id) => {
        const ground = geography.get(id),
          writing = author.get(id),
          base = await resolve(id);
        if (!base && !ground?.name && !writing?.name)
          throw new Error('地点 ' + id + ' 在地图中不存在，新增地点须填写名称');
        const administrative = protectAdministrative && (base?.isAdministrative || base?.type === '行政区');
        if (administrative && ground)
          throw new Error('地图中的 ' + id + ' 已属于行政目录；请在地点作者稿填写行政节点正文');
        const merged = { ...base, ...ground, ...writing, id };
        // The authored alias field replaces the lower legacy mirror as well.
        if (Object.hasOwn(writing || {},'searchAliases')) merged.aliases = writing.searchAliases;
        else if (Object.hasOwn(ground || {},'searchAliases')) merged.aliases = ground.searchAliases;
        if (Object.hasOwn(writing || {}, 'body')) delete merged.authorBodyRef;
        if (writing?.authorBodyRef) delete merged.body;
        const row = normalizeSurfacePlaceEntity(merged);
        if (administrative) {
          row.type = '行政区';
          row.isAdministrative = true;
        }
        if (!writing) row.geometryOnly = true;
        if (Object.hasOwn(ground || {}, 'parentId') || Object.hasOwn(writing || {}, 'parentId')) {
          authoredParent.add(id);
          const parent = row.parentId;
          if (isWorkPlaceId(parent) && !author.has(parent) && (withdrawn.has(parent) || inactive.has(parent) || row.livingAreaSourceAdminId))
            row.parentId = row.livingAreaSourceAdminId || base?.adminNodeId || spatialParentIds(base).find(id => !isWorkPlaceId(id)) || null;
          row.authoredParentOverride = true;
          row.related = [
            ...(row.related || []).filter((ref) => ref.kind !== 'within'),
            ...(row.parentId ? [{ id: row.parentId, kind: 'within' }] : []),
          ];
          row.parents = row.parentId ? [{ id: row.parentId }] : [];
        }
        if (base) row.authorSearchMatchesBase = searchIdentity(row) === searchIdentity(normalizeSurfacePlaceEntity(base));
        return row;
      }),
    );
    places.push(...page);
  }
  const referencesResult = await validatePlaceReferences({ places }, resolve);
  if (!referencesResult.valid)
    throw new Error(referencesResult.errors.map((e) => e.path + ' ' + e.message).join('\n'));
  const effective = new Map(places.map(row => [row.id, row]));
  const finished = new Set();
  for (const row of places) {
    if (!authoredParent.has(row.id)) continue;
    const stack = [{ id: row.id, leaving: false }];
    const active = new Set();
    while (stack.length) {
      const { id, leaving } = stack.pop();
      if (leaving) { active.delete(id); finished.add(id); continue; }
      if (finished.has(id)) continue;
      if (active.has(id)) throw new Error('地点 ' + id + ' 在地图和已选作者合并后形成循环上级');
      active.add(id);
      stack.push({ id, leaving: true });
      const place = effective.get(id) || await resolve(id);
      for (const parent of spatialParentIds(place)) stack.push({ id: parent, leaving: false });
    }
  }
  if (regionScope?.japan) await assignJapaneseRegions(places, geography, author, resolve, regionScope.japan);
  else if (regionScope?.boardId) for (const row of places) row.regionCode = regionScope.boardId;
  return { places, withdrawnIds:[...withdrawn], defaultSettings: workSettings(works) };
}


async function assignJapaneseRegions(places, geography, author, resolve, index) {
  const byId = new Map(places.map(row => [row.id, row]));
  const regions = new Set((index.regions || []).map(region => region.code));
  const admin = new Map((index.adminNodes || []).map(node => [node.id, node]));
  const prefectures = new Map([...admin.values()].filter(node => node.kind === 'prefecture').map(node => [node.regionCode, node]));
  const assigned = new Set();
  const idOf = value => typeof value === 'string' ? value : value?.id;
  const validRegion = value => value !== '00' && regions.has(value);

  function scopeOf(row) {
    if (!row) return {};
    const ownNode = admin.get(row.id);
    const path = (row.adminPath || []).map(idOf).filter(id => admin.has(id));
    const adminNodeId = ownNode?.id || row.adminNodeId || path.at(-1);
    const node = admin.get(adminNodeId);
    return { regionCode: validRegion(node?.regionCode) ? node.regionCode : row.regionCode, node };
  }

  // LJ-AUTHOR-REGION-20261119: resolve one administrative scope for browse, search and chat.
  async function assign(row) {
    if (assigned.has(row.id)) return row;
    const ground = geography.get(row.id), writing = author.get(row.id);
    const replacedParent = writing?.parentId && writing.parentId !== ground?.parentId;
    const declared = writing?.regionCode ?? (replacedParent ? undefined : ground?.regionCode);
    if (declared && !regions.has(declared))
      throw new Error('地点 ' + row.id + ' 使用了未知的日本地区代码 ' + declared);
    const original = await resolve(row.id);
    const parentId = Object.hasOwn(ground || {}, 'parentId') || Object.hasOwn(writing || {}, 'parentId') ? row.parentId : null;
    const parentRow = byId.get(parentId);
    const inherited = parentId && !row.isAdministrative
      ? scopeOf(parentRow ? await assign(parentRow) : await resolve(parentId)) : {};
    const originalScope = scopeOf(original);
    const established = validRegion(inherited.regionCode) ? inherited : originalScope;
    if (declared && validRegion(established.regionCode) && declared !== established.regionCode)
      throw new Error('地点 ' + row.id + ' 的地区代码 ' + declared + ' 与上级或正式地区 ' + established.regionCode + ' 不一致');
    const regionCode = validRegion(established.regionCode) ? established.regionCode : declared || '00';
    const node = established.node || (row.isAdministrative ? admin.get(row.id) : prefectures.get(regionCode));
    const adminPath = node ? [...(node.adminPath || []).map(idOf), ...(row.isAdministrative ? [] : [node.id])] : [];
    Object.assign(row, {
      regionCode,
      adminNodeId: row.isAdministrative ? original?.adminNodeId : node?.id,
      adminPath,
      adminNodes: adminPath.map(id => admin.get(id)).filter(Boolean),
    });
    assigned.add(row.id);
    return row;
  }

  for (const row of places) await assign(row);
}
export function spatialParentIds(place) {
  if (!place) return [];
  if (Object.hasOwn(place, 'parentId')) return place.parentId ? [place.parentId] : [];
  const references = [...(place.related || []).filter(ref => ref.kind === 'within'), ...(place.parents || [])];
  return [...new Set(references.map(ref => typeof ref === 'string' ? ref : ref.id).filter(Boolean))];
}
