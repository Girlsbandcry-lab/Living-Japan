import { placeStorageId } from './place-identities.js';
import { isPlaceNumber } from './place-numbers.js';
import { clock, monthDay, validateConditions, formatWeekdaysLabel, normalizeWeekdays, weekdayMatches, WEEKDAY_ORDER, WEEKDAY_SHORT_LABELS } from './material-conditions.js';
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
      ...(weekdays.length ? { weekdays } : {}),
      ...(cond.startDate ? { startDate: String(cond.startDate).trim() } : {}),
      ...(cond.endDate ? { endDate: String(cond.endDate).trim() } : {}),
      ...(cond.startTime ? { startTime: String(cond.startTime).trim() } : {}),
      ...(cond.endTime ? { endTime: String(cond.endTime).trim() } : {}),
      ...(weatherTypes.length ? { weatherTypes } : {}),
    },
    activationKeywords,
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
  if (c.startTime && c.endTime) parts.push(`${c.startTime}–${c.endTime}`);
  if (c.weatherTypes?.length) parts.push(c.weatherTypes.map(w => WEATHER_LABELS[w] || w).join('／'));
  if (entry.activationKeywords?.length) parts.push(`触发词×${entry.activationKeywords.length}`);
  return parts.length ? parts.join(' · ') : '命中本地点时按设定条件触发';
}

export function renderPlaceExclusiveSection(ui, entity, { context = 'detail', simple = false } = {}) {
  if (!entity || entity.browseOnly) return '';
  const entries = listPlaceExclusiveEntries(ui, entity);
  if (simple && !entries.length) return '';
  const cap = placeExclusiveCapability(ui);
  const placeId = resolveExclusivePlaceId(ui, entity);

  const badgeHTML = entries.length
    ? `<span class="lj-exclusive-badge is-count">${entries.length} 条</span>`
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
      const bodyLen = String(item.body || '').trim().length;
      const editBtn = !simple && cap.ready
        ? `<button type="button" class="lj-button lj-mini-act" data-exclusive-action="edit" data-place-id="${esc(placeId)}" data-entry-id="${esc(item.id)}">编辑</button>`
        : '';
      const sourceTag = item.source === 'author' ? (item.customized ? ' · 自带（已改）' : ' · 自带') : '';
      return `<li class="lj-exclusive-item${item.enabled === false ? ' is-paused' : ''}"><div class="lj-exclusive-item-main"><strong>${esc(item.title)}</strong><span class="lj-exclusive-cond">${esc(condText)}</span><small class="lj-meta">${bodyLen ? `${bodyLen} 字` : '待补正文'}${sourceTag}${item.enabled === false ? ' · 已暂停' : ''}</small></div>${editBtn}</li>`;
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
    return runtime.openPlaceExclusiveEditor(entity, null);
  }
  if (cmd === 'edit' && typeof runtime?.openPlaceExclusiveEditor === 'function') {
    return runtime.openPlaceExclusiveEditor(entity, buttonNode.dataset.entryId || null);
  }
  if (cmd === 'restore') {
    return runtime.restoreWithdrawnExclusive(buttonNode.dataset.placeId, buttonNode.dataset.entryId);
  }
  return false;
}


function statedWeekdays({ weekday, date } = {}) {
  const exactWeekday = weekday?.exact ?? (Number.isInteger(weekday) ? weekday : null);
  return weekday?.weekdays?.length ? weekday.weekdays
    : Number.isInteger(exactWeekday) ? [exactWeekday]
    : date?.weekdays?.length ? date.weekdays
    : [date?.weekday].filter(Number.isInteger);
}

function preciseWeekdayInRange({ year, month, day }, storyState) {
  const candidates = statedWeekdays(storyState);
  const precision = storyState.date?.precision;
  if (candidates.length < 2 || (precision && precision !== 'day') ||
      !Number.isInteger(year) || year < 1 || !Number.isInteger(month) || !Number.isInteger(day)) return null;
  const exact = new Date(0);
  exact.setUTCFullYear(year, month - 1, day);
  if (exact.getUTCFullYear() !== year || exact.getUTCMonth() + 1 !== month || exact.getUTCDate() !== day) return null;
  const weekday = exact.getUTCDay();
  return candidates.includes(weekday) ? weekday : null;
}

function previousCalendarDates({ year, month, day, monthPart }, storyState) {
  if (!Number.isInteger(month) || month < 1 || month > 12) return [];
  const knownYear = Number.isInteger(year) && year > 0;
  const knownDay = Number.isInteger(day);
  const days = [];
  const weekdays = statedWeekdays(storyState);
  for (const candidateYear of knownYear ? [year] : [2000, 2001]) {
    const cursor = new Date(0);
    cursor.setUTCFullYear(candidateYear, month, 0);
    const monthEnd = cursor.getUTCDate();
    const first = knownDay ? day : [1, 11, 21][monthPart] ?? 1;
    const last = knownDay ? day : [10, 20, monthEnd][monthPart] ?? monthEnd;
    for (let current = Math.max(first, 1); current <= Math.min(last, monthEnd); current++) {
      cursor.setUTCFullYear(candidateYear, month - 1, current);
      if (knownYear && !knownDay && weekdays.length && !weekdays.includes(cursor.getUTCDay())) continue;
      cursor.setUTCDate(current - 1);
      const previousDay = cursor.getUTCDate();
      days.push({ month: cursor.getUTCMonth() + 1, day: previousDay, monthPart: previousDay <= 10 ? 0 : previousDay <= 20 ? 1 : 2 });
    }
  }
  return days;
}

export function matchPlaceExclusiveEntry(entry, storyState = {}, messageTexts = []) {
  if (!entry || entry.enabled === false) return { matched: false, reason: 'disabled' };
  const body = String(entry.body || '').trim();
  if (!body) return { matched: false, reason: 'empty_body' };
  const c = entry.conditions || {};
  try { validateConditions(c); } catch { return { matched: false, reason: 'invalid_condition' }; }

  const sMin = clock(c.startTime), eMin = clock(c.endTime);
  const curMin = Number.isFinite(storyState?.clockEndpoint?.minutes) ? storyState.clockEndpoint.minutes
    : Number.isFinite(storyState?.time?.minutes) ? storyState.time.minutes
    : Number.isFinite(storyState?.minutes) ? storyState.minutes
    : (Number.isInteger(storyState?.hour) ? storyState.hour * 60 + Number(storyState.minute || 0) : null);
  // LJ-PLACE-OVERNIGHT-20261129: this window's early hours belong to its previous evening.
  const crossesMidnight = sMin !== null && eMin !== null && sMin > eMin;
  const earlyHours = crossesMidnight && Number.isFinite(curMin) && curMin <= eMin;
  const day = Number(storyState?.date?.day ?? storyState?.day);
  const currentDate = {
    year: Number(storyState?.date?.year ?? storyState?.year),
    month: Number(storyState?.date?.month ?? storyState?.month),
    day,
    monthPart: Number.isInteger(day) ? (day <= 10 ? 0 : day <= 20 ? 1 : 2) : Number(storyState?.date?.monthPart ?? storyState?.monthPart),
  };
  const dates = earlyHours && (c.months?.length || c.monthParts?.length || c.startDate)
    ? previousCalendarDates(currentDate, storyState || {}) : [currentDate];
  if (c.months?.length && (!dates.length || !dates.every(date => c.months.includes(date.month)))) {
    return { matched: false, reason: 'month_mismatch' };
  }
  if (c.monthParts?.length && (!dates.length || !dates.every(date => c.monthParts.includes(date.monthPart)))) {
    return { matched: false, reason: 'month_part_mismatch' };
  }
  const weekdays = earlyHours ? c.weekdays?.map(day => (day + 1) % 7) : c.weekdays;
  if (weekdays?.length) {
    const preciseWeekday = crossesMidnight ? preciseWeekdayInRange(currentDate, storyState || {}) : null;
    const weekdayEvidence = preciseWeekday === null ? storyState : { weekday: preciseWeekday };
    if (!weekdayMatches(weekdays, weekdayEvidence)) return { matched: false, reason: 'weekday_mismatch' };
  }
  if (c.startDate && c.endDate) {
    const sOrd = monthDay(c.startDate), eOrd = monthDay(c.endDate);
    const matches = dates.length && dates.every(date => {
      if (!Number.isInteger(date.month) || !Number.isInteger(date.day)) return false;
      const curOrd = date.month * 100 + date.day;
      return sOrd <= eOrd ? curOrd >= sOrd && curOrd <= eOrd : curOrd >= sOrd || curOrd <= eOrd;
    });
    if (!matches) return { matched: false, reason: 'date_window_mismatch' };
  }
  if (sMin !== null && eMin !== null) {
    const matches = Number.isFinite(curMin) && (sMin <= eMin ? curMin >= sMin && curMin <= eMin : curMin >= sMin || earlyHours);
    if (!matches) return { matched: false, reason: 'time_window_mismatch' };
  }
  if (Array.isArray(c.weatherTypes) && c.weatherTypes.length) {
    const curW = String(storyState?.weather?.type ?? storyState?.weather?.id ?? storyState?.weatherType ?? storyState?.weather ?? '').trim();
    if (!curW || !c.weatherTypes.includes(curW)) return { matched: false, reason: 'weather_mismatch' };
  }
  if (Array.isArray(entry.activationKeywords) && entry.activationKeywords.length) {
    const records = (messageTexts || []).map(item =>
      typeof item === 'string' ? { text: item, entry: null } : { text: String(item?.text ?? ''), entry: item }
    ).filter(r => r.text.trim().length > 0);
    for (const rec of records) {
      const scanner = createSmartTextScanner([rec.text]);
      const hit = entry.activationKeywords.find(kw => kw && scanner.hasMatch(kw));
      if (hit) return { matched: true, trigger: hit, entry: rec.entry };
    }
    return { matched: false, reason: 'keyword_mismatch' };
  }
  return { matched: true, trigger: null, entry: null };
}

const openEditors = new WeakMap();

export function openPlaceExclusiveModal({ theme = 'day', doc = globalThis.document, entity, entryId = null, existingEntries = [], authorEntries = [], onSave }) {
  if (!doc?.body || !entity) return Promise.resolve(false);
  openEditors.get(doc)?.(false);
  const current = entryId ? existingEntries.find(e => e.id === entryId) : null;
  const authorBase = current ? authorEntries.find(a => a.id === current.id) : null;
  const initMonths = (current?.conditions?.months || []).join(',');
  const initStartDate = current?.conditions?.startDate || '';
  const initEndDate = current?.conditions?.endDate || '';
  const initWeekdays = normalizeWeekdays(current?.conditions?.weekdays || []);
  const initStart = current?.conditions?.startTime || '';
  const initEnd = current?.conditions?.endTime || '';
  const initWeather = (current?.conditions?.weatherTypes || []).join(',');
  const initKw = (current?.activationKeywords || []).join('\n');
  const initBody = current?.body || '';
  const initTitle = current?.title || '';
  const initEnabled = current ? current.enabled !== false : true;

  const weekdayPresets = [
    ['平日（周一至五）', '1,2,3,4,5'],
    ['周末（周六日）', '6,0'],
    ['清空', ''],
  ];

  return new Promise(resolve => {
    const wrap = doc.createElement('div');
    wrap.dataset.ljExclusiveModal = 'true';
    wrap.dataset.theme = theme;
    wrap.setAttribute('role', 'dialog');
    wrap.setAttribute('aria-label', '点位专属条件词条');
    wrap.style.cssText = 'position:fixed;inset:0;z-index:99999;background:rgba(15,20,19,.48);display:grid;place-items:center;padding:16px;';
    wrap.innerHTML = `<div style="width:min(540px,100%);max-height:88vh;overflow:auto;background:var(--panel,#fbfaf6);color:var(--ink,#1d2624);border:1px solid var(--line,#d5d2c8);border-radius:10px;padding:16px;box-shadow:0 16px 42px rgba(0,0,0,.24);font-size:13px;">
      <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:10px;">
        <strong>${current ? '编辑' : '新增'}点位专属条件词条 · ${esc(entity.name || entity.id)}</strong>
        <label style="display:inline-flex;align-items:center;gap:5px;font-size:12px;"><input type="checkbox" data-ex-enabled ${initEnabled ? 'checked' : ''}>启用</label>
      </div>
      <div style="display:grid;gap:8px;">
        <label style="display:grid;gap:3px;"><span>词条标题</span><input type="text" data-ex-title value="${esc(initTitle)}" placeholder="如：大井赛马场·星光赛马" style="padding:6px 8px;border:1px solid var(--line,#ccc);border-radius:6px;"></label>
        <div style="display:grid;grid-template-columns:1fr 1fr 1fr;gap:6px;">
          <label style="display:grid;gap:3px;"><span>限定月份（如 4,5）</span><input type="text" data-ex-months value="${esc(initMonths)}" placeholder="留空不限" style="padding:5px 7px;border:1px solid var(--line,#ccc);border-radius:6px;"></label>
          <label style="display:grid;gap:3px;"><span>起始月日（MM-DD）</span><input type="text" data-ex-start-date value="${esc(initStartDate)}" placeholder="如 04-01（可空）" style="padding:5px 7px;border:1px solid var(--line,#ccc);border-radius:6px;"></label>
          <label style="display:grid;gap:3px;"><span>结束月日（MM-DD）</span><input type="text" data-ex-end-date value="${esc(initEndDate)}" placeholder="如 12-31（可空）" style="padding:5px 7px;border:1px solid var(--line,#ccc);border-radius:6px;"></label>
        </div>
        <div data-ex-weekday-box style="display:grid;gap:5px;padding:7px 8px;border:1px solid var(--line,#d5d2c8);border-radius:6px;">
          <div style="display:flex;justify-content:space-between;align-items:center;gap:6px;flex-wrap:wrap;">
            <span style="font-size:12.5px;font-weight:600;">限定星期（不选则不限）</span>
            <div style="display:inline-flex;gap:4px;flex-wrap:wrap;">
              ${weekdayPresets.map(([label, val]) => `<button type="button" class="lj-month-preset" data-ex-weekday-preset="${val}" style="height:22px;padding:0 8px;border:1px solid var(--line,#ccc);border-radius:99px;font-size:11px;cursor:pointer;">${esc(label)}</button>`).join('')}
            </div>
          </div>
          <div style="display:grid;grid-template-columns:repeat(7,minmax(0,1fr));gap:4px;">
            ${WEEKDAY_ORDER.map(w => `<button type="button" class="lj-month-pill" data-ex-weekday-pill="${w}" aria-pressed="${initWeekdays.includes(w)}" style="min-height:28px;padding:2px 4px;border:1px solid var(--line,#ccc);border-radius:5px;font-size:12px;cursor:pointer;">${WEEKDAY_SHORT_LABELS[w]}</button>`).join('')}
          </div>
          <input type="hidden" data-ex-weekdays value="${esc(initWeekdays.join(','))}">
        </div>
        <div style="display:grid;grid-template-columns:1fr 1fr;gap:6px;">
          <label style="display:grid;gap:3px;"><span>开始时刻（HH:MM）</span><input type="text" data-ex-start value="${esc(initStart)}" placeholder="如 16:30（留空不限）" style="padding:5px 7px;border:1px solid var(--line,#ccc);border-radius:6px;"></label>
          <label style="display:grid;gap:3px;"><span>结束时刻（HH:MM）</span><input type="text" data-ex-end value="${esc(initEnd)}" placeholder="如 22:00（留空不限）" style="padding:5px 7px;border:1px solid var(--line,#ccc);border-radius:6px;"></label>
        </div>
        <label style="display:grid;gap:3px;"><span>限定天气代号（逗号分隔：clear,cloudy,not_raining,rain,snow 等，留空不限）</span><input type="text" data-ex-weather value="${esc(initWeather)}" placeholder="留空不限" style="padding:5px 7px;border:1px solid var(--line,#ccc);border-radius:6px;"></label>
        <label style="display:grid;gap:3px;"><span>附加触发词（每行一个，留空则命中本地点且满足上方条件即生效）</span><textarea rows="2" data-ex-kw style="padding:6px 8px;border:1px solid var(--line,#ccc);border-radius:6px;">${esc(initKw)}</textarea></label>
        <label style="display:grid;gap:3px;"><span>专属词条正文（仅归属本地点，不混入公共词条库）</span><textarea rows="5" data-ex-body placeholder="输入满足条件时注入的场景细节…" style="padding:6px 8px;border:1px solid var(--line,#ccc);border-radius:6px;">${esc(initBody)}</textarea></label>
      </div>
      <div style="display:flex;justify-content:space-between;align-items:center;margin-top:12px;gap:8px;">
        <div style="display:flex;gap:6px;">${current ? '<button type="button" class="lj-button" data-ex-delete style="color:#b85048;">删除此条</button>' : ''}${authorBase && current?.customized ? '<button type="button" class="lj-button" data-ex-restore>恢复自带默认</button>' : ''}</div>
        <div style="display:flex;gap:8px;">
          <button type="button" class="lj-button" data-ex-cancel>取消</button>
          <button type="button" class="lj-button is-accent" data-ex-save>保存</button>
        </div>
      </div>
    </div>`;

    const banner = doc.createElement('div');
    banner.setAttribute('role','alert');
    banner.className = 'lj-exclusive-error';
    wrap.querySelector('[data-ex-save]').parentElement.parentElement.before(banner);
    const syncExWeekdays = () => {
      const hiddenInput = wrap.querySelector('[data-ex-weekdays]');
      if (!hiddenInput) return;
      const activeSet = new Set(normalizeWeekdays(hiddenInput.value));
      wrap.querySelectorAll('[data-ex-weekday-pill]').forEach(btn => {
        const on = activeSet.has(Number(btn.dataset.exWeekdayPill));
        btn.classList.toggle('on', on);
        btn.setAttribute('aria-pressed', String(on));
        btn.style.background = on ? 'var(--accent,#2c4f6b)' : 'var(--panel,#fbfaf6)';
        btn.style.color = on ? 'var(--on-accent,#fff)' : 'var(--ink,#1d2624)';
        btn.style.borderColor = on ? 'var(--accent,#2c4f6b)' : 'var(--line,#ccc)';
        btn.style.fontWeight = on ? '700' : '600';
      });
      wrap.querySelectorAll('[data-ex-weekday-preset]').forEach(btn => {
        const target = normalizeWeekdays(btn.dataset.exWeekdayPreset);
        const exact = target.length ? (target.length === activeSet.size && target.every(w => activeSet.has(w))) : activeSet.size === 0;
        btn.classList.toggle('on', exact);
        btn.style.borderColor = exact ? 'var(--accent,#2c4f6b)' : 'var(--line,#ccc)';
        btn.style.color = exact ? 'var(--accent,#2c4f6b)' : 'var(--muted,#666)';
        btn.style.fontWeight = exact ? '700' : '600';
      });
    };
    syncExWeekdays();

    const onKey = event => { if (event.key === 'Escape') { event.preventDefault(); close(false); } };
    const close = val => {
      doc.removeEventListener('keydown', onKey, true);
      openEditors.delete(doc);
      wrap.remove();
      resolve(val);
    };
    openEditors.set(doc, close);
    doc.addEventListener('keydown', onKey, true);
    const save = async list => {
      try { await onSave?.(list); close(true); }
      catch (error) { banner.textContent = '保存失败：' + (error.message || error); }
    };
    wrap.addEventListener('click', async ev => {
      const t = ev.target;
      if (t === wrap || t.closest('[data-ex-cancel]')) { close(false); return; }
      const pill = t.closest('[data-ex-weekday-pill]');
      if (pill) {
        const hiddenInput = wrap.querySelector('[data-ex-weekdays]');
        const w = Number(pill.dataset.exWeekdayPill);
        const set = new Set(normalizeWeekdays(hiddenInput.value));
        if (set.has(w)) set.delete(w); else set.add(w);
        hiddenInput.value = WEEKDAY_ORDER.filter(x => set.has(x)).join(',');
        syncExWeekdays();
        return;
      }
      const preset = t.closest('[data-ex-weekday-preset]');
      if (preset) {
        const hiddenInput = wrap.querySelector('[data-ex-weekdays]');
        hiddenInput.value = preset.dataset.exWeekdayPreset || '';
        syncExWeekdays();
        return;
      }
      if (t.closest('[data-ex-delete]')) {
        const nextList = existingEntries.filter(e => e.id !== entryId);
        await save(nextList);
        return;
      }
      if (t.closest('[data-ex-restore]') && authorBase) {
        const restored = normalizePlaceExclusiveEntry(authorBase, entity.id, { defaultSource: 'author' });
        const nextList = existingEntries.map(e => (e.id === authorBase.id ? restored : e));
        await save(nextList.filter(Boolean));
        return;
      }
      if (t.closest('[data-ex-save]')) {
        const title = wrap.querySelector('[data-ex-title]')?.value?.trim() || '';
        if (!title) { banner.textContent = '请填写词条标题'; return; }
        const months = (wrap.querySelector('[data-ex-months]')?.value || '').split(/[,，、\s]+/).filter(Boolean).map(Number);
        const startDate = wrap.querySelector('[data-ex-start-date]')?.value?.trim() || '';
        const endDate = wrap.querySelector('[data-ex-end-date]')?.value?.trim() || '';
        const weekdays = normalizeWeekdays(wrap.querySelector('[data-ex-weekdays]')?.value || '');
        const startTime = wrap.querySelector('[data-ex-start]')?.value?.trim() || '';
        const endTime = wrap.querySelector('[data-ex-end]')?.value?.trim() || '';
        const weatherTypes = (wrap.querySelector('[data-ex-weather]')?.value || '').split(/[,，、\s]+/).map(s => s.trim()).filter(Boolean);
        const activationKeywords = (wrap.querySelector('[data-ex-kw]')?.value || '').split(/\r?\n/).map(s => s.trim()).filter(Boolean);
        const body = wrap.querySelector('[data-ex-body]')?.value || '';
        const enabled = Boolean(wrap.querySelector('[data-ex-enabled]')?.checked);
        wrap.querySelectorAll('[data-ex-field-error]').forEach(node => node.remove());
        banner.textContent = '';
        for (const [selector, value] of [['months',{months}], ['end-date',{startDate,endDate}], ['end',{startTime,endTime}]]) {
          try { validateConditions(value); }
          catch (error) {
            const input = wrap.querySelector('[data-ex-' + selector + ']');
            const message = doc.createElement('small');
            message.dataset.exFieldError = '';
            message.className = 'lj-exclusive-error';
            message.setAttribute('role','alert');
            message.textContent = error.message;
            input.after(message);
            input.focus();
            return;
          }
        }
        const item = normalizePlaceExclusiveEntry({
          id: current?.id || `pex_${Date.now().toString(36)}`,
          placeId: entity.id,
          title,
          enabled,
          conditions: {
            ...(current?.conditions?.monthParts?.length ? { monthParts: current.conditions.monthParts } : {}),
            months,
            startDate,
            endDate,
            weekdays,
            startTime,
            endTime,
            weatherTypes,
          },
          activationKeywords,
          body,
          ...(current?.source ? { source: current.source } : {}),
          updatedAt: new Date().toISOString(),
        }, entity.id);
        const nextList = current
          ? existingEntries.map(e => (e.id === current.id ? item : e))
          : [...existingEntries, item];
        await save(nextList.filter(Boolean));
      }
    });
    doc.body.appendChild(wrap);
  });
}
