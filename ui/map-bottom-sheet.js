// LJ-NARROW-MAP-SHEET-20261201: the full-map card follows its handle independently of the normal map divider.
const stages = ['thin', 'middle', 'high'];
const labels = ['收拢', '居中', '展开'];

export function sheetHeights(available) {
  const high = Math.max(38, Math.min(520, Math.round(available) - 86));
  const middle = Math.min(high, Math.round(38 + (high - 38) * 0.55));
  return {thin:38, middle, high};
}

export function nearestSheetStage(height, stops) {
  return stages.reduce((nearest, stage) =>
    Math.abs(height - stops[stage]) < Math.abs(height - stops[nearest]) ? stage : nearest);
}

export function mountMapBottomSheet({page, dock, footer, readStage, onStage}) {
  const header = dock.querySelector('.dock-head'), grip = header.querySelector('.lj-dock-grip');
  const view = dock.ownerDocument.defaultView;
  const events = new view.AbortController(), options = {signal:events.signal};
  let drag = null, dragged = false;
  function stops() {
    const style = view.getComputedStyle(footer), sheetStyle = view.getComputedStyle(dock);
    const margins = [style.marginTop, style.marginBottom, sheetStyle.marginTop, sheetStyle.marginBottom]
      .reduce((total, value) => total + (parseFloat(value) || 0), 0);
    return sheetHeights(page.clientHeight - footer.offsetHeight - margins);
  }
  function draw(height) {
    dock.style.setProperty('--lj-dock-height', height + 'px');
  }
  function refresh() {
    if (drag || !page.clientHeight) return;
    const stage = readStage(), index = stages.indexOf(stage);
    draw(stops()[stage]);
    grip.setAttribute('aria-valuenow', String(index));
    grip.setAttribute('aria-valuetext', labels[index]);
  }
  function commit(stage) { onStage(stage); refresh(); }
  // A touch immediately after pulling the sheet can finish without a browser-generated click.
  let shortcut = null;
  header.addEventListener('touchstart', event => {
    const button = event.target.closest('button');
    const point = event.touches[0];
    shortcut = readStage() === 'thin' && button && !button.disabled && event.touches.length === 1
      ? {button, id:point.identifier, x:point.clientX, y:point.clientY, start:event.timeStamp} : null;
  }, {...options, passive:true});
  header.addEventListener('touchmove', event => {
    const point = event.touches[0];
    if (shortcut && (event.touches.length !== 1 || Math.hypot(point.clientX - shortcut.x,point.clientY - shortcut.y) > 9)) shortcut = null;
  }, {...options, passive:true});
  for (const type of ['touchcancel','contextmenu']) header.addEventListener(type, () => { shortcut = null; }, options);
  header.addEventListener('touchend', event => {
    const tap = shortcut, point = event.changedTouches[0];
    shortcut = null;
    if (!tap || !event.cancelable || point.identifier !== tap.id || tap.button.disabled) return;
    if (event.timeStamp - tap.start >= 480 || Math.hypot(point.clientX - tap.x,point.clientY - tap.y) > 9) return;
    const target = dock.ownerDocument.elementFromPoint(point.clientX, point.clientY);
    if (target?.closest('button') !== tap.button) return;
    event.preventDefault();
    tap.button.click();
  }, {...options, passive:false});
  header.addEventListener('pointerdown', event => {
    if (!event.isPrimary || event.button !== 0 || event.target.closest('button,a,input,select')) return;
    const target = event.target.closest('[data-map-title],.lj-dock-grip') || header;
    dragged = false;
    drag = {id:event.pointerId, target, y:event.clientY, height:dock.offsetHeight, current:dock.offsetHeight, moved:false};
    target.setPointerCapture(event.pointerId);
  }, options);
  header.addEventListener('pointermove', event => {
    if (drag?.id !== event.pointerId) return;
    const delta = drag.y - event.clientY;
    if (!drag.moved && Math.abs(delta) < 4) return;
    const bounds = stops();
    drag.moved = true;
    dock.dataset.dragging = '';
    drag.current = Math.max(bounds.thin, Math.min(bounds.high, drag.height + delta));
    if (readStage() === 'thin' && drag.current > bounds.thin + 4) onStage('middle');
    draw(drag.current);
  }, options);
  function finish(event) {
    if (drag?.id !== event.pointerId) return;
    const prior = drag;
    drag = null;
    delete dock.dataset.dragging;
    dragged = prior.moved;
    if (prior.moved) commit(nearestSheetStage(prior.current, stops()));
    if (prior.target.hasPointerCapture(event.pointerId)) prior.target.releasePointerCapture(event.pointerId);
  }
  for (const event of ['pointerup','pointercancel','lostpointercapture']) header.addEventListener(event, finish, options);
  header.addEventListener('dblclick', event => {
    if (dragged) event.stopPropagation();
  }, options);
  grip.addEventListener('keydown', event => {
    const index = stages.indexOf(readStage());
    const keys = {ArrowUp:Math.min(2,index + 1), ArrowDown:Math.max(0,index - 1), Home:0, End:2};
    if (!Object.hasOwn(keys, event.key)) return;
    event.preventDefault();
    commit(stages[keys[event.key]]);
  }, options);
  const observer = new view.ResizeObserver(refresh);
  observer.observe(page);
  observer.observe(footer);
  refresh();
  return {refresh, destroy() { events.abort(); observer.disconnect(); }};
}
