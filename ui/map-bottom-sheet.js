// LJ-FULLMAP-DOCK-20261201: measure the clear part of the map independently of the normal map divider.
export function fullMapSky(pageTop, dockTop, scale = 1) {
  return Math.max(0, Math.round((dockTop - pageTop) / scale));
}

export function mountMapBottomSheet({page, dock, footer}) {
  const view = dock.ownerDocument.defaultView, header = dock.querySelector('.dock-head');
  const events = new view.AbortController(), options = {signal:events.signal};
  function refresh() {
    if (!page.clientHeight || page.hidden) return;
    const box = page.getBoundingClientRect();
    const height = fullMapSky(box.top, dock.getBoundingClientRect().top, box.height / page.clientHeight || 1);
    page.style.setProperty('--lj-fullmap-sky-h', height + 'px');
    page.dataset.sky = height < 64 ? 'hidden' : height < 180 ? 'compact' : 'normal';
  }
  // A touch on the compact strip can finish without a browser-generated click.
  let shortcut = null;
  header.addEventListener('touchstart', event => {
    const button = event.target.closest('button');
    const point = event.touches[0];
    shortcut = dock.dataset.collapsed === 'true' && button && !button.disabled && event.touches.length === 1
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
  const observer = new view.ResizeObserver(refresh);
  for (const element of [page,dock,footer]) observer.observe(element);
  refresh();
  return {refresh, destroy() { events.abort(); observer.disconnect(); }};
}
