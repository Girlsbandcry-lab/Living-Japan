import { esc } from './dom.js';
import { placeBindingGroups } from '../src/place-identities.js';
import { placeEditPermissions } from '../src/place-edits.js';
import { capturePersonalPlace } from '../src/personal-place-data.js';
import { isPlaceNumber } from '../src/place-numbers.js';
import { categoryPath } from '../src/material-library.js';
import { MATERIAL_LAYER_LABELS } from '../src/material-catalog.js';
import { buildPlaceMaterialIndex, materialPickerPage, materialPreviewVersions, summarizeCategoryContent } from './place-materials.js';
import { interfaceMode } from './interface-mode.js';

// LJ-BULK-PLACE-MATERIAL-V3: coverage-aware batch add/remove + clear drill-down (下级 N ▾) vs preview separation + neutral POI wording.
const nameOf = row => row.name || row.originalName || row.label || row.id;
const eligible = row => Boolean(row && isPlaceNumber(row.id) && !row.browseOnly && !row.isNavigation &&
  placeEditPermissions(row, row.userCreated).structure);
const control = (action, label, attrs = '') => {
  let cls = 'lj-button', rest = String(attrs || '');
  rest = rest.replace(/\bclass="([^"]*)"/g, (_, c) => { cls += ' ' + c; return ''; }).trim();
  return `<button type="button" class="${cls.trim()}" data-bulk-action="${action}"${rest ? ' ' + rest : ''}>${esc(label)}</button>`;
};
const layers = Object.entries(MATERIAL_LAYER_LABELS);
const typeHint = '场所与风貌类型通稿；手动勾选后仅对所选点位批量挂接或解除。';

export function openBulkMaterialPicker(ui, places) {
  const library = ui.engine.data.materialLibrary;
  if (!library) return Promise.resolve([]);
  const model = buildPlaceMaterialIndex(library.categories || {}, library.isolatedBoard);
  const contentStats = summarizeCategoryContent(ui.engine);
  const storeSnap = ui.bridge.store.read();
  const coverage = new Map();
  for (const p of places) {
    const patch = storeSnap.placeEdits?.created?.[p.id] || storeSnap.placeEdits?.overrides?.[p.id];
    const bindings = patch?.bindings || placeBindingGroups(p, ui.engine.data) || [];
    for (const b of bindings) {
      coverage.set(b.categoryId, (coverage.get(b.categoryId) || 0) + 1);
    }
  }
  const sample = places.slice(0, 2).map(nameOf).join('、') + (places.length > 2 ? ` 等 ${places.length} 处点位` : `（共 ${places.length} 处点位）`);
  const state = { actionMode: 'add', group: 'ordinary', layer: '', parentId: null, query: '', list: 'browse', page: 0, pending: [], preview: null };

  return new Promise(resolve => {
    const dialog = document.createElement('dialog');
    dialog.className = 'lj-dialog lj-bulk-picker-dialog';
    let finished = false;
    const finish = (ids, actionMode = 'add') => {
      if (finished) return;
      finished = true;
      dialog.close?.();
      dialog.remove();
      const out = [...ids];
      out.actionMode = actionMode;
      resolve(out);
    };

    const btn = (action, label, extra = '') => {
      let cls = 'lj-button', rest = String(extra || '');
      rest = rest.replace(/\bclass="([^"]*)"/g, (_, c) => { cls += ' ' + c; return ''; }).trim();
      return `<button type="button" class="${cls.trim()}" data-bp-action="${action}"${rest ? ' ' + rest : ''}>${label}</button>`;
    };
    const pathHTML = row => `<small class="lj-material-path">${esc(row?.pathText || '')}</small>`;
    const metaBadges = categoryId => {
      const pills = [];
      const info = contentStats.get(categoryId);
      if (info?.ownHasProse) pills.push('<span class="lj-pm-meta-pill is-own">本级有稿</span>');
      if (info?.subCount > 0) pills.push(`<span class="lj-pm-meta-pill is-sub">片段×${info.subCount}</span>`);
      const linkedCount = coverage.get(categoryId) || 0;
      if (linkedCount > 0) pills.push(`<span class="lj-pm-meta-pill is-cov">已挂 ${linkedCount}/${places.length} 处</span>`);
      return pills.join('');
    };

    function renderResults() {
      const search = Boolean(state.query.trim());
      const root = state.list === 'browse' && !search && !state.layer && state.group === 'ordinary' && !state.parentId;
      if (root) {
        return `<p class="lj-place-note">按四大词条层下钻浏览，或上方输入关键词实时检索；目录大类与末级词条均可勾选。</p><div class="lj-material-layer-grid">${layers.map(([id, name]) => btn('layer', `<span>${esc(name)}</span><span class="lj-layer-drill-cue">下级 ▾</span>`, `data-layer="${esc(id)}"`)).join('')}</div><div class="lj-material-type-entry">${btn('types', '<span>场所与风貌类型通稿（进阶）</span><span class="lj-layer-drill-cue">下级 ▾</span>')}<p class="lj-place-note">${esc(typeHint)}</p></div>`;
      }
      const page = materialPickerPage(model, state, [], 40);
      state.page = page.page;
      const parent = model.byId.get(state.parentId);
      const location = parent?.pathText || (state.group === 'types' ? '场所与风貌类型通稿' : MATERIAL_LAYER_LABELS[state.layer]);
      let lastGroup = null;
      const rowsHTML = page.rows.map(row => {
        let heading = '';
        if (row.group !== lastGroup && (search || state.list === 'pending')) {
          heading = `<div class="lj-place-binding-heading">${row.group === 'types' ? '场所与风貌类型通稿' : '常规资料词条'}</div>${row.group === 'types' ? `<p class="lj-place-binding-hint">${esc(typeHint)}</p>` : ''}`;
        }
        lastGroup = row.group;
        const checked = state.pending.includes(row.id), id = esc(row.id);
        const drillBtn = row.children.length
          ? btn('children', `下级 ${row.children.length} <span aria-hidden="true">▾</span>`, `data-id="${id}" class="lj-button lj-drill-down-btn" title="展开下级分类（共 ${row.children.length} 项）"`)
          : '';
        return `${heading}<div class="lj-material-candidate"><label class="lj-material-choice"><input type="checkbox" data-bp-choice="${id}" ${checked ? 'checked' : ''}><span><span class="lj-material-title-row"><strong>${esc(row.category.name)}</strong>${metaBadges(row.id)}</span>${pathHTML(row)}</span></label><div class="lj-material-actions">${btn('preview', '预览', `data-id="${id}"`)}${drillBtn}</div></div>`;
      }).join('');
      return `${!search && state.list === 'browse' ? `<div class="lj-material-location">${btn('up', '‹ 上一级')}<span>${esc(location)}</span></div>${state.group === 'types' ? `<p class="lj-place-binding-hint">${esc(typeHint)}</p>` : ''}` : ''}<div class="lj-material-result-count">${state.list === 'pending' ? '本次已勾选' : search ? '搜索结果' : '当前分类'} · ${page.total} 项</div>${rowsHTML || `<div class="lj-material-empty"><strong>${state.list === 'pending' ? '尚未勾选任何词条' : search ? '没有匹配的词条' : '此分类下暂无下级词条'}</strong>${state.list === 'pending' ? btn('browse', '返回分类浏览') : search ? btn('clear-search', '清空搜索词') : ''}</div>`}${page.pageCount > 1 ? `<div class="lj-material-pagination">${btn('previous', '上一页', page.page === 0 ? 'disabled' : '')}<span>${page.page + 1} / ${page.pageCount}</span>${btn('next', '下一页', page.page >= page.pageCount - 1 ? 'disabled' : '')}</div>` : ''}`;
    }

    function renderPreview() {
      const p = state.preview, row = model.byId.get(p.categoryId), versions = materialPreviewVersions(ui.engine, p.categoryId);
      const selected = versions.find(v => v.slotKey === p.slotKey) || versions[0];
      p.slotKey = selected?.slotKey || null;
      const overrides = ui.engine.normalizeTextOverrides(ui.bridge.store.read().livingJapanTextOverrides);
      const body = selected ? (overrides.records[selected.slotKey]?.body ?? selected.body ?? '') : '';
      const checked = state.pending.includes(p.categoryId);
      return `<div class="lj-bulk-preview-head">${btn('back-preview', '‹ 返回列表')}<strong>预览词条：${esc(row?.category.name || p.categoryId)}</strong>${btn('toggle-preview-choice', checked ? '✓ 已勾选' : '＋勾选此条', `data-id="${esc(p.categoryId)}" class="lj-button ${checked ? 'primary' : ''}"`)}</div>${pathHTML(row)}${versions.length > 1 ? `<select class="lj-select" data-bp-version aria-label="正文版本">${versions.map(v => `<option value="${esc(v.slotKey)}" ${v.slotKey === selected?.slotKey ? 'selected' : ''}>${esc(v.label)}</option>`).join('')}</select>` : selected ? `<div class="lj-meta">${esc(selected.label)}</div>` : ''}${selected ? `<p class="lj-place-note lj-material-conditions">${esc(selected.conditions)}</p>` : ''}${p.loading ? '<p class="lj-place-note">正在读取正文…</p>' : `<article class="lj-material-preview-body">${body ? esc(body) : '<span class="lj-meta">此词条当前版本暂无独立正文。</span>'}</article>`}`;
    }

    const confirmLabel = () => state.actionMode === 'remove'
      ? `下一步：核对解除 (${state.pending.length})`
      : `下一步：核对挂接 (${state.pending.length})`;

    function paint(keepInputFocus = false) {
      if (state.preview) {
        dialog.innerHTML = `<header class="lj-bulk-dialog-head"><h3>批量管理词条 · 目标：${esc(sample)}</h3><button type="button" class="lj-button" data-bp-action="cancel" aria-label="关闭">×</button></header><div class="lj-bulk-dialog-body">${renderPreview()}</div><footer class="lj-dialog-actions"><span class="lj-meta" style="margin-right:auto">已勾选 <b>${state.pending.length}</b> 条词条</span>${btn('cancel', '取消')}${btn('confirm', confirmLabel(), `class="lj-button primary" ${state.pending.length ? '' : 'disabled'}`)}</footer>`;
        return;
      }
      if (keepInputFocus && dialog.querySelector('[data-bp-results]')) {
        dialog.querySelector('[data-bp-results]').innerHTML = renderResults();
        dialog.querySelectorAll('[data-bp-pending-count]').forEach(n => { n.textContent = String(state.pending.length); });
        const confirmBtn = dialog.querySelector('[data-bp-action="confirm"]');
        if (confirmBtn) {
          confirmBtn.disabled = !state.pending.length;
          confirmBtn.textContent = confirmLabel();
        }
        dialog.querySelectorAll('[data-bp-tab]').forEach(n => n.setAttribute('aria-pressed', String(n.dataset.bpTab === state.list)));
        dialog.querySelectorAll('[data-bp-mode]').forEach(n => n.setAttribute('aria-pressed', String(n.dataset.bpMode === state.actionMode)));
        return;
      }
      dialog.innerHTML = `<header class="lj-bulk-dialog-head"><h3>批量管理词条 · 目标：${esc(sample)}</h3><button type="button" class="lj-button" data-bp-action="cancel" aria-label="关闭">×</button></header><div class="lj-bulk-picker-bar"><div class="lj-material-search"><span>⌕</span><input type="search" data-bp-query placeholder="实时搜索词条名称或分类路径" value="${esc(state.query)}" autocomplete="off">${state.query ? '<button type="button" data-bp-action="clear-search" aria-label="清空搜索">×</button>' : ''}</div><div class="lj-bulk-tabs"><button type="button" class="lj-button" data-bp-action="mode-add" data-bp-mode="add" aria-pressed="${state.actionMode === 'add'}">批量挂接</button><button type="button" class="lj-button" data-bp-action="mode-remove" data-bp-mode="remove" aria-pressed="${state.actionMode === 'remove'}">批量解除</button><button type="button" class="lj-button" data-bp-action="tab-browse" data-bp-tab="browse" aria-pressed="${state.list === 'browse'}">分类浏览</button><button type="button" class="lj-button" data-bp-action="tab-pending" data-bp-tab="pending" aria-pressed="${state.list === 'pending'}">已勾选 (<span data-bp-pending-count>${state.pending.length}</span>)</button></div></div><div class="lj-bulk-dialog-body" data-bp-results>${renderResults()}</div><footer class="lj-dialog-actions"><span class="lj-meta" style="margin-right:auto">${state.actionMode === 'remove' ? '批量解除模式' : '批量挂接模式'} · 已选 <b data-bp-pending-count>${state.pending.length}</b> 条</span>${btn('cancel', '取消')}${btn('confirm', confirmLabel(), `class="lj-button primary" ${state.pending.length ? '' : 'disabled'}`)}</footer>`;
    }

    async function loadPreview(categoryId, slotKey = null) {
      const versions = materialPreviewVersions(ui.engine, categoryId);
      const selected = versions.find(v => v.slotKey === slotKey) || versions[0];
      const preview = state.preview = { categoryId, slotKey: selected?.slotKey || null, loading: Boolean(selected) };
      paint();
      if (selected) {
        try { await ui.bridge.session.ensureBodies?.([selected.packageId]); }
        catch (err) { if (!finished && state.preview === preview) ui.notify(err.message || '正文读取失败', 'error'); }
        if (!finished && state.preview === preview) { preview.loading = false; paint(); }
      }
    }

    dialog.addEventListener('input', event => {
      if (!event.target.hasAttribute('data-bp-query') || event.isComposing) return;
      state.query = event.target.value; state.page = 0; state.list = 'browse';
      paint(true);
    });
    dialog.addEventListener('compositionend', event => {
      if (!event.target.hasAttribute('data-bp-query')) return;
      state.query = event.target.value; state.page = 0; state.list = 'browse';
      paint(true);
    });
    dialog.addEventListener('change', event => {
      const choice = event.target.dataset?.bpChoice;
      if (choice) {
        state.pending = state.pending.includes(choice) ? state.pending.filter(x => x !== choice) : [...state.pending, choice];
        paint(true);
        return;
      }
      if (event.target.hasAttribute('data-bp-version') && state.preview) {
        void loadPreview(state.preview.categoryId, event.target.value);
      }
    });
    dialog.addEventListener('click', event => {
      const n = event.target.closest('[data-bp-action]');
      if (!n || n.disabled) return;
      const cmd = n.dataset.bpAction, id = n.dataset.id;
      if (cmd === 'cancel') { finish([], state.actionMode); return; }
      if (cmd === 'confirm') { finish([...state.pending], state.actionMode); return; }
      if (cmd === 'mode-add') state.actionMode = 'add';
      else if (cmd === 'mode-remove') state.actionMode = 'remove';
      else if (cmd === 'layer') Object.assign(state, { group: 'ordinary', layer: n.dataset.layer, parentId: null, page: 0, list: 'browse', query: '' });
      else if (cmd === 'types') Object.assign(state, { group: 'types', layer: '', parentId: null, page: 0, list: 'browse', query: '' });
      else if (cmd === 'children') { const row = model.byId.get(id); if (row) Object.assign(state, { group: row.group, layer: row.category.layer, parentId: id, page: 0, list: 'browse', query: '' }); }
      else if (cmd === 'up') {
        const row = model.byId.get(state.parentId);
        if (row) { state.parentId = row.parentId; if (state.group === 'types' && !state.parentId) state.layer = ''; }
        else Object.assign(state, { group: 'ordinary', layer: '', parentId: null });
        state.page = 0;
      }
      else if (cmd === 'tab-browse' || cmd === 'browse') { state.list = 'browse'; state.page = 0; }
      else if (cmd === 'tab-pending') { state.list = 'pending'; state.page = 0; }
      else if (cmd === 'clear-search') { state.query = ''; state.page = 0; }
      else if (cmd === 'previous') state.page = Math.max(0, state.page - 1);
      else if (cmd === 'next') state.page += 1;
      else if (cmd === 'preview') { void loadPreview(id); return; }
      else if (cmd === 'back-preview') state.preview = null;
      else if (cmd === 'toggle-preview-choice') {
        state.pending = state.pending.includes(id) ? state.pending.filter(x => x !== id) : [...state.pending, id];
      }
      paint();
    });
    dialog.addEventListener('cancel', event => { event.preventDefault(); finish([], state.actionMode); });
    paint();
    document.body.append(dialog);
    dialog.showModal?.();
  });
}

export function createBulkPlaceMaterial(ui, list, redraw) {
  const selected = new Map();
  let active = false, working = false, showSelected = false, page = [];
  const store = ui.bridge.store;
  function syncPage(found) {
    if (interfaceMode(ui) === 'simple' || !ui.engine.data.materialLibrary) {
      active = false; selected.clear(); showSelected = false; page = [];
      return 0;
    }
    page = found.map(row => row.entity || row).filter(eligible);
    return page.length;
  }
  function headerTrigger() {
    if (active || interfaceMode(ui) === 'simple' || !ui.engine.data.materialLibrary || !page.length) return '';
    return `<button type="button" class="lj-button lj-bulk-trigger" data-bulk-action="start" title="勾选本页多处点位，一次批量挂接或解除公共词条">批量挂词条 (${page.length})</button>`;
  }
  function tools() {
    if (!active) return '';
    const all = page.length > 0 && page.every(row => selected.has(row.id));
    const items = showSelected && selected.size ? `<ul class="lj-bulk-names">${[...selected.values()].map(row =>
      `<li><span>${esc(nameOf(row))} · ${esc(row.id)}</span>${control('remove', '移除', `data-id="${esc(row.id)}" aria-label="移除${esc(nameOf(row))}"`)}</li>`).join('')}</ul>` : '';
    return control('page', all ? '取消本页' : '全选本页', page.length ? '' : 'disabled') +
      control('list', `已选 ${selected.size} 处`, `aria-expanded="${showSelected}" ${selected.size ? '' : 'disabled'}`) +
      control('review', '选词条 ›', selected.size && !working ? 'class="lj-button primary"' : 'disabled') + control('exit', '取消') + items;
  }
  function toolbar(found) {
    syncPage(found);
    if (!active) return '';
    const tag = ui.layout === 'desktop' ? 'li' : 'div';
    return `<${tag} class="lj-bulk-tools" data-bulk-tools aria-label="点位批量挂接">${tools()}</${tag}>`;
  }
  function selection(entity, text) {
    if (!active || interfaceMode(ui) === 'simple' || !eligible(entity)) return '';
    return `<button type="button" class="lj-bulk-point" data-bulk-action="point" data-id="${esc(entity.id)}" aria-pressed="${selected.has(entity.id)}"><span class="lj-bulk-check" aria-hidden="true"></span><span><b class="lj-name">${esc(nameOf(entity))}</b><small class="lj-meta">${esc(text)}</small></span></button>`;
  }
  function sync() {
    const bar = list.querySelector('[data-bulk-tools]');
    if (bar) bar.innerHTML = tools();
    for (const node of list.querySelectorAll('[data-bulk-action="point"]')) node.setAttribute('aria-pressed', String(selected.has(node.dataset.id)));
  }
  async function review() {
    const fixed = [...selected.keys()];
    const categoryIds = await openBulkMaterialPicker(ui, [...selected.values()]);
    if (!categoryIds?.length) return;
    const isRemove = categoryIds.actionMode === 'remove';
    const before = store.read(), data = ui.engine.data, library = data.materialLibrary;
    const validCategories = categoryIds.map(id => library?.categories?.[id]).filter(Boolean);
    if (!validCategories.length) throw new Error('所选词条已发生变化，请重新选择。');
    const placePlans = [], listed = [];
    let totalChanges = 0;
    for (const id of fixed) {
      const place = await ui.bridge.catalog.browseNode(id);
      if (place?.id === id && eligible(place)) {
        const patch = before.placeEdits.created[id] || before.placeEdits.overrides[id];
        const bindings = patch?.bindings || placeBindingGroups(place, data);
        const toChange = [], notes = [];
        for (const cat of validCategories) {
          const existing = bindings.find(row => row.categoryId === cat.id);
          if (isRemove) {
            if (existing) { toChange.push(cat.id); notes.push(`${cat.name}：×解除`); totalChanges += 1; }
            else notes.push(`${cat.name}：原本未挂`);
          } else {
            if (existing) notes.push(`${cat.name}：${existing.enabled === false ? '已挂（暂停）' : '已挂'}`);
            else { toChange.push(cat.id); notes.push(`${cat.name}：＋新增`); totalChanges += 1; }
          }
        }
        if (toChange.length) placePlans.push({ place, bindings, toChange });
        listed.push({ label: `${nameOf(place)} · ${id}`, notes: [notes.join('；')] });
      } else {
        listed.push({ label: `${nameOf(place || selected.get(id))} · ${id} · 当前不可操作` });
      }
    }
    const catSummary = validCategories.slice(0, 3).map(cat => categoryPath(library, cat.id).map(r => r.name).join(' › ')).join('；') + (validCategories.length > 3 ? ` 等 ${validCategories.length} 条` : '');
    const actionNoun = isRemove ? '解除挂接' : '新增挂接';
    const choice = await ui.ask({
      title: `确认批量${actionNoun}（${fixed.length} 处点位 × ${validCategories.length} 条词条）`,
      message: `所选词条：${catSummary}\n预计${actionNoun} ${totalChanges} 项（涉及 ${placePlans.length} 处点位）。`,
      sections: [{ label: '核对各处点位变更明细', rows: listed, open: true }],
      choices: [{ id: 'cancel', label: '返回重选' }, ...(placePlans.length ? [{ id: 'apply', label: `确认${isRemove ? '解除' : '挂接'} (${totalChanges})`, primary: true }] : [])],
    });
    if (choice !== 'apply' || !placePlans.length) return;
    await store.update(draft => {
      for (const { place, bindings, toChange } of placePlans) {
        const table = Object.hasOwn(draft.placeEdits.created, place.id) ? draft.placeEdits.created : draft.placeEdits.overrides;
        const patch = table[place.id] ||= {};
        const baseList = patch.bindings || bindings.map(({ categoryId, enabled }) => ({ categoryId, enabled: enabled !== false }));
        if (isRemove) {
          const removeSet = new Set(toChange);
          patch.bindings = baseList.filter(row => !removeSet.has(row.categoryId));
        } else {
          patch.bindings = [...baseList];
          for (const categoryId of toChange) patch.bindings.push({ categoryId, enabled: true });
        }
        capturePersonalPlace(data, draft, place);
      }
    }, { expectedRevision: before.revision });
    active = false; selected.clear(); showSelected = false;
    await ui.bridge.session.refresh();
    ui.notify(`已为 ${placePlans.length} 处点位${isRemove ? '解除' : '新增'} ${totalChanges} 项词条挂接。`);
    await redraw();
  }
  async function act(action, id) {
    if (working) return;
    if (action === 'start' || action === 'exit') {
      active = action === 'start'; selected.clear(); showSelected = false;
      await redraw(); return;
    }
    if (!active) return;
    if (action === 'review') {
      if (!selected.size) return;
      working = true; sync();
      try { await review(); } finally {
        working = false; sync();
        if (active) list.querySelector('[data-bulk-action="review"]')?.focus({ preventScroll: true });
      }
      return;
    }
    if (action === 'list') showSelected = !showSelected;
    else if (action === 'remove') selected.delete(id);
    else if (action === 'point') {
      const place = page.find(row => row.id === id);
      if (place) { if (selected.has(id)) selected.delete(id); else selected.set(id, place); }
    } else if (action === 'page') {
      const all = page.every(row => selected.has(row.id));
      for (const place of page) { if (all) selected.delete(place.id); else selected.set(place.id, place); }
    }
    if (!selected.size) showSelected = false;
    sync();
  }
  return { syncPage, headerTrigger, toolbar, selection, act, get active() { return active && interfaceMode(ui) !== 'simple'; } };
}
