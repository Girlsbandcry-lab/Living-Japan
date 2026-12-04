import { mountQuickControls } from './quick-controls.js';
import { legacyEntryPosition, readThemePreference } from './ui-preferences.js';

// LJ-FLOATING-ENTRY-20261125: 4-edge morphing daruma, auto-retreat while main panel is open, compact symmetrical quick menu.
const DARUMA_SVG =
  '<svg class="lj-fab-expanded-flower lj-fab-daruma" viewBox="0 0 64 64" aria-hidden="true" focusable="false"><path d="M32 3C15 3 6 17 5 37 4 53 15 61 32 61S60 53 59 37C58 17 49 3 32 3Z" fill="#dd332d" stroke="#a62022" stroke-width="2"/><path d="M13 22C14 11 24 8 32 8S50 11 51 22L49 35C44 41 20 41 15 35Z" fill="#fff2d7"/><path d="M15 19Q22 11 28 17M36 17Q43 11 49 19" fill="none" stroke="#312b2a" stroke-width="3.4" stroke-linecap="round"/><g class="lj-daruma-eyes"><path d="M15 23Q22 18 28 23Q22 29 15 23M36 23Q43 18 50 23Q43 29 36 23" fill="#fff" stroke="#6d392f" stroke-width="1.2"/><circle cx="25" cy="23" r="2.8" fill="#292525"/><circle cx="46" cy="23" r="2.8" fill="#292525"/></g><path d="M31 25 29 30 34 30M29 32Q23 28 18 33M35 32Q41 28 46 33M22 35Q32 40 43 34" fill="none" stroke="#3a2c29" stroke-width="2.3" stroke-linecap="round"/><path d="M23 39 20 46M32 41 32 48M41 39 44 46M13 40 10 48M51 40 54 48" stroke="#f5bd58" stroke-width="2.3" stroke-linecap="round"/><path d="M23 51Q32 47 41 51L39 57 25 57Z" fill="#f6c966"/><path d="M29 51 29 55M35 51 35 55" stroke="#a52a24" stroke-width="1.6"/></svg>' +
  '<svg class="lj-fab-edge-flower lj-fab-daruma-squashed lj-fab-edge-v" viewBox="0 0 19 58" aria-hidden="true" focusable="false"><rect class="lj-fab-tab-frame" x=".5" y=".5" width="18" height="57" rx="5"/><path d="M9.5 4C3 4 2 12 2.2 30L2 44Q2 54 9.5 54T17 44L16.8 30C17 12 16 4 9.5 4Z" fill="#dc352e"/><path d="M4 17Q4 10 9.5 10T15 17L14 33Q9.5 38 5 33Z" fill="#fff2d7"/><path d="M4.5 18 7.8 15.5M11 15.5 14.5 18" stroke="#332925" stroke-width="1.8" stroke-linecap="round"/><g class="lj-daruma-eyes"><ellipse cx="6.8" cy="23" rx="2.5" ry="3.5" fill="#fff"/><ellipse cx="12.3" cy="23" rx="2.2" ry="3.5" fill="#fff"/><ellipse cx="8" cy="23.5" rx="1.3" ry="2.2" fill="#292525"/><ellipse cx="13.3" cy="23.5" rx="1.2" ry="2.2" fill="#292525"/></g><path d="M9.5 26 8.5 29 11 29M8.8 31 5 32.5M10.5 31 14 32.5M6 34Q9.5 37 13 33.5" fill="none" stroke="#382b27" stroke-width="1.4" stroke-linecap="round"/><path d="M5 39 4 44M9.5 40 9.5 45M14 39 15 44" stroke="#f6c866" stroke-width="1.8" stroke-linecap="round"/><rect x="5.5" y="47" width="8" height="5" rx="1.5" fill="#f6c866"/><path d="M8 48 8 51M11 48 11 51" stroke="#a52a24" stroke-width="1"/></svg>' +
  '<svg class="lj-fab-edge-flower lj-fab-daruma-squashed-h lj-fab-edge-h" viewBox="0 0 58 19" aria-hidden="true" focusable="false"><rect class="lj-fab-tab-frame" x=".5" y=".5" width="57" height="18" rx="5"/><path d="M4 9.5C4 3 12 2 29 2.2L44 2Q54 2 54 9.5T44 17L29 16.8C12 17 4 16 4 9.5Z" fill="#dc352e"/><path d="M14 4.2Q29 3 44 4.2L42 14.8Q29 16.2 16 14.8Z" fill="#fff2d7"/><path d="M17 7.2Q21 4.6 25 6.8M33 6.8Q37 4.6 41 7.2" fill="none" stroke="#332925" stroke-width="1.7" stroke-linecap="round"/><g class="lj-daruma-eyes"><ellipse cx="22" cy="10.2" rx="3.4" ry="2.5" fill="#fff"/><ellipse cx="36" cy="10.2" rx="3.4" ry="2.5" fill="#fff"/><circle cx="22.6" cy="10.4" r="1.6" fill="#292525"/><circle cx="36.6" cy="10.4" r="1.6" fill="#292525"/></g><path d="M27.2 13.4Q29 15 30.8 13.4" fill="none" stroke="#382b27" stroke-width="1.4" stroke-linecap="round"/><path d="M9 6.5 7 12.5M49 6.5 51 12.5" stroke="#f6c866" stroke-width="1.7" stroke-linecap="round"/></svg>';

const instances = new WeakMap();
const EDGE_SNAP_GAP = 24;
const IDLE_HIDE_MS = 1100;

export function ensureEntryStyles(document) {
  if (document.getElementById('living-japan-entry-styles')) return;
  const link = document.createElement('link');
  link.id = 'living-japan-entry-styles'; link.rel = 'stylesheet';
  link.href = new URL('./floating-entry.css', import.meta.url).href;
  (document.head || document.documentElement).appendChild(link);
}

export function createFloatingEntry({ store, open, onMenuOpen, mapPreferences, getQuotaDrafts, getMapId = () => store.read().boardId || 'japan', document = globalThis.document, window = globalThis.window } = {}) {
  if (!document?.body || !store?.read || !store?.update) throw new TypeError('悬浮入口需要页面与用户存储');
  instances.get(document)?.();
  window ||= document.defaultView || globalThis;
  ensureEntryStyles(document);
  const cleanup = [], timers = { idle: null, press: null };
  const now = () => window.performance?.now() ?? Date.now();
  const later = (fn, ms) => window.setTimeout(fn, ms);
  const clear = key => { if (timers[key] !== null) window.clearTimeout(timers[key]); timers[key] = null; };
  const on = (node, name, fn) => { node?.addEventListener?.(name, fn); cleanup.push(() => node?.removeEventListener?.(name, fn)); };
  const make = (tag, className, text) => { const node = document.createElement(tag); node.className = className || ''; if (text) node.textContent = text; return node; };

  const control = make('div'); control.id = 'living-japan-floating-control';
  control.setAttribute('data-panel-open', 'false');
  control.setAttribute('data-menu-open', 'false');
  const button = make('button'); button.id = 'living-japan-open'; button.type = 'button'; button.innerHTML = DARUMA_SVG;
  button.setAttribute('aria-haspopup', 'menu'); button.setAttribute('aria-expanded', 'false');

  const menu = make('div'); menu.id = 'living-japan-floating-menu'; menu.hidden = true; menu.setAttribute('role', 'menu'); menu.setAttribute('aria-label', 'Living Japan 快捷开关');
  control.append(button, menu);
  document.body.append(control);

  let destroyed = false, isOpen = false, hovered = false, focused = false, gesture = null, suppressUntil = 0, errorText = '';
  let saved = store.read(), mapId = getMapId(), savedPoint, savedEdge;
  const media = window.matchMedia?.('(prefers-color-scheme: dark)');

  const controls = mountQuickControls(menu, {
    store,
    getQuotaDrafts: scene => getQuotaDrafts?.(scene),
    onClose: () => closeMenu(true),
    onError: setError,
    host: {
      getMode(snapshot) {
        const legacy = snapshot.extensionUi?.interfaceMode;
        return mapPreferences?.getMode ? mapPreferences.getMode(legacy) : (legacy === 'simple' ? 'simple' : 'author');
      },
      setMode(id) {
        if (mapPreferences?.setMode) return mapPreferences.setMode(id);
        return store.update(draft => { (draft.extensionUi ||= {}).interfaceMode = id; });
      },
      openPanel: requestOpen,
    },
  });

  function box() {
    const view = window.visualViewport;
    return { left: view?.offsetLeft || 0, top: view?.offsetTop || 0, width: view?.width || window.innerWidth, height: view?.height || window.innerHeight };
  }
  function applyPosition(value, edge) {
    const view = box(), maxX = Math.max(view.left, view.left + view.width - 58), maxY = Math.max(view.top, view.top + view.height - 58);
    const x = edge === 'left' ? view.left : edge === 'right' ? maxX : Math.max(view.left, Math.min(maxX, value.x));
    const y = edge === 'top' ? view.top : edge === 'bottom' ? maxY : Math.max(view.top, Math.min(maxY, value.y));
    const applied = { x: Math.round(x), y: Math.round(y) };
    control.style.left = `${applied.x}px`; control.style.top = `${applied.y}px`; control.style.right = 'auto'; control.style.bottom = 'auto';
    return applied;
  }
  function nearestEdge() {
    const rect = control.getBoundingClientRect(), view = box();
    if (!rect.width && !rect.height) return savedEdge || (!savedPoint ? 'right' : null);
    const hit = [['left', rect.left - view.left], ['right', view.left + view.width - rect.right], ['top', rect.top - view.top], ['bottom', view.top + view.height - rect.bottom]]
      .filter(([, gap]) => gap >= -4 && gap <= EDGE_SNAP_GAP).sort((a, b) => a[1] - b[1])[0]?.[0] || null;
    return hit || (!savedPoint ? 'right' : null);
  }
  // LJ-R28-FAB-VIEWPORT: SillyTavern's transformed root can have zero height on a fresh mobile screen.
  function positionInViewport() {
    if (savedPoint) {
      applyPosition(savedPoint, savedEdge);
      return;
    }
    const view = box();
    control.style.setProperty('--lj-entry-view-top', view.top + 'px');
    control.style.setProperty('--lj-entry-view-bottom', (view.top + view.height) + 'px');
    control.style.setProperty('--lj-entry-view-right', (view.left + view.width) + 'px');
    control.style.left = ''; control.style.top = '';
    control.style.right = ''; control.style.bottom = '';
  }
  function restorePosition() {
    const position = mapPreferences?.read(mapId) || legacyEntryPosition(saved);
    savedPoint = position?.position || null;
    savedEdge = position?.edge || null;
    positionInViewport();
    if (!menu.hidden) positionMenu();
    scheduleIdle();
  }
  function reveal() { clear('idle'); control.removeAttribute('data-edge-hidden'); }
  function scheduleIdle() {
    reveal();
    if (destroyed || gesture || hovered || focused || isOpen || !menu.hidden) return;
    const initialEdge = savedEdge || nearestEdge();
    if (!initialEdge) return;
    timers.idle = later(() => {
      timers.idle = null;
      const edge = savedEdge || nearestEdge();
      if (edge && !gesture && !hovered && !focused && !isOpen && menu.hidden) control.setAttribute('data-edge-hidden', edge);
    }, IDLE_HIDE_MS);
  }
  function render() {
    const active = saved.livingJapanSettings?.masterEnabled !== false;
    button.setAttribute('data-enabled', String(active)); button.setAttribute('data-error', String(Boolean(errorText)));
    const label = `Living Japan · 提示注入${active ? '已开启' : '已暂停'}；单击打开，右键或长按快捷开关`;
    button.title = errorText ? `${label}\n${errorText}` : label; button.setAttribute('aria-label', button.title);
    const theme = readThemePreference(saved);
    control.setAttribute('data-theme', theme === 'night' || (theme === 'auto' && media?.matches) ? 'night' : 'day');
  }
  function setError(error) {
    errorText = error ? String(error.message || error) : '';
    controls.setError(error);
    render();
  }
  function positionMenu() {
    const view = box(), rect = control.getBoundingClientRect(), size = menu.getBoundingClientRect();
    const width = Math.min(size.width || 272, view.width - 16), height = Math.min(size.height || 320, view.height - 16);
    const left = Math.max(view.left + 8, Math.min(view.left + view.width - width - 8, rect.right - width));
    const preferredTop = rect.top - height - 8;
    const top = Math.max(view.top + 8, Math.min(view.top + view.height - height - 8, preferredTop >= view.top + 8 ? preferredTop : rect.bottom + 8));
    menu.style.left = `${Math.round(left)}px`; menu.style.top = `${Math.round(top)}px`;
    menu.style.maxHeight = `${Math.max(80, view.height - 16)}px`;
  }
  function closeMenu(restoreFocus = false) {
    menu.hidden = true;
    control.setAttribute('data-menu-open', 'false');
    button.setAttribute('aria-expanded', 'false');
    if (restoreFocus && !isOpen) button.focus();
    scheduleIdle();
  }
  function openMenu({prepareMap = true} = {}) {
    reveal();
    menu.hidden = false;
    controls.render();
    control.setAttribute('data-menu-open', 'true');
    button.setAttribute('aria-expanded', 'true');
    positionMenu();
    controls.focusFirst();
    if (prepareMap) onMenuOpen?.();
  }
  function requestOpen() {
    closeMenu();
    try { Promise.resolve(open?.()).catch(setError); } catch (error) { setError(error); }
  }
  on(button, 'click', event => { event.preventDefault(); event.stopPropagation(); if (now() >= suppressUntil) requestOpen(); });
  on(button, 'contextmenu', event => { event.preventDefault(); event.stopPropagation(); openMenu(); });
  on(button, 'keydown', event => {
    if (event.key === 'ContextMenu' || (event.shiftKey && event.key === 'F10')) { event.preventDefault(); openMenu(); }
    else if (event.key === 'Escape') closeMenu(true);
  });
  on(button, 'pointerdown', event => {
    if (event.button !== undefined && event.button !== 0) return;
    reveal(); const rect = control.getBoundingClientRect();
    gesture = { id: event.pointerId, x: event.clientX, y: event.clientY, left: rect.left, top: rect.top, dragging: false, long: false };
    try { button.setPointerCapture?.(event.pointerId); } catch { /* Capture is optional in embedded WebViews. */ }
    clear('press');
    if (event.pointerType === 'touch' || event.pointerType === 'pen') timers.press = later(() => {
      timers.press = null; if (!gesture || gesture.dragging) return;
      gesture.long = true; suppressUntil = now() + 700; openMenu();
    }, 580);
  });
  on(button, 'pointermove', event => {
    if (!gesture || event.pointerId !== gesture.id) return;
    if (gesture.long) { event.preventDefault(); return; }
    const dx = event.clientX - gesture.x, dy = event.clientY - gesture.y;
    if (!gesture.dragging && Math.hypot(dx, dy) < 8) return;
    if (!gesture.dragging) { gesture.dragging = true; clear('press'); closeMenu(); control.setAttribute('data-dragging', 'true'); }
    gesture.point = applyPosition({ x: gesture.left + dx, y: gesture.top + dy }); event.preventDefault();
  });
  function finish(event) {
    if (!gesture || (event.pointerId !== undefined && event.pointerId !== gesture.id)) return;
    const done = gesture; gesture = null; clear('press'); control.removeAttribute('data-dragging');
    try { button.releasePointerCapture?.(done.id); } catch { /* Capture may already have ended. */ }
    if (done.dragging) {
      suppressUntil = now() + 500; savedEdge = nearestEdge(); savedPoint = applyPosition(done.point, savedEdge);
      const position = { ...savedPoint }, edge = savedEdge;
      const owner = mapId;
      const savedPosition = mapPreferences ? mapPreferences.save(owner, position, edge)
        : store.update(draft => { draft.extensionUi ||= {}; draft.extensionUi.entryPosition = position; draft.extensionUi.entryDockEdge = edge; return draft; });
      savedPosition.then(() => { if (!destroyed && owner === mapId && !gesture) restorePosition(); }).catch(setError);
    } else if (done.long || event.type !== 'pointerup') suppressUntil = now() + 500;
    scheduleIdle();
  }
  for (const type of ['pointerup', 'pointercancel', 'lostpointercapture']) on(button, type, finish);
  for (const type of ['pointerup', 'pointercancel']) on(document, type, finish);
  on(control, 'pointerenter', () => { hovered = true; reveal(); });
  on(control, 'pointerleave', () => { hovered = false; scheduleIdle(); });
  on(control, 'focusin', () => { focused = true; reveal(); });
  on(control, 'focusout', event => { focused = control.contains(event.relatedTarget); scheduleIdle(); });
  on(document, 'pointerdown', event => { if (!menu.hidden && !control.contains(event.target)) closeMenu(); });
  function viewportChanged() { positionInViewport(); if (!menu.hidden) positionMenu(); scheduleIdle(); }
  on(window, 'resize', viewportChanged); on(window.visualViewport, 'resize', viewportChanged); on(window.visualViewport, 'scroll', viewportChanged);
  on(media, 'change', render);
  const unsubscribeMode = mapPreferences?.subscribe?.(() => controls.render());
  const unsubscribe = store.subscribe?.(value => {
    saved = value; render();
    const nextMap = getMapId();
    if (nextMap !== mapId) {
      mapId = nextMap;
      if (gesture) {
        clear('press');
        control.removeAttribute('data-dragging');
        gesture = null;
      }
      restorePosition();
    } else if (!mapPreferences && !gesture) {
      restorePosition();
    }
  });
  render(); restorePosition();
  function destroy() {
    if (destroyed) return; destroyed = true; clear('idle'); clear('press'); unsubscribe?.(); unsubscribeMode?.(); controls.destroy();
    cleanup.forEach(fn => fn()); control.remove();
    if (instances.get(document) === destroy) instances.delete(document);
  }
  instances.set(document, destroy);
  return {
    button, control, destroy, setError, openMenu, setWrapperChoices: controls.setWrapperChoices,
    setQuotaDraftReader(read) { getQuotaDrafts = read; },
    setOpen(value) {
      isOpen = Boolean(value);
      control.setAttribute('data-panel-open', String(isOpen));
      if (isOpen && !menu.hidden) closeMenu(false);
      else scheduleIdle();
    },
  };
}
