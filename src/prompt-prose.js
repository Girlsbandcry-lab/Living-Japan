import { formatWeekdaysLabel } from './material-conditions.js';

// LJ-R23-P1: keep source paragraphs intact until an individual text enters the prompt.
export function flattenPromptProse(value) {
  return String(value ?? '').replace(/\r\n?/g, '\n').trim().replace(/(?:\n[ \t]*){2,}/g, '\n');
}

const formatDate = value => {
  if (typeof value === 'string') {
    const match = value.match(/^(?:\d{4}-)?(\d{1,2})-(\d{1,2})$/);
    if (match) return Number(match[1]) + '月' + Number(match[2]) + '日';
  }
  if (value?.month && value.day > 0) return value.month + '月' + value.day + '日';
  return '';
};

export function promptTimeWindow(item, fragment) {
  const c = item.conditions || fragment?.conditions || {};
  const calendar = fragment?.calendar;
  const start = formatDate(c.startDate || calendar?.start);
  const end = formatDate(c.endDate || calendar?.end);
  const parts = [];
  if (start || end) parts.push(start && end && start !== end ? start + '—' + end : start || end);
  else if (c.months?.length || c.monthParts?.length) {
    parts.push((c.months?.length ? c.months.join('、') + '月' : '') +
      (c.monthParts || []).map(value => ['上旬','中旬','下旬'][value]).filter(Boolean).join('、'));
  }
  if (c.daysOfMonth?.length) parts.push('每月' + c.daysOfMonth.join('、') + '日');
  if (c.weekdays?.length) parts.push(formatWeekdaysLabel(c.weekdays));
  if (c.startTime && c.endTime) parts.push(c.startTime + '–' + c.endTime);
  return parts.filter(Boolean).join(' ');
}

export function promptItemTitle(item, library, { time = true } = {}) {
  const fragment = library?.fragments?.[item.materialFragmentId];
  if (item.promptHeading?.mode === 'none') return '';
  const title = item.promptHeading?.title || fragment?.displayTitle || item.displayName || fragment?.title || '';
  if (time && item.eventPreviewDate) return title + ' · 节前街景参考（正日 ' + item.eventPreviewDate + '）';
  const window = time && promptTimeWindow(item, fragment);
  return [title, window && !title.includes(window) ? window : ''].filter(Boolean).join(' · ');
}

export function promptItemLine(item, library) {
  const body = flattenPromptProse(item.body);
  const title = promptItemTitle(item, library);
  return (title ? '- [' + title + ']：' : '- ') + body;
}

export function promptObject(name, context, parts) {
  const body = parts.filter(Boolean).join('\n');
  const heading = name ? '### 【' + name + '】' + (context ? '（' + context + '）' : '') : '';
  return [heading, body].filter(Boolean).join('\n');
}

export function promptSection(title, blocks) {
  const content = blocks.filter(Boolean).join('\n\n');
  return content ? '## ' + title + '\n' + content : '';
}
