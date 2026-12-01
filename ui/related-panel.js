import {listHeading} from './place-heading.js';
const size = 24;

export function createRelatedPanel({ catalog, summaries, favoriteIds, summary, mapListName, mapListType, placeMarks, marksRevision, selectOnChildren = false, escape, redraw, onError, preferOwnChildren = false }) {
  let subject, revision, view, page, subjectDirectory, sequence = 0, stack = [], pending = false, initialFailure = false, hasOwnChildren = false;
  const blank = () => ({ offset: 0, owner: null, scroll: 0 });
  async function load(current = view, nextStack = stack) {
    const ticket = ++sequence;
    if (!subject) return;
    const options = { offset: current.offset, limit: size, favoriteIds: favoriteIds() };
    pending = true;
    try {
      let result, ownChildren = false;
      if (current.owner) result = await catalog.browsePage(current.owner.id, options);
      // LJ-MAP-DIRECT-CHILDREN: read the selected ID even when its map marker has no directory metadata.
      else if (preferOwnChildren && !current.peers) {
        const children = await catalog.browsePage(catalog.browseEntryId?.(subject) || subject.id, options);
        if (ticket !== sequence) return;
        hasOwnChildren = children.total > 0;
        if (hasOwnChildren) {
          result = children;
          ownChildren = true;
        }
      }
      if (!result) {
        if (catalog.relatedPage) result = await catalog.relatedPage(subject, options);
        else {
          const rows = await catalog.relatedDisplay(subject);
          result = { items: rows.slice(current.offset, current.offset + size), total: rows.length };
        }
      }
      if (ticket !== sequence) return;
      await summaries?.([subject, ...result.items]);
      if (ticket !== sequence) return;
      view = current;
      stack = nextStack;
      page = { ...result, ownChildren };
      if (!current.owner && !current.peers) subjectDirectory = {total:result.total, own:ownChildren};
      pending = false;
      initialFailure = false;
      redraw();
    } catch (error) {
      if (ticket === sequence) {
        pending = false;
        if (!page) {
          initialFailure = true;
          redraw();
        }
        onError(error);
      }
    }
  }
  function select(entity, version) {
    if ((entity?.id || null) === (subject?.id || null) && version === revision) return;
    const changed = entity?.id !== subject?.id;
    subject = entity; revision = version; initialFailure = false; ++sequence;
    if (changed || !view) { page = null; subjectDirectory = null; stack = []; view = blank(); hasOwnChildren = false; }
    if (entity) void load();
  }
  function showOwnChildren() {
    if (hasOwnChildren && (view.owner || view.peers)) void load(blank(), []);
  }
  function button(action, text, id = '', label = '') {
    const accessible = label ? ` aria-label="${escape(label)}" title="${escape(label)}"` : '';
    return `<button type="button" data-related-action="${action}" data-related-id="${escape(id)}"${accessible}>${text}</button>`;
  }
  function markup() {
    if (!subject) return '';
    if (!page) return initialFailure ? '<div class="lj-related-status">相关地点读取失败 ' + button('retry', '重试') + '</div>' : '';
    const number = Math.floor(view.offset / size) + 1, pages = Math.max(1, Math.ceil(page.total / size));
    const title = view.owner ? (view.owner.name || view.owner.label) + '的下属地点' : page.ownChildren ? '下属地点' : '同级地点';
    const label = page.total ? title : view.owner ? title + '（暂无）' : '暂无同级地点';
    const count = page.total ? `<small> · ${page.total}</small>` : '';
    const pager = pages > 1 ? `<div class="lj-related-pager" role="group" aria-label="地点分页">${number > 1 ? button('prev','‹','','上一页') : ''}<span>${number} / ${pages}</span>${number < pages ? button('next','›','','下一页') : ''}</div>` : '';
    const switchList = page.ownChildren ? button('peers','看同级','','查看当前地点的同级地点') : view.peers ? button('own','看下属','','返回当前地点的下属地点') : '';
    const head = `<div class="lj-related-toolbar">${stack.length ? button('back','‹ 返回') : ''}<b>${escape(label)}${count}</b>${switchList}${pager}</div>`;
    if (!page.items.length) return head;
    const marks=placeMarks?.();
    const rows = page.items.map(row => {
      const name = row.name || row.label, note = summary(row);
      const typeTag = mapListType ? mapListType(row) : '';
      const labelText = mapListName ? mapListName(row) : name;
      const state=marks?.(row);
      const titleLine = `<span class="lj-related-titleline lj-place-heading">${listHeading(typeTag,labelText,state?.favorite,state?.hasContent,'lj-map-list-name')}</span>`;
      const open = `<button type="button" class="lj-related-open" data-related-action="choose" data-related-id="${escape(row.id)}" title="${escape([labelText, typeTag].filter(Boolean).join(' · '))}">${titleLine}${note ? `<small title="${escape(note)}">${escape(note)}</small>` : ''}</button>`;
      const childLabel = Number(row.childCount) > 0 ? `${row.childCount} ›` : '下级 ›';
      const children = row.hasChildren ? button('children', escape(childLabel), row.id, '进入' + name + '并查看下属地点') : '';
      return `<div class="lj-related-item" role="listitem">${open}<div class="lj-related-actions">${children}${button('append','＋追加',row.id,'追加' + name + '到输入框')}</div></div>`;
    }).join('');
    return head + `<div class="lj-related-page-list" role="list" aria-label="${escape(title)}">${rows}</div>`;
  }
  function scrollArea(list) {
    if (!list) return null;
    if (list.scrollHeight > list.clientHeight) {
      const overflow = list.ownerDocument.defaultView.getComputedStyle(list).overflowY;
      if (overflow === 'auto' || overflow === 'scroll') return list;
    }
    const outer = list?.closest?.('#mapFeed, .lj-full-detail, .lj-dock-scroll');
    if (outer) {
      const ov = outer.ownerDocument?.defaultView?.getComputedStyle?.(outer)?.overflowY;
      if (ov === 'auto' || ov === 'scroll') return outer;
    }
    return list;
  }
  function scrollOffsets(node) {
    const host = node.closest?.('.lj-related-panel');
    const list = host?.querySelector?.('.lj-related-page-list'), area = scrollArea(list);
    const current = area?.scrollTop || 0;
    if (!area || area === list) return { current, start: 0 };
    const bounds = area.getBoundingClientRect(), scale = bounds.height / area.offsetHeight || 1;
    const start = current + (host.getBoundingClientRect().top - bounds.top) / scale - area.clientTop;
    return { current, start: Math.max(0, Math.min(current, start)) };
  }
  async function act(node, choose, append, {drillContainers = false} = {}) {
    const id = node.dataset.relatedId;
    let action = node.dataset.relatedAction;
    const row = page?.items.find(item => item.id === id);
    if (drillContainers && action === 'choose' && row?.hasChildren) action = 'children';
    if (action === 'choose' && row) return choose(row);
    if (action === 'append' && row) return append(row);
    if (action === 'children' && row && selectOnChildren && !drillContainers) return choose(row);
    if (pending) return;
    if (action === 'retry') {
      await load();
    } else if (action === 'peers' || action === 'own') {
      await load({ ...blank(), peers: action === 'peers', scroll: scrollOffsets(node).start }, []);
    } else if (action === 'children' && row) {
      const { current, start } = scrollOffsets(node);
      const previous = { ...view, scroll: current };
      await load({ ...blank(), owner: row, scroll: start }, [...stack, previous]);
    } else if (action === 'back' && stack.length) {
      await load(stack.at(-1), stack.slice(0, -1));
    } else if (action === 'prev' || action === 'next') {
      await load({ ...view, offset: view.offset + (action === 'prev' ? -size : size), scroll: scrollOffsets(node).start });
    }
  }
  function directory(opened = false) {
    if (!opened || !page) return subjectDirectory;
    return {total:page.total, own:Boolean(view.owner || page.ownChildren)};
  }
  const rendered = new WeakMap();
  let sidebarResize;
  function fitSidebar(host, list) {
    if (!host.matches?.('.related-list7')) return;
    sidebarResize?.disconnect();
    if (!list) return;
    const fit = () => {
      const last = list.lastElementChild;
      if (last && list.clientHeight) {
        list.classList.toggle('lj-scroll-past-last', last.offsetTop + last.offsetHeight > list.clientHeight);
      }
    };
    fit();
    const Observer = host.ownerDocument.defaultView.ResizeObserver;
    if (Observer) {
      sidebarResize = new Observer(fit);
      sidebarResize.observe(list);
    }
  }
  function render(host) {
    if (!host) return;
    const previous=rendered.get(host), stamp=marksRevision?.();
    if (page && host.firstElementChild && previous?.page===page && previous.stamp===stamp) return;
    const oldList=page && previous?.view===view ? host.querySelector('.lj-related-page-list') : null;
    const scroll=oldList ? scrollArea(oldList).scrollTop : view?.scroll;
    rendered.set(host, {page,view,stamp});
    host.innerHTML = markup();
    const list = host.querySelector('.lj-related-page-list');
    fitSidebar(host, list);
    if (list) scrollArea(list).scrollTop = scroll || 0;
  }
  return { select, render, act, showOwnChildren, directory, hasOwnChildren: () => hasOwnChildren,
    destroy() { ++sequence; subject = null; sidebarResize?.disconnect(); } };
}
