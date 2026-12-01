// LJ-R20-DRILL-BUTTON: region and material rows use the same branch count.
export function drillButtonInnerHTML(count) {
  return '<svg aria-hidden="true" viewBox="0 0 12 12" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round"><path d="M3 1.5v8.8M3 5.2h3a2.5 2.5 0 0 0 2.5-2.5V1.5M3 8.5h5.5"/></svg>' +
    '<span class="lj-drill-count">' + (count ?? '') + '</span><span aria-hidden="true">›</span>';
}

export function renderDrillButton(count, attributes = '') {
  if (count !== null && !(count > 0)) return '';
  const label = count === null ? '进入下级' : `进入下级（${count}）`;
  return `<button type="button" class="lj-drill-down-btn lj-drill-count-button${count >= 1000 ? ' is-wide' : ''}" ${attributes} title="${label}" aria-label="${label}">${drillButtonInnerHTML(count)}</button>`;
}
