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
  assert.ok(star, label + ' 应在该点的左上方绘制星');
  const outline = commands.find(mark => mark.action === 'stroke' && mark.color === pal.favoriteStroke &&
    mark.path.length === star.path.length && mark.path.every((point, index) => distance(point, star.path[index]) < 0.001));
  assert.ok(outline?.width > 0 && outline.width <= 1.2 && outline.join === 'round', label + ' 金星应有统一圆角细边');
  const midpoint = star.path.reduce((sum, p) => ({ x: sum.x + p.x / 10, y: sum.y + p.y / 10 }), { x: 0, y: 0 });
  const size = distance(star.path[0], midpoint);
  const dx=center.x-midpoint.x,dy=center.y-midpoint.y;
  assert.ok(dx>0 && dy>0 && Math.abs(dx-dy)<.02,label+' 星心应骑在左上边沿');
  assert.ok(Math.abs(dx-actualRim*.72)<.53,label+' 星心位置按外圈半径缩放');
  assert.ok(star.path.some(point=>distance(point,center)<actualRim) && star.path.some(point=>distance(point,center)>actualRim),label+' 星脚骑边');
  assert.ok(commands.some(mark=>mark.action==='stroke' && mark.color===pal.markHalo && mark.path.length===10),label+' 薄光晕隔开圆环');
  cases.push({label,stroke:outline.color,rim:actualRim,starRadius:+size.toFixed(3),offset:[dx,dy]});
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
      assert.equal(overlayColor(field, night) || overlayColor(field, false), palette[key].toLowerCase(), theme + ' 画布和叠点弹层应一致');
    }
  }
  const day = capitalMapPalette('day'), night = capitalMapPalette('night');
  assert.notEqual(night.favoriteStroke, day.favoriteStroke, '夜间边缘须能区别于白天深边');
  const [r, g, b] = colorChannels(night.favoriteStroke);
  assert.ok(r>g && g>b && r<100,'夜间金星使用深琥珀细边');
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
  assert.ok(commands.some(m=>m.action==='fill' && m.path.length===7 && m.color===capitalMapPalette('day').bookFill),'组合勋章同时绘制书签');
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
  assert.ok(commands.some(m=>m.action==='fill' && m.path.length===7 && m.color===capitalMapPalette('night').bookFill),'夜间仅书签');
  assert.ok(!commands.some(m=>m.action==='stroke' && m.path.length===1 && m.path[0].radius===9.5),'正文额外外圈已取消');
  renderer.setReadingFilter(true);commands=paint();
  assert.ok(commands.some(m=>m.action==='fill' && m.alpha===.24 && m.path.some(p=>p.radius>0)),'普通点仍绘制且淡到 24%');
  assert.ok(commands.some(m=>m.action==='fill' && m.color===capitalMapPalette('night').bookFill && m.alpha===1),'有稿点保留清晰书签');
  renderer.setReadingFilter(false);commands=paint();
  assert.ok(!commands.some(m=>m.action==='fill' && m.alpha===.24 && m.path.some(p=>p.radius>0)),'关闭筛选恢复普通点');

  const tower = { ...garden, id:'051X1', name:'东京铁塔', childCount:2, anchorRole:'landmark', capitalContentContainer:true };
  const member = { id:'051XQ', kind:'poi', type:'展望台', name:'东京铁塔展望台', coordinates:{x:348,y:320}, regionCode:'13' };
  const peer = { ...member, id:'051XZ', name:'另一成员', coordinates:{x:332,y:320} };
  catalog.viewport = async () => ({entities:[tower,member,peer], anchors:[tower], contentContainerIds:[tower.id]});
  catalog.requestFacilityGroup = async () => ({parent:tower, members:[member,peer]});
  renderer.syncSelection(null);
  renderer.setPlaceMarks({bodyIds:[member.id]});
  renderer.setReadingFilter(true);
  const towerView = { ...view, center:[340,320], scale:1.6 };
  const bookAt = (commands,x,y) => commands.some(mark => mark.action==='fill' && mark.color===capitalMapPalette('night').bookFill && mark.alpha===1 &&
    mark.path.every(p=>Math.abs(p.x-x)<20 && Math.abs(p.y-y)<20));
  await renderer.setView(towerView);
  commands=paint();
  assert.ok(bookAt(commands,400,250),'折叠父楼在只看有稿下代持清晰书签');
  assert.ok(commands.some(m=>m.action==='fill' && m.alpha===1 && m.path.length===1 && m.path[0].radius>1 && distance(m.path[0],{x:400,y:250})<.01),'折叠父楼本体不淡化');
  await renderer.setView({...towerView,scale:10,mode:'ultra'});
  commands=paint();
  assert.ok(!bookAt(commands,400,250),'成员独立展开后父楼撤去代持书签');
  assert.ok(bookAt(commands,480,250),'已展开成员自己显示书签');
  const nested = { ...member, id:'051X2', name:'东京塔FOOT TOWN', kind:'facility', capitalContentContainer:true };
  const nestedReads = [];
  catalog.viewport = async () => ({entities:[tower],anchors:[tower],contentContainerIds:[tower.id,nested.id]});
  catalog.requestFacilityGroup = async id => {
    nestedReads.push(id);
    return id===tower.id ? {parent:tower,members:[nested,peer]} : {parent:nested,members:[member]};
  };
  renderer.setPlaceMarks({bodyIds:[member.id],placeEditRevision:'nested-only'});
  await renderer.setView(towerView);
  commands=paint();
  assert.ok(nestedReads.includes(nested.id),'未单独画出的下级楼宇也按需读取标记成员');
  assert.ok(bookAt(commands,400,250),'孙成员没有独立绘出时由可见父楼代持书签');
  checkThemePalette();
  console.log(JSON.stringify({ renderer: 'national-map', cases, cancelFavorite: true, overlayThemeMatch: true }, null, 2));
} finally {
  renderer.destroy();
}

