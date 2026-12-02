import { normalizeMaterialLibrary, materialPackageId, materialCategoryNodeId, materialOwnFragmentId, categoryPath, regionPath, inferClimateRegion, defaultMaterialRegion, materialConditionsFor, MATERIAL_ANY_REGION_ID, materialRegionRows, materialRegionPath, isUniversalMaterial } from '../src/material-library.js';
import { BUILTIN_MATERIAL_CATEGORIES, MATERIAL_LAYER_LABELS, MATERIAL_REGIONS } from '../src/material-catalog.js';
import { VENUE_MATERIAL_CATEGORIES } from '../src/venue-material-catalog.js';
import { isSharedMaterialId } from '../src/material-identifiers.js';
import { resolveBufferedClockRange } from '../src/material-leaf-import.js';
import { formatWeekdaysLabel, normalizeWeekdays } from '../src/material-conditions.js';
import { placeIntroduction } from '../src/place-metadata.js';
import { canonicalPlaceContext, placeIdentityIds, placeStorageId, personalPlaceRecord, placeBindingGroups } from '../src/place-identities.js';
import { interfaceMode } from './interface-mode.js';

const weatherOptions = [
  ['clear', '晴朗'], ['cloudy', '阴天／多云'], ['rain', '下雨'], ['light_rain', '小雨'], ['steady_rain', '持续降雨'], ['heavy_rain', '大雨／雷雨'],
  ['snow', '降雪'], ['light_snow', '小雪'], ['heavy_snow', '大雪'], ['snow_cover', '积雪'],
  ['typhoon_approach', '台风前夕'], ['typhoon', '台风天气'], ['post_typhoon', '台风过后'], ['strong_wind', '强风'], ['not_raining', '已经停雨'],
].map(([value, label]) => ({ value, label }));

const cancel = { id: 'cancel', label: '取消' }, saveChoice = { id: 'save', label: '保存', primary: true };
const compactName = (library, id) => categoryPath(library, id).map(row => row.name).join(' › ');
const geographicRegionOptions = library => Object.values(library.regions).map(region => ({ value: region.id, label: regionPath(library, region.id).filter(row => library.isolatedBoard || row.id !== 'jp' || row.id === region.id).map(row => row.name).join(' › ') }));
const materialRegionOptions = library => materialRegionRows(library).map(region => ({ value: region.id, label: materialRegionPath(library, region.id).filter(row => library.isolatedBoard || row.id !== 'jp' || row.id === region.id).map(row => row.name).join(' › ') }));
const monthPartOptions = ['上旬（1—10日）', '中旬（11—20日）', '下旬（21日至月底）'].map((label, value) => ({ value: String(value), label }));

const builtinCategoryIds = new Set([...BUILTIN_MATERIAL_CATEGORIES.map(r => r.id), ...VENUE_MATERIAL_CATEGORIES.map(r => r.id)]);
const builtinRegionIds = new Set([MATERIAL_ANY_REGION_ID, ...MATERIAL_REGIONS.map(r => r.id)]);

// LJ-TIME-PRESET-20261103: shortcuts fill the existing minute endpoints; the helper itself is never stored.
export const MATERIAL_TIME_PRESETS = Array.from({ length: 8 }, (_, index) => {
  const hour = index * 3, pad = value => String(value).padStart(2, '0');
  const startTime = pad(hour) + ':00', endTime = pad(hour + 2) + ':59';
  return { id: pad(hour) + '_' + pad(hour + 3), label: startTime + '—' + endTime, startTime, endTime };
});
const timePresetOptions = [{ value: 'none', label: '不限时刻（清空起止）' }, ...MATERIAL_TIME_PRESETS.map(row => ({ value: row.id, label: row.label })), { value: 'custom', label: '自定时刻' }];

export function materialTimePreset(startTime = '', endTime = '') {
  if (!startTime && !endTime) return 'none';
  return MATERIAL_TIME_PRESETS.find(row => row.startTime === startTime && row.endTime === endTime)?.id || 'custom';
}

export function materialTimePresetChange(fieldId, values) {
  if (fieldId === 'timePreset') {
    if (values.timePreset === 'none') return { startTime: '', endTime: '' };
    const preset = MATERIAL_TIME_PRESETS.find(row => row.id === values.timePreset);
    return preset ? { startTime: preset.startTime, endTime: preset.endTime } : {};
  }
  return ['startTime', 'endTime'].includes(fieldId) ? { timePreset: materialTimePreset(values.startTime, values.endTime) } : {};
}

export function fragmentConditionText(library, fragment, { compact = false } = {}) {
  if (!fragment) return '';
  const calendar = fragment.calendar;
  const periodNames = { predawn: '凌晨', dawn: '清晨', morning: '上午', midday: '正午', afternoon: '午后', evening: '傍晚', night: '夜间', late_night: '深夜', daylight: '白天' };
  const describeDate = point => {
    if (!point) return '';
    if (point.weekday !== undefined) return point.month + '月' + (point.ordinal === -1 ? '最后一个' : '第' + point.ordinal + '个') + '星期' + '日一二三四五六'[point.weekday];
    return point.month + '月' + (point.day === -1 ? '月底' : point.day + '日');
  };
  const describeRanges = ranges => ranges.map(({ start, end }) => {
    const first = describeDate(start), last = describeDate(end);
    return last && last !== first ? first + ' 至 ' + last : first;
  }).join('、');
  // LJ-JAPAN-EVENT-CONDITIONS: show the site's conditions separately from when its writing reference can appear.
  const preview = fragment.officialJapanEvent && fragment.eventPreview;
  const plan = preview?.planning;
  const hasWritingReference = !fragment.pendingCondition && preview && (plan || preview.timingNote || calendar?.leadDays);
  if (isUniversalMaterial(fragment) && !hasWritingReference) return compact ? '通用' : '通用 · 不限地区、日期、时段和天气';
  const c = fragment.conditions || {}, parts = [fragment.regionId === MATERIAL_ANY_REGION_ID ? '不限地域' : library.regions[fragment.regionId]?.name || '地域待指定'];
  if (fragment.scopeNote) parts.push('特定挂载：' + fragment.scopeNote);
  if (fragment.pendingCondition) parts.push('条件待核，暂不取用');
  const ranges = calendar?.start ? [calendar, ...(calendar.additionalDates || [])] : [];
  if (calendar?.start) {
    parts.push(describeRanges(ranges));
  }
  if (calendar?.dayPart) parts.push(calendar.dayPart === 'day' ? '白天' : '夜间');
  if (calendar?.timeWindows?.length) parts.push(calendar.timeWindows.map(w => (w.from === 'night' && w.to === 'predawn') ? '夜间' : w.from === w.to ? periodNames[w.from] : periodNames[w.from] + '至' + periodNames[w.to]).join('、'));
  if (calendar?.leadDays && !hasWritingReference) parts.push('提前' + calendar.leadDays + '天');
  if (calendar?.tailDays && !hasWritingReference) parts.push('结束后' + calendar.tailDays + '天');
  if (c.months?.length) parts.push(c.months.join('、') + '月');
  if (c.monthParts?.length) parts.push(c.monthParts.map(part => ['上旬', '中旬', '下旬'][part]).join('、'));
  if (c.startDate) parts.push(c.startDate + ' 至 ' + c.endDate);
  const onsiteWeekdays = formatWeekdaysLabel(c.weekdays);
  const onsiteHours = c.startTime ? c.startTime + ' 至 ' + c.endTime : '';
  if (onsiteWeekdays) parts.push(onsiteWeekdays);
  if (onsiteHours) parts.push(onsiteHours);
  if (c.weatherTypes?.length) parts.push(c.weatherTypes.map(value => weatherOptions.find(option => option.value === value)?.label || value).join('／'));
  if (!compact && !calendar && !fragment.pendingCondition && !c.months?.length && !c.monthParts?.length && !c.weekdays?.length && !c.startDate && !c.startTime && !c.weatherTypes?.length) parts.push('不限时间和天气');
  if (!hasWritingReference) return parts.join(' · ');

  const planningWeekdays = formatWeekdaysLabel(plan?.weekdays);
  const summary = '现场 ' + (onsiteWeekdays || onsiteHours || '按会期')
    + ' · 写作参考 ' + (planningWeekdays || (plan ? '按参考时段' : calendar?.leadDays ? '可提前' + calendar.leadDays + '天' : '看会期说明'));
  if (compact) return summary;
  const placeNames = preview.placeNames || [];
  const areas = [...new Set((preview.venueScopes || []).map(rule => rule.area.join('')))];
  const referenceTimes = [];
  if (plan) {
    const months = plan.months || (!plan.dates?.length && !ranges.length ? c.months : null);
    const planDates = months?.length ? months.map(month => month + '月').join('、')
      : describeRanges(plan.dates?.length ? plan.dates : ranges) || (c.startDate && c.startDate + ' 至 ' + c.endDate);
    if (planDates) referenceTimes.push(planDates);
    if (planningWeekdays) referenceTimes.push(planningWeekdays);
    if (plan.yearCycle?.length) referenceTimes.push('限' + plan.yearCycle.map(index => '子丑寅卯辰巳午未申酉戌亥'[index] + '年').join('、'));
    if (plan.leadDays) referenceTimes.push('可在参考时段前' + plan.leadDays + '天准备');
  }
  return [
    summary,
    '现场条件 ' + parts.slice(placeNames.length && fragment.regionId === MATERIAL_ANY_REGION_ID ? 1 : 0).join(' · '),
    areas.length && '相关地区 ' + areas.join('、'),
    placeNames.length && '活动地点 ' + placeNames.join('、'),
    referenceTimes.length && '写作参考时段 ' + referenceTimes.join(' · '),
    calendar?.tailDays && !plan && '活动结束后' + calendar.tailDays + '天内还可回顾',
    plan?.note && '会期说明 ' + plan.note,
    preview.timingNote && '日期说明 ' + preview.timingNote,
  ].filter(Boolean).map(line => /[。！？]$/.test(line) ? line : line + '。').join('');
}

// LJ-MATERIAL-EDIT-BATCH5: single-modal tabbed creation, 1-12 month & weather pill matrix, user category/fragment/region rename & delete, strict User Mode guard.
export function createMaterialEditor(ui) {
  const entityKey = entity => placeStorageId(entity, ui.engine.data);
  const library = () => ui.engine.data.materialLibrary;
  const raw = () => normalizeMaterialLibrary(ui.bridge.store.read().materialLibrary || {});
  const isAuthor = () => interfaceMode(ui) !== 'simple';
  const allowed = async () => isAuthor() && (!ui.reader || await ui.reader.leave());

  function isUserCategory(id) {
    if (!id || builtinCategoryIds.has(id) || isSharedMaterialId(id)) return false;
    const saved = ui.bridge.store.read().materialLibrary?.categories || {};
    return Object.hasOwn(saved, id);
  }

  function isUserRegion(id) {
    if (!id || builtinRegionIds.has(id) || isSharedMaterialId(id)) return false;
    if (ui.engine.data.boardFolderRegions?.[id]) return false;
    const saved = ui.bridge.store.read().materialLibrary?.regions || {};
    return Object.hasOwn(saved, id);
  }

  function isUserFragment(id) {
    if (!id || String(id).startsWith('@own/') || String(id).startsWith('builtin:') || isSharedMaterialId(id) || library()?.fragments[id]?.builtin) return false;
    const saved = ui.bridge.store.read().materialLibrary?.fragments || {};
    return Object.hasOwn(saved, id);
  }

  async function persist(value) {
    await ui.bridge.session.runtime.saveMaterialLibrary(value);
    await ui.refresh();
  }

  async function editKeywords(categoryId) {
    const category = library()?.categories[categoryId];
    if (!category || !(await allowed())) return;
    let draft = (category.activationKeywords || []).join('\n');
    while (true) {
      const result = await ui.ask({
        title: category.name + ' · 独立有效词',
        message: '选填，每行一个。命中后取用本词条的本篇正文与直接适用情况，仍按条件和开关筛选。留空时保留原有挂接取用。',
        fields: [{ id: 'activationKeywords', label: '独立有效词（每行一个）', multiline: true, value: draft }],
        confirmDiscard: true,
        choices: [cancel, saveChoice],
      });
      if (result.id !== 'save') return;
      draft = result.values.activationKeywords;
      try {
        const value = raw();
        value.categories[categoryId] = { ...library().categories[categoryId], activationKeywords: [...new Set(draft.split(/\r?\n/).map(word => word.trim()).filter(Boolean))] };
        await persist(value);
        await ui.reader?.refreshActive?.();
        ui.notify('独立有效词已保存');
        return;
      } catch (error) { ui.notify(error.message, 'error'); }
    }
  }

  async function add(node, initialTab = 'category') {
    if (!node || !library() || !(await allowed())) return;
    const parent = node.categoryId ? library().categories[node.categoryId] : null;
    const tabs = [
      {
        id: 'category',
        label: '新增下级词条',
        message: (parent ? '上级：' + compactName(library(), parent.id) : '所属：' + MATERIAL_LAYER_LABELS[node.layer]) + ' · 建立后正文可保持为空。',
        saveLabel: '建立分类',
      },
    ];
    if (node.categoryId) {
      tabs.push({
        id: 'fragment',
        label: '添加适用片段',
        message: '词条：' + compactName(library(), node.categoryId) + ' · 建立后直接打开正文与适用条件。',
        saveLabel: '建立并编辑',
      });
    }
    if (node.kind === 'layer' && node.layer === 'TN') {
      tabs.push({
        id: 'region',
        label: '新增适用地域',
        message: '词条可按地域取用；板块地点沿用第一层地域，首都圈地点沿用资料包归属。',
        saveLabel: '建立地域',
      });
    }

    let activeTab = initialTab;
    let drafts = { name: '', mode: 'bound', title: '', regionId: node.regionId || defaultMaterialRegion(library()), regionName: '' };

    while (true) {
      const fields = [
        { id: 'name', tab: 'category', label: '分类名称', value: drafts.name, placeholder: '输入新词条分类名称' },
        ...(node.layer === 'TN' && !parent ? [{
          id: 'mode', tab: 'category', label: '适用方式', value: drafts.mode,
          options: [{ value: 'bound', label: '地点挂接此词条后适用' }, { value: 'regional', label: '按地域与时间自动适用' }],
        }] : []),
        ...(node.categoryId ? [
          { id: 'title', tab: 'fragment', label: '情况／片段名称', value: drafts.title, placeholder: '如：雨天午后、冬季限定、周末夜市' },
          { id: 'regionId', tab: 'fragment', label: '适用地域', value: drafts.regionId, options: materialRegionOptions(library()) },
        ] : []),
        ...(node.kind === 'layer' && node.layer === 'TN' ? [
          { id: 'regionName', tab: 'region', label: '地域名称', value: drafts.regionName, placeholder: '如：北海道道央、濑户内沿岸' },
        ] : []),
      ];

      const result = await ui.ask({
        title: '在「' + node.name + '」中新增',
        tabs,
        activeTab,
        fields,
        confirmDiscard: true,
        choices: [cancel, saveChoice],
      });
      if (!result || result.id !== 'save') return;
      activeTab = result.tab || activeTab;
      drafts = { ...drafts, ...result.values };

      if (activeTab === 'category') {
        const name = (result.values.name || '').trim();
        if (!name) { ui.notify('请填写分类名称', 'error'); continue; }
        const id = crypto.randomUUID(), value = raw();
        value.categories[id] = { id, name, parentId: parent?.id || null, layer: node.layer, ...(result.values.mode === 'regional' ? { autoRegional: true } : {}) };
        await persist(value);
        await ui.locateMaterialNode(materialCategoryNodeId(id, node.layer === 'TN' ? node.regionId || defaultMaterialRegion(library()) : ''));
        ui.notify('分类已建立，正文可随时补充');
        return;
      }
      if (activeTab === 'fragment') {
        const title = (result.values.title || '').trim();
        if (!title) { ui.notify('请填写片段名称', 'error'); continue; }
        const id = crypto.randomUUID(), value = raw();
        value.fragments[id] = { id, title, categoryId: node.categoryId, regionId: result.values.regionId, familyId: '', conditions: materialConditionsFor(library(), node.categoryId) };
        await persist(value);
        const packageId = materialPackageId(id);
        await ui.locateMaterial(ui.getEntityForPackage(packageId), packageId, true);
        ui.notify('片段已建立；可在右上「适用条件」设定月份与天气');
        return;
      }
      if (activeTab === 'region') {
        const regionName = (result.values.regionName || '').trim();
        if (!regionName) { ui.notify('请填写地域名称', 'error'); continue; }
        const id = crypto.randomUUID(), value = raw();
        value.regions[id] = { id, name: regionName, parentId: library().isolatedBoard ? null : 'jp' };
        await persist(value);
        await ui.locateMaterialNode('material-region:' + id);
        ui.notify('适用地域已建立');
        return;
      }
    }
  }

  async function renameCategory(categoryId) {
    if (!isUserCategory(categoryId) || !(await allowed())) return;
    const category = library()?.categories[categoryId];
    if (!category) return;
    const result = await ui.ask({
      title: '改名自建词条分类',
      message: '修改名称后，已挂接此词条的地点与下级片段会自动沿用新名称。',
      fields: [{ id: 'name', label: '分类名称', value: category.name }],
      confirmDiscard: true,
      choices: [cancel, saveChoice],
    });
    if (result?.id !== 'save') return;
    const name = result.values.name.trim();
    if (!name) { ui.notify('分类名称不能为空', 'error'); return; }
    const value = raw();
    value.categories[categoryId] = { ...(value.categories[categoryId] || category), name };
    await persist(value);
    await ui.reader?.refreshActive?.();
    ui.notify('分类名称已更新');
  }

  async function deleteCategory(categoryId, regionId = '') {
    if (!isUserCategory(categoryId) || !(await allowed())) return false;
    const lib = library(), category = lib?.categories[categoryId];
    if (!category) return false;
    const value = raw();
    const toRemove = new Set([categoryId]);
    let grew = true;
    while (grew) {
      grew = false;
      for (const row of Object.values(lib.categories)) {
        if (row.parentId && toRemove.has(row.parentId) && !toRemove.has(row.id)) {
          if (!isUserCategory(row.id)) {
            ui.notify('包含非自建下级词条，无法直接删除', 'error');
            return false;
          }
          toRemove.add(row.id);
          grew = true;
        }
      }
    }
    const fragIds = Object.values(value.fragments).filter(f => toRemove.has(f.categoryId)).map(f => f.id);
    const bindIds = Object.values(value.bindings).filter(b => toRemove.has(b.categoryId)).map(b => b.id);
    const summaryParts = [
      toRemove.size > 1 ? `含 ${toRemove.size - 1} 个下级分类` : '',
      fragIds.length ? `${fragIds.length} 个适用片段` : '',
      bindIds.length ? `${bindIds.length} 处地点挂接` : '',
    ].filter(Boolean);
    const confirmed = await ui.ask({
      title: `删除自建分类「${category.name}」？`,
      message: (summaryParts.length ? `将一并清理：${summaryParts.join('、')}及对应修改稿。` : '此自建分类下暂无挂接或片段。') + '删除后不可直接撤销。',
      choices: [cancel, { id: 'delete', label: '确认删除', primary: true }],
    });
    if (confirmed !== 'delete') return false;

    const parentNodeId = category.parentId
      ? materialCategoryNodeId(category.parentId, category.layer === 'TN' ? regionId || defaultMaterialRegion(lib) : '')
      : (category.layer === 'TN' && regionId ? 'material-region:' + regionId : 'layer:' + category.layer);

    for (const cid of toRemove) {
      delete value.categories[cid];
      for (const r of materialRegionRows(lib)) {
        const ownPkg = materialPackageId(materialOwnFragmentId(cid, category.layer === 'TN' ? r.id : ''));
        try { await ui.bridge.session.runtime.removeTextOverride(ownPkg, null); } catch { /* ignore */ }
      }
    }
    for (const fid of fragIds) {
      delete value.fragments[fid];
      try { await ui.bridge.session.runtime.removeTextOverride(materialPackageId(fid), null); } catch { /* ignore */ }
    }
    for (const bid of bindIds) delete value.bindings[bid];

    if (ui.reader?.isOpen?.()) await ui.reader.close();
    await persist(value);
    await ui.locateMaterialNode(parentNodeId);
    ui.notify('已删除自建分类');
    return true;
  }

  async function renameRegion(regionId) {
    if (!isUserRegion(regionId) || !(await allowed())) return;
    const region = library()?.regions[regionId];
    if (!region) return;
    const result = await ui.ask({
      title: '改名自建适用地域',
      message: '修改后使用该地域的词条与地点会同步显示新名称。',
      fields: [{ id: 'name', label: '地域名称', value: region.name }],
      confirmDiscard: true,
      choices: [cancel, saveChoice],
    });
    if (result?.id !== 'save') return;
    const name = result.values.name.trim();
    if (!name) { ui.notify('地域名称不能为空', 'error'); return; }
    const value = raw();
    value.regions[regionId] = { ...(value.regions[regionId] || region), name };
    await persist(value);
    ui.notify('适用地域已改名');
  }

  async function deleteRegion(regionId) {
    if (!isUserRegion(regionId) || !(await allowed())) return false;
    const lib = library(), region = lib?.regions[regionId];
    if (!region) return false;
    const value = raw();
    const usedFrags = Object.values(value.fragments).filter(f => f.regionId === regionId);
    if (usedFrags.length) {
      ui.notify(`仍有 ${usedFrags.length} 个适用片段使用「${region.name}」，请先调整或删除相关片段`, 'error');
      return false;
    }
    const confirmed = await ui.ask({
      title: `删除自建地域「${region.name}」？`,
      message: '已确认没有片段依赖此地域；绑定到此地域的地点将恢复自动推断地域。',
      choices: [cancel, { id: 'delete', label: '确认删除', primary: true }],
    });
    if (confirmed !== 'delete') return false;
    delete value.regions[regionId];
    for (const [pid, place] of Object.entries(value.places)) {
      if (place?.climateRegionId === regionId) value.places[pid] = { ...place, climateRegionId: null };
    }
    await persist(value);
    await ui.locateMaterialNode('layer:TN');
    ui.notify('已删除自建适用地域');
    return true;
  }

  async function renameFragment(fragmentId) {
    if (!isUserFragment(fragmentId) || !(await allowed())) return;
    const fragment = library()?.fragments[fragmentId];
    if (!fragment) return;
    const result = await ui.ask({
      title: '改名适用片段',
      message: '词条：' + compactName(library(), fragment.categoryId),
      fields: [{ id: 'title', label: '情况／片段名称', value: fragment.title }],
      confirmDiscard: true,
      choices: [cancel, saveChoice],
    });
    if (result?.id !== 'save') return;
    const title = result.values.title.trim();
    if (!title) { ui.notify('片段名称不能为空', 'error'); return; }
    const value = raw();
    value.fragments[fragmentId] = { ...(value.fragments[fragmentId] || fragment), title };
    await persist(value);
    await ui.reader?.refreshActive?.();
    ui.notify('片段名称已更新');
  }

  async function deleteFragment(fragmentId) {
    if (!isUserFragment(fragmentId) || !(await allowed())) return false;
    const lib = library(), fragment = lib?.fragments[fragmentId];
    if (!fragment) return false;
    const confirmed = await ui.ask({
      title: `删除自建片段「${fragment.title}」？`,
      message: '将移除该适用情况及其正文修改稿，所属词条分类保留不变。',
      choices: [cancel, { id: 'delete', label: '确认删除', primary: true }],
    });
    if (confirmed !== 'delete') return false;
    const category = lib.categories[fragment.categoryId];
    const parentNodeId = category
      ? materialCategoryNodeId(category.id, category.layer === 'TN' ? fragment.regionId || defaultMaterialRegion(lib) : '')
      : null;
    const value = raw();
    delete value.fragments[fragmentId];
    try { await ui.bridge.session.runtime.removeTextOverride(materialPackageId(fragmentId), null); } catch { /* ignore */ }
    if (ui.reader?.isOpen?.()) await ui.reader.close();
    await persist(value);
    if (parentNodeId) await ui.locateMaterialNode(parentNodeId);
    ui.notify('已删除自建片段');
    return true;
  }

  async function editFragment(id) {
    if (!(await allowed())) return;
    let fragment = library()?.fragments[id];
    if (!fragment) return;
    while (fragment) {
      const c = fragment.conditions || {}, cal = fragment.calendar || null;
      const cat = library().categories[fragment.categoryId];
      const own = fragment.ownBody, fixedRegion = own && cat?.layer === 'TN';
      const fixedGeography = fixedRegion && fragment.regionId !== MATERIAL_ANY_REGION_ID;
      const visibleWhen = fixedGeography ? undefined : { id: 'applicability', value: 'conditional' };
      const regionName = materialRegionPath(library(), fragment.regionId).at(-1).name;

      // Hydrate any legacy single-span `calendar` date or `dayPart`/`timeWindows` into visible `MM-DD` / `HH:MM` form inputs
      let initStartDate = c.startDate || '', initEndDate = c.endDate || '';
      if (!initStartDate && !c.months?.length && cal?.start && !cal.event && !cal.additionalDates?.length && !cal.start.ordinal && !(cal.end || cal.start).ordinal) {
        const s = cal.start, e = cal.end || cal.start;
        const sDay = s.day === -1 ? new Date(Date.UTC(2000, s.month, 0)).getUTCDate() : s.day;
        const eDay = e.day === -1 ? new Date(Date.UTC(2000, e.month, 0)).getUTCDate() : e.day;
        initStartDate = String(s.month).padStart(2, '0') + '-' + String(sDay).padStart(2, '0');
        initEndDate = String(e.month).padStart(2, '0') + '-' + String(eDay).padStart(2, '0');
      }
      let initStartTime = c.startTime || '', initEndTime = c.endTime || '';
      if (!initStartTime && (cal?.dayPart || (cal?.timeWindows?.length === 1))) {
        const periodLabel = cal.dayPart === 'day' ? '白天' : cal.dayPart === 'night' ? '夜间' : (() => {
          const rev = { predawn: '凌晨', dawn: '清晨', morning: '上午', midday: '正午', afternoon: '午后', evening: '傍晚', night: '夜间', late_night: '深夜', daylight: '白天' };
          const w = cal.timeWindows[0];
          return w.from === 'night' && w.to === 'predawn' ? '夜间' : w.from === w.to ? rev[w.from] : rev[w.from] + '至' + rev[w.to];
        })();
        const fallback = resolveBufferedClockRange(periodLabel, { months: c.months, startDate: initStartDate, endDate: initEndDate, calendar: cal, title: fragment.title, layer: cat?.layer });
        if (fallback) { initStartTime = fallback.startTime; initEndTime = fallback.endTime; }
      }

      const result = await ui.ask({
        title: '正文适用情况',
        layout: 'conditions',
        confirmDiscard: true,
        discardChoices: ['unrestricted'],
        onFieldChange: materialTimePresetChange,
        message: '词条：' + compactName(library(), fragment.categoryId) + (fixedRegion ? ' · 适用地区：' + regionName + '（此正文固定）' : '') + '。按条件取用时，各项需同时满足。',
        fields: [
          ...(!fixedGeography ? [{ id: 'applicability', label: '适用情况', value: isUniversalMaterial(fragment) ? 'universal' : 'conditional', options: [{ value: 'universal', label: '通用（不限地域时间天气）' }, { value: 'conditional', label: '按条件筛选' }] }] : []),
          ...(!own ? [{ id: 'title', label: '情况名称', value: fragment.title }] : []),
          ...(!fixedRegion ? [{ id: 'regionId', label: '适用地域', value: fragment.regionId, options: materialRegionOptions(library()), visibleWhen }] : []),
          { id: 'months', label: '适用月份（留空不限）', pillToggle: 'months', value: (c.months || []).join('、'), visibleWhen },
          { id: 'monthParts', label: '旬（不勾选则不限）', multiple: true, options: monthPartOptions, value: (c.monthParts || []).map(String), visibleWhen },
          { id: 'startDate', label: '起始月日（如 12-20；可跨年）', value: initStartDate, half: true, visibleWhen },
          { id: 'endDate', label: '结束月日（如 01-10）', value: initEndDate, half: true, visibleWhen },
          { id: 'weekdays', label: '适用星期（不选则不限）', pillToggle: 'weekdays', value: (c.weekdays || []).join(','), visibleWhen },
          { id: 'timePreset', label: '时段快捷填写（选后仍可微调）', value: materialTimePreset(initStartTime, initEndTime), options: timePresetOptions, transient: true, visibleWhen },
          { id: 'startTime', label: '起始时刻（可跨夜）', type: 'time', value: initStartTime, half: true, visibleWhen },
          { id: 'endTime', label: '结束时刻', type: 'time', value: initEndTime, half: true, visibleWhen },
          { id: 'weatherTypes', label: '适用天气（点选胶囊，不选则不限）', multiple: true, options: weatherOptions, value: c.weatherTypes || [], visibleWhen },
        ],
        choices: [cancel, ...(fixedGeography ? [{ id: 'unrestricted', label: '打开不限地域正文' }] : []), saveChoice],
      });
      if (result.id === 'unrestricted' && fixedGeography) {
        const packageId = materialPackageId(materialOwnFragmentId(fragment.categoryId, MATERIAL_ANY_REGION_ID));
        await ui.locateMaterial(ui.getEntityForPackage(packageId), packageId, false);
        return;
      }
      if (result.id !== 'save') return;
      const values = result.values, universal = !fixedGeography && values.applicability === 'universal';
      const months = !universal && values.months.trim() ? [...new Set(values.months.trim().split(/[,，、\s]+/).map(Number))] : [];
      const weekdays = !universal ? normalizeWeekdays(values.weekdays) : [];
      let nextCalendar = null;
      if (!universal && cal) {
        const stripped = { ...cal };
        delete stripped.dayPart;
        if (values.startTime || stripped.timeWindows?.length === 1) delete stripped.timeWindows;
        if (!stripped.event && (months.length || values.monthParts?.length || values.startDate.trim())) {
          delete stripped.start; delete stripped.end; delete stripped.additionalDates;
        }
        if (stripped.start || stripped.timeWindows?.length) nextCalendar = stripped;
      }
      const sharedFrag = isSharedMaterialId(id) || Boolean(fragment.builtin) || String(id).startsWith('builtin:');
      const nextFrag = {
        ...fragment,
        title: own ? fragment.title : values.title.trim(),
        regionId: fixedRegion ? fragment.regionId : universal ? MATERIAL_ANY_REGION_ID : values.regionId,
        conditions: universal ? {} : (() => {
          const baseCond = { ...c };
          delete baseCond.weekdays;
          return {
          ...baseCond,
          months,
          monthParts: (values.monthParts || []).map(Number),
          ...(weekdays.length ? { weekdays } : {}),
          startDate: values.startDate.trim(),
          endDate: values.endDate.trim(),
          startTime: values.startTime,
          endTime: values.endTime,
          weatherTypes: values.weatherTypes,
          };
        })(),
      };
      delete nextFrag.pendingCondition;
      if (nextCalendar) { nextFrag.calendar = nextCalendar; delete nextFrag.clearCalendar; }
      else { delete nextFrag.calendar; if (sharedFrag && cal) nextFrag.clearCalendar = true; }
      if (sharedFrag && fragment.pendingCondition) nextFrag.clearPending = true;
      fragment = nextFrag;
      try {
        if (!fragment.title) throw new Error('请填写片段名称');
        if (months.some(month => !Number.isInteger(month) || month < 1 || month > 12)) throw new Error('月份请填写1至12，多个用顿号分开');
        const value = raw();
        value.fragments[id] = fragment;
        await persist(value);
        await ui.reader.refreshActive();
        ui.notify(own ? '词条正文适用条件已保存' : '片段资料与适用条件已保存');
        return;
      } catch (error) { ui.notify(error.message, 'error'); }
    }
  }

  function pointRegion(entity) {
    const saved = personalPlaceRecord(entity, ui.engine.data, 'climateRegionId');
    return saved ? saved.climateRegionId : inferClimateRegion(canonicalPlaceContext(entity, ui.engine.data) || entity, library());
  }

  function pointSnapshot(entity, climateRegionId) {
    const id = entityKey(entity), saved = library().places[id] || {};
    return { ...saved, id, name: entity.name || entity.label, aliases: entity.aliases || [], fullNames: entity.fullNames || [entity.name || entity.label], legacyPlaceId: entity.legacyPlaceId || undefined, sourceIds: placeIdentityIds(entity, ui.engine.data), adminPath: entity.adminPath || [], adminNodes: entity.adminNodes || [], regionCode: entity.regionCode || null, coordinates: entity.coordinates || null, type: entity.type || '', kind: entity.kind || '', climateRegionId: climateRegionId || null };
  }

  async function editIntroduction(entity) {
    if (!isAuthor()) return;
    if (ui.placeEditor && entity && !entity.materialFragmentId) return ui.placeEditor.open(entity, { tab: 'text' });
    if (!entity || entity.materialFragmentId || !library() || !(await allowed())) return;
    const result = await ui.ask({
      title: (entity.name || entity.label) + ' · 一句话介绍',
      message: '显示在地点卡片和相关地点列表，可留空。',
      fields: [{ id: 'summary', label: '一句话介绍', multiline: true, value: placeIntroduction(entity, ui.engine.data) }],
      choices: [cancel, saveChoice],
    });
    if (result.id !== 'save') return;
    const value = raw(), id = entityKey(entity);
    value.places[id] = { ...pointSnapshot(entity, pointRegion(entity)), summary: result.values.summary.trim() };
    await persist(value);
    await ui.reader.refreshActive();
    ui.notify('一句话介绍已保存');
  }

  async function chooseCategory(actionLabel = '挂接此词条') {
    if (!isAuthor()) return null;
    let query = '', layer = '', selected = '';
    while (true) {
      const rows = Object.values(library().categories).filter(category => (!layer || category.layer === layer) && (!query || compactName(library(), category.id).toLocaleLowerCase().includes(query.toLocaleLowerCase())));
      const result = await ui.ask({
        title: '选择已查证的词条',
        message: rows.length + ' 个词条；可输入名称筛选。',
        fields: [
          { id: 'query', label: '搜索词条', value: query },
          { id: 'layer', label: '资料分类', value: layer, options: [{ value: '', label: '全部分类' }, ...Object.entries(MATERIAL_LAYER_LABELS).map(([value, label]) => ({ value, label }))] },
          { id: 'categoryId', label: '词条', value: selected, options: rows.length ? rows.map(category => ({ value: category.id, label: MATERIAL_LAYER_LABELS[category.layer] + ' › ' + compactName(library(), category.id) })) : [{ value: '', label: '没有匹配词条，请换个搜索词' }] },
        ],
        choices: [cancel, { id: 'filter', label: '筛选' }, { id: 'attach', label: actionLabel, primary: true }],
      });
      if (result.id === 'cancel') return null;
      query = result.values.query.trim(); layer = result.values.layer; selected = result.values.categoryId;
      if (result.id === 'attach' && selected) return selected;
    }
  }

  async function showPlace(entity,{stayInReader=false}={}) {
    if (!isAuthor()) return;
    if (!stayInReader && ui.placeEditor && entity && !entity.materialFragmentId) return ui.placeEditor.open(entity, { tab: 'bindings' });
    if (!entity || !library() || !(await allowed())) return;
    const id = entityKey(entity);
    let selected = '', climateRegionId = pointRegion(entity) || '';
    while (true) {
      const links = placeBindingGroups(entity, ui.engine.data);
      const result = await ui.ask({
        title: (entity.name || entity.label) + ' · 词条属性',
        message: '已挂接 ' + links.length + ' 个词条。地域用于选择适用版本，地点正文可以为空。',
        fields: [
          { id: 'climateRegionId', label: '适用地域', value: climateRegionId, options: [{ value: '', label: '待确认地域' }, ...geographicRegionOptions(library())] },
          { id: 'bindingId', label: '已挂词条', value: selected, options: links.length ? links.map(binding => ({ value: binding.id, label: compactName(library(), binding.categoryId) + (binding.enabled === false ? '（已暂停）' : '') })) : [{ value: '', label: '尚未挂接词条' }] },
        ],
        choices: [{ id: 'close', label: '关闭' }, { id: 'add', label: '新增挂接', primary: true }, ...(links.length ? [{ id: 'view', label: '查看资料' }, { id: 'toggle', label: '暂停／恢复' }, { id: 'remove', label: '解除挂接' }] : []), { id: 'region', label: '保存地域' }],
      });
      if (result.id === 'close' || result.id === 'cancel') return;
      climateRegionId = result.values.climateRegionId; selected = result.values.bindingId;
      const link = links.find(binding => binding.id === selected);
      if (result.id === 'view' && link) {
        const category = library().categories[link.categoryId];
        await ui.locateMaterialNode(materialCategoryNodeId(category.id, category.layer === 'TN' ? climateRegionId || defaultMaterialRegion(library()) : ''));
        return;
      }
      const value = raw();
      if (result.id === 'add') {
        const categoryId = await chooseCategory();
        if (!categoryId) continue;
        const existing = links.find(binding => binding.categoryId === categoryId), bindingId = existing?.id || crypto.randomUUID();
        if (existing) for (const originalId of existing.bindingIds) value.bindings[originalId] = { ...value.bindings[originalId], enabled: true };
        else value.bindings[bindingId] = { id: bindingId, entityId: id, categoryId, enabled: true };
        selected = bindingId;
      } else if (result.id === 'toggle' && link) for (const originalId of link.bindingIds) value.bindings[originalId] = { ...value.bindings[originalId], enabled: link.enabled === false };
      else if (result.id === 'remove' && link) { for (const originalId of link.bindingIds) delete value.bindings[originalId]; selected = ''; }
      else if (result.id !== 'region') continue;
      value.places[id] = pointSnapshot(entity, climateRegionId);
      await persist(value);
      ui.notify(result.id === 'remove' ? '挂接已解除，词条和正文保留' : result.id === 'toggle' ? '当前地点的挂接状态已保存' : result.id === 'region' ? '适用地域已保存' : '词条已挂接到当前地点');
    }
  }

  async function togglePlaceBinding(entity, categoryId, automatic = false) {
    if (!isAuthor() || !library()?.categories[categoryId] || !(await allowed())) return false;
    const value = raw(), owner = entityKey(entity);
    const existing = placeBindingGroups(entity, ui.engine.data).find(binding => binding.categoryId === categoryId);
    if (existing) {
      for (const key of existing.bindingIds) {
        if (automatic && existing.enabled === false && value.bindings[key]?.autoTypeOverride) delete value.bindings[key];
        else value.bindings[key] = { ...value.bindings[key], enabled: existing.enabled === false };
      }
    } else if (automatic) {
      const key = crypto.randomUUID();
      value.bindings[key] = { id: key, entityId: owner, categoryId, enabled: false, autoTypeOverride:true };
    } else return false;
    value.places[owner] ||= pointSnapshot(entity, pointRegion(entity));
    await persist(value);
    return true;
  }

  function placeInfo(entity) {
    if (!library()) return { climateName: '', bindings: [] };
    const climateRegionId = pointRegion(entity);
    return { climateName: library().regions[climateRegionId]?.name || '待确认地域', bindings: placeBindingGroups(entity, ui.engine.data).map(binding => ({ ...binding, name: compactName(library(), binding.categoryId) })) };
  }

  return {
    add,
    editKeywords,
    editFragment,
    editIntroduction,
    chooseCategory,
    showPlace,
    placeInfo,
    togglePlaceBinding,
    isUserCategory,
    isUserRegion,
    isUserFragment,
    renameCategory,
    deleteCategory,
    renameRegion,
    deleteRegion,
    renameFragment,
    deleteFragment,
  };
}
