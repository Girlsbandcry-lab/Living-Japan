import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const css = await readFile(new URL('../ui/runtime.css', import.meta.url), 'utf8');
const properties = selector => {
  const start = css.indexOf(selector + ' {');
  assert.notEqual(start, -1, selector);
  const block = css.slice(start + selector.length + 2, css.indexOf('}', start));
  return Object.fromEntries(block.trim().split(';').filter(pair => pair.trim())
    .map(pair => pair.trim().split(/:\s*/)));
};
const page = ':is(#ljLocationsPage, [data-page-root="region"])';
const list = ':is(#ljLocationsPage #loc10List, [data-page-root="region"] #regionList) > .lj-row';

test('地区页目录行收藏与下属同高，详情六项使用同一高度', () => {
  const button = properties(page + ' .lj-place-favorite.compact');
  for (const key of ['width', 'min-width', 'height', 'min-height']) assert.equal(button[key], '34px');
  assert.deepEqual(properties(page + ' .lj-place-favorite.compact > svg'), { width: '20px', height: '20px' });
  const actions = properties(page + ' .lj-row .lj-drill-down-btn,\n' + page + ' .lj-detail-actions > .lj-button');
  assert.equal(actions.height, '34px !important');
  assert.equal(actions['min-height'], '34px !important');
  assert.equal(properties(page + ' .lj-row .lj-drill-down-btn').padding, '0 12px !important');
  assert.deepEqual(properties(page + ' .lj-detail-actions .lj-favorite-star'), { width: '17px', height: '17px' });
});

test('地区页两档桌面栏宽和两窄版目录行使用各自的阅读尺度', () => {
  const columns = /body\[data-layout="desktop"\] #ljLocationsPage \.loc10-columns\s*\{([^}]+)\}/g;
  const widths = [...css.matchAll(columns)].map(match => match[1].match(/grid-template-columns:\s*([^;]+)/)?.[1]);
  assert.deepEqual(widths, ['224px minmax(300px, 0.96fr) minmax(390px, 1.12fr) !important',
    '204px minmax(256px, 0.94fr) minmax(340px, 1.08fr) !important']);
  assert.equal(properties(list)['min-height'], '56px');
  assert.equal(properties(list + ' :is(.lj-row-head, .lj-name)')['font-size'], '15px');
  assert.equal(properties(list + ' .lj-chip-end > .lj-place-medal').width, '14.5px');
  assert.equal(properties(list + ' .lj-list-chip.is-marked')['margin-inline-end'], '15px');
});
