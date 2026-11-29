import { completePlaceNames, normalizeSurfacePlaceEntity, surfaceActivationNames, usesSurfaceNames } from './place-surface-names.js';
import { isSharedMaterialId } from './material-identifiers.js';
import { isPlaceNumber } from './place-numbers.js';
import { BUILTIN_MATERIAL_CATEGORIES, LEGACY_TN_CATEGORY_REDIRECTS, MATERIAL_LAYER_LABELS, MATERIAL_REGIONS, defaultMaterialConditions } from './material-catalog.js';
import { regionalTnIds, tnLeafChoices } from './tn-auto-regional.js';
import { BUILTIN_METRO_TN_FRAGMENTS } from './builtin-metro-tn-materials.js';
import { VENUE_MATERIAL_CATEGORIES } from './venue-material-catalog.js';
import { LEGACY_CATEGORY_REDIRECTS } from './place-taxonomy-v3.js';
import { canonicalPlaceContext, placeIdentityIds, personalPlaceRecord } from './place-identities.js';
import { chainPlaceIdentity, chainPlaceTriggers } from './chain-place-names.js';
import { materialCalendarPhase, eventPlanningWindow, phaseParagraphs, cleanMaterialFragment } from './material-leaf-import.js';

// LJ-MATERIAL-PIPELINE-20261030: empty taxonomy, explicit place tags and regional fragments share the existing macro route.
const clone = value => JSON.parse(JSON.stringify(value));
const object = value => value && typeof value === 'object' && !Array.isArray(value);
const maps = ['categories', 'regions', 'fragments', 'places', 'bindings'];
const emptyHash = 'e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855';
export const materialPackageId = id => 'LJ_FRAGMENT_' + encodeURIComponent(id);
export const materialLayerGroupId = layer => 'LJ_MATERIAL_LAYER_' + layer;
export function isPlaceBodyPackage(item) {
  return Boolean(item && !item.materialFragmentId &&
    (item.placeId || item.canonicalPlaceId || item.sourceObjectId || item.userSlotId || item.administrativeControlGroupIds?.length));
}
export const materialGroupId = (id, regionId = '') => 'LJ_MATERIAL_' + encodeURIComponent(regionId) + '/' + encodeURIComponent(id);
export const materialRegionGroupId = id => 'LJ_MATERIAL_REGION_' + encodeURIComponent(id);
export const materialCategoryNodeId = (id, regionId = '') => 'material:' + encodeURIComponent(regionId) + ':' + encodeURIComponent(id);
// LJ-MATERIAL-OWN-BODY-20261103: category text has stable fragment slots, independent from its branch and children.
export const materialOwnFragmentId = (categoryId, regionId = '') => '@own/' + encodeURIComponent(categoryId) + '/' + encodeURIComponent(regionId);
// LJ-UNIVERSAL-20261103: unrestricted text owns a separate scope, never a place's geographic region.
export const MATERIAL_ANY_REGION_ID = '@any';
const unrestrictedRegion = { id: MATERIAL_ANY_REGION_ID, name: '不限地域', parentId: null };
export const materialRegionRows = library => [unrestrictedRegion, ...Object.values(library.regions)];
export const materialRegionPath = (library, id) => id === MATERIAL_ANY_REGION_ID ? [unrestrictedRegion] : regionPath(library, id);
export const isUniversalMaterial = fragment => fragment?.regionId === MATERIAL_ANY_REGION_ID && !fragment.calendar && !fragment.pendingCondition && !Object.values(fragment.conditions || {}).some(value => Array.isArray(value) ? value.length : Boolean(value));

export function normalizeMaterialLibrary(raw = {}) {
  if (!object(raw)) throw new Error('词条登记必须是有效对象');
  if (Number(raw.schemaVersion || 1) !== 1) throw new Error('词条登记版本暂不支持');
  const result = { schemaVersion: 1 };
  for (const key of maps) {
    if (raw[key] !== undefined && !object(raw[key])) throw new Error('词条登记的' + key + '格式无效');
    result[key] = clone(raw[key] || {});
    for (const [id, row] of Object.entries(result[key])) {
      if (!id || !object(row) || (row.id && row.id !== id)) throw new Error('词条登记编号不一致：' + id);
      row.id = id;
      if (key === 'fragments' && (row.sourceNotes !== undefined || row.sourceCondition !== undefined || row.sourcePath || typeof row.pendingCondition === 'string')) {
        const {body,...fields}=row;
        result[key][id] = cleanMaterialFragment(fields, result.categories?.[row.categoryId]?.layer);
        if (Object.hasOwn(row,'body')) result[key][id].body=body;
      }
    }
  }
  return result;
}

function hierarchy(table, id) {
  const path = [], seen = new Set();
  while (id) {
    if (seen.has(id)) throw new Error('分类或地域不能循环包含');
    seen.add(id);
    const row = table[id];
    if (!row) throw new Error('找不到分类或地域：' + id);
    path.unshift(row); id = row.parentId;
  }
  return path;
}
export const categoryPath = (library, id) => hierarchy(library.categories, id);
export const regionPath = (library, id) => hierarchy(library.regions, id);

const prefectures = '北海道 青森 岩手 宫城 秋田 山形 福岛 茨城 栃木 群马 埼玉 千叶 东京 神奈川 新潟 富山 石川 福井 山梨 长野 岐阜 静冈 爱知 三重 滋贺 京都 大阪 兵库 奈良 和歌山 鸟取 岛根 冈山 广岛 山口 德岛 香川 爱媛 高知 福冈 佐贺 长崎 熊本 大分 宫崎 鹿儿岛 冲绳'.split(' ');
const prefecturesJa = '北海道 青森 岩手 宮城 秋田 山形 福島 茨城 栃木 群馬 埼玉 千葉 東京 神奈川 新潟 富山 石川 福井 山梨 長野 岐阜 静岡 愛知 三重 滋賀 京都 大阪 兵庫 奈良 和歌山 鳥取 島根 岡山 広島 山口 徳島 香川 愛媛 高知 福岡 佐賀 長崎 熊本 大分 宮崎 鹿児島 沖縄'.split(' ');
export function defaultMaterialRegion(library) { return library.isolatedBoard ? MATERIAL_ANY_REGION_ID : 'jp'; }
export function materialConditionsFor(library, categoryId) { return library.isolatedBoard ? {} : defaultMaterialConditions(categoryId); }
export function inferClimateRegion(entity = {}, library, data = null) {
  if (!entity || typeof entity !== 'object') return null;
  if (entity.climateRegionId) return entity.climateRegionId;
  if (library?.isolatedBoard) return null;
  const paths = entity.adminPath || [];
  const adminLookup = id => data?.canonicalPlaceContexts?.adminNodes?.[id] || (Array.isArray(data?.adminNodes) ? data.adminNodes.find(n => n?.id === id) : data?.adminNodes?.[id]);
  const nodeRegionCode = [entity.adminNodeId, ...paths].filter(Boolean).map(id => adminLookup(typeof id === 'string' ? id : id?.id)?.regionCode).find(x => /^\d{2}$/.test(String(x || '')));
  const codeValue = entity.prefectureCode || (/^\d{2}$/.test(entity.regionCode || '') ? entity.regionCode : '') || nodeRegionCode || paths.map(id => String(id).match(/(?:^|:)jp:(\d{2})(?:$|:)/)?.[1] || String(id).match(/^admin:(\d{2})(?:\d{3})?$/)?.[1]).find(Boolean);
  let code = codeValue ? String(codeValue).padStart(2, '0') : null;
  const ancestry = JSON.stringify([entity.prefecture, entity.adminNodes, entity.adminPath, entity.regionId]);
  if (!code) {
    const english = { tokyo: '13', saitama: '11', chiba: '12', kanagawa: '14' };
    code = Object.entries(english).find(([name]) => ancestry.includes(name))?.[1];
  }
  if (!code) {
    const index = prefectures.findIndex((name, i) => ancestry.includes(name) || ancestry.includes(prefecturesJa[i]));
    if (index >= 0) code = String(index + 1).padStart(2, '0');
  }
  if (!code) return null;
  return [...MATERIAL_REGIONS].reverse().find(region => (region.prefectureCodes || []).map(String).map(x => x.padStart(2, '0')).includes(code))?.id || null;
}

import { clock,monthDay,validateConditions,weekdayMatches } from './material-conditions.js';


export function boardMaterialRegistrations(data, personal) {
  if (data.sharedMaterials) {
    const combined = normalizeMaterialLibrary(data.sharedMaterials), overrides = normalizeMaterialLibrary(personal);
    for (const key of maps) for (const [id, row] of Object.entries(overrides[key])) {
      if (!isSharedMaterialId(id)) { combined[key][id] = row; continue; }
      const source = combined[key][id];
      if (!source) continue;
      if (key === 'categories' && row.activationKeywords) source.activationKeywords = row.activationKeywords;
      if (key === 'fragments') {
        Object.assign(source, { title: row.title, regionId: row.regionId, conditions: row.conditions || {} });
        if (row.calendar) source.calendar = row.calendar;
        else if (row.clearCalendar) delete source.calendar;
        if (row.clearPending) delete source.pendingCondition;
      }
    }
    const unavailable = new Set();
    function availableCategory(id, path = new Set()) {
      const row = combined.categories[id];
      if (!row) return !isSharedMaterialId(id);
      if (!row.parentId || path.has(id)) return true;
      return availableCategory(row.parentId, path.add(id));
    }
    for (const id of Object.keys(combined.categories)) if (!availableCategory(id)) unavailable.add(id);
    for (const id of unavailable) delete combined.categories[id];
    for (const key of ['fragments','bindings']) for (const [id, row] of Object.entries(combined[key])) {
      if (unavailable.has(row.categoryId) || isSharedMaterialId(row.categoryId) && !combined.categories[row.categoryId]) delete combined[key][id];
    }
    personal = combined;
  }
  if (!data.isolatedBoardRuntime) return personal;
  const seed = normalizeMaterialLibrary(data.boardMaterials);
  const saved = normalizeMaterialLibrary(personal);
  for (const key of maps) Object.assign(seed[key], saved[key]);
  Object.assign(seed.regions, data.boardFolderRegions || {});
  for (const place of Object.values(seed.places)) {
    const current = data.canonicalPlaceContexts?.rows?.[place.id];
    if (current && data.boardFolderRegions) place.climateRegionId = current.climateRegionId;
  }
  return seed;
}

// LJ-JAPAN-EV-CATALOG: keep legacy paths only where users still have work or settings.
function officialEventCategories(user, data, container) {
  const old = new Map(BUILTIN_MATERIAL_CATEGORIES.filter(row => row.layer === 'EV').map(row => [row.id, row]));
  const used = new Set();
  const keep = id => {
    while (old.has(id) && !used.has(id)) {
      used.add(id);
      id = old.get(id).parentId;
    }
  };
  for (const row of Object.values(user.categories)) { keep(row.id); keep(row.parentId); }
  for (const row of [...Object.values(user.fragments), ...Object.values(user.bindings)]) keep(row.categoryId);
  const texts = container[data.textOverrideKey] || {};
  const settings = container[data.settingsKey] || {};
  for (const id of old.keys()) {
    const pkg = materialPackageId(materialOwnFragmentId(id));
    if (texts.records?.['P/' + pkg] || texts.orphans?.['P/' + pkg] ||
      settings.groups?.[materialGroupId(id)] === false || settings.packages?.[pkg] === false) keep(id);
  }
  return used;
}

export function addMaterialLibraryToData(data, raw = {}, container = {}) {
  const user = normalizeMaterialLibrary(raw);
  // LJ-VENUE-CLASS-20261101 & LJ-BUILTIN-TN-SDQ20261126.7: align dispatched IN & 110 builtin TN nodes; coalesce shared TN receipts onto builtin switches.
  const mergedBuiltinKeywords = new Map();
  if (!data.isolatedBoardRuntime) {
    const legacyRedirects = { ...LEGACY_CATEGORY_REDIRECTS, ...LEGACY_TN_CATEGORY_REDIRECTS };
    const knownIds = new Set([...BUILTIN_MATERIAL_CATEGORIES.filter(category => category.layer !== 'IN'), ...VENUE_MATERIAL_CATEGORIES].map(c => c.id));
    for (const id of Object.keys(user.categories)) knownIds.add(id);
    const remap = id => (id && !knownIds.has(id) && legacyRedirects[id]) ? legacyRedirects[id] : id;
    for (const cat of Object.values(user.categories)) { if (cat.parentId) cat.parentId = remap(cat.parentId); }
    for (const [fid, frag] of Object.entries({ ...user.fragments })) {
      const nextCat = remap(frag.categoryId);
      if (nextCat !== frag.categoryId) {
        frag.categoryId = nextCat;
        if (fid.startsWith('@own/')) {
          const regionPart = fid.split('/').slice(2).join('/');
          const nextFid = '@own/' + encodeURIComponent(nextCat) + '/' + regionPart;
          delete user.fragments[fid];
          frag.id = nextFid;
          user.fragments[nextFid] = frag;
        }
      }
    }
    for (const bind of Object.values(user.bindings)) { bind.categoryId = remap(bind.categoryId); }

    const builtinTnByParentAndName = new Map(
      BUILTIN_MATERIAL_CATEGORIES.filter(c => c.layer === 'TN').map(c => [`${c.parentId || ''}||${c.name}`, c.id])
    );
    builtinTnByParentAndName.set('tn.light||月光', 'tn.light.moonlight');
    builtinTnByParentAndName.set('tn.weather||旬期气候与空气', 'tn.weather.climate-baseline');
    const tnCoalesce = new Map();
    const resolveTnSharedCategory = (catId, seen = new Set()) => {
      if (!catId || seen.has(catId)) return catId;
      if (tnCoalesce.has(catId)) return tnCoalesce.get(catId);
      const row = user.categories[catId];
      if (!row || row.layer !== 'TN' || !isSharedMaterialId(catId)) return catId;
      seen.add(catId);
      const effParent = row.parentId ? resolveTnSharedCategory(row.parentId, seen) : '';
      const matched = builtinTnByParentAndName.get(`${effParent || ''}||${String(row.name || '').trim()}`);
      if (matched) tnCoalesce.set(catId, matched);
      return matched || catId;
    };
    for (const catId of Object.keys(user.categories)) resolveTnSharedCategory(catId);
    if (tnCoalesce.size) {
      for (const [oldId, targetId] of tnCoalesce) {
        const oldRow = user.categories[oldId];
        if (oldRow?.activationKeywords?.length) {
          mergedBuiltinKeywords.set(targetId, [...new Set([...(mergedBuiltinKeywords.get(targetId) || []), ...oldRow.activationKeywords])]);
        }
        delete user.categories[oldId];
      }
      for (const cat of Object.values(user.categories)) {
        if (cat.parentId && tnCoalesce.has(cat.parentId)) cat.parentId = tnCoalesce.get(cat.parentId);
      }
      for (const frag of Object.values(user.fragments)) {
        if (tnCoalesce.has(frag.categoryId)) frag.categoryId = tnCoalesce.get(frag.categoryId);
      }
      for (const bind of Object.values(user.bindings)) {
        if (tnCoalesce.has(bind.categoryId)) bind.categoryId = tnCoalesce.get(bind.categoryId);
      }
    }
  }
  let library;
  if (data.isolatedBoardRuntime) {
    library = { ...user, isolatedBoard: true };
  } else {
    const retainedEvents = data.usesOfficialJapanEvents ? officialEventCategories(user, data, container) : null;
    const builtinCategories = [...BUILTIN_MATERIAL_CATEGORIES.filter(category => category.layer !== 'IN' &&
      (category.layer !== 'EV' || !retainedEvents || retainedEvents.has(category.id))), ...VENUE_MATERIAL_CATEGORIES];
    const seededCategories = Object.fromEntries(builtinCategories.map(c => {
      const copyCat = clone(c);
      if (mergedBuiltinKeywords.has(c.id)) copyCat.activationKeywords = mergedBuiltinKeywords.get(c.id);
      return [c.id, copyCat];
    }));
    const mergedFragments = {};
    if (!data.disableBuiltinMaterials) {
      const supersededLeafRegions = new Set(
        Object.values(user.fragments)
          .filter(f => isSharedMaterialId(f.id))
          .map(f => `${f.categoryId}||${f.regionId}`)
      );
      for (const bf of BUILTIN_METRO_TN_FRAGMENTS) {
        if (supersededLeafRegions.has(`${bf.categoryId}||${bf.regionId}`)) continue;
        mergedFragments[bf.id] = clone(bf);
      }
    }
    for (const [fid, u] of Object.entries(user.fragments)) {
      if (mergedFragments[fid]) {
        const base = mergedFragments[fid];
        const next = {
          ...base,
          title: u.title || base.title,
          regionId: u.regionId || base.regionId,
          conditions: u.conditions || {},
        };
        if (u.calendar) next.calendar = clone(u.calendar);
        else if (u.clearCalendar || !u.calendar) delete next.calendar;
        if (u.clearPending) delete next.pendingCondition;
        mergedFragments[fid] = next;
      } else {
        mergedFragments[fid] = u;
      }
    }
    library = { ...user,
      categories: { ...seededCategories, ...user.categories },
      regions: { ...Object.fromEntries(MATERIAL_REGIONS.map(r => [r.id, clone(r)])), ...user.regions },
      fragments: mergedFragments,
    };
  }
  for (const category of Object.values(library.categories)) {
    if (category.canOwnBody === false) continue;
    for (const regionId of category.layer === 'TN' ? materialRegionRows(library).map(region => region.id) : ['']) {
      const id = materialOwnFragmentId(category.id, regionId);
      const saved = library.fragments[id] || {};
      library.fragments[id] = { regionId: defaultMaterialRegion(library), conditions: materialConditionsFor(library, category.id), ...saved,
        id, title: category.name, categoryId: category.id, ownBody: true, familyId: '@own',
        ...(category.layer === 'TN' ? { regionId } : {}) };
    }
  }
  data.materialLibrary = library;
  for (const category of Object.values(library.categories)) {
    if (!category.name?.trim() || !['TN', 'EX', 'IN', 'EV'].includes(category.layer)) throw new Error('分类缺少名称或所属资料');
    if (categoryPath(library, category.id).some(c => c.layer !== category.layer)) throw new Error('下级分类必须与上级属于同一词条通道');
    if (category.activationKeywords !== undefined) {
      if (!Array.isArray(category.activationKeywords) || category.activationKeywords.some(word => typeof word !== 'string')) throw new Error('独立有效词应为文字列表');
      category.activationKeywords = [...new Set(category.activationKeywords.map(word => word.trim()).filter(Boolean))];
    }
  }
  for (const region of Object.values(library.regions)) { if (!region.name?.trim()) throw new Error('适用地域缺少名称'); regionPath(library, region.id); }
  const addGroup = (id, label, layer) => {
    if (!data.controlGroups.some(g => g.controlGroupId === id)) data.controlGroups.push({ controlGroupId: id, label, layer, kind: 'material', mode: 'material', memberPackageIds: [] });
    data.defaultSettings.groups[id] ??= true;
  };
  for (const [layer, label] of Object.entries(MATERIAL_LAYER_LABELS)) addGroup(materialLayerGroupId(layer), label, layer);
  for (const region of materialRegionRows(library)) addGroup(materialRegionGroupId(region.id), region.name, 'TN');
  for (const category of Object.values(library.categories)) {
    for (const regionId of category.layer === 'TN' ? materialRegionRows(library).map(region => region.id) : ['']) addGroup(materialGroupId(category.id, regionId), category.name, category.layer);
  }
  for (const item of data.packages) if (!library.isolatedBoard && item.layer === 'TN' && !item.materialFragmentId) item.legacyMaterialRegionId = 'metro';
  let order = Math.max(...data.packages.map(p => p.order || 0), 0) + 1;
  for (const fragment of Object.values(library.fragments)) {
    const category = library.categories[fragment.categoryId];
    if (!category || (fragment.regionId !== MATERIAL_ANY_REGION_ID && !library.regions[fragment.regionId]) || !fragment.title?.trim()) throw new Error('片段缺少名称、分类或适用地域');
    validateConditions(fragment.conditions);
    const id = materialPackageId(fragment.id), slotKey = 'P/' + id;
    const builtinText = typeof fragment.body === 'string' ? fragment.body : '';
    const hasBuiltinText = Boolean(builtinText.trim());
    const bodyRef = fragment.sharedBodyRef;
    const bodyHash = bodyRef?.hash || (hasBuiltinText && fragment.bodySha256 ? fragment.bodySha256 : emptyHash);
    const resolvedBody = bodyRef ? (data.sharedMaterialBodies?.[bodyHash] || '') : builtinText;
    const controls = categoryPath(library, category.id).map(c => materialGroupId(c.id, category.layer === 'TN' ? fragment.regionId : ''));
    if (category.layer === 'TN') controls.unshift(...materialRegionPath(library, fragment.regionId).filter(r => library.isolatedBoard || r.id !== 'jp' || fragment.regionId === 'jp').map(r => materialRegionGroupId(r.id)));
    const item = { id, order: order++, layer: category.layer, uiGroupId: controls.at(-1), displayName: fragment.title, parentGroup: category.name,
      matchMode: 'link_only', activation: null, directTriggers: [], conditionalTriggers: [], links: [], triggerLinks: [], controlGroupIds: controls,
      body: resolvedBody, ...(hasBuiltinText && !bodyRef ? { hasBody: true } : {}), bodySha256: bodyHash, ...(bodyRef ? {sharedBodyRef:bodyRef} : {}),
      allowEmptyBody: true, materialFragmentId: fragment.id, categoryId: category.id, regionId: fragment.regionId,
      placeId: null, sourceObjectId: null, bodyRecordId: 'body:' + id, defaultEnabled: true };
    data.packages.push(item); data.defaultSettings.packages[id] = true;
    data.editableTextSlots.slots[slotKey] = { slotKey, packageId: id, calendarSegmentId: null, bodySha256: bodyHash };
    data.editableTextSlots.staticCount += 1; data.editableTextSlots.slotCount += 1;
    data.bodyRecords.push({ bodyRecordId: item.bodyRecordId, packageId: id, ownerPlaceId: null, builtinStatus: (bodyRef?.hasText || hasBuiltinText) ? 'builtin' : 'empty', editableSlotKey: slotKey, fallbackRecordIds: [], bodySha256: bodyHash });
    for (const control of controls) data.controlGroups.find(g => g.controlGroupId === control)?.memberPackageIds.push(id);
  }
  for (const item of data.packages) {
    if (!Object.hasOwn(MATERIAL_LAYER_LABELS, item.layer) || item.materialAnchor || isPlaceBodyPackage(item)) continue;
    const root = materialLayerGroupId(item.layer);
    const previous = item.controlGroupIds?.length ? item.controlGroupIds : item.uiGroupId ? [item.uiGroupId] : [];
    item.controlGroupIds = [...new Set([root, ...previous])];
    data.controlGroups.find(group => group.controlGroupId === root).memberPackageIds.push(item.id);
  }
  for (const place of Object.values(library.places)) {
    if (!place.name?.trim()) throw new Error('已挂地点缺少名称');
    if (place.climateRegionId && !library.regions[place.climateRegionId]) throw new Error('已挂地点的适用地域不存在');
    const placeId = isPlaceNumber(place.id) ? place.id : place.legacyPlaceId || place.id;
    if (data.packages.some(p => p.placeId === placeId && !p.materialFragmentId)) continue;
    const id = 'LJ_MATERIAL_ANCHOR_' + encodeURIComponent(place.id);
    const surfaceMode = usesSurfaceNames(place) || Boolean(data.isolatedBoardRuntime);
    const normPlace = surfaceMode ? normalizeSurfacePlaceEntity(place) : place;
    const chain = chainPlaceIdentity(normPlace, data), name = surfaceMode ? normPlace.name : (chain?.name || place.name);
    const fullNames = surfaceMode ? completePlaceNames(normPlace) : chainPlaceTriggers(chain, [place.name, ...(place.fullNames || []), ...(place.aliases || [])]);
    const directNames = surfaceMode ? surfaceActivationNames(normPlace) : fullNames;
    data.packages.push({ id, order: order++, layer: 'EX', uiGroupId: null, displayName: name, matchMode: 'direct', activation: null,
      directTriggers: directNames, fullTriggers: fullNames, ...(surfaceMode ? { nameSurfaceVersion: 1, inputDirectForms: directNames } : {}), aliasTriggers: [], conditionalTriggers: [], blockedTerms: [], links: [], triggerLinks: [], controlGroupIds: [],
      body: '', allowEmptyBody: true, materialAnchor: true, materialEntityId: place.id, placeId, placeKind: 'content_object',
      conflictGroup: place.type === '行政区' ? 'EX_MATERIAL_ADMIN' : 'EX_NAMED_VENUE', sourceObjectId: 'material:' + place.id, defaultEnabled: true });
    data.defaultSettings.packages[id] = true;
    if (!data.places.some(p => p.placeId === placeId)) data.places.push({ ...place, name, placeId, label: name, kind: 'content_object', bodyRecordIds: [], controlGroupIds: [], adminPath: place.adminPath || [], materialAnchor: true });
  }
  for (const [key, binding] of Object.entries(library.bindings)) {
    if (!library.categories[binding.categoryId] && isSharedMaterialId(binding.categoryId)) { delete library.bindings[key]; continue; }
    if ((!library.places[binding.entityId] && !binding.shared) || !library.categories[binding.categoryId]) throw new Error('词条挂接缺少地点或分类');
  }
  return data;
}

function conditionsMatch(c = {}, state = {}) {
  if (c.months?.length && (!state.date || !c.months.includes(state.date.month))) return false;
  if (c.weekdays?.length && !weekdayMatches(c.weekdays, state)) return false;
  if (c.monthParts?.length) {
    const date = state.date, part = date?.day ? (date.day <= 10 ? 0 : date.day <= 20 ? 1 : 2) : date?.monthPart;
    if (!Number.isInteger(part) || !c.monthParts.includes(part)) return false;
  }
  const inRange = (value, start, end) => start <= end ? value >= start && value <= end : value >= start || value <= end;
  if (c.startDate) {
    if (!state.date?.month) return false;
    const s = monthDay(c.startDate), e = monthDay(c.endDate);
    if (s === null || e === null) return false;
    if (state.date.day) {
      if (!inRange(state.date.month * 100 + state.date.day, s, e)) return false;
    } else if (Number.isInteger(state.date.monthPart) && state.date.monthPart >= 0 && state.date.monthPart <= 2) {
      const m = state.date.month, d1 = [1, 11, 21][state.date.monthPart];
      const d2 = [10, 20, new Date(Date.UTC(state.date.year || 2000, m, 0)).getUTCDate()][state.date.monthPart];
      let hit = false;
      for (let d = d1; d <= d2; d++) { if (inRange(m * 100 + d, s, e)) { hit = true; break; } }
      if (!hit) return false;
    } else {
      const m = state.date.month, lastD = new Date(Date.UTC(state.date.year || 2000, m, 0)).getUTCDate();
      for (let d = 1; d <= lastD; d++) { if (!inRange(m * 100 + d, s, e)) return false; }
    }
  }
  if (c.startTime) {
    const time = state.clockEndpoint;
    const minutes = time && (time.minutes ?? time.hour * 60 + time.minute);
    if (minutes === null || minutes === undefined || !inRange(minutes, clock(c.startTime), clock(c.endTime))) return false;
  }
  if (c.weatherTypes?.length && !c.weatherTypes.includes(state.weather?.type)) return false;
  return true;
}

const selectionIndexes = new WeakMap();
function selectionIndex(data, library) {
  if (selectionIndexes.has(data)) return selectionIndexes.get(data);
  const byCategory = new Map(), regional = [], dated = [];
  const tnChoices = tnLeafChoices(library);
  const tnIds = new Set(tnChoices.map(choice => choice.id));
  for (const f of Object.values(library.fragments)) {
    if (!byCategory.has(f.categoryId)) byCategory.set(f.categoryId, []);
    byCategory.get(f.categoryId).push(f);
    if (tnIds.has(f.categoryId)) regional.push(f);
    if (f.dateTrigger || f.eventPreview?.placeNames?.length) dated.push(f);
  }
  const packages = new Map(data.packages.filter(item => item.materialFragmentId).map(item => [item.materialFragmentId, item]));
  const result = {byCategory, regional, dated, packages, tnChoices};
  selectionIndexes.set(data, result);
  return result;
}

export function selectMaterialFragments({ data, settings, eventVenueIds, eventStoryState, recognizedPackages = [], placeContexts = [], keywordMatches = [], storyState = {}, resolveBody, blockReason, bodyPlan, activeExclusivePlaceIds }) {
  const library = data.materialLibrary;
  // LJ-MATERIAL-STATUS-20261103: permission and applicability are recorded independently of selection.
  const diagnostics = { contexts: [], keywordMatches, evaluated: [], selected: [], skipped: [], legacyClimateSkipped: [] };
  if (!library || !settings.masterEnabled) return { packages: [], diagnostics, legacyAllowed: () => true };
  const contextMap = new Map();
  const contexts = [...placeContexts, ...recognizedPackages.filter(p => ['EX', 'IN'].includes(p.layer) && p.placeId).map(p => ({ package: p }))];
  for (const source of contexts) {
    const p = source.package || {};
    const explicit = library.places[p.materialEntityId || p.placeId] || (p.placeId && !isPlaceNumber(p.placeId) && Object.values(library.places).find(e => e.legacyPlaceId === p.placeId));
    const basePlace = data.places.find(e => e.placeId === p.placeId);
    const canonical = canonicalPlaceContext(source.entity?.id || p.placeId, data);
    const entity = canonical || source.entity || explicit || basePlace;
    if (!entity) continue;
    const entityId = canonical?.id || source.entity?.id || explicit?.id || p.placeId;
    const sourceIds = canonical ? placeIdentityIds(canonical, data) : [entityId];
    const personal = canonical ? personalPlaceRecord(canonical, data, 'climateRegionId') : null;
    const climateRegionId = personal ? personal.climateRegionId : Object.hasOwn(entity, 'climateRegionId') ? entity.climateRegionId : inferClimateRegion(entity, library, data);
    const hasActiveExclusive = Boolean(activeExclusivePlaceIds && (activeExclusivePlaceIds.has(entityId) || sourceIds.some(sid => activeExclusivePlaceIds.has(sid))));
    const hasAuthoredBody = Boolean(hasActiveExclusive || source.hasAuthoredBody || (p.id && resolveBody && (!blockReason || !blockReason(p)) && resolveBody(p)?.body?.trim()) || data.packages?.some(pkg => pkg?.placeId === entityId && !pkg.materialFragmentId && !pkg.materialAnchor && (!blockReason || !blockReason(pkg)) && resolveBody?.(pkg)?.body?.trim()));
    const materialTypeId = entity.materialTypeId || entity.classificationId || null;
    const typePathIds = Array.isArray(entity.typePathIds) ? entity.typePathIds : [];
    if (!contextMap.has(entityId)) contextMap.set(entityId, { entityId, name: entity.name || entity.label || p.displayName, climateRegionId, sourceIds, canonical: Boolean(canonical), attachedOnly: Boolean(source.attachedOnly), climateOnly: Boolean(source.climateOnly), hasAuthoredBody, materialTypeId, typePathIds });
    else {
      if (!source.attachedOnly) contextMap.get(entityId).attachedOnly = false;
      if (!source.climateOnly) contextMap.get(entityId).climateOnly = false;
      if (hasAuthoredBody) contextMap.get(entityId).hasAuthoredBody = true;
    }
  }
  diagnostics.contexts = [...contextMap.values()];
  const hasStorySignal = Boolean(storyState?.date || storyState?.weekday || storyState?.clockEndpoint || storyState?.weather);
  const keywordsByCategory = new Map(keywordMatches.map(match => [match.categoryId, match]));
  const directContexts = diagnostics.contexts.filter(context => !context.attachedOnly && !context.climateOnly);
  const fallbackRegionContexts = diagnostics.contexts.filter(context => !context.attachedOnly);
  const keywordContexts = keywordMatches.length ? (fallbackRegionContexts.length ? fallbackRegionContexts : [{ entityId: null, climateRegionId: null }]).map(context => ({ ...context, keywordOnly: true })) : [];
  const index = selectionIndex(data, library), packagesByFragment = index.packages, ownBodies = new Map();
    const dateContexts = (storyState?.date || storyState?.weekday) && index.dated.length
    ? (fallbackRegionContexts.length ? fallbackRegionContexts : [{entityId:null,climateRegionId:null}]).map(c => ({...c,dateOnly:true})) : [];
  const allowedTn = regionalTnIds(index.tnChoices, settings.tnAutoRegional);
  const regionalFragments = index.regional.filter(fragment => allowedTn.has(fragment.categoryId));
  const picked = new Map();
  for (const context of [...diagnostics.contexts, ...keywordContexts, ...dateContexts]) {
    if (context.climateOnly && !context.keywordOnly && !context.dateOnly && !hasStorySignal) continue;
    const regionIds = context.climateRegionId && library.regions[context.climateRegionId] ? regionPath(library, context.climateRegionId).map(r => r.id) : [];
    const explicitBindings = context.keywordOnly || context.dateOnly || context.climateOnly ? [] : Object.values(library.bindings).filter(b => context.sourceIds.includes(b.entityId));
    let bindings = explicitBindings;
    if (!context.keywordOnly && !context.dateOnly && !context.climateOnly && !explicitBindings.length && !context.hasAuthoredBody && context.materialTypeId) {
      const probeIds = [context.materialTypeId, ...[...(context.typePathIds || [])].reverse()].filter(Boolean);
      const matchedCatId = probeIds.find(cid => library.categories[cid] && (index.byCategory.get(cid) || []).length > 0)
        || (library.categories[context.materialTypeId] ? context.materialTypeId : null);
      if (matchedCatId) {
        bindings = [{ id: `auto:${context.entityId}:${matchedCatId}`, entityId: context.entityId, categoryId: matchedCatId, enabled: true, autoVenueFallback: true }];
      }
    }
    const candidates = [];
    const ids = context.keywordOnly ? [...keywordsByCategory.keys()] : bindings.map(b => b.categoryId);
    const fragments = context.dateOnly ? index.dated : new Set([
      ...ids.flatMap(id => index.byCategory.get(id) || []),
      ...(!context.keywordOnly && !context.attachedOnly ? regionalFragments : []),
    ]);
    for (const fragment of fragments) {
      const category = library.categories[fragment.categoryId];
      const links = bindings.filter(b => b.categoryId === fragment.categoryId);
      const attached = links.length > 0;
      const keywordMatch = context.keywordOnly ? keywordsByCategory.get(category.id) : null;
      const keyword = Boolean(keywordMatch);
      const regionUnspecified = keyword && !regionIds.length && fragment.regionId !== MATERIAL_ANY_REGION_ID;
      const regionMatchNote = regionUnspecified ? '未指定地域·按活动词匹配' : null;
      const localEvent = context.dateOnly && eventVenueIds?.has(fragment.id);
      const regionMatches = localEvent || fragment.regionId === MATERIAL_ANY_REGION_ID || regionIds.includes(fragment.regionId) || regionUnspecified;
      const calendar = Boolean(context.dateOnly && (fragment.dateTrigger || localEvent));
      const regional = !context.dateOnly && !context.keywordOnly && !attached && !context.attachedOnly && category.layer === 'TN' && allowedTn.has(category.id);
      if (!attached && !regional && !keyword && !calendar) continue;
      if (context.dateOnly && fragment.eventPreview?.requiresYear && !storyState?.date?.year) continue;
      const item = packagesByFragment.get(fragment.id);
      if (fragment.ownBody && !ownBodies.has(fragment.id)) ownBodies.set(fragment.id, resolveBody(item));
      const emptyOwn = fragment.ownBody && !ownBodies.get(fragment.id)?.body?.trim();
      if (emptyOwn && ((!attached && !keyword) || !regionMatches)) continue;
      const state = fragment.officialJapanEvent ? eventStoryState || storyState : storyState;
      const plan = fragment.eventPreview?.planning;
      const planning = plan && eventVenueIds?.has(fragment.id) && eventPlanningWindow(plan, fragment, state || {});
      const phase = planning ? {stage:'planning',label:'会期参考'} : fragment.calendar ? materialCalendarPhase(fragment.calendar, state, data.calendarSegments, fragment.title, Boolean(fragment.eventPreview)) : null;
      const blocker = blockReason(item) || ((attached && (context.canonical ? links.some(b => b.enabled === false) : !links.some(b => b.enabled !== false))) ? 'binding_off' : null);
      if (localEvent && !fragment.dateTrigger && phase?.stage === 'after') continue;
      const advanceNotice = phase?.daysUntil > 0 || planning;
      const reason = fragment.pendingCondition ? 'pending_condition' : !regionMatches ? 'region_mismatch' :
        (localEvent && plan && !planning || fragment.calendar && !phase || !advanceNotice && !conditionsMatch(
          fragment.conditions,
          category.layer === 'EV' && keyword && !state?.weather?.type && fragment.conditions?.weatherTypes?.includes('clear')
            ? { ...(state || {}), weather: { type: 'clear' } }
            : (state || {})
        )) ? 'time_or_weather_mismatch' : null;
      const evidence = { id: fragment.id, packageId: item.id, entityId: context.entityId, regionId: fragment.regionId,
        attached, regional, keyword, calendar, ...(keyword ? { trigger: keywordMatch.trigger, source: keywordMatch.source } : {}),
        ...(regionMatchNote ? { regionMatchNote } : {}), universal: isUniversalMaterial(fragment),
        allowed: !blocker, blocker, conditionsMatched: !reason, reason: reason || blocker };
      diagnostics.evaluated.push(evidence);
      if (emptyOwn) {
        evidence.reason ||= 'empty_body';
        continue;
      }
      if (reason) { diagnostics.skipped.push({ id: fragment.id, entityId: context.entityId, reason }); continue; }
      candidates.push({ fragment, item, links, evidence, phase, specificity: regionIds.indexOf(fragment.regionId) });
    }
    const families = new Map();
    for (const item of candidates) {
      const key = JSON.stringify(item.fragment.ownBody ? ['own', item.fragment.categoryId]
        : item.fragment.familyId ? ['family', item.fragment.categoryId, item.fragment.familyId] : ['fragment', item.fragment.id]);
      if (!families.has(key) || families.get(key).specificity < item.specificity) families.set(key, item);
    }
    const winners = new Set(families.values());
    for (const candidate of candidates) {
      if (!winners.has(candidate)) candidate.evidence.reason = 'alternate_version';
    }
    for (const { fragment, item, links, evidence, phase } of winners) {
      const reason = evidence.blocker;
      if (reason) { diagnostics.skipped.push({ id: fragment.id, entityId: context.entityId, reason }); continue; }
      const effective = ownBodies.get(fragment.id) || resolveBody(item);
      if (bodyPlan && item.sharedBodyRef?.hasText && !effective.custom) { bodyPlan.add(item.id); continue; }
      if (!effective.body?.trim()) { evidence.reason = 'empty_body'; diagnostics.skipped.push({ id: fragment.id, entityId: context.entityId, reason: evidence.reason }); continue; }
      let body = effective.body;
      if (phase?.stage === 'planning') {
        body = '【会期参考 · ' + fragment.title + '】' + fragment.eventPreview.planning.note + '\n' + body;
      } else if (phase?.daysUntil > 0) {
        const when = fragment.eventPreview.timingNote || ('距' + phase.startLabel + '开始还有' + phase.daysUntil + '天。');
        body = '【活动预告 · ' + fragment.title + '】' + when + '以下是届时的活动资料，可供写作参考。\n' + body;
      } else if (!effective.custom && phase && (phase.stage==='before' || phase.stage==='after')) {
        const selected = phase.paragraphs ?? phaseParagraphs(body)[phase.stage];
        const paragraphs = body.split(/\r?\n\s*\r?\n/).map(p=>p.trim()).filter(Boolean);
        body = selected.map(n=>paragraphs[n]).filter(Boolean).join('\n\n');
        if (!body) {
          evidence.reason='no_phase_text';
          diagnostics.skipped.push({id:fragment.id,entityId:context.entityId,reason:evidence.reason});
          continue;
        }
      }
      if (phase?.stage !== 'before' && fragment.eventPreview?.timingNote) {
        body = '【时令参考 · ' + fragment.title + '】' + fragment.eventPreview.timingNote + '\n' + body;
      }
      if (fragment.officialJapanEvent && phase?.stage !== 'planning' && !phase?.daysUntil && !fragment.eventPreview?.timingNote) {
        const heading = '【' + (phase?.stage === 'after' ? '节后参考 · ' : '') + fragment.title + '】';
        if (!body.startsWith(heading)) body = heading + '\n' + body;
      }
      if (!picked.has(item.id)) picked.set(item.id, { ...item, body, materialFragmentId: fragment.id,
        ...(effective.custom ? { textOverride: { custom: true, slotKey: effective.slotKey, calendarSegmentId: effective.calendarSegmentId, baseChanged: effective.baseChanged } } : {}) });
      diagnostics.selected.push({ id: fragment.id, packageId: item.id, entityId: context.entityId, regionId: fragment.regionId,
        attached: evidence.attached, regional: evidence.regional, keyword: evidence.keyword, calendar:evidence.calendar, ...(evidence.regionMatchNote ? { regionMatchNote: evidence.regionMatchNote } : {}), ...(phase?.label ? {phase:phase.label} : {}), bindingIds: links.filter(b => b.enabled !== false).map(b => b.id) });
    }
  }
  function legacyAllowed(item) {
    if (library.isolatedBoard || item.layer !== 'TN' || item.materialFragmentId) return true;
    const appropriate = !diagnostics.contexts.length || diagnostics.contexts.some(c => c.climateRegionId && library.regions[c.climateRegionId] && regionPath(library, c.climateRegionId).some(r => r.id === 'metro'));
    const open = regionPath(library, 'metro').filter(r => r.id !== 'jp').every(r => settings.groups[materialRegionGroupId(r.id)] !== false);
    if (!appropriate || !open) diagnostics.legacyClimateSkipped.push({ id: item.id, reason: appropriate ? 'region_branch_off' : 'outside_legacy_metro_scope' });
    return appropriate && open;
  }
  return { packages: [...picked.values()], diagnostics, legacyAllowed };
}
