import { esc } from './dom.js';
import { BUILTIN_MATERIAL_CATEGORIES, MATERIAL_LAYER_LABELS } from '../src/material-catalog.js';
import { VENUE_MATERIAL_CATEGORIES } from '../src/venue-material-catalog.js';
import { normalizeMaterialLibrary, regionPath, inferClimateRegion } from '../src/material-library.js';
import { canonicalPlaceContext, placeIdentityIds, placeStorageId, personalPlaceRecord } from '../src/place-identities.js';
import { normalizeSearchText } from '../src/search-text.js';
import { fragmentConditionText } from './material-editor.js';

const bindingRoles = new Map(VENUE_MATERIAL_CATEGORIES.map(row => [row.id, row.nodeRole]));
const outdoorTypeFamilies = new Set(['ex.living-belt', 'ex.commercial-street', 'ex.nightlife-alley', 'ex.center-work', 'ex.residential-district', 'ex.historic-sando', 'ex.parks-gardens', 'ex.streets-bridges', 'ex.waterfront-coast', 'ex.mountains-rural', 'ex.residential', 'ex.commercial', 'ex.nightlife', 'ex.center', 'ex.historic', 'ex.industry', 'ex.open-space', 'ex.streets', 'ex.rural', 'ex.waterfront']);
const outdoorTypeIds = new Set(BUILTIN_MATERIAL_CATEGORIES.filter(row => row.layer === 'EX' && outdoorTypeFamilies.has(row.id.split('.').slice(0, 2).join('.'))).map(row => row.id));
const typeHint = '场所与风貌类型通稿；手动勾选后仅对本地点挂接，与点位自身分类字段独立。';
const layers = Object.entries(MATERIAL_LAYER_LABELS);
const groupOf = (category, isolatedBoard) => {
  const role = category.nodeRole || (!isolatedBoard && bindingRoles.get(category.id));
  return (role ? role === 'place_type' : !isolatedBoard && outdoorTypeIds.has(category.id)) ? 'types' : 'ordinary';
};

export function groupPlaceBindingCategories(categories) {
  const groups = { ordinary: [], types: [] };
  for (const category of categories) groups[groupOf(category)].push(category);
  return groups;
}

export function buildPlaceMaterialIndex(categories, isolatedBoard = false) {
  const source = Array.isArray(categories) ? categories : Object.values(categories || {});
  const categoryMap = new Map(source.map(row => [row.id, row]));
  const rows = source.map(category => {
    const path = [], seen = new Set();
    let ancestor = category;
    while (ancestor && !seen.has(ancestor.id)) {
      path.unshift(ancestor); seen.add(ancestor.id); ancestor = categoryMap.get(ancestor.parentId);
    }
    const group = groupOf(category, isolatedBoard);
    const parent = path.slice(0, -1).reverse().find(row => groupOf(row, isolatedBoard) === group);
    const pathText = [MATERIAL_LAYER_LABELS[category.layer], ...path.map(row => row.name)].filter(Boolean).join(' › ');
    return { id: category.id, category, group, parentId: parent?.id || null, path, pathText, search: normalizeSearchText(pathText), children: [] };
  });
  const byId = new Map(rows.map(row => [row.id, row]));
  for (const row of rows) if (row.parentId) byId.get(row.parentId)?.children.push(row.id);
  return { rows, byId };
}

// Lightweight zero-IO prose metadata summary per category (never calls ensureBodies!)
export function summarizeCategoryContent(engine) {
  const data = engine?.data, library = data?.materialLibrary;
  const stats = new Map();
  if (!library) return stats;
  const byFrag = new Map();
  for (const pkg of data.packages || []) {
    if (pkg.materialFragmentId) byFrag.set(pkg.materialFragmentId, pkg);
  }
  for (const frag of Object.values(library.fragments || {})) {
    const entry = stats.get(frag.categoryId) || { ownHasProse: false, subCount: 0, subWithProse: 0 };
    const pkg = byFrag.get(frag.id);
    const hasText = Boolean(pkg && (pkg.hasBody || pkg.sharedBodyRef?.hasText || (typeof pkg.body === 'string' && pkg.body.trim().length > 0)));
    if (frag.ownBody) {
      if (hasText) entry.ownHasProse = true;
    } else {
      entry.subCount += 1;
      if (hasText) entry.subWithProse += 1;
    }
    stats.set(frag.categoryId, entry);
  }
  return stats;
}

export function materialPickerPage(model, state, bindings, pageSize = 48) {
  const tokens = normalizeSearchText(state.query).split(' ').filter(Boolean);
  const pending = new Set(state.pending || []);
  let rows;
  if (state.list === 'pending') rows = model.rows.filter(row => pending.has(row.id));
  else if (tokens.length) rows = model.rows.filter(row => tokens.every(token => row.search.includes(token)));
  else rows = model.rows.filter(row => row.group === state.group && (!state.layer || row.category.layer === state.layer) && row.parentId === state.parentId);
  rows = [...rows.filter(row => row.group === 'ordinary'), ...rows.filter(row => row.group === 'types')];
  const pageCount = Math.max(1, Math.ceil(rows.length / pageSize));
  const page = Math.min(Math.max(0, state.page || 0), pageCount - 1);
  return { rows: rows.slice(page * pageSize, (page + 1) * pageSize), total: rows.length, pageCount, page };
}

export function togglePendingMaterial(state, bindings, id) {
  if (bindings.some(row => row.categoryId === id)) return;
  state.pending ||= [];
  state.pending = state.pending.includes(id) ? state.pending.filter(value => value !== id) : [...state.pending, id];
}

export function commitPendingMaterials(draft) {
  const state = draft.materials;
  if (!state) return;
  const linked = new Set(draft.bindings.map(row => row.categoryId));
  for (const id of state.pending || []) if (!linked.has(id)) {
    draft.bindings.push({ categoryId: id, enabled: true }); linked.add(id);
  }
  state.pending = []; state.view = 'linked'; state.preview = null;
}

export function materialPreviewVersions(engine, categoryId) {
  const library = engine.data.materialLibrary;
  if (!library) return [];
  const packages = new Map(engine.data.packages.filter(item => item.materialFragmentId).map(item => [item.materialFragmentId, item]));
  return Object.values(library.fragments).filter(fragment => fragment.categoryId === categoryId)
    .sort((a, b) => Number(Boolean(b.ownBody)) - Number(Boolean(a.ownBody)))
    .flatMap(fragment => {
      const item = packages.get(fragment.id);
      if (!item) return [];
      return engine.editableVariantsForPackage(item.id).map(variant => ({
        ...variant, packageId: item.id, fragment,
        label: [fragment.ownBody ? '本级正文' : fragment.title, fragment.regionId === '@any' ? '不限地域' : library.regions[fragment.regionId]?.name, variant.calendarSegmentId ? variant.label || variant.calendarSegmentId : ''].filter(Boolean).join(' · '),
        conditions: fragmentConditionText(library, fragment),
      }));
    });
}

export function placeMaterialsState(draft) {
  return draft.materials ||= { view: 'linked', group: 'ordinary', layer: '', parentId: null, query: '', list: 'browse', page: 0, pending: [], preview: null, positions: {} };
}

export function createPlaceMaterialsPanel(ui, { render, getHost, changed }) {
  const current = () => ui.state.placeEditor;
  let climateRequest = 0, climateSave = Promise.resolve();
  const state = () => placeMaterialsState(current());
  const index = () => buildPlaceMaterialIndex(ui.engine.data.materialLibrary?.categories || {}, ui.engine.data.materialLibrary?.isolatedBoard);
  const key = s => s.view === 'preview' ? `preview:${s.preview.categoryId}:${s.preview.slotKey || ''}` : s.view === 'choose' ? `choose:${s.list}:${s.group}:${s.layer}:${s.parentId || ''}:${s.query}:${s.page}` : 'linked';

  function capture(host) {
    const draft = current();
    if (!draft?.materials || !host?.dataset.materialViewKey) return;
    const content = host.querySelector('.lj-place-content'), focused = host.contains(document.activeElement) ? document.activeElement : null;
    draft.materials.positions[host.dataset.materialViewKey] = { top: content?.scrollTop || 0, focus: focused?.dataset.pmFocus || '', start: focused?.selectionStart, end: focused?.selectionEnd };
  }

  function restore(host) {
    const s = state(); host.dataset.materialViewKey = key(s);
    const position = s.positions[key(s)]; if (!position) return;
    const content = host.querySelector('.lj-place-content'); if (content) content.scrollTop = position.top;
    const focus = [...host.querySelectorAll('[data-pm-focus]')].find(node => node.dataset.pmFocus === position.focus);
    if (focus) { focus.focus({ preventScroll: true }); if (typeof focus.setSelectionRange === 'function' && position.start != null) focus.setSelectionRange(position.start, position.end); }
  }

  const button = (action, label, extra = '') => `<button type="button" data-pm-action="${action}" ${extra}>${label}</button>`;
  const path = row => `<small class="lj-material-path">${esc(row?.pathText || '词条已不在当前分类中')}</small>`;
  const hint = () => `<p class="lj-place-binding-hint">${typeHint}</p>`;

  function draftEntity(draft) {
    return ui.bridge.catalog.get?.(draft.id) || { id: draft.id, ...draft.values };
  }

  function currentClimateRegionId(draft) {
    const library = ui.engine.data.materialLibrary;
    if (!library) return '';
    const entity = draftEntity(draft);
    const saved = personalPlaceRecord(entity, ui.engine.data, 'climateRegionId');
    return (saved ? saved.climateRegionId : inferClimateRegion(canonicalPlaceContext(entity, ui.engine.data) || entity, library)) || '';
  }

  function saveClimateRegion(draft, nextRegionId) {
    if (draft.isNew) return;
    const request = ++climateRequest, isCurrent = () => request === climateRequest && current() === draft;
    const operation = climateSave.then(() => persistClimateRegion(draft, nextRegionId, isCurrent));
    climateSave = operation.catch(() => {});
    return operation;
  }

  async function persistClimateRegion(draft, nextRegionId, isCurrent) {
    if (!isCurrent()) return;
    const library = ui.engine.data.materialLibrary;
    if (!library) return;
    let entity;
    try { entity = await ui.bridge.catalog.resolve?.(draft.id, { regionCode: draft.values?.regionCode || ui.state.regionCode }) || draftEntity(draft); }
    catch (error) { if (isCurrent()) throw error; return; }
    if (!isCurrent()) return;
    const storageKey = placeStorageId(entity, ui.engine.data) || draft.id;
    const value = normalizeMaterialLibrary(ui.bridge.store.read().materialLibrary || {});
    const existing = value.places[storageKey] || library.places[storageKey] || {};
    value.places[storageKey] = {
      ...existing,
      id: storageKey,
      name: draft.values?.name || entity.name || entity.label || draft.id,
      aliases: entity.aliases || [],
      fullNames: draft.values?.fullNames?.length ? draft.values.fullNames : (entity.fullNames || [draft.values?.name || entity.name || draft.id]),
      ...(entity.legacyPlaceId ? { legacyPlaceId: entity.legacyPlaceId } : {}),
      sourceIds: placeIdentityIds(entity, ui.engine.data),
      adminPath: entity.adminPath || [],
      adminNodes: entity.adminNodes || [],
      regionCode: draft.values?.regionCode || entity.regionCode || null,
      coordinates: draft.values?.coordinates || entity.coordinates || null,
      type: draft.values?.type || entity.type || '',
      kind: entity.kind || '',
      climateRegionId: nextRegionId || null,
    };
    try { await ui.bridge.session.runtime.saveMaterialLibrary(value); }
    catch (error) { if (isCurrent()) throw error; return; }
    if (isCurrent()) { ui.notify('适用地域已保存'); render(); }
  }

  function climateRegionBar(draft, locked) {
    const library = ui.engine.data.materialLibrary;
    const regions = Object.values(library?.regions || {});
    if (!library || !regions.length || draft.isNew) return '';
    const activeId = currentClimateRegionId(draft);
    const options = regions.map(region => {
      const label = regionPath(library, region.id)
        .filter(row => library.isolatedBoard || row.id !== 'jp' || row.id === region.id)
        .map(row => row.name)
        .join(' › ');
      return `<option value="${esc(region.id)}" ${region.id === activeId ? 'selected' : ''}>${esc(label)}</option>`;
    }).join('');
    return `<div class="lj-climate-region-bar"><label for="lj-place-climate-region">适用地域（即时保存）</label><select id="lj-place-climate-region" data-pm-climate-region ${locked ? 'disabled' : ''}><option value="" ${activeId ? '' : 'selected'}>自动推断／待确认</option>${options}</select></div>`;
  }

  function contentMetaBadges(info) {
    if (!info) return '';
    const pills = [];
    if (info.ownHasProse) pills.push('<span class="lj-pm-meta-pill is-own">本级有稿</span>');
    if (info.subCount > 0) pills.push(`<span class="lj-pm-meta-pill is-sub">片段×${info.subCount}</span>`);
    return pills.join('');
  }

  // Flat single-row inline actions: [预览] [去词条 ↗] [暂停/启用] [×移除]
  function linkedMarkup(draft, locked, restoreControl) {
    const model = index(), contentStats = summarizeCategoryContent(ui.engine);
    const pausedCount = draft.bindings.filter(row => row.enabled === false).length;
    return `${climateRegionBar(draft, locked)}` +
      `<div class="lj-material-toolbar"><div><strong>已挂接公共词条</strong><span class="lj-material-count">${draft.bindings.length} 条${pausedCount ? ` · ${pausedCount} 暂停` : ''}</span></div>${locked ? '' : button('add', '＋添加词条', 'class="primary" data-pm-focus="add"')}</div>` +
      `<div class="lj-material-explanation"><p class="lj-place-note">暂停仅对本地点停用，不影响其他点位与公共词条库。</p>${restoreControl}</div>` +
      `${draft.bindings.length ? `<div class="lj-material-list">${draft.bindings.map(binding => {
        const row = model.byId.get(binding.categoryId), id = esc(binding.categoryId), paused = binding.enabled === false;
        const cBadges = contentMetaBadges(contentStats.get(binding.categoryId));
        return `<div class="lj-material-linked${paused ? ' is-paused' : ''}"><div class="lj-material-linked-main"><div class="lj-material-identity"><div class="lj-material-title-row"><i class="lj-material-dot${paused ? ' is-paused' : ''}"></i><strong>${esc(row?.category.name || binding.categoryId)}</strong>${cBadges}<span class="lj-material-status${paused ? ' is-paused' : ''}">${paused ? '本地点暂停' : '启用中'}</span></div>${path(row)}</div><div class="lj-material-actions">${row ? button('preview', '预览', `data-id="${id}" data-pm-focus="view:${id}" title="在当前面板内预览正文"`) + button('jump-material', '去词条 <span aria-hidden="true">↗</span>', `data-id="${id}" class="lj-cross-jump-btn" title="跳转到「词条」页定位此分类（当前地点草稿自动保留）"`) : ''}${locked ? '' : button('toggle', paused ? '启用' : '暂停', `data-id="${id}" title="${paused ? '恢复在本地点使用' : '仅在本地点暂停'}"`) + button('remove', '×移除', `data-id="${id}" class="is-danger" title="解除本地点与此词条的挂接"`)}</div></div></div>`;
      }).join('')}</div>` : `<div class="lj-material-empty"><strong>尚未挂接附加词条</strong><p>${locked ? '此点位的挂接保持内置。' : '点击右上角“＋添加词条”，支持按四层分类或实时搜索一次勾选多条（含点位大类通稿）。'}</p></div>`}`;
  }

  function candidateRow(row, draft, s, contentStats) {
    const binding = draft.bindings.find(item => item.categoryId === row.id), selected = s.pending.includes(row.id), id = esc(row.id);
    const cBadges = contentMetaBadges(contentStats.get(row.id));
    const drillBtn = row.children.length
      ? button('children', `下级 ${row.children.length} <span aria-hidden="true">▾</span>`, `data-id="${id}" data-pm-focus="children:${id}" class="lj-drill-down-btn" aria-label="展开${esc(row.category.name)}的下级分类" title="进入下级子分类（共 ${row.children.length} 项）"`)
      : '';
    return `<div class="lj-material-candidate"><label class="lj-material-choice"><input type="checkbox" data-pm-choice="${id}" data-pm-focus="choice:${id}" ${selected || binding ? 'checked' : ''} ${binding ? 'disabled' : ''}><span><span class="lj-material-title-row"><strong>${esc(row.category.name)}</strong>${cBadges}${binding ? `<span class="lj-material-status ${binding.enabled === false ? 'is-paused' : ''}">${binding.enabled === false ? '已挂 · 暂停' : '已挂接'}</span>` : ''}</span>${path(row)}</span></label><div class="lj-material-actions">${button('preview', '预览', `data-id="${id}" data-pm-focus="view:${id}" title="在当前面板内预览正文与条件"`)}${button('jump-material', '去词条 <span aria-hidden="true">↗</span>', `data-id="${id}" class="lj-cross-jump-btn" title="跳转到「词条」页定位此分类（保留本地点草稿）"`)}${drillBtn}</div></div>`;
  }

  function chooserResults(draft) {
    const s = state(), model = index(), contentStats = summarizeCategoryContent(ui.engine);
    const search = Boolean(s.query.trim()), root = s.list === 'browse' && !search && !s.layer && s.group === 'ordinary' && !s.parentId;
    if (root) return `<p class="lj-place-note">按四大词条层下钻浏览，或上方直接搜索名称与路径；目录大类与末级词条均可勾选挂接。</p><div class="lj-material-layer-grid">${layers.map(([id, name]) => button('layer', `<span>${esc(name)}</span><span class="lj-layer-drill-cue">下级 ▾</span>`, `data-layer="${id}" data-pm-focus="layer:${id}"`)).join('')}</div><div class="lj-material-type-entry">${button('types', '<span>场所与风貌类型通稿（进阶）</span><span class="lj-layer-drill-cue">下级 ▾</span>', 'data-pm-focus="types"')}<p class="lj-place-note">${esc(typeHint)}</p></div>`;
    const result = materialPickerPage(model, s, draft.bindings); s.page = result.page;
    const parent = model.byId.get(s.parentId), location = parent?.pathText || (s.group === 'types' ? '场所与风貌类型通稿' : MATERIAL_LAYER_LABELS[s.layer]);
    let lastGroup = null;
    const rows = result.rows.map(row => {
      let heading = '';
      if (row.group !== lastGroup && (search || s.list === 'pending')) heading = `<div class="lj-place-binding-heading">${row.group === 'types' ? '场所与风貌类型通稿' : '常规资料词条'}</div>${row.group === 'types' ? hint() : ''}`;
      lastGroup = row.group; return heading + candidateRow(row, draft, s, contentStats);
    }).join('');
    return `${!search && s.list === 'browse' ? `<div class="lj-material-location">${button('up', '‹ 上一级', 'data-pm-focus="up"')}<span>${esc(location)}</span></div>${s.group === 'types' ? hint() : ''}` : ''}<div class="lj-material-result-count">${s.list === 'pending' ? '本次待添加' : search ? '搜索结果' : '当前分类'} · ${result.total} 项</div>${rows || `<div class="lj-material-empty"><strong>${s.list === 'pending' ? '还没有待选词条' : search ? '没有匹配的词条' : '此分类暂无下级词条'}</strong>${s.list === 'pending' ? button('browse', '返回浏览') : search ? button('clear-search', '清空搜索') : ''}</div>`}${result.pageCount > 1 ? `<div class="lj-material-pagination">${button('previous', '上一页', `${result.page === 0 ? 'disabled' : ''}`)}<span>${result.page + 1} / ${result.pageCount}</span>${button('next', '下一页', `${result.page === result.pageCount - 1 ? 'disabled' : ''}`)}</div>` : ''}`;
  }

  function chooserMarkup(draft) {
    const s = state();
    return `<div class="lj-material-picker-tools"><div class="lj-material-search"><label class="lj-sr-only" for="lj-place-material-query">搜索词条名称或分类</label><span>⌕</span><input id="lj-place-material-query" type="search" data-pm-query data-pm-focus="query" placeholder="实时搜索词条名称或分类路径…" value="${esc(s.query)}" autocomplete="off"></div><div class="lj-material-view-tabs" aria-label="选择范围">${button('browse', '分类浏览', `aria-pressed="${s.list === 'browse'}" data-pm-focus="browse"`)}${button('pending', `已勾选 (<span data-pm-pending-count>${s.pending.length}</span>)`, `aria-pressed="${s.list === 'pending'}" data-pm-focus="pending"`)}</div></div><div data-pm-results>${chooserResults(draft)}</div>`;
  }

  function previewMarkup() {
    const s = state(), p = s.preview, model = index(), row = model.byId.get(p.categoryId), versions = materialPreviewVersions(ui.engine, p.categoryId);
    const selected = versions.find(v => v.slotKey === p.slotKey) || versions.find(v => v.packageId === p.packageId) || versions[0];
    p.packageId = selected?.packageId || null; p.slotKey = selected?.slotKey || null;
    const overrides = ui.engine.normalizeTextOverrides(ui.bridge.store.read().livingJapanTextOverrides);
    const body = selected ? (overrides.records[selected.slotKey]?.body ?? selected.body ?? '') : '';
    return `<div class="lj-material-preview-title"><h3>${esc(row?.category.name || p.categoryId)}</h3>${path(row)}</div>${versions.length > 1 ? `<label class="lj-place-label" for="lj-place-material-version">正文版本与适用情况</label><select id="lj-place-material-version" data-pm-version data-pm-focus="version">${versions.map(v => `<option value="${esc(v.slotKey)}" ${v.slotKey === selected?.slotKey ? 'selected' : ''}>${esc(v.label)}</option>`).join('')}</select>` : selected ? `<strong class="lj-material-version-label">${esc(selected.label)}</strong>` : ''}${selected ? `<p class="lj-place-note lj-material-conditions">${esc(selected.conditions)}</p>` : ''}${p.loading ? '<p role="status" class="lj-place-note">正在读取正文…</p>' : p.error ? `<div class="lj-material-empty" role="alert"><strong>正文读取失败</strong><p>${esc(p.error)}</p>${button('retry-preview', '重新读取')}</div>` : `<article class="lj-material-preview-body">${body ? esc(body) : `<span class="lj-meta">${selected ? '此版本暂无独立正文' : '暂无独立正文'}</span>`}</article>`}`;
  }

  function markup(draft, locked, restoreControl = '') {
    const s = placeMaterialsState(draft);
    const placeName = draft.values?.name || draft.snapshot?.values?.name || (draft.isNew ? '新地点' : draft.id);
    if (s.view === 'choose') return { immersive: true, header: `${button('cancel-choice', '‹ 返回已挂列表', 'data-pm-focus="cancel-choice" class="lj-place-back"')}<strong>添加词条 · ${esc(placeName)}</strong>`, content: chooserMarkup(draft), footer: `<span role="status">已勾选 <b data-pm-pending-count>${s.pending.length}</b> 条</span>${button('cancel-choice', '取消')}${button('complete', `完成选择${s.pending.length ? ` (${s.pending.length})` : ''}`, `class="primary" data-pm-complete ${s.pending.length ? '' : 'disabled'}`)}` };
    if (s.view === 'preview') {
      const content = previewMarkup(), catName = index().byId.get(s.preview.categoryId)?.category.name || s.preview.categoryId;
      return { immersive: true, header: `${button('back-preview', '‹ 返回', 'data-pm-focus="back-preview" class="lj-place-back"')}<strong>预览词条 · ${esc(catName)}</strong>`, content, footer: `<span>公共词条；「${esc(placeName)}」草稿已保留</span>${s.preview.packageId ? button('edit-material', '在词条页编辑 <span aria-hidden="true">↗</span>', `class="primary lj-cross-jump-primary" ${s.preview.loading ? 'disabled' : ''}`) : button('jump-material', '去词条页查看 <span aria-hidden="true">↗</span>', `data-id="${esc(s.preview.categoryId)}" class="lj-cross-jump-btn"`)}` };
    }
    return { immersive: false, content: linkedMarkup(draft, locked, restoreControl) };
  }

  function updateSearch(host) {
    const d = current(), s = state(), results = host.querySelector('[data-pm-results]');
    if (results) results.innerHTML = chooserResults(d);
    host.dataset.materialViewKey = key(s);
    const content = host.querySelector('.lj-place-content'); if (content) content.scrollTop = 0;
  }

  function input(event, host) {
    if (!event.target.hasAttribute('data-pm-query')) return false;
    const s = state(); s.query = event.target.value; s.page = 0; s.list = 'browse';
    if (!event.isComposing) updateSearch(host);
    for (const node of host.querySelectorAll('[data-pm-action="browse"],[data-pm-action="pending"]')) node.setAttribute('aria-pressed', String(node.dataset.pmAction === s.list));
    return true;
  }

  async function loadPreview() {
    const d = current(), s = state(), p = s.preview;
    if (!p) return;
    const request = p.request = (p.request || 0) + 1;
    const versions = materialPreviewVersions(ui.engine, p.categoryId), selected = versions.find(v => v.slotKey === p.slotKey) || versions[0];
    p.packageId = selected?.packageId || null; p.slotKey = selected?.slotKey || null;
    if (!selected) { p.loading = false; p.error = ''; render(); return; }
    p.loading = true; p.error = ''; render();
    try { await ui.bridge.session.ensureBodies?.([selected.packageId]); }
    catch (error) { if (current() === d && s.preview === p && p.request === request) { p.error = error.message || '请重新读取。'; ui.notify('正文读取失败：' + p.error, 'error'); } }
    finally { if (current() === d && s.preview === p && p.request === request) { p.loading = false; render(); } }
  }

  async function change(event) {
    const n = event.target, d = current(), s = state();
    if (n.hasAttribute('data-pm-climate-region')) { await saveClimateRegion(d, n.value); return true; }
    if (n.dataset.pmChoice) { if (d.snapshot.permissions.structure) { togglePendingMaterial(s, d.bindings, n.dataset.pmChoice); render(); } return true; }
    if (n.hasAttribute('data-pm-version')) { capture(getHost()); s.preview.slotKey = n.value; await loadPreview(); return true; }
    return false;
  }

  async function action(n) {
    const d = current(), s = state(), cmd = n.dataset.pmAction, id = n.dataset.id, locked = !d.snapshot.permissions.structure;
    capture(getHost());
    if (['add', 'complete', 'toggle', 'remove'].includes(cmd) && locked) return;
    if (cmd === 'add') Object.assign(s, { view: 'choose', pending: [], query: '', list: 'browse', group: 'ordinary', layer: '', parentId: null, page: 0, preview: null });
    if (cmd === 'cancel-choice') { s.pending = []; s.view = 'linked'; s.preview = null; }
    if (cmd === 'complete') { commitPendingMaterials(d); changed(); }
    if (cmd === 'toggle') { const binding = d.bindings.find(row => row.categoryId === id); if (binding) binding.enabled = binding.enabled === false; changed(); }
    if (cmd === 'remove') { d.bindings = d.bindings.filter(row => row.categoryId !== id); changed(); }
    if (cmd === 'layer') Object.assign(s, { group: 'ordinary', layer: n.dataset.layer, parentId: null, page: 0, list: 'browse', query: '' });
    if (cmd === 'types') Object.assign(s, { group: 'types', layer: '', parentId: null, page: 0, list: 'browse', query: '' });
    if (cmd === 'children') { const row = index().byId.get(id); if (row) Object.assign(s, { group: row.group, layer: row.category.layer, parentId: id, page: 0, list: 'browse', query: '' }); }
    if (cmd === 'up') {
      const row = index().byId.get(s.parentId);
      if (row) { s.parentId = row.parentId; if (s.group === 'types' && !s.parentId) s.layer = ''; }
      else Object.assign(s, { group: 'ordinary', layer: '', parentId: null });
      s.page = 0;
    }
    if (cmd === 'browse' || cmd === 'pending') { s.list = cmd; s.page = 0; }
    if (cmd === 'clear-search') { s.query = ''; s.page = 0; }
    if (cmd === 'previous') s.page = Math.max(0, s.page - 1);
    if (cmd === 'next') s.page++;
    if (cmd === 'preview') { s.preview = { categoryId: id, from: s.view, slotKey: null, packageId: null, loading: false }; s.view = 'preview'; await loadPreview(); return; }
    if (cmd === 'retry-preview') { await loadPreview(); return; }
    if (cmd === 'back-preview') { s.view = s.preview.from; s.preview = null; }
    if (cmd === 'jump-material') { await ui.jumpToPlaceMaterialCategory?.(id, currentClimateRegionId(d)); return; }
    if (cmd === 'edit-material') { if (s.preview.loading) return; await ui.editPlaceMaterial(s.preview.packageId, s.preview.slotKey); return; }
    render();
  }

  return { markup, capture, restore, input, change, action };
}
