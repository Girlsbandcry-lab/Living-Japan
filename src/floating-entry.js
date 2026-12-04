import { buildShimaEnagaSvg } from './shima-enaga-svg.js';
import { mountQuickControls } from './quick-controls.js';
import { legacyEntryPosition, readThemePreference } from './ui-preferences.js';

// LJ-R32-FLOATING-ENTRY: Keep the animated bird mounted across unrelated updates.
const instances = new WeakMap();
const EDGE_SNAP_GAP = 24;
const IDLE_HIDE_MS = 1100;
const SINGLE_CLICK_MS = 220;
const LONG_PRESS_MS = 550;
const PULSE_MS = 380;
const SEASONS = new Set(['spring', 'summer', 'autumn', 'winter']);
const DAYPARTS = new Set(['dawn', 'day', 'dusk', 'night']);
const WEATHER = new Set(['clear', 'cloudy', 'rain', 'snow', 'wind']);

export function ensureEntryStyles(document) {
  if (document.getElementById('living-japan-entry-styles')) return;
  const link = document.createElement('link');
  link.id = 'living-japan-entry-styles'; link.rel = 'stylesheet';
  link.href = new URL('./floating-entry.css', import.meta.url).href;
  (document.head || document.documentElement).appendChild(link);
}

export function createFloatingEntry({ store, open, onMenuOpen, onProgramUpdate, onPackUpdate, mapPreferences, getQuotaDrafts, getMapId = () => store.read().boardId || 'japan', document = globalThis.document, window = globalThis.window } = {}) {
  if (!document?.body || !store?.read || !store?.update) throw new TypeError('悬浮入口需要页面与用户存储');
  instances.get(document)?.();
  window ||= document.defaultView || globalThis;
  ensureEntryStyles(document);
  const cleanup = [], timers = { idle: null, press: null, click: null, pulse: null, speech: null };
  const now = () => window.performance?.now() ?? Date.now();
  const later = (fn, ms) => window.setTimeout(fn, ms);
  const clear = key => { if (timers[key] !== null) window.clearTimeout(timers[key]); timers[key] = null; };
  const on = (node, name, fn) => { node?.addEventListener?.(name, fn); cleanup.push(() => node?.removeEventListener?.(name, fn)); };
  const make = (tag, className, text) => { const node = document.createElement(tag); node.className = className || ''; if (text) node.textContent = text; return node; };

  const control = make('div'); control.id = 'living-japan-floating-control';
  control.setAttribute('data-panel-open', 'false');
  control.setAttribute('data-menu-open', 'false');
  const button = make('button'); button.id = 'living-japan-open'; button.type = 'button';
  button.setAttribute('aria-haspopup', 'menu'); button.setAttribute('aria-expanded', 'false');

  const menu = make('div'); menu.id = 'living-japan-floating-menu'; menu.hidden = true; menu.setAttribute('role', 'menu'); menu.setAttribute('aria-label', 'Living Japan 快捷开关');
  const dot = make('span', 'lj-shima-update-dot');
  dot.hidden = true; dot.setAttribute('aria-hidden', 'true');
  const bubble = make('div', 'lj-shima-speech-bubble');
  bubble.hidden = true;
  const announcement = make('button', 'lj-shima-speech-action');
  announcement.type = 'button';
  const dismiss = make('button', 'lj-shima-speech-dismiss', '×');
  dismiss.type = 'button'; dismiss.setAttribute('aria-label', '收起提醒');
  bubble.append(announcement, dismiss);
  control.append(button, bubble, menu);
  document.body.append(control);

  let destroyed = false, isOpen = false, hovered = false, focused = false, gesture = null, suppressUntil = 0, errorText = '';
  let saved = store.read(), mapId = getMapId(), savedPoint, savedEdge;
  let ambient = { season: 'none', daypart: 'none', weather: 'none' }, lastSvgSignature;
  let update = { kind: 'none', signature: '' }, pendingSpeech = false, dismissed = false;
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
      update: activateNotice,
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
    return hit;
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
  function positionSpeech() {
    if (bubble.hidden) return;
    const view = box(), rect = control.getBoundingClientRect();
    const leftRoom = rect.left - view.left - 12;
    const rightRoom = view.left + view.width - rect.right - 12;
    const right = rect.left - view.left < Math.min(220, view.width / 2);
    control.dataset.bubbleSide = right ? 'right' : 'left';
    control.style.setProperty('--lj-bubble-space', Math.max(1, right ? rightRoom : leftRoom) + 'px');
    const height = bubble.offsetHeight;
    const top = rect.top - view.top < 48 ? 0 : (rect.height - height) / 2;
    const offset = Math.min(view.top + view.height - height - rect.top - 3, Math.max(view.top - rect.top + 3, top));
    control.style.setProperty('--lj-bubble-top', offset + 'px');
    control.style.setProperty('--lj-tail-top', Math.min(height - 9, Math.max(6, rect.height / 2 - offset - 3)) + 'px');
  }
  function hideSpeech() {
    clear('speech');
    bubble.hidden = true;
    delete bubble.dataset.timed;
  }
  function showSpeech(automatic) {
    if ((!update.program?.available && !update.packs?.available) || update.kind === 'reloading' ||
        dismissed || gesture?.dragging || !menu.hidden || (isOpen && !control.hasAttribute('data-keep-with-panel'))) return;
    reveal();
    pendingSpeech = false;
    clear('speech');
    bubble.hidden = false;
    positionSpeech();
    if (automatic) {
      bubble.dataset.timed = 'true';
      timers.speech = later(() => { hideSpeech(); scheduleIdle(); }, 8000);
    } else {
      delete bubble.dataset.timed;
    }
  }
  function activateNotice() {
    if (update.program?.updating || update.kind === 'reloading') return;
    const action = update.program?.available ? onProgramUpdate : update.packs?.available ? onPackUpdate : null;
    if (!action) return;
    hideSpeech(); closeMenu();
    try { Promise.resolve(action()).catch(setError); } catch (error) { setError(error); }
  }
  function setUpdateSummary(next) {
    const changed = next.signature !== update.signature;
    const previousKind = update.kind;
    update = next;
    control.dataset.updateTrack = next.kind;
    dot.hidden = next.kind === 'none';
    const count = next.packs?.items?.length || 0;
    const pack = count === 1 ? next.packs.items[0].name : null;
    const text = next.kind === 'both' ? '啾！本体和资料包都有更新啦 ✦' :
      next.kind === 'program' ? '啾！本体有新版本，点我更新 ↻' :
      next.kind === 'packs' ? (pack ? '啾！' + pack + '资料有更新 ✦' : '啾！' + count + ' 个资料包有更新 ✦') : '';
    announcement.textContent = next.program?.updating ? '正在更新…' : text;
    announcement.disabled = Boolean(next.program?.updating);
    controls.setUpdateSummary(next);
    if (!text) {
      hideSpeech(); pendingSpeech = false; dismissed = false;
      if (previousKind !== next.kind) scheduleIdle();
      return;
    }
    if (changed) { dismissed = false; pendingSpeech = true; showSpeech(true); }
    else if (!bubble.hidden) positionSpeech();
  }
  on(announcement, 'click', activateNotice);
  on(dismiss, 'click', () => {
    dismissed = true; pendingSpeech = false; hideSpeech(); button.focus({preventScroll:true}); scheduleIdle();
  });
  function restorePosition() {
    const position = mapPreferences?.read(mapId) || legacyEntryPosition(saved);
    savedPoint = position?.position || null;
    savedEdge = position?.edge || null;
    positionInViewport();
    if (!menu.hidden) positionMenu();
    scheduleIdle();
  }
  function reveal() {
    clear('idle');
    if (control.hasAttribute('data-edge-hidden')) {
      control.removeAttribute('data-edge-hidden');
      render();
    }
  }
  function scheduleIdle() {
    reveal();
    if (destroyed || gesture || hovered || focused || isOpen || !menu.hidden || !bubble.hidden) return;
    const initialEdge = savedEdge || nearestEdge();
    if (!initialEdge) return;
    timers.idle = later(() => {
      timers.idle = null;
      const edge = savedEdge || nearestEdge();
      if (edge && !gesture && !hovered && !focused && !isOpen && menu.hidden && bubble.hidden) {
        control.setAttribute('data-edge-hidden', edge);
        render();
      }
    }, IDLE_HIDE_MS);
  }
  function render() {
    const active = saved.livingJapanSettings?.masterEnabled !== false;
    button.setAttribute('data-enabled', String(active)); button.setAttribute('data-error', String(Boolean(errorText)));
    const label = `Living Japan · 提示注入${active ? '已开启' : '已暂停'}；左键单击打开面板，双击切换总开关，右键或长按快捷开关`;
    button.title = errorText ? `${label}\n${errorText}` : label; button.setAttribute('aria-label', button.title);
    const theme = readThemePreference(saved);
    const uiTheme = theme === 'night' || (theme === 'auto' && media?.matches) ? 'night' : 'day';
    const edge = control.getAttribute('data-edge-hidden') || 'none';
    const { season, daypart, weather } = ambient;
    control.setAttribute('data-theme', uiTheme);
    control.setAttribute('data-enabled', String(active));
    control.setAttribute('data-weather', weather);
    const signature = [active, edge, season, daypart, weather, uiTheme].join('|');
    if (lastSvgSignature === signature) return;
    button.innerHTML = buildShimaEnagaSvg({ enabled: active, showBadge: true, edge, season, daypart, weather, uiTheme });
    button.append(dot);
    lastSvgSignature = signature;
  }
  // LJ-ENTRY-WITH-PANEL: the host owns the floating bird while the workspace lives in an iframe.
  function syncPanelPreference() {
    const keep = mapPreferences?.getKeepBirdWithPanel?.() ?? (saved.extensionUi?.keepBirdWithPanel === true);
    if (control.hasAttribute('data-keep-with-panel') === keep) return;
    control.toggleAttribute('data-keep-with-panel', keep);
    if (!keep && isOpen) { hideSpeech(); if (!menu.hidden) closeMenu(); }
    else if (pendingSpeech) showSpeech(true);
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
    if (restoreFocus && (!isOpen || control.hasAttribute('data-keep-with-panel'))) button.focus();
    if (pendingSpeech) showSpeech(true);
    scheduleIdle();
  }
  function openMenu({prepareMap = true} = {}) {
    clear('click'); clear('press'); reveal();
    if (!menu.hidden) return;
    hideSpeech(); menu.hidden = false;
    controls.render();
    control.setAttribute('data-menu-open', 'true');
    button.setAttribute('aria-expanded', 'true');
    positionMenu();
    controls.focusFirst();
    if (prepareMap && !isOpen) onMenuOpen?.();
  }
  function requestOpen() {
    closeMenu();
    if (isOpen) return;
    try { Promise.resolve(open?.()).catch(setError); } catch (error) { setError(error); }
  }
  function toggleInjection() {
    closeMenu();
    const targetMap = mapId;
    store.update(draft => {
      const settings = draft.livingJapanSettings ||= {};
      settings.masterEnabled = settings.masterEnabled === false;
    }).then(() => {
      if (destroyed || mapId !== targetMap) return;
      clear('pulse');
      const awake = store.read().livingJapanSettings?.masterEnabled !== false;
      control.setAttribute('data-pulse', awake ? 'wake' : 'sleep');
      timers.pulse = later(() => { timers.pulse = null; control.removeAttribute('data-pulse'); }, PULSE_MS);
    }).catch(setError);
  }
  on(button, 'click', event => {
    event.preventDefault(); event.stopPropagation();
    if (event.detail === 0) { clear('click'); requestOpen(); return; }
    if (event.button !== 0 || now() < suppressUntil) return;
    if (timers.click !== null) { clear('click'); toggleInjection(); return; }
    timers.click = later(() => {
      timers.click = null;
      requestOpen();
    }, SINGLE_CLICK_MS);
  });
  on(button, 'contextmenu', event => {
    event.preventDefault(); event.stopPropagation();
    if (gesture?.dragging) return;
    if (gesture) { gesture.long = true; suppressUntil = now() + 700; }
    openMenu();
  });
  on(button, 'keydown', event => {
    if (event.key === 'ContextMenu' || (event.shiftKey && event.key === 'F10')) { event.preventDefault(); openMenu(); }
    else if (event.key === 'Escape') closeMenu(true);
  });
  on(button, 'pointerdown', event => {
    if (event.button === 2) clear('click');
    if (event.button !== undefined && event.button !== 0) return;
    if (gesture) return;
    suppressUntil = 0;
    reveal(); const rect = control.getBoundingClientRect();
    gesture = { id: event.pointerId, x: event.clientX, y: event.clientY, left: rect.left, top: rect.top, dragging: false, long: false };
    try { button.setPointerCapture?.(event.pointerId); } catch { /* Capture is optional in embedded WebViews. */ }
    clear('press');
    if (event.pointerType === 'touch' || event.pointerType === 'pen') timers.press = later(() => {
      timers.press = null; if (!gesture || gesture.dragging) return;
      gesture.long = true; suppressUntil = now() + 700; openMenu();
    }, LONG_PRESS_MS);
  });
  on(button, 'pointermove', event => {
    if (!gesture || event.pointerId !== gesture.id) return;
    if (gesture.long) { event.preventDefault(); return; }
    const dx = event.clientX - gesture.x, dy = event.clientY - gesture.y;
    if (!gesture.dragging && Math.hypot(dx, dy) < 8) return;
    if (!gesture.dragging) { gesture.dragging = true; hideSpeech(); clear('press'); clear('click'); closeMenu(); control.setAttribute('data-dragging', 'true'); }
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
    } else if (done.long || event.type !== 'pointerup') {
      clear('click'); suppressUntil = now() + 500;
    }
    if (pendingSpeech) showSpeech(true);
    scheduleIdle();
  }
  for (const type of ['pointerup', 'pointercancel', 'lostpointercapture']) on(button, type, finish);
  for (const type of ['pointerup', 'pointercancel']) on(document, type, finish);
  on(control, 'pointerenter', () => { hovered = true; reveal(); showSpeech(false); });
  on(control, 'pointerleave', () => { hovered = false; if (!focused) hideSpeech(); scheduleIdle(); });
  on(control, 'focusin', () => { focused = true; reveal(); showSpeech(false); });
  on(control, 'focusout', event => { focused = control.contains(event.relatedTarget); if (!focused && !hovered) hideSpeech(); scheduleIdle(); });
  on(document, 'pointerdown', event => { if (!menu.hidden && !control.contains(event.target)) closeMenu(); });
  on(window, 'blur', () => { if (isOpen && control.hasAttribute('data-keep-with-panel') && !menu.hidden) closeMenu(); });
  function viewportChanged() { positionInViewport(); positionSpeech(); if (!menu.hidden) positionMenu(); scheduleIdle(); }
  on(window, 'resize', viewportChanged); on(window.visualViewport, 'resize', viewportChanged); on(window.visualViewport, 'scroll', viewportChanged);
  on(media, 'change', render);
  const unsubscribePreferences = mapPreferences?.subscribe?.(key => {
    syncPanelPreference();
    if (key !== 'keepBirdWithPanel') controls.render();
  });
  const unsubscribe = store.subscribe?.(value => {
    saved = value; syncPanelPreference(); render();
    const nextMap = getMapId();
    if (nextMap !== mapId) {
      mapId = nextMap;
      clear('click');
      if (gesture) {
        clear('press');
        control.removeAttribute('data-dragging');
        gesture = null;
      }
      restorePosition();
    } else if (!mapPreferences && !gesture) {
      const position = legacyEntryPosition(saved);
      if ((position?.edge || null) !== savedEdge || position?.position?.x !== savedPoint?.x || position?.position?.y !== savedPoint?.y) restorePosition();
    }
  });
  syncPanelPreference(); render(); restorePosition();
  function destroy() {
    if (destroyed) return; destroyed = true; Object.keys(timers).forEach(clear); unsubscribe?.(); unsubscribePreferences?.(); controls.destroy();
    cleanup.forEach(fn => fn()); control.remove();
    if (instances.get(document) === destroy) instances.delete(document);
  }
  instances.set(document, destroy);
  return {
    button, control, destroy, setError, openMenu, setUpdateSummary, setWrapperChoices: controls.setWrapperChoices,
    setAmbientState(state) {
      const season = SEASONS.has(state?.season) ? state.season : 'none';
      const daypart = DAYPARTS.has(state?.daypart) ? state.daypart : 'none';
      const weather = WEATHER.has(state?.weather) ? state.weather : 'none';
      if (destroyed || (season === ambient.season && daypart === ambient.daypart && weather === ambient.weather)) return;
      ambient = { season, daypart, weather };
      render();
    },
    setQuotaDraftReader(read) { getQuotaDrafts = read; },
    setOpen(value) {
      isOpen = Boolean(value);
      control.setAttribute('data-panel-open', String(isOpen));
      if (isOpen && !control.hasAttribute('data-keep-with-panel')) hideSpeech();
      else if (pendingSpeech) showSpeech(true);
      if (isOpen && !menu.hidden) closeMenu(false);
      else scheduleIdle();
    },
  };
}
