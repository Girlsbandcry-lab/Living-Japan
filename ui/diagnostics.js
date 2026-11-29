import { MATERIAL_LAYER_LABELS as LABELS } from '../src/material-catalog.js';
import { materialPackageId, MATERIAL_ANY_REGION_ID } from '../src/material-library.js';
import { interfaceMode } from './interface-mode.js';
import { flashActionFeedback } from './dom.js';

const TABS = [['results', '词条结果'], ['prompt', '提示词全文'], ['channels', '读取通道'], ['raw', '原始 JSON']];
const FILTER_LABELS = { all: '全部', injected: '拼接', closed: '开关限制', empty: '空正文', candidate: '候选/选中', merged: '合并' };
const LAYER_SHORT = { TN: '天象四季', EX: '街区户外', IN: '场馆店铺', EV: '节庆活动' };
const administrativePlaceReasons = {
  administrative_context_missing: '未读到地点对应的行政区。同一句里，区名写在地点前后都可以。程序也会从允许回看的 AI 回复里找。',
  administrative_context_ambiguous: '行政区有重名。请补上所属城市或都道府县。',
  administrative_context_mismatch: '读到的行政区与地点归属不符。请核对地点和区名。',
  newer_administrative_context: '已读取到较新的行政区，前文地点不再适用',
  place_administration_missing: '地点未登记可配对的行政区',
  ambiguous_named_place: '同一行政区有多个同名地点。请补上能区分的完整名称。',
};
const materialReasons = {
  pending_condition: '前置条件待核实，暂不自动取用',
  region_mismatch: '适用地域不符',
  time_or_weather_mismatch: '故事时间或天气条件不符或缺失',
  binding_off: '此地点的词条挂接已暂停',
  empty_body: '当前有效正文为空',
  no_phase_text: '当前阶段无对应段落',
  alternate_version: '同组另一版本的地域优先',
  outside_legacy_metro_scope: '首都圈既有词条不适用于此地域',
  region_branch_off: '适用地域分支已暂停',
};

const userInputLabel = diagnostic => diagnostic?.previewInput === 'draft' ? '输入框草稿' : '本轮用户输入';

export function storyDateDiagnosticText(diagnostic = {}) {
  const date = (diagnostic.restoredStoryState || diagnostic.channels?.TN?.state)?.date;
  if (!date) return '本记录未读到有效日期';
  const source = diagnostic.channels?.TN?.stateSources?.date, selected = diagnostic.calendarSelection;
  const precision = date.day !== null && date.day !== undefined ? '具体日期' : Number.isInteger(date.monthPart) ? '未指定具体日' : '仅月份，未指定旬或具体日';
  const sourceLabel = source?.source === 'current_user' ? userInputLabel(diagnostic) : source?.source === 'assistant_history' ? `向上第 ${source.historyIndex} 层 AI 回复` : '未记录读取位置';
  return [`有效日期：${date.raw || date.month + '月'}（${precision}）`, sourceLabel,
    selected ? `旧日历查表：${selected.label || selected.segmentId}${selected.monthOnlyFallback ? '（沿用原有15日选段；不作为已知日期或旬）' : ''}` : ''].filter(Boolean).join(' · ');
}

export function materialDiagnosticRows(diagnostic = {}) {
  return [
    ...(diagnostic.materialPipeline?.skipped || []).map(row => ({
      input: { id: materialPackageId(row.id), reason: row.reason },
      status: row.reason === 'empty_body' ? 'empty' : /off/.test(row.reason) ? 'closed' : 'candidate',
      explanation: materialReasons[row.reason] || '',
    })),
    ...(diagnostic.materialPipeline?.legacyClimateSkipped || []).map(row => ({
      input: row,
      status: row.reason === 'region_branch_off' ? 'closed' : 'candidate',
      explanation: materialReasons[row.reason],
    })),
  ];
}

// LJ-DIAGNOSTICS-BATCH5-VISUAL-HIERARCHY: semantic stripes, 4-tile reading dashboard, layer badges, trigger chips & closed-loop jumps.
export function mountDiagnostics(ui,{renderInitially=true}={}) {
  const { session, catalog } = ui.bridge, esc = ui.esc;
  const desktop = ui.layout === 'desktop';
  const page = desktop ? document.getElementById('ljDiagnosticsPage') : document.querySelector('[data-page-root="diagnostic"]');
  if (!desktop && page) {
    page.classList.add('lj-diagnostic-narrow');
    if (ui.layout === 'mobile') page.classList.add('mobile-diagnostic');
    page.innerHTML = '<div class="record-switch" id="diagRecords"></div><p class="mobile-diag-scope" id="diagScope"></p><div class="summary" id="diagSummary"></div>' +
      '<div class="section-tabs" id="diagTabs"></div><div class="mobile-diag-find" id="diagFind"></div>' +
      '<div class="diag-scroll" id="diagScroll"><div id="diagResults"></div><div class="report" id="diagReport" hidden></div></div>' +
      '<div class="copybar" id="diagActions"></div>';
  }
  const records = document.getElementById(desktop ? 'check11Records' : 'diagRecords');
  const summary = document.getElementById(desktop ? 'check11Summary' : 'diagSummary');
  const tabs = document.getElementById(desktop ? 'check11Tabs' : 'diagTabs');
  const main = document.getElementById(desktop ? 'check11Content' : 'diagResults');
  const report = desktop ? main : document.getElementById('diagReport');
  if (!records || !summary || !tabs || !main) return { render() {}, onShow() {}, refreshPreviewOnReturn() {} };
  const queryHost = desktop ? main : document.getElementById('diagFind');
  let recordKind = 'actual', tab = 'results', filter = 'all', query = '', previewing = false, composing = false;
  const currentRecord = () => recordKind === 'preview' ? session.runtime.getLastPreview() : session.runtime.getLastActualInjection();
  let indexedData, packages;
  const packageById = id => { if (indexedData !== ui.engine.data) { indexedData = ui.engine.data; packages = new Map(indexedData.packages.map(item => [item.id, item])); } return packages.get(id); };

  function reasonText(reason) {
    if (!reason) return '';
    const code = String(reason);
    if (code.startsWith('control_group_off:')) {
      const id = code.slice('control_group_off:'.length), group = ui.engine.data.controlGroups.find(item => item.controlGroupId === id);
      return `由“${group?.label || id}”暂停`;
    }
    return ({
      master_off: '提示注入已关闭',
      layer_off: '本通道已暂停',
      named_places_off: '具名地点正文已关闭',
      package_off: '本级正文已关闭',
      missing_station_package: '未找到站点正文包',
      waiting_for_macro: '等待宏展开',
      macro_not_expanded: '本轮没有展开 Living Japan 宏',
      disabled: '未启用',
      direct: '本轮直接命中',
      linked: '由已登记关系联动',
      material_fragment: '按地点及适用条件选入',
      place_exclusive: '命中本地点及专属前置条件',
      empty: '当前有效正文为空',
    })[code] || code;
  }

  function rowData(record) {
    const diagnostic = record?.diagnostics || {}, result = [], occupied = new Set();
    const pipeline = diagnostic.materialPipeline, evidence = new Map();
    const contextNames = new Map((pipeline?.contexts || []).map(row => [row.entityId, row.name]));
    const placement = diagnostic.livingAreaExpansion?.placedMaterials;
    const placed = new Set((placement || []).map(row => JSON.stringify([row.packageId, row.entityId])));
    for (const row of pipeline?.evaluated || []) {
      if (!evidence.has(row.packageId)) evidence.set(row.packageId, []);
      evidence.get(row.packageId).push(row);
    }
    const add = (input, status, explanation = '') => {
      const id = typeof input === 'string' ? input : input.id || input.packageId;
      if (!id || occupied.has(id)) return;
      occupied.add(id);
      const item = packageById(id), detail = typeof input === 'string' ? {} : input;
      if (item?.materialAnchor) return;
      const evRows = evidence.get(id) || [];
      const outcomes = new Set();
      const reasons = evRows.map(row => {
        const permission = row.allowed === true ? '开关允许' : row.allowed === false ? '开关限制' : '开关未评估';
        const condition = row.conditionsMatched === true ? '条件匹配' : row.conditionsMatched === false ? '条件不符' : '条件未评估';
        const here = status === 'injected' && placed.has(JSON.stringify([id, row.entityId]));
        let placementText = statusLabel(status === 'injected' ? 'injected' : 'not_injected');
        if (here) placementText = recordKind === 'preview' ? '预计拼接' : '已拼接';
        else if (placement && (row.attached ?? Boolean(row.entityId && !row.keyword))) {
          placementText = recordKind === 'preview' ? '本处不拼' : '本处未拼';
        }
        outcomes.add([permission, condition, placementText].join(' · '));
        const rSet = new Set([row.blocker, row.reason].filter(Boolean).map(code => materialReasons[code] || reasonText(code)));
        const scope = row.universal ? '通用' : row.regionId === MATERIAL_ANY_REGION_ID ? '不限地域' : '';
        const details = [scope, permission, condition, placementText, ...rSet].filter(Boolean);
        const origin = row.keyword ? `有效词「${row.trigger}」${row.entityId ? '（' + (contextNames.get(row.entityId) || row.entityId) + '）' : ''}` : contextNames.get(row.entityId) || row.entityId;
        return `${origin}：${details.join(' · ')}`;
      });
      const keywordSelected = pipeline?.selected?.some(row => row.packageId === id && row.keyword);
      const keyword = evRows.find(row => row.keyword && (status !== 'injected' || keywordSelected));
      const rawBlocker = detail.blocker || evRows.find(r => r.blocker)?.blocker || detail.reason || evRows.find(r => r.reason)?.reason || '';
      const boundPlaceId = evRows.find(r => r.entityId && !r.keyword)?.entityId || '';
      const isMaterial = Boolean(item?.materialFragmentId || String(id).startsWith('LJ_MAT_'));
      const placeId = item?.placeId || detail.placeId || '';
      result.push({
        id,
        name: detail.displayName || item?.displayName || id,
        layer: item?.layer || detail.layer || '',
        status,
        outcome: [...outcomes].join('；'),
        reason: reasons.join('；') || explanation || reasonText(detail.blocker || detail.reason),
        trigger: detail.trigger || keyword?.trigger || '',
        custom: Boolean(detail.customText),
        source: sourceText(detail.source || keyword?.source),
        isMaterial,
        category: ui.engine.data.materialLibrary?.fragments?.[item?.materialFragmentId]?.categoryId || item?.uiGroupId || id,
        conditionsMatched: evRows.some(r => r.conditionsMatched === true) || detail.conditionsMatched === true,
        placeId,
        boundPlaceId,
        rawBlocker: String(rawBlocker || ''),
      });
    };
    (diagnostic.injectedPackages || record?.packageIds || []).forEach(item => add(item, 'injected'));
    (diagnostic.blockedPackages || []).forEach(item => add(item, 'closed'));
    (diagnostic.recognizedEmptyBodies || []).forEach(item => add(item, 'empty', '已识别，当前有效正文为空'));
    (diagnostic.duplicatesRemoved || []).forEach(item => add(item, 'merged', '正文重复，合并输出'));
    for (const [id, rows] of evidence) {
      const status = rows.every(row => row.allowed === false) ? 'closed' : rows.some(row => !row.reason) ? 'selected' : rows.some(row => row.reason === 'empty_body') ? 'empty' : 'candidate';
      add(id, status);
    }
    materialDiagnosticRows(diagnostic).forEach(row => add(row.input, row.status, row.explanation));
    for (const parent of diagnostic.namedStationParents || []) {
      for (const station of parent.stationStates || []) add(station, station.selected ? 'selected' : 'candidate', station.blocker ? reasonText(station.blocker) : station.selected ? '已选中；最终是否输出见正文结果' : '属于上层站候选，本次未选中');
    }
    (diagnostic.matchedBeforeLinks || []).forEach(item => add(item, 'candidate', '已识别候选，未列入最终正文'));
    // LJ-033: summarize the actual switch recorded at diagnosis time.
    const masterOff = diagnostic.reason === 'master_off' || diagnostic.placeMatch?.stopReason === 'master_disabled';
    if (masterOff) return [{ id:'master_off', name:'提示注入总开关', status:'closed', rawBlocker:'master_off', outcome:'自动扫描已关闭', reason:'总开关已关闭，本轮未扫描', source:'' }];
    const groups = new Map(), shown = [];
    for (const item of result) {
      if (item.status !== 'closed') { shown.push(item); continue; }
      const blocker = item.rawBlocker;
      const groupId = blocker.startsWith('control_group_off:') ? blocker.slice('control_group_off:'.length) : '';
      const layer = blocker === 'layer_off';
      if (!groupId && !layer && blocker !== 'named_places_off') { shown.push(item); continue; }
      const key = groupId || (layer ? 'layer:' + item.layer : blocker);
      if (!groups.has(key)) {
        const adminId = groupId.startsWith('LJ_ADMIN_PLACE_') ? groupId.slice('LJ_ADMIN_PLACE_'.length) : '';
        const label = adminId ? (catalog.get?.(adminId)?.name || ui.engine.data.adminNodes?.find(n=>n.id===adminId)?.name || adminId) + '地点开关' : ui.engine.data.controlGroups.find(g => g.controlGroupId === groupId)?.label;
        const row = {id:key, groupId, adminId, name:label || (layer ? (LABELS[item.layer] || item.layer) : '具名地点正文'), rawBlocker:blocker, status:'closed', source:'开关限制', categories:new Set(), matching:new Set()};
        groups.set(key, row); shown.push(row);
      }
      const row = groups.get(key);
      row.categories.add(item.category);
      if (item.conditionsMatched) row.matching.add(item.id);
    }
    for (const row of groups.values()) row.reason = row.outcome = '下属关闭涉及 ' + row.categories.size + ' 个子类，本轮原满足条件 ' + row.matching.size + ' 段';
    return shown;
  }

  function statusLabel(value) {
    return ({
      injected: recordKind === 'preview' ? '预计拼接' : '已拼接',
      not_injected: recordKind === 'preview' ? '预计未拼' : '未拼接',
      closed: '开关限制',
      empty: '空正文',
      merged: '已合并',
      selected: '已选中',
      candidate: '候选',
    })[value] || value;
  }

  function statusText(record) {
    if (previewing) return '正在按当前聊天与最新设置试算…';
    if (!record) return recordKind === 'preview' ? '尚未试算当前聊天' : '尚无本聊天的实际宏记录';
    const trialLabel = record.diagnostics?.previewInput === 'draft' ? '输入框草稿试算' : '当前聊天试算';
    if (record.status === 'expanded' || record.status === 'preview') {
      const preview = record.status === 'preview';
      if (record.prompt === '') return preview ? `${trialLabel} · 无资料输出` : '本轮宏已展开 · 无资料输出';
      if (record.prompt && Array.isArray(record.packageIds) && !record.packageIds.length) return preview ? `${trialLabel} · 预计输出地点参考` : '本轮宏已输出地点参考';
    }
    return ({ preview: trialLabel, expanded: '上一轮宏已实际展开', pending: '等待宏展开', macro_not_expanded: '本轮未展开宏', rejected: '本轮生成类型未进入注入', error: '本轮发生错误' })[record.status] || '运行记录';
  }

  function sourceText(source) {
    if (!source) return '未记录来源';
    const kind = typeof source === 'string' ? source : source.source;
    if (kind === 'current_user') return userInputLabel(currentRecord()?.diagnostics);
    if (kind === 'assistant_history') return Number(source.historyIndex) > 0 ? `向上第 ${source.historyIndex} 层 AI` : 'AI 历史回复';
    return kind ? String(kind) : '未记录来源';
  }

  function placeReading(record) {
    const diagnostic = record?.diagnostics || {}, match = diagnostic.placeMatch;
    if (!['expanded', 'preview'].includes(record?.status)) return { entries: [] };
    if (match?.stopReason === 'master_disabled' || diagnostic.reason === 'master_off') return { entries: [], message: '自动扫描已关闭', stopCode: 'master_off' };
    if (match?.stopReason === 'ex_disabled') return { entries: [], message: '本记录未读取地点通道', stopCode: 'ex_disabled' };
    const matchesIds = match?.directPlaceIds ?? diagnostic.livingAreaExpansion?.directPlaceIds;
    if (!Array.isArray(matchesIds)) return { entries: [], message: '本记录无地点识别明细' };
    const ids = [...new Set(matchesIds)];
    if (!ids.length && match?.activeAdministrativeContext?.name) return { entries: [], message: `已读到${match.activeAdministrativeContext.name}，未匹配到具体地点` };
    if (!ids.length) return { entries: [], message: match?.boardFolders ? '同名地点待辨，请补充地域名或上级名' : administrativePlaceReasons[match?.stopReason] || '未命中具体地点' };
    const contexts = ui.engine.data.canonicalPlaceContexts || {};
    return {
      entries: ids.map(id => {
        const evidence = match?.matches?.find(row => row.id === id);
        const name = evidence?.displayName || contexts.rows?.[contexts.aliases?.[id] || id]?.name || catalog.get?.(id)?.name || id;
        return { id, name, source: evidence?.source, trigger: evidence?.trigger };
      }),
    };
  }

  function placeMatchText({ entries, message }) {
    if (entries.length > 1) return `直接命中 ${entries.length} 处地点`;
    const place = entries[0];
    return place ? [`命中：${place.name}`, place.source && sourceText(place.source)].filter(Boolean).join(' · ') : message || '';
  }

  function readingSource(source) {
    const tags = source?.tagNames?.length ? `标签 ${source.tagNames.join('、')}` : '';
    return [sourceText(source), tags].filter(Boolean).join(' · ');
  }

  function readingSummary(record, place) {
    if (!['expanded', 'preview'].includes(record?.status)) return '';
    const simple = interfaceMode(ui) === 'simple';
    const diagnostic = record.diagnostics || {}, channel = diagnostic.channels?.TN;
    const state = diagnostic.restoredStoryState ?? channel?.state;
    const sources = channel?.stateSources, date = state?.date, wk = state?.weekday;
    const rawDateText = date?.month ? [
      date.year ? `${date.year}年` : '', `${date.month}月`,
      date.day ? `${date.day}日` : ['上旬', '中旬', '下旬'][date.monthPart] || '',
    ].join('') : '';
    const dateText = rawDateText && wk?.label ? `${rawDateText}（${wk.label}）` : (rawDateText || wk?.label || '');
    const clock = point => Number.isInteger(point?.hour) && Number.isInteger(point?.minute)
      ? [point.hour, point.minute].map(value => String(value).padStart(2, '0')).join(':') : '';
    const endpoint = clock(state?.clockEndpoint ?? state?.timeRange?.endPoint);
    const start = clock(state?.timeRange?.start);
    const time = start && endpoint ? `${start}–${endpoint}（取 ${endpoint}）` : endpoint;
    const weatherLabels = { clear: '晴朗', cloudy: '阴天／多云', rain: '下雨', light_rain: '小雨', steady_rain: '持续降雨', heavy_rain: '大雨／雷雨', light_snow: '小雪', heavy_snow: '大雪', snow: '降雪', snow_cover: '积雪', strong_wind: '强风', typhoon: '台风', typhoon_approach:'台风前夕', post_typhoon:'台风过后', not_raining: '雨停' };
    const weather = state?.weather, weatherText = weatherLabels[weather?.type] || weather?.trigger || (weather?.type ? '已识别天气' : '');
    const tile = (kind, label, value, source, recordedValue) => {
      const muted = !value || diagnostic.reason === 'master_off';
      const display = diagnostic.reason === 'master_off' ? '自动扫描关闭'
        : value || (recordedValue === null ? '未读到' + label : '未记录');
      return `<div class="lj-diag-tile is-${kind}${muted ? ' is-empty' : ''}"><dt>${label}</dt><dd><strong>${esc(display)}</strong>${value && !muted ? `<small>${esc(readingSource(source))}</small>` : ''}</dd></div>`;
    };
    const stopAction = place.stopCode ? `<button type="button" class="lj-diag-fix-btn is-warn" data-lj-diag-settings="common">去设置开启 ›</button>` : '';
    const locations = place.entries.length ? place.entries.map(item =>
      `<div class="lj-diag-matched-place"><span class="lj-diag-place-copy"><strong>${esc(item.name)}</strong>${item.trigger ? `<kbd class="lj-trig-chip">词「${esc(item.trigger)}」</kbd>` : ''}<small>${esc(readingSource(item.source))}</small></span>${item.id ? `<button type="button" class="lj-diag-fix-btn" data-lj-diag-place="${esc(item.id)}">${simple ? '去地区查看 ›' : '去地区管理 ›'}</button>` : ''}</div>`
    ).join('') : `<div class="lj-diag-matched-place"><strong class="is-muted">${esc(place.message)}</strong>${stopAction}</div>`;
    const recordedClock = state?.clockEndpoint === undefined ? state?.timeRange : state.clockEndpoint;
    return `<section class="lj-diagnostic-reading-summary" aria-label="本次读到"><div class="lj-diag-summary-head"><h3><span class="lj-diag-section-dot"></span>本次聊天抓取引擎快照</h3><button type="button" class="lj-diag-fix-btn" data-lj-diag-settings="TN">通道标签设置 ›</button></div><dl class="lj-diag-tiles">${tile('date', '故事日期', dateText, sources?.date ?? sources?.weekday, date ?? wk)}${tile('time', '当前时刻', time, sources?.clockEndpoint ?? sources?.timeRange, recordedClock)}${tile('weather', '天气状态', weatherText, sources?.weather, weather)}<div class="lj-diag-tile is-place lj-diagnostic-reading-place"><dt>直接命中地点</dt><dd>${locations}</dd></div></dl></section>`;
  }

  function detailed() { return ui.engine.normalizeSettings?.(ui.bridge.store?.read?.().livingJapanSettings || {})?.diagnostics !== false; }

  function filtersHtml() {
    return Object.entries(FILTER_LABELS).map(([id, label]) => `<button type="button" class="${filter === id ? 'on' : ''}" data-lj-diag-filter="${id}" aria-pressed="${filter === id}">${label}</button>`).join('');
  }

  function filteredRows(record) {
    return rowData(record).filter(item =>
      (filter === 'all' || item.status === filter || (filter === 'candidate' && item.status === 'selected')) &&
      (!query || `${item.name} ${item.trigger} ${LABELS[item.layer] || ''} ${item.source} ${item.reason}`.toLocaleLowerCase().includes(query.trim().toLocaleLowerCase()))
    );
  }

  function rowFixButton(item) {
    const simple = interfaceMode(ui) === 'simple';
    const b = item.rawBlocker;
    if (item.adminId) return `<button type="button" class="lj-diag-fix-btn" data-lj-diag-place="${esc(item.adminId)}">去行政区开关 ›</button>`;
    if (item.groupId) return '<button type="button" class="lj-diag-fix-btn is-warn" data-lj-diag-group="' + esc(item.groupId) + '">去上级开关 ›</button>';
    if (b === 'master_off' || b === 'layer_off' || b === 'named_places_off') {
      return `<button type="button" class="lj-diag-fix-btn is-warn" data-lj-diag-settings="common">去设置开启 ›</button>`;
    }
    if (b === 'binding_off' && item.boundPlaceId && !simple) {
      return `<button type="button" class="lj-diag-fix-btn is-warn" data-lj-diag-place="${esc(item.boundPlaceId)}">恢复挂接 ›</button>`;
    }
    if (item.isMaterial) {
      if (item.status === 'closed') {
        return `<button type="button" class="lj-diag-fix-btn is-warn" data-lj-diag-fix="material" data-package-id="${esc(item.id)}">去词条开启 ›</button>`;
      }
      if (item.status === 'empty' && !simple) {
        return `<button type="button" class="lj-diag-fix-btn is-warn" data-lj-diag-fix="material-edit" data-package-id="${esc(item.id)}">去词条补写 ›</button>`;
      }
      return `<button type="button" class="lj-diag-fix-btn" data-lj-diag-fix="material" data-package-id="${esc(item.id)}">去词条 ›</button>`;
    }
    if (item.placeId) {
      if (simple) return `<button type="button" class="lj-diag-fix-btn" data-lj-diag-place="${esc(item.placeId)}">去地区查看 ›</button>`;
      return `<button type="button" class="lj-diag-fix-btn${item.status === 'closed' || item.status === 'empty' ? ' is-warn' : ''}" data-lj-diag-place="${esc(item.placeId)}">${item.status === 'empty' ? '去地区补写 ›' : '去地区管理 ›'}</button>`;
    }
    return '';
  }

  function activeFilterBanner(shownCount, totalCount) {
    const hasFilter = filter !== 'all';
    const hasQuery = Boolean(query.trim());
    if (!hasFilter && !hasQuery) return '';
    const parts = [
      hasFilter ? `状态「${FILTER_LABELS[filter] || filter}」` : '',
      hasQuery ? `关键词“${query.trim()}”` : '',
    ].filter(Boolean).join(' · ');
    return `<div class="lj-diag-active-filter" role="status"><span>筛选生效中：<b>${esc(parts)}</b>（显示 ${shownCount} / ${totalCount} 条）</span><button type="button" class="lj-button" data-lj-diag-reset>清除筛选 ×</button></div>`;
  }

  function layerBadge(item) {
    const label = LAYER_SHORT[item.layer] || LABELS[item.layer] || item.layer || '资料';
    const custom = item.custom ? '<em class="lj-custom-chip">修改稿</em>' : '';
    return `<span class="lj-diag-badges"><i class="lj-layer-chip" data-layer="${esc(item.layer || 'ETC')}">${esc(label)}</i>${custom}</span>`;
  }

  function resultRowsHtml(record, rows) {
    const showDetails = detailed();
    return rows.length ? rows.map(item => {
      const trigHtml = showDetails && item.trigger ? `<kbd class="lj-trig-chip">命中「${esc(item.trigger)}」</kbd>` : '';
      const reasonBody = showDetails ? item.reason : item.outcome;
      const fixBtn = rowFixButton(item);
      const rowTarget = item.adminId ? 'data-lj-diag-place="' + esc(item.adminId) + '"' : item.groupId ? 'data-lj-diag-group="' + esc(item.groupId) + '"' : ['master_off','layer_off','named_places_off'].includes(item.rawBlocker) ? 'data-lj-diag-settings="common"' : 'data-lj-diag-package="' + esc(item.id) + '"';
      if (desktop) {
        return `<div class="check11-row check11-row-v4 is-status-${esc(item.status)}"><button type="button" class="check11-row-open" ${rowTarget}><span class="check11-name"><strong>${esc(item.name)}</strong>${layerBadge(item)}</span><span class="check11-status ${item.status}">${statusLabel(item.status)}</span><span class="check11-source" title="${esc(item.source)}">${esc(item.source)}</span><span class="check11-reason" title="${esc(reasonBody)}">${trigHtml}<span>${esc(reasonBody || (showDetails ? '未记录处理原因' : ''))}</span></span></button><span class="check11-fix-cell">${fixBtn}</span></div>`;
      }
      return `<div class="li lj-diagnostic-result lj-diag-row-v4 is-status-${esc(item.status)}${ui.layout === 'mobile' ? ' mobile-diag-result' : ''}"><button type="button" class="lj-diag-open-btn" ${rowTarget}><span class="lj-diag-title-line"><span class="name">${esc(item.name)}</span>${layerBadge(item)}</span><span class="meta">${esc(item.source)}</span>${trigHtml || reasonBody ? `<span class="reason">${trigHtml}<span>${esc(reasonBody)}</span></span>` : ''}</button><div class="lj-diag-side-col"><span class="tag ${['closed', 'empty'].includes(item.status) ? 'warn' : item.status === 'injected' ? 'ok' : ''}">${statusLabel(item.status)}</span>${fixBtn}</div></div>`;
    }).join('') : `<p class="${desktop ? 'check11-empty' : 'search-empty'}">${record ? (filter !== 'all' || query.trim() ? '当前筛选条件下没有匹配条目。' : '当前记录没有条目。') : statusText(record)}</p>`;
  }

  function renderResults(record, place = placeReading(record)) {
    const input = queryHost.querySelector('[data-lj-diag-query]'), list = main.querySelector('[data-lj-diag-list]');
    const rows = filteredRows(record), total = rowData(record).length;
    const banner = activeFilterBanner(rows.length, total);
    const columns = desktop ? '<div class="check11-tablehead check11-tablehead-v4"><span>资料名称 · 通道分类</span><span>处理状态</span><span>抓取来源</span><span>触发词与判定依据</span><span>快速直达</span></div>' : '';
    const contents = banner + readingSummary(record, place) + columns + resultRowsHtml(record, rows);
    if (desktop && (!input || !list)) {
      main.innerHTML = `<section class="check11-results"><div class="check11-filterbar"><div class="check11-filters">${filtersHtml()}</div><input class="check11-search" type="search" data-lj-diag-query aria-label="检索诊断名称、类型、来源或原因" placeholder="检索名称、触发词、来源或原因…" value="${esc(query)}"><button type="button" class="check11-action" data-lj-diag-clear aria-label="清除诊断搜索" hidden>清除</button></div><div class="check11-list" data-lj-diag-list>${contents}</div><div class="check11-foot"><span data-lj-diag-visible>显示 ${rows.length} / ${total} 条</span><span>点条目查看详情，点右侧按钮前往对应开关或正文</span></div></section>`;
    } else if (!list) {
      main.innerHTML = `<small class="lj-diag-visible" data-lj-diag-visible></small><div class="list diag-list" data-lj-diag-list>${contents}</div>`;
    } else if (!composing) {
      if (input && input.value !== query) input.value = query;
      list.innerHTML = contents;
    }
    const visible = main.querySelector('[data-lj-diag-visible]');
    if (visible) visible.textContent = `显示 ${rows.length} / ${total} 条`;
    queryHost.querySelectorAll('[data-lj-diag-filter]').forEach(node => {
      const active = filter === node.dataset.ljDiagFilter;
      node.classList.toggle('on', active);
      node.setAttribute('aria-pressed', String(active));
    });
    const clear = queryHost.querySelector('[data-lj-diag-clear]');
    if (clear) clear.hidden = !query;
  }

  function channelsHtml(record) {
    const diagnostic = record?.diagnostics || {}, saved = ui.engine.normalizeSettings(ui.bridge.store.read().livingJapanSettings);
    const channels = Object.entries(LABELS).map(([key, label]) => {
      const channel = diagnostic.channels?.[key];
      const sources = channel?.entries?.length ? `<ul>${channel.entries.map(entry => `<li><strong>${esc(readingSource(entry))}</strong>${entry.textPreview ? `<br>${esc(entry.textPreview)}` : ''}</li>`).join('')}</ul>` : '<p>本记录没有逐条来源明细。</p>';
      const details = channel ? `<details><summary>展开本轮逐条抓取明细</summary>${sources}<details><summary>原始通道 JSON</summary><pre class="lj-report">${esc(JSON.stringify(channel, null, 2))}</pre></details></details>` : '';
      const count = channel ? [
        Number.isInteger(channel.actualHistoryChecked) && `回看 ${channel.actualHistoryChecked} 层`,
        Array.isArray(channel.recognized) && `${channel.recognized.length} 项识别`,
        Array.isArray(channel.blocked) && `${channel.blocked.length} 项受限`,
      ].filter(Boolean).join(' · ') : '';
      return `<section class="${desktop ? 'check11-channel' : 'lj-diagnostic-channel'} lj-channel-card"><h3><span><i class="lj-layer-chip" data-layer="${esc(key)}">${esc(LAYER_SHORT[key] || key)}</i> ${esc(label)}</span><button type="button" class="lj-diag-fix-btn" data-lj-diag-settings="${key}">标签设置 ›</button></h3><p class="lj-channel-stat">${count || (channel ? '本记录没有通道统计。' : '此记录没有通道读取信息。')}</p>${key === 'TN' && channel ? `<p class="lj-channel-date">${esc(storyDateDiagnosticText(diagnostic))}</p>` : ''}<ul class="lj-channel-tags"><li><span class="lj-tag-role is-prio">优先</span>${esc(saved.channelTags?.[key]?.priority?.join('、') || '未设置（默认读全文）')}</li><li><span class="lj-tag-role is-excl">排除</span>${esc(saved.channelTags?.[key]?.excluded?.join('、') || '未设置')}</li></ul>${details}</section>`;
    }).join('');
    return desktop ? `<div class="check11-channels">${channels}</div>` : channels;
  }

  function readingText(record) { return tab === 'prompt' ? record?.prompt || '' : JSON.stringify(record || { status: 'no_record' }, null, 2); }
  function readingHtml(record) {
    const text = readingText(record), prompt = tab === 'prompt';
    const title = prompt ? `${recordKind === 'preview' ? '预览' : '实际'}注入提示词全文` : '原始诊断 JSON';
    return `<section class="${desktop ? 'check11-reading' : 'lj-diagnostic-reading'}"><div class="${desktop ? 'check11-readinghead' : 'lj-diagnostic-readinghead'}"><strong>${title}</strong><span>${text.length} 字符</span><button type="button" class="${desktop ? 'check11-action' : 'btn text'}" data-lj-diag-action="copy-page">复制${prompt ? '注入提示词' : '诊断 JSON'}</button></div><pre class="${desktop ? '' : 'code'}">${esc(text || '本记录没有提示词正文。')}</pre></section>`;
  }

  function render() {
    const record = currentRecord(), rows = rowData(record);
    const count = kind => ['expanded', 'preview'].includes(record?.status) ? rows.filter(item => item.status === kind).length : '—';
    const place = placeReading(record), placeMatch = placeMatchText(place), outputLabel = recordKind === 'preview' ? '预计拼接' : '已拼接';
    const at = record?.completedAt || record?.startedAt;
    const date = at && new Date(at);
    const recordTime = at ? (Number.isFinite(date.getTime()) ? date.toLocaleTimeString('zh-CN', { hour12: false }) : at) : '';
    const dotTone = !record ? 'idle' : record.error ? 'warn' : (record.packageIds?.length || record.prompt) ? 'ok' : 'warn';
    records.innerHTML = `<button type="button" data-lj-diag-record="actual" class="${recordKind === 'actual' ? 'on' : ''}" aria-pressed="${recordKind === 'actual'}">上一轮实际记录</button><button type="button" data-lj-diag-record="preview" class="${recordKind === 'preview' ? 'on' : ''}" aria-pressed="${recordKind === 'preview'}">当前聊天预览</button>`;
    summary.innerHTML = desktop
      ? `<div class="check11-outcome is-tone-${dotTone}"><strong>${esc(statusText(record))}</strong><small data-lj-diag-place-match>${esc(placeMatch)}</small>${recordTime ? `<small class="lj-diag-time">${esc(recordTime)}</small>` : ''}</div><div class="check11-metrics lj-kpi-chips"><span class="lj-kpi-chip is-ok"><b>${count('injected')}</b>${outputLabel}</span><span class="lj-kpi-chip is-warn"><b>${count('closed')}</b>开关限制</span><span class="lj-kpi-chip is-muted"><b>${count('empty')}</b>空正文</span></div>`
      : `<div class="metric lj-narrow-kpi is-ok"><b>${count('injected')}</b><span>${outputLabel}</span></div><div class="metric lj-narrow-kpi is-warn"><b>${count('closed')}</b><span>开关限制</span></div><div class="metric lj-narrow-kpi is-muted"><b>${count('empty')}</b><span>空正文</span></div>`;
    const scope = document.getElementById('diagScope');
    if (!desktop && scope) scope.textContent = [statusText(record), placeMatch, recordTime && `更新于 ${recordTime}`].filter(Boolean).join(' · ');
    page.classList.toggle('lj-diagnostic-detailed', detailed());
    tabs.innerHTML = TABS.map(([id, label]) => `<button type="button" data-lj-diag-tab="${id}" class="${tab === id ? 'on' : ''}" aria-pressed="${tab === id}">${label}</button>`).join('');
    if (!desktop) { main.hidden = tab !== 'results'; report.hidden = tab === 'results'; queryHost.hidden = tab !== 'results'; }
    const target = tab === 'results' ? main : report;
    if (tab === 'results') renderResults(record, place);
    else if (tab === 'channels') target.innerHTML = channelsHtml(record);
    else target.innerHTML = readingHtml(record);
    document.querySelectorAll('[data-lj-diag-action="preview"]').forEach(node => {
      node.disabled = previewing;
      node.textContent = previewing ? '试算中…' : '刷新预览';
    });
    document.querySelectorAll('[data-lj-diag-action="copy-prompt"]').forEach(node => {
      node.disabled = !record?.prompt;
    });
  }

  async function runPreview(silent = false) {
    if (previewing) return false;
    previewing = true; render();
    try {
      if (await session.preview() === null) { ui.notify('当前聊天还没有可诊断的内容'); return false; }
      recordKind = 'preview';
      if (!silent) ui.notify('当前聊天预览已更新，上一轮实际记录保留');
      return true;
    } catch (error) { ui.notify('诊断预览未完成：' + (error.message || error), 'error'); return false; } finally { previewing = false; render(); }
  }

  function onShow() {
    const hasActual = Boolean(session.runtime.getLastActualInjection());
    const hasPreview = Boolean(session.runtime.getLastPreview());
    if ((recordKind === 'preview' && !hasPreview) || (!hasActual && !hasPreview)) {
      recordKind = 'preview';
      void runPreview(true);
    }
  }

  async function copyText(text, message) {
    if (navigator.clipboard?.writeText) await navigator.clipboard.writeText(text);
    else {
      const input = document.createElement('textarea');
      input.value = text; document.body.append(input); input.select();
      const copied = document.execCommand('copy'); input.remove();
      if (!copied) throw new Error('当前浏览器没有允许复制，请在原始 JSON 页手动复制');
    }
    const status = document.getElementById('diagCopyStatus'); if (status) status.textContent = message;
    ui.notify(message);
  }

  async function copyPrompt() {
    const record = currentRecord();
    if (!record?.prompt) {
      const msg = '当前记录没有可复制的注入提示词';
      const status = document.getElementById('diagCopyStatus'); if (status) status.textContent = msg;
      ui.notify(msg);
      return;
    }
    await copyText(record.prompt, '已复制注入提示词全文');
  }

  async function copyReport() {
    const record = currentRecord();
    if (!record) {
      const status = document.getElementById('diagCopyStatus'); if (status) status.textContent = '当前没有可复制的诊断记录';
      ui.notify('当前没有可复制的诊断记录');
      return;
    }
    const text = `Living Japan · ${recordKind === 'preview' ? '当前聊天预览' : '上一轮实际宏记录'}\n${statusText(record)}\n\n${JSON.stringify(record, null, 2)}`;
    await copyText(text, '已复制完整诊断 JSON');
  }

  async function action(event) {
    const target = event.target.closest('[data-lj-diag-record],[data-lj-diag-tab],[data-lj-diag-filter],[data-lj-diag-action],[data-lj-diag-package],[data-lj-diag-settings],[data-lj-diag-clear],[data-lj-diag-reset],[data-lj-diag-fix],[data-lj-diag-place],[data-lj-diag-group]');
    if (!target) return;
    try {
      if (target.dataset.ljDiagRecord) {
        recordKind = target.dataset.ljDiagRecord;
        render();
        if (recordKind === 'preview' && !session.runtime.getLastPreview()) void runPreview(true);
      }
      else if (target.dataset.ljDiagTab) { tab = target.dataset.ljDiagTab; render(); }
      else if (target.dataset.ljDiagFilter) { filter = target.dataset.ljDiagFilter; render(); }
      else if (target.dataset.ljDiagReset !== undefined) {
        filter = 'all'; query = '';
        const inp = queryHost.querySelector('[data-lj-diag-query]'); if (inp) inp.value = '';
        render();
      }
      else if (target.dataset.ljDiagAction === 'preview') { const ok = await runPreview(false); if (ok) flashActionFeedback(target, '✓ 已更新', 760); }
      else if (target.dataset.ljDiagAction === 'copy-prompt') { await copyPrompt(); if (currentRecord()?.prompt) flashActionFeedback(target, '✓ 已复制'); }
      else if (target.dataset.ljDiagAction === 'copy') { await copyReport(); if (currentRecord()) flashActionFeedback(target, '✓ 已复制'); }
      else if (target.dataset.ljDiagAction === 'copy-page') { await copyText(readingText(currentRecord()), tab === 'prompt' ? '已复制注入提示词全文' : '已复制原始诊断 JSON'); flashActionFeedback(target, '✓ 已复制'); }
      else if (target.dataset.ljDiagClear !== undefined) { query = ''; renderResults(currentRecord()); queryHost.querySelector('[data-lj-diag-query]')?.focus(); }
      else if (target.dataset.ljDiagPlace) {
        const pid = target.dataset.ljDiagPlace;
        const entity = catalog.get?.(pid) || await catalog.resolve?.(pid) || { id: pid, name: pid };
        await ui.locateRegion(entity);
      }
      else if (target.dataset.ljDiagGroup) await ui.locateMaterialNode(target.dataset.ljDiagGroup);
      else if (target.dataset.ljDiagFix) {
        const pkgId = target.dataset.packageId;
        const item = packageById(pkgId);
        if (!item) {
          const row = rowData(currentRecord()).find(r => r.id === pkgId);
          if (!row?.placeId) throw new Error('此旧记录的正文包已不在当前版本');
          await ui.locateRegion(await catalog.resolve?.(row.placeId) || {id:row.placeId, name:row.name});
          return;
        }
        if (target.dataset.ljDiagFix === 'material-edit' && interfaceMode(ui) !== 'simple') {
          const entity = ui.getEntityForPackage(item.id);
          await ui.locateMaterial(entity, item.id, true);
        } else {
          await ui.locateMaterialNode(item.id);
        }
      }
      else if (target.dataset.ljDiagPackage) {
        const pkgId = target.dataset.ljDiagPackage;
        const item = packageById(pkgId);
        if (!item) {
          const row = rowData(currentRecord()).find(r => r.id === pkgId);
          if (row?.placeId) {
            const entity = catalog.get?.(row.placeId) || await catalog.resolve?.(row.placeId) || { id: row.placeId, name: row.name };
            await ui.locateRegion(entity);
            return;
          }
          throw new Error('此旧记录的正文包已不在当前版本');
        }
        const entity = catalog.get(item.placeId) || ui.getEntityForPackage(item.id) || { id: item.placeId || `package:${item.id}`, name: item.displayName, type: LABELS[item.layer], packageIds: [item.id], coordinates: null };
        await ui.openReader(entity, item.id);
      }
      else if (target.dataset.ljDiagSettings) {
        const sec = target.dataset.ljDiagSettings;
        if (sec === 'common') await ui.openSettings('common');
        else await ui.openSettings('reading', sec);
      }
    } catch (error) {
      const status = document.getElementById('diagCopyStatus');
      if (status && target.dataset.ljDiagAction?.startsWith('copy')) status.textContent = '复制未完成，可在原始 JSON 页选择文字复制。';
      ui.notify(error.message || String(error), 'error');
    }
  }

  page.addEventListener('click', action);
  const actionHost = desktop ? document.querySelector('#check11Window .check11-actions') : document.getElementById('diagActions');
  if (actionHost) {
    actionHost.innerHTML =
      `<button type="button" class="${desktop ? 'check11-action' : 'btn'}" data-lj-diag-action="preview">刷新预览</button>` +
      `<button type="button" class="${desktop ? 'check11-action' : 'btn'}" data-lj-diag-action="copy-prompt">复制注入提示词</button>` +
      `<button type="button" class="${desktop ? 'check11-action primary' : 'btn primary'}" data-lj-diag-action="copy">复制诊断 JSON</button>` +
      `<span id="diagCopyStatus" role="status"></span>`;
  }
  if (!desktop) {
    queryHost.innerHTML = `<div class="diag-filter" id="diagFilter">${filtersHtml()}</div><label class="mobile-diag-search"><span aria-hidden="true">⌕</span><input class="input" type="search" data-lj-diag-query aria-label="检索诊断名称、类型、来源或原因" placeholder="检索名称、触发词、来源或原因…"><button type="button" class="btn text" data-lj-diag-clear aria-label="清除诊断搜索" hidden>×</button></label>`;
  }

  function queryChanged(event) {
    if (!event.target.matches('[data-lj-diag-query]') || composing || event.isComposing) return;
    query = event.target.value;
    renderResults(currentRecord());
  }
  queryHost.addEventListener('compositionstart', event => { if (event.target.matches('[data-lj-diag-query]')) composing = true; });
  queryHost.addEventListener('compositionend', event => { if (!event.target.matches('[data-lj-diag-query]')) return; composing = false; queryChanged(event); });
  queryHost.addEventListener('input', queryChanged);
  if (renderInitially) render();

  return {
    render,
    onShow,
    async refreshPreviewOnReturn() {
      const ok = await runPreview(true);
      if (ok) ui.notify('已返回诊断并按最新修改重跑预览');
      return ok;
    },
  };
}
