import { placeStorageId } from './place-identities.js';
import { isPlaceNumber } from './place-numbers.js';
import { evaluateConditionWindow, validateConditions, formatWeekdaysLabel, normalizeWeekdays, WEEKDAY_ORDER, WEEKDAY_SHORT_LABELS } from './material-conditions.js';
import { createSmartTextScanner } from './smart-name-folding.js';

// LJ-PLACE-EXCLUSIVE-ENTRIES-HOOK-V1
// Reserved adapter & data contract for Place-Exclusive Conditional Entries
// (点位专属条件词条：非常驻、仅命中本地点且满足前置时段/季节/天气/触发词时生效，与公共词条库隔离).
// Stays read-safe and non-destructive until backend engine & session persistence hooks are wired.

export const PLACE_EXCLUSIVE_CONTRACT_VERSION = 1;
export const PLACE_EXCLUSIVE_STORAGE_KEY = 'placeExclusiveEntries';

const esc = value => String(value ?? '').replace(/[&<>"']/g, ch => ({
  '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
})[ch]);

const WEATHER_LABELS = {
  clear: '晴朗', cloudy: '阴天／多云', rain: '下雨', light_rain: '小雨',
  steady_rain: '持续降雨', heavy_rain: '大雨／雷雨', snow: '降雪',
  light_snow: '小雪', heavy_snow: '大雪', snow_cover: '积雪',
  typhoon_approach: '台风前夕', typhoon: '台风天气', post_typhoon: '台风过后',
  strong_wind: '强风', not_raining: '停雨后',
};

export function normalizePlaceExclusiveEntry(raw = {}, fallbackPlaceId = '', { allowWithdrawn = false, defaultSource = '' } = {}) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const id = String(raw.id || '').trim();
  const placeId = String(raw.placeId || fallbackPlaceId || '').trim();
  if (!id) return null;
  if (raw.withdrawn === true) {
    if (!allowWithdrawn) return null;
    return {
      id,
      placeId,
      title: String(raw.title || raw.name || id).trim(),
      withdrawn: true,
      ...(raw.updatedAt ? { updatedAt: String(raw.updatedAt) } : {}),
    };
  }
  if (allowWithdrawn && (raw.stateOnly === true || (raw.source === 'author' && raw.enabled === false && raw.customized !== true))) {
    return { id, stateOnly: true, enabled: raw.enabled !== false };
  }
  const title = String(raw.title || raw.name || '').trim();
  if (!title) return null;
  const cond = raw.conditions && typeof raw.conditions === 'object' && !Array.isArray(raw.conditions) ? raw.conditions : {};
  const months = Array.isArray(cond.months)
    ? [...new Set(cond.months.map(Number).filter(m => Number.isInteger(m) && m >= 1 && m <= 12))]
    : [];
  const monthParts = Array.isArray(cond.monthParts)
    ? [...new Set(cond.monthParts.map(Number).filter(p => [0, 1, 2].includes(p)))]
    : [];
  const weekdays = normalizeWeekdays(cond.weekdays);
  const weatherTypes = Array.isArray(cond.weatherTypes)
    ? [...new Set(cond.weatherTypes.map(v => String(v || '').trim()).filter(Boolean))]
    : [];
  const activationKeywords = Array.isArray(raw.activationKeywords)
    ? [...new Set(raw.activationKeywords.map(v => String(v || '').trim()).filter(Boolean))]
    : [];
  const source = raw.source === 'author' || defaultSource === 'author' ? 'author' : '';
  return {
    id,
    placeId,
    title,
    enabled: raw.enabled !== false,
    conditions: {
      ...(months.length ? { months } : {}),
      ...(monthParts.length ? { monthParts } : {}),
      ...(cond.daysOfMonth?.length ? { daysOfMonth:[...new Set(cond.daysOfMonth)].sort((a,b)=>a-b) } : {}),
      ...(weekdays.length ? { weekdays } : {}),
      ...(cond.startDate ? { startDate: String(cond.startDate).trim() } : {}),
      ...(cond.endDate ? { endDate: String(cond.endDate).trim() } : {}),
      ...(cond.startTime ? { startTime: String(cond.startTime).trim() } : {}),
      ...(cond.endTime ? { endTime: String(cond.endTime).trim() } : {}),
      ...(weatherTypes.length ? { weatherTypes } : {}),
    },
    activationKeywords,
    ...(Array.isArray(raw.supersededEventIds) ? {supersededEventIds:[...new Set(raw.supersededEventIds.filter(id=>typeof id==='string' && id.trim()))]} : {}),
    body: typeof raw.body === 'string' ? raw.body : '',
    ...(source ? { source } : {}),
    ...(raw.customized === true ? { customized: true } : {}),
    ...(raw.updatedAt ? { updatedAt: String(raw.updatedAt) } : {}),
  };
}

export function normalizePlaceExclusiveMap(rawMap = {}, options = {}) {
  if (!rawMap || typeof rawMap !== 'object' || Array.isArray(rawMap)) return {};
  const output = {};
  for (const [placeId, list] of Object.entries(rawMap)) {
    if (!isPlaceNumber(placeId)) continue;
    const items = Array.isArray(list) ? list : Object.values(list || {});
    const normalized = items.map(item => normalizePlaceExclusiveEntry(item, placeId, options)).filter(Boolean);
    if (normalized.length) output[placeId] = normalized;
  }
  return output;
}

export function normalizePlaceExclusiveOverlayMap(rawMap = {}) {
  return normalizePlaceExclusiveMap(rawMap, { allowWithdrawn: true });
}

export function sameExclusiveEntryContent(left, right, { ignoreEnabled = false } = {}) {
  if (!left || !right) return false;
  const a = normalizePlaceExclusiveEntry(left, left.placeId || '');
  const b = normalizePlaceExclusiveEntry(right, right.placeId || '');
  if (!a || !b) return false;
  return a.title === b.title &&
    (ignoreEnabled || a.enabled === b.enabled) &&
    a.body === b.body &&
    JSON.stringify(a.conditions) === JSON.stringify(b.conditions) &&
    JSON.stringify(a.supersededEventIds || []) === JSON.stringify(b.supersededEventIds || []) &&
    JSON.stringify(a.activationKeywords) === JSON.stringify(b.activationKeywords);
}

export function mergePlaceExclusiveEntriesForPlace(placeId, authorList = [], userOverlayList = []) {
  const pid = String(placeId || '').trim();
  const authItems = (Array.isArray(authorList) ? authorList : Object.values(authorList || {}))
    .map(item => normalizePlaceExclusiveEntry(item, pid, { defaultSource: 'author' }))
    .filter(Boolean);
  const userItems = (Array.isArray(userOverlayList) ? userOverlayList : Object.values(userOverlayList || {}))
    .map(item => normalizePlaceExclusiveEntry(item, pid, { allowWithdrawn: true }))
    .filter(Boolean);
  if (!authItems.length) return userItems.filter(item => !item.withdrawn && !item.stateOnly);
  if (!userItems.length) return authItems;
  const authIds = new Set(authItems.map(item => item.id));
  const userById = new Map(userItems.map(item => [item.id, item]));
  const merged = [];
  for (const auth of authItems) {
    const over = userById.get(auth.id);
    if (!over) {
      merged.push(auth);
      continue;
    }
    if (over.withdrawn) continue;
    if (over.stateOnly) {
      merged.push({ ...auth, enabled: over.enabled });
      continue;
    }
    const customized = !sameExclusiveEntryContent(auth, over, { ignoreEnabled: true });
    const nextItem = { ...over, source: 'author' };
    if (customized) nextItem.customized = true;
    else delete nextItem.customized;
    merged.push(nextItem);
  }
  for (const userItem of userItems) {
    if (userItem.withdrawn || userItem.stateOnly || authIds.has(userItem.id)) continue;
    const clean = { ...userItem };
    delete clean.source;
    delete clean.customized;
    merged.push(clean);
  }
  return merged;
}

export function mergePlaceExclusiveMaps(authorMap = {}, userOverlayMap = {}) {
  const aValid = authorMap && typeof authorMap === 'object' && !Array.isArray(authorMap) ? authorMap : {};
  const uValid = userOverlayMap && typeof userOverlayMap === 'object' && !Array.isArray(userOverlayMap) ? userOverlayMap : {};
  const pids = new Set([...Object.keys(aValid), ...Object.keys(uValid)].filter(isPlaceNumber));
  const output = {};
  for (const pid of pids) {
    const merged = mergePlaceExclusiveEntriesForPlace(pid, aValid[pid], uValid[pid]);
    if (merged.length) output[pid] = merged;
  }
  return output;
}

export function computeUserExclusiveOverlayForPlace(placeId, authorList = [], desiredActiveList = []) {
  const pid = String(placeId || '').trim();
  const authItems = (Array.isArray(authorList) ? authorList : Object.values(authorList || {}))
    .map(item => normalizePlaceExclusiveEntry(item, pid, { defaultSource: 'author' }))
    .filter(Boolean);
  const desiredItems = (Array.isArray(desiredActiveList) ? desiredActiveList : Object.values(desiredActiveList || {}))
    .map(item => normalizePlaceExclusiveEntry(item, pid))
    .filter(Boolean);
  if (!authItems.length) {
    return desiredItems.filter(item => !item.withdrawn).map(item => {
      const clean = { ...item };
      delete clean.source;
      delete clean.customized;
      return clean;
    });
  }
  const authIds = new Set(authItems.map(item => item.id));
  const desiredById = new Map(desiredItems.map(item => [item.id, item]));
  const delta = [];
  for (const auth of authItems) {
    const target = desiredById.get(auth.id);
    if (!target || target.withdrawn) {
      delta.push({ id: auth.id, placeId: pid, title: auth.title, withdrawn: true });
      continue;
    }
    if (!sameExclusiveEntryContent(auth, target)) {
      const customized = !sameExclusiveEntryContent(auth, target, { ignoreEnabled: true });
      delta.push(customized ? { ...target, source: 'author', customized: true } : { id: auth.id, enabled: target.enabled, stateOnly: true });
    }
  }
  for (const item of desiredItems) {
    if (item.withdrawn || authIds.has(item.id)) continue;
    const clean = { ...item };
    delete clean.source;
    delete clean.customized;
    delta.push(clean);
  }
  return delta;
}

export function placeExclusiveCapability(ui) {
  const engine = ui?.engine || ui?.bridge?.session?.engine;
  const runtime = ui?.bridge?.session?.runtime;
  const engineReady = Boolean(
    engine?.supportsPlaceExclusiveEntries ||
    typeof engine?.placeExclusiveEntriesFor === 'function' ||
    typeof engine?.evaluatePlaceExclusiveEntries === 'function'
  );
  const writeReady = Boolean(
    typeof runtime?.savePlaceExclusiveEntries === 'function' ||
    typeof runtime?.openPlaceExclusiveEditor === 'function'
  );
  return {
    contractVersion: PLACE_EXCLUSIVE_CONTRACT_VERSION,
    storageKey: PLACE_EXCLUSIVE_STORAGE_KEY,
    engineReady,
    writeReady,
    ready: engineReady && writeReady,
  };
}

export function resolveExclusivePlaceId(ui, entity) {
  if (!entity) return '';
  const data = (ui?.engine || ui?.bridge?.session?.engine)?.data;
  return (data ? placeStorageId(entity, data) : '') || entity.id || '';
}

export function listPlaceExclusiveEntries(ui, entity) {
  if (!entity || entity.browseOnly) return [];
  const engine = ui?.engine || ui?.bridge?.session?.engine;
  const storeData = ui?.bridge?.store?.read?.() || {};
  const placeId = resolveExclusivePlaceId(ui, entity);
  if (typeof engine?.placeExclusiveEntriesFor === 'function') {
    const rows = engine.placeExclusiveEntriesFor(entity, storeData) || [];
    return rows.map(item => normalizePlaceExclusiveEntry(item, placeId)).filter(Boolean);
  }
  return mergePlaceExclusiveEntriesForPlace(
    placeId,
    entity.exclusiveEntries || [],
    storeData?.[PLACE_EXCLUSIVE_STORAGE_KEY]?.[placeId] || []
  );
}

export function exclusiveEntryConditionText(entry) {
  if (!entry) return '';
  const c = entry.conditions || {};
  const parts = [];
  if (c.months?.length) parts.push(`${c.months.join('、')}月`);
  if (c.monthParts?.length) parts.push(c.monthParts.map(p => ['上旬', '中旬', '下旬'][p]).filter(Boolean).join('、'));
  if (c.startDate && c.endDate) parts.push(`${c.startDate}至${c.endDate}`);
  if (c.weekdays?.length) parts.push(formatWeekdaysLabel(c.weekdays));
  if (c.daysOfMonth?.length) parts.push('每月'+c.daysOfMonth.join('、')+'日');
  if (c.startTime && c.endTime) parts.push(`${c.startTime}–${c.endTime}`);
  if (c.weatherTypes?.length) parts.push(c.weatherTypes.map(w => WEATHER_LABELS[w] || w).join('／'));
  if (entry.activationKeywords?.length) parts.push(`触发词×${entry.activationKeywords.length}`);
  return parts.length ? parts.join(' · ') : '命中本地点时按设定条件触发';
}

export const exclusiveBodyChars = entry => String(entry.body || '').trim().length;
export function renderPlaceExclusiveSection(ui, entity, { context = 'detail', simple = false, entries = listPlaceExclusiveEntries(ui, entity) } = {}) {
  if (!entity || entity.browseOnly) return '';
  if (simple && !entries.length) return '';
  const cap = placeExclusiveCapability(ui);
  const placeId = resolveExclusivePlaceId(ui, entity);

  const badgeHTML = entries.length
    ? `<span class="lj-exclusive-badge is-count">${entries.length} 条 · 共 ${entries.reduce((sum, item) => sum + exclusiveBodyChars(item), 0)}字</span>`
    : cap.ready
      ? '<span class="lj-exclusive-badge">暂无</span>'
      : '<span class="lj-exclusive-badge is-reserved" title="前端数据契约与展示槽位已就绪，待底层引擎接入点位专属条件词条判定逻辑后自动开放">接口预留 · 待引擎接入</span>';

  const actionHTML = simple
    ? ''
    : cap.ready
      ? `<button type="button" class="lj-button is-accent lj-mini-act" data-exclusive-action="create" data-place-id="${esc(placeId)}">＋新增专属词条</button>`
      : `<button type="button" class="lj-button lj-mini-act is-reserved-hook" data-exclusive-action="reserved-info" data-place-id="${esc(placeId)}" title="查看点位专属条件词条预留接口说明">＋专属词条（待接入）</button>`;

  const listHTML = entries.length
    ? `<ul class="lj-exclusive-list">${entries.map(item => {
      const condText = exclusiveEntryConditionText(item);
      const bodyLen = exclusiveBodyChars(item);
      const editBtn = !simple && cap.ready
        ? `<button type="button" class="lj-button lj-mini-act" data-exclusive-action="edit" data-place-id="${esc(placeId)}" data-entry-id="${esc(item.id)}">编辑</button>`
        : '';
      const sourcePrefix = item.source === 'author' ? (item.customized ? '自带已改 · ' : '自带 · ') : '个人 · ';
      const controls = editBtn && context==='detail'
        ? editBtn + '<button type="button" class="lj-button lj-mini-act" data-exclusive-action="toggle" data-entry-id="'+esc(item.id)+'">'+(item.enabled===false?'恢复':'暂停')+'</button>' : editBtn;
      const pills = condText.split(' · ').map(text=>'<span class="lj-exclusive-cond">'+esc(text)+'</span>').join('');
      const body = context==='detail' ? '<p class="lj-exclusive-prose">'+esc(item.body || '尚无正文')+'</p>' : '';
      return '<li class="lj-exclusive-item'+(item.enabled===false?' is-paused':'')+'" data-exclusive-entry="'+esc(item.id)+'" tabindex="-1"><div class="lj-exclusive-item-main"><span class="lj-exclusive-item-caption"><strong>'+esc(item.title)+'</strong><span class="lj-exclusive-char-tag">'+sourcePrefix+bodyLen+'字</span></span><span class="lj-exclusive-tools">'+controls+'</span></div><div class="lj-exclusive-conditions">'+pills+'</div>'+(item.enabled===false?'<small>已暂停</small>':'')+body+'</li>';
    }).join('')}</ul>`
    : `<p class="lj-exclusive-note">非常驻 · 仅命中本地点且满足前置时段／天气／触发词时生效，留在本地点名下，不混入公共「词条」库${cap.ready ? '。' : '（前端接口已预留，待引擎接入判定后启用）。'}</p>`;

  const withdrawn = simple ? [] : (ui.bridge.store?.read?.()?.[PLACE_EXCLUSIVE_STORAGE_KEY]?.[placeId] || []).filter(item => item.withdrawn);
  const restoreRows = withdrawn.length ? '<details class="lj-withdrawn"><summary>已撤下 ' + withdrawn.length + ' 条自带词条 · 展开恢复</summary>' +
    withdrawn.map(item => '<div class="lj-withdrawn-row"><span>' + esc(item.title || item.id) + '</span><button type="button" data-exclusive-action="restore" data-entry-id="' + esc(item.id) + '" data-place-id="' + esc(placeId) + '">恢复</button></div>').join('') + '</details>' : '';
  return `<section class="lj-exclusive-card" data-exclusive-section="${esc(context)}" data-exclusive-ready="${cap.ready}">` +
    `<header class="lj-exclusive-head"><div class="lj-exclusive-title"><strong>点位专属条件词条</strong>${badgeHTML}</div>${actionHTML}</header>` +
    `${listHTML}${restoreRows}</section>`;
}

export async function handlePlaceExclusiveAction(ui, buttonNode, entity) {
  if (!buttonNode) return false;
  const cmd = buttonNode.dataset.exclusiveAction;
  if (!cmd) return false;
  const cap = placeExclusiveCapability(ui);
  const runtime = ui?.bridge?.session?.runtime;
  if (cmd === 'reserved-info' || !cap.ready) {
    ui?.notify?.('点位专属条件词条前端接口已预留（独立归属本地点、不入公共词条库），待引擎接入条件判定后开放编辑。');
    return true;
  }
  if (cmd === 'create' && typeof runtime?.openPlaceExclusiveEditor === 'function') {
    return runtime.openPlaceExclusiveEditor(entity, null, buttonNode.ownerDocument);
  }
  if (cmd === 'edit' && typeof runtime?.openPlaceExclusiveEditor === 'function') {
    return runtime.openPlaceExclusiveEditor(entity, buttonNode.dataset.entryId || null, buttonNode.ownerDocument);
  }
  if (cmd === 'toggle') {
    const placeId = resolveExclusivePlaceId(ui, entity);
    const rows = listPlaceExclusiveEntries(ui, entity).map(item => item.id === buttonNode.dataset.entryId ? {...item,enabled:item.enabled===false} : item);
    await runtime.savePlaceExclusiveEntries(placeId,rows);
    return true;
  }
  if (cmd === 'restore') {
    return runtime.restoreWithdrawnExclusive(buttonNode.dataset.placeId, buttonNode.dataset.entryId);
  }
  return false;
}


export function matchPlaceExclusiveEntry(entry, storyState = {}, messageTexts = [], options = {}) {
  if (!entry || entry.enabled === false) return { matched: false, reason: 'disabled' };
  const body = String(entry.body || '').trim();
  if (!body) return { matched: false, reason: 'empty_body' };
  const c = entry.conditions || {};
  try { validateConditions(c); } catch { return { matched: false, reason: 'invalid_condition' }; }

  const dated=['months','monthParts','weekdays','daysOfMonth','startDate','endDate'].some(key=>c[key]?.length);
  const window = evaluateConditionWindow(c, storyState, {...options,allowUnknownWeather:dated});
  if (!window.matched) return window;
  if (Array.isArray(entry.activationKeywords) && entry.activationKeywords.length) {
    const records = (messageTexts || []).map(item =>
      typeof item === 'string' ? { text: item, entry: null } : { text: String(item?.text ?? ''), entry: item }
    ).filter(r => r.text.trim().length > 0);
    for (const rec of records) {
      const scanner = createSmartTextScanner([rec.text]);
      const hit = entry.activationKeywords.find(kw => kw && scanner.hasMatch(kw));
      if (hit) return { ...window, trigger: hit, entry: rec.entry };
    }
    return { matched: false, reason: 'keyword_mismatch' };
  }
  return { ...window, trigger: null, entry: null };
}

const openEditors = new WeakMap();

// LJ-R12-EXCLUSIVE: keep the form in the window that owns the place and its theme.
const exclusiveTimePresets = {
  '白天':['09:00','17:00'],'傍晚':['17:00','20:00'],'夜间':['18:00','23:00'],'跨夜':['22:00','05:00'],'清空':['','']
};
const exclusiveOptions = {
  months: Array.from({length:12}, (_,i) => [i+1, (i+1)+'月']),
  monthParts: ['上旬','中旬','下旬'].map((label,i) => [i,label]),
  weekdays: WEEKDAY_ORDER.map(day => [day,WEEKDAY_SHORT_LABELS[day]]),
  weatherTypes: Object.entries(WEATHER_LABELS),
};
const exclusivePresets = {
  months: {'春':[3,4,5],'夏':[6,7,8],'秋':[9,10,11],'冬':[12,1,2],'清空':[]},
  monthParts:{'清空':[]}, weekdays:{'平日':[1,2,3,4,5],'周末':[6,0],'清空':[]}, weatherTypes:{'清空':[]},
};

function exclusivePicker(key,label,conditions) {
  const presets=Object.keys(exclusivePresets[key]).map(name => '<button type="button" class="lj-button" data-ex-preset="'+name+'">'+name+'</button>').join('');
  const pills=exclusiveOptions[key].map(([value,name]) => '<button type="button" class="lj-button" data-ex-choice="'+value+'" aria-pressed="'+Boolean(conditions[key]?.includes(value))+'">'+esc(name)+'</button>').join('');
  return '<fieldset class="lj-ex-choices" data-ex-group="'+key+'"><legend>'+label+'</legend><div class="lj-ex-presets">'+presets+'</div><div class="lj-ex-pills">'+pills+'</div></fieldset>';
}

export function openPlaceExclusiveModal({ doc, entity, entryId=null, existingEntries=[], authorEntries=[], publicEvents=[], onSave }) {
  if (!doc?.body || !entity) return Promise.resolve(false);
  openEditors.get(doc)?.(false);
  const current=existingEntries.find(item=>item.id===entryId), base=authorEntries.find(item=>item.id===entryId);
  const c=current?.conditions||{}, opener=doc.activeElement;
  const wrap=doc.createElement('div');
  wrap.id='lj-place-exclusive-editor';
  wrap.setAttribute('data-lj-exclusive-modal','');
  const field=(label,key,type,value='',extra='')=>'<label>'+label+'<input data-ex-'+key+' type="'+type+'" value="'+esc(value)+'" '+extra+'></label>';
  const replacements = new Set(current?.supersededEventIds || []);
  const eventLabels = new Map(publicEvents.map(row=>[row.officialEventSourceId || row.id,row.title]));
  const selectedEvents = () => [...replacements].map(id=>'<button type="button" class="lj-button" data-ex-remove-event="'+esc(id)+'" aria-label="移除 '+esc(eventLabels.get(id)||id)+'">'+esc(eventLabels.get(id)||id)+' ×</button>').join('');
  const timeShortcuts=Object.keys(exclusiveTimePresets).map(name=>'<button type="button" class="lj-button" data-ex-time="'+name+'">'+name+'</button>').join('');
  wrap.innerHTML='<section class="lj-ex-dialog" role="dialog" aria-modal="true" aria-labelledby="lj-ex-heading">'+
    '<header><h2 id="lj-ex-heading">'+(current?'编辑':'新增')+'专属条件词条</h2><span>'+esc(entity.name||entity.id)+'</span></header>'+
    '<div class="lj-ex-scroll">'+field('标题','title','text',current?.title)+
    '<label>正文<textarea data-ex-body rows="4">'+esc(current?.body||'')+'</textarea></label>'+
    '<label>有效触发词（每行一个）<textarea data-ex-kw rows="2">'+esc((current?.activationKeywords||[]).join('\n'))+'</textarea></label>'+
    exclusivePicker('months','限定月份',c)+exclusivePicker('monthParts','限定旬',c)+
    '<div class="lj-ex-pair">'+field('开始月日','start-date','text',c.startDate,'placeholder="MM-DD"')+field('结束月日','end-date','text',c.endDate,'placeholder="MM-DD"')+'</div>'+
    exclusivePicker('weekdays','限定星期',c)+field('每月固定日期','month-days','text',(c.daysOfMonth || []).join('、'),'placeholder="例如 1、15、28"')+
    '<fieldset><legend>限定时段</legend><div class="lj-ex-pair">'+field('开始时刻','start','time',c.startTime)+field('结束时刻','end','time',c.endTime)+'</div>'+
    '<div class="lj-ex-presets">'+timeShortcuts+'</div></fieldset>'+exclusivePicker('weatherTypes','限定天气（不选即不限）',c)+
    '<fieldset class="lj-ex-replacements"><legend>本条激活时自动替代的同题公共节庆</legend><div data-ex-selected-events>'+selectedEvents()+'</div>'+
    '<input type="search" data-ex-event-query placeholder="搜索节庆名称" aria-label="搜索节庆名称"><div data-ex-event-results></div></fieldset>'+
    '<label class="lj-ex-enabled"><input type="checkbox" data-ex-enabled '+(current?.enabled===false?'':'checked')+'>启用这条词条</label></div>'+
    '<div class="lj-exclusive-error" role="alert"></div><footer>'+
    (current?'<button class="lj-button" type="button" data-ex-delete>'+(base?'撤下':'删除')+'</button>':'')+
    (current?.customized&&base?'<button class="lj-button" type="button" data-ex-restore>恢复原稿</button>':'')+
    '<button class="lj-button" type="button" data-ex-cancel>取消</button><button class="lj-button is-accent" type="button" data-ex-save>保存</button></footer></section>';
  const get=key=>wrap.querySelector('[data-ex-'+key+']');
  const banner=wrap.querySelector('[role="alert"]');
  return new Promise(resolve=>{
    function close(value) {
      doc.removeEventListener('keydown',onKey,true);
      openEditors.delete(doc);wrap.remove();if(opener?.isConnected)opener.focus({preventScroll:true});resolve(value);
    }
    function onKey(ev) {
      if(ev.key==='Escape'){ev.preventDefault();ev.stopPropagation();close(false);}
    }
    async function save(list) {
      const primary=get('save');
      if(primary.disabled)return;
      primary.disabled=true;
      try {await onSave(list);close(true);} catch(error){banner.textContent='保存失败：'+error.message;primary.disabled=false;}
    }
    function filterEvents() {
      const query=get('event-query').value.trim().toLocaleLowerCase();
      get('event-results').innerHTML=query ? [...eventLabels].filter(([id,name])=>!replacements.has(id) && (id+' '+name).toLocaleLowerCase().includes(query)).slice(0,15)
        .map(([id,name])=>'<button type="button" class="lj-button" data-ex-add-event="'+esc(id)+'">'+esc(name)+'</button>').join('') : '';
    }
    wrap.addEventListener('input',ev=>{if(ev.target.hasAttribute('data-ex-event-query')) filterEvents();});
    wrap.addEventListener('click',async ev=>{
      const btn=ev.target.closest('button');
      if(ev.target===wrap||btn?.hasAttribute('data-ex-cancel')){close(false);return;}
      if(!btn)return;
      if(btn.hasAttribute('data-ex-add-event') || btn.hasAttribute('data-ex-remove-event')) {
        if(btn.dataset.exAddEvent) replacements.add(btn.dataset.exAddEvent); else replacements.delete(btn.dataset.exRemoveEvent);
        get('selected-events').innerHTML=selectedEvents(); filterEvents(); return;
      }
      const group=btn.closest('[data-ex-group]'),key=group?.dataset.exGroup;
      if(btn.hasAttribute('data-ex-choice')){btn.setAttribute('aria-pressed',String(btn.getAttribute('aria-pressed')!=='true'));return;}
      if(btn.hasAttribute('data-ex-preset')){
        const active=exclusivePresets[key][btn.dataset.exPreset].map(String);
        for(const option of group.querySelectorAll('[data-ex-choice]'))option.setAttribute('aria-pressed',String(active.includes(option.dataset.exChoice)));
        return;
      }
      if(btn.hasAttribute('data-ex-time')){[get('start').value,get('end').value]=exclusiveTimePresets[btn.dataset.exTime];return;}
      if(btn.hasAttribute('data-ex-delete')){await save(existingEntries.filter(item=>item.id!==entryId));return;}
      if(btn.hasAttribute('data-ex-restore')&&base){await save(existingEntries.map(item=>item.id===entryId?base:item));return;}
      if(!btn.hasAttribute('data-ex-save'))return;
      const title=get('title').value.trim();
      if(!title){banner.textContent='请填写词条标题';get('title').focus();return;}
      const conditions={startDate:get('start-date').value.trim(),endDate:get('end-date').value.trim(),startTime:get('start').value,endTime:get('end').value};
      const monthDays=get('month-days').value.trim();
      if(monthDays)conditions.daysOfMonth=monthDays.split(/[，,、\s]+/u).map(Number);
      for(const [name,options] of Object.entries(exclusiveOptions)){
        const selected=[...wrap.querySelectorAll('[data-ex-group="'+name+'"] [aria-pressed="true"]')].map(pill=>pill.dataset.exChoice);
        conditions[name]=options.filter(([value])=>selected.includes(String(value))).map(([value])=>value);
      }
      // Older author packs may contain other registered weather IDs. Keep those on a round trip.
      for(const id of c.weatherTypes || [])if(!Object.hasOwn(WEATHER_LABELS,id))conditions.weatherTypes.push(id);
      try {validateConditions(conditions);}catch(error){banner.textContent=error.message;get(error.message.includes('月日')?'end-date':'end').focus();return;}
      const item=normalizePlaceExclusiveEntry({...current,id:current?.id||'pex_'+Date.now().toString(36),placeId:entity.id,title,
        enabled:get('enabled').checked,conditions,activationKeywords:get('kw').value.split(/\r?\n/).map(s=>s.trim()).filter(Boolean),
        supersededEventIds:[...replacements],body:get('body').value,updatedAt:new Date().toISOString()},entity.id);
      await save(current?existingEntries.map(row=>row.id===entryId?item:row):[...existingEntries,item]);
    });
    doc.addEventListener('keydown',onKey,true);openEditors.set(doc,close);doc.body.append(wrap);get('title').focus();
  });
}
