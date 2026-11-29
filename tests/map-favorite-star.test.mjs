import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const extension = new URL('../', import.meta.url);
const { createNationalMap } = await import(new URL('src/national-map.js', extension));
const { capitalMapPalette } = await import(new URL('src/map-palette.js', extension));
const css = await readFile(new URL('ui/runtime.css', extension), 'utf8');

let path = [], marks = [], wideLabels = true;
const states = [];
const ctx = {
  globalAlpha:1,
  beginPath() { path = []; },
  moveTo(x, y) { path.push({ x, y }); },
  lineTo(x, y) { path.push({ x, y }); },
  closePath() {},
  arc(x, y, radius) { path.push({ x, y, radius }); },
  fill() { marks.push({ action: 'fill', color: this.fillStyle, alpha:this.globalAlpha, path: path.slice() }); },
  stroke() { marks.push({ action: 'stroke', color: this.strokeStyle, width: this.lineWidth, join: this.lineJoin, path: path.slice() }); },
  measureText(text) { return { width: wideLabels ? 900 : text.length * 12 }; },
  save() {
    states.push({ globalAlpha:this.globalAlpha, fillStyle: this.fillStyle, strokeStyle: this.strokeStyle, lineWidth: this.lineWidth, lineJoin: this.lineJoin });
  },
  restore() { Object.assign(this, states.pop()); },
  setTransform() {}, clearRect() {}, fillRect() {}, setLineDash() {}, strokeText() {}, fillText() {},
  quadraticCurveTo() {}, scale() {}, translate() {}, rect() {}, clip() {}, drawImage() {},
};
const frames = new Map();
let frameId = 0;
globalThis.requestAnimationFrame = callback => { frames.set(++frameId, callback); return frameId; };
globalThis.cancelAnimationFrame = id => frames.delete(id);
const createElement = () => ({
  style: {}, dataset: {}, getContext: () => ctx, setAttribute() {}, appendChild() {}, remove() {},
  addEventListener() {}, removeEventListener() {},
  getBoundingClientRect: () => ({ width: 800, height: 500, left: 0, top: 0 }),
  ownerDocument: { createElement },
});
const garden = { id: '04EH3', name: '滨离宫恩赐庭园', kind: 'facility', type: '公园', coordinates: { x: 340, y: 320 }, anchorRole: 'landmark', regionCode: '13' };
const station = { id: '03YE5', name: '东京站', kind: 'station', type: '车站', coordinates: { x: 890, y: 650 }, regionCode: '13', railLineCount: 8 };
const view = { regionCode: 'metro', mode: 'detail', center: [600, 450], scale: 1 };
const catalog = {
  loadRegion: async () => ({ map: { bounds: [0, 0, 1200, 900], capitalRailVersion: 1, land: [], labels: [], railways: [] } }),
  projection: () => ({}), landOverview: async () => [],
  viewport: async () => ({ entities: [garden, station], anchors: [garden] }),
};
const renderer = createNationalMap(createElement(), { catalog });
const favorited = [garden.id, station.id];
const distance = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
function distanceToSegment(point, start, end) {
  const dx = end.x - start.x, dy = end.y - start.y;
  const t = Math.min(1, Math.max(0, ((point.x - start.x) * dx + (point.y - start.y) * dy) / (dx ** 2 + dy ** 2)));
  return distance(point, { x: start.x + t * dx, y: start.y + t * dy });
}
const cases = [];

function paint() {
  marks = [];
  const batch = [...frames.values()];
  frames.clear();
  assert.ok(batch.length, '需要实际执行地图绘制帧');
  for (const callback of batch) callback(0);
  return marks;
}

function verifyFoot(commands, theme, entity, arcRadius, kind, label) {
  const pal = capitalMapPalette(theme);
  const center = { x: entity.coordinates.x - view.center[0] + 400, y: entity.coordinates.y - view.center[1] + 250 };
  const isArc = mark => mark.path.length === 1 && mark.path[0].radius === arcRadius && distance(mark.path[0], center) < 0.01;
  const rim = commands.find(mark => mark.action === kind && isArc(mark) && !(entity === garden && arcRadius === 5 && mark.color === pal.land));
  assert.ok(rim, label + ' 应绘制对应点位的圆');
  const actualRim = arcRadius + (rim.width || 0) / 2;
  const stars = commands.filter(mark => mark.action === 'fill' && mark.color === pal.favoriteFill && mark.path.length === 10);
  assert.equal(stars.length, 2, label + ' 两个收藏地点应各有一颗星');
  const star = stars.find(mark => distance(mark.path[0], center) < 32);
  assert.ok(star, label + ' 应在该点的右上方绘制星');
  const outline = commands.find(mark => mark.action === 'stroke' && mark.color === pal.favoriteStroke &&
    mark.path.length === star.path.length && mark.path.every((point, index) => distance(point, star.path[index]) < 0.001));
  assert.ok(outline?.width > 0 && outline.width <= 1.2 && outline.join === 'round', label + ' 金星应有统一圆角细边');
  const midpoint = star.path.reduce((sum, p) => ({ x: sum.x + p.x / 10, y: sum.y + p.y / 10 }), { x: 0, y: 0 });
  const size = distance(star.path[0], midpoint);
  assert.ok(midpoint.x < center.x && midpoint.y > center.y, label + ' 星心应在左下');
  assert.ok(distance(midpoint, center) - outline.width / 2 > actualRim, label + ' 星心应在圈外');
  const leftRoot = star.path[1], tip = star.path[2], rightRoot = star.path[3];
  const root = { x: (leftRoot.x + rightRoot.x) / 2, y: (leftRoot.y + rightRoot.y) / 2 };
  const rootDistance = distance(root, center);
  const rootGap = rootDistance - actualRim;
  assert.ok(Math.abs(rootGap) < 0.1, label + ' 右上星脚的根应骑在外圈，实测间距 ' + rootGap.toFixed(3));
  const normalX = (root.x - center.x) / rootDistance, normalY = (root.y - center.y) / rootDistance;
  const depth = actualRim - ((tip.x - center.x) * normalX + (tip.y - center.y) * normalY);
  assert.ok(Math.abs(depth / size - 0.644) < 0.04, label + ' 右上星尖应压入约0.64倍星半径，实测 ' + (depth / size).toFixed(3));
  const insidePoints = star.path.map((point, index) => distance(point, center) < actualRim - 0.02 ? index : null).filter(index => index !== null);
  assert.deepEqual(insidePoints, [2], label + ' 只允许右上外尖入圈，其余外尖与内凹点皆在圈外');
  for (const [i, point] of star.path.entries()) {
    if (i === 1 || i === 2) continue;
    const next = star.path[(i + 1) % star.path.length];
    assert.ok(distanceToSegment(center, point, next) > actualRim - 0.02, label + ' 另八边的轮廓中心线须在外圈外');
  }
  cases.push({ label, stroke: outline.color, rim: actualRim, starRadius: +size.toFixed(3), rootGap: +rootGap.toFixed(3), tipDepth: +depth.toFixed(3), tipDepthRatio: +(depth / size).toFixed(3) });
  return size;
}

function overlayColor(name, night) {
  const selector = night ? /body\[data-theme\s*=\s*["']night["']\]\s+\.lj-map-pick-favorite\s*\{([^{}]*)\}/ : /(?:^|\n)\s*\.lj-map-pick-favorite\s*\{([^{}]*)\}/;
  const cssBody = css.match(selector)?.[1] || '';
  return cssBody.match(new RegExp('(?:^|[;\\s])' + name + '\\s*:\\s*(#[0-9a-f]{6})\\b', 'i'))?.[1].toLowerCase();
}
function colorChannels(value) {
  return value.match(/[0-9a-f]{2}/gi).map(part => parseInt(part, 16));
}
function checkThemePalette() {
  for (const theme of ['day', 'night']) {
    const palette = capitalMapPalette(theme), night = theme === 'night';
    for (const field of ['fill', 'stroke']) {
      const key = field === 'fill' ? 'favoriteFill' : 'favoriteStroke';
      assert.equal(overlayColor(field, night) || overlayColor(field, false), palette[key], theme + ' 画布和叠点弹层应一致');
    }
  }
  const day = capitalMapPalette('day'), night = capitalMapPalette('night');
  assert.notEqual(night.favoriteStroke, day.favoriteStroke, '夜间边缘须能区别于白天深边');
  const [r, g, b] = colorChannels(night.favoriteStroke);
  assert.ok(Math.min(r, g, b) >= 120 && b >= r && g >= r - 5 && b - r <= 65, '夜间需要够亮的冷银边，准确色值交真实截图定');
}

try {
  renderer.setPlaceMarks({ favoriteIds: favorited });
  await renderer.setView(view);
  let commands = paint();
  const dot = verifyFoot(commands, 'day', garden, 2, 'fill', '日间小点无圈');
  verifyFoot(commands, 'day', station, 6.5, 'stroke', '日间车站外圈');
  renderer.setPlaceMarks({ favoriteIds: favorited, bodyIds: favorited });
  await renderer.setView(view);
  commands = paint();
  verifyFoot(commands, 'day', garden, 2, 'fill', '日间有稿小点单挂点');
  assert.ok(commands.some(m=>m.action==='fill' && m.path.length===5 && m.color==='#347c76'),'组合勋章同时绘制书签');
  verifyFoot(commands, 'day', station, 6.5, 'stroke', '日间有稿车站原圈');

  wideLabels = false;
  await renderer.setView(view);
  const large = verifyFoot(paint(), 'day', garden, 11, 'stroke', '日间有稿大标保留原圆');
  assert.ok(large / dot >= 1.35, '大小标记仍应有明显尺寸分档');
  renderer.syncSelection(garden);
  commands = paint();
  verifyFoot(commands, 'day', garden, 13, 'stroke', '日间选中大标保留选择圈');
  assert.ok(commands.some(mark => mark.action === 'stroke' && mark.color === capitalMapPalette('day').accent && mark.path[0]?.radius === 13));

  renderer.setTheme('night');
  renderer.setPlaceMarks({ favoriteIds: favorited });
  await renderer.setView(view);
  commands = paint();
  verifyFoot(commands, 'night', garden, 13, 'stroke', '夜间无正文的选中大标');
  assert.ok(commands.some(mark => mark.action === 'stroke' && mark.color === capitalMapPalette('night').accent && mark.path[0]?.radius === 13));
  renderer.syncSelection(station);
  verifyFoot(paint(), 'night', station, 6.5, 'stroke', '夜间选中车站外圈');

  renderer.setPlaceMarks({ favoriteIds: [], bodyIds: [station.id] });
  await renderer.setView(view);
  commands = paint();
  assert.equal(commands.filter(mark => mark.action === 'fill' && mark.color === capitalMapPalette('night').favoriteFill && mark.path.length === 10).length, 0, '取消收藏应去掉星标');
  assert.ok(commands.some(m=>m.action==='fill' && m.path.length===5 && m.color==='#85d1ca'),'夜间仅书签');
  assert.ok(!commands.some(m=>m.action==='stroke' && m.path.length===1 && m.path[0].radius===9.5),'正文额外外圈已取消');
  renderer.setReadingFilter(true);commands=paint();
  assert.ok(commands.some(m=>m.action==='fill' && m.alpha===.24 && m.path.some(p=>p.radius>0)),'普通点仍绘制且淡到 24%');
  assert.ok(commands.some(m=>m.action==='fill' && m.color==='#85d1ca' && m.alpha===1),'有稿点保留清晰书签');
  renderer.setReadingFilter(false);commands=paint();
  assert.ok(!commands.some(m=>m.action==='fill' && m.alpha===.24 && m.path.some(p=>p.radius>0)),'关闭筛选恢复普通点');
  checkThemePalette();
  console.log(JSON.stringify({ renderer: 'national-map', cases, cancelFavorite: true, overlayThemeMatch: true }, null, 2));
} finally {
  renderer.destroy();
}

