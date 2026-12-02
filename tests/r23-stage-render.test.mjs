import assert from 'node:assert/strict';
import test from 'node:test';
import { createNationalMap } from '../src/national-map.js';

function area(id, name, x) {
  return {
    id, name, kind: 'life_area', regionCode: '13', livingAreaRole: 'large', mapPriority: 'largeArea',
    displayAnchorCoordinates: { x, y: 100 }, livingAreaBounds: [x - 8, 92, x + 8, 108],
  };
}

// Capture the public renderer's actual draw and pointer calls with a deterministic canvas.
function scene(t, areas = [], catalogOptions = {}) {
  const width = 800, height = 240, drawn = [], selected = [], pickLists = [], listeners = new Map();
  const oldMedia = globalThis.matchMedia;
  globalThis.matchMedia = query => ({ matches: query.includes('reduced-motion') });
  t.after(() => { if (oldMedia) globalThis.matchMedia = oldMedia; else delete globalThis.matchMedia; });
  let arcs = [];
  const context = new Proxy({
    globalAlpha: 1,
    measureText: value => ({ width: String(value).length * 10 }),
    beginPath() { arcs = []; },
    arc(x, y, radius) { arcs.push({ x, y, radius }); },
    fill() { for (const arc of arcs) drawn.push({ ...arc, color: this.fillStyle }); },
    fillText(text, x, y) { drawn.push({ text, x, y, color: this.fillStyle }); },
  }, { get: (target, key) => key in target ? target[key] : () => {} });
  const element = tag => ({
    dataset: {}, style: {}, ownerDocument: { createElement: element },
    setAttribute() {}, appendChild() {}, replaceChildren() {}, remove() {}, removeEventListener() {},
    insertAdjacentHTML() {}, querySelector() { return null; }, querySelectorAll() { return []; },
    getContext: () => context,
    getBoundingClientRect: () => ({ left: 0, top: 0, width, height }),
    addEventListener(name, handler) { if (tag === 'canvas') listeners.set(name, handler); },
  });
  const renderer = createNationalMap(element(), {
    catalog: {
      projection: () => ({}), landOverview: async () => [],
      loadRegion: async () => ({ map: { bounds: [0, 0, 900, 600], capitalRailVersion: 1, land: [], labels: [], railways: [] } }),
      viewport: async () => ({ entities: areas, anchors: areas }),
      ...catalogOptions,
    },
    onSelect: place => selected.push(place.id),
    onPickListChange: open => pickLists.push(open),
  });
  t.after(() => renderer.destroy());
  function gesture(name, x, y) {
    listeners.get(name)({ type: name, pointerId: 1, pointerType: 'mouse', button: 0, clientX: x, clientY: y, preventDefault() {} });
  }
  return {
    renderer, drawn, selected, pickLists, gesture,
    async paint(mode, scale = 9.5, center = [100, 100]) {
      await renderer.setView({ regionCode: 'metro', mode, scale, center });
      drawn.length = 0;
      renderer.paintLayout({ measure: true });
    },
    click(x, y) { gesture('pointerdown', x, y); gesture('pointerup', x, y); },
  };
}

test('真实绘图入口在舞台、选材两档画出可点绿点，干净地名只作底纹，工程名仅留目录', async t => {
  const stage = area('written', '盆栽村周边', 78), directory = area('hidden', '品川临海与八潮', 100);
  const watermark = area('watermark', '惠比寿', 122);
  const { renderer, paint, drawn, selected, click } = scene(t, [stage, directory, watermark]);
  renderer.setPlaceMarks({ bodyIds: [stage.id, directory.id], proseIds: [stage.id] });
  for (const [mode, theme, greenText] of [['map', 'day', '#276f50'], ['detail', 'night', '#8ed9b2']]) {
    renderer.setTheme(theme);
    await paint(mode);
    const words = drawn.filter(row => row.text).map(row => row.text).join('');
    const greenWords = drawn.filter(row => row.color === greenText).map(row => row.text || '').join('');
    assert.ok(greenWords.includes(stage.name), greenWords);
    assert.ok(words.includes(watermark.name), words);
    assert.ok(!words.includes(directory.name), words);
    const green = drawn.filter(row => row.radius && row.color === '#438e70');
    assert.deepEqual(green.map(({ x, y, radius }) => [x, y, radius]), [[191, 120, 5]]);
    assert.ok(!drawn.some(row => row.radius && row.y === 120 && [400, 609].includes(row.x)));
  }
  click(400, 120);
  click(609, 120);
  assert.deepEqual(selected, []);
  click(191, 120);
  assert.deepEqual(selected, [stage.id]);
});

test('鸟瞰仍把小范围有稿街区的绿点画在真实锚点，可从原位置点选', async t => {
  const stage = area('written', '番町', 100);
  const { renderer, paint, drawn, selected, click } = scene(t, [stage]);
  renderer.setPlaceMarks({ bodyIds: [stage.id], proseIds: [stage.id] });
  await paint('map', 0.56);
  const green = drawn.filter(row => row.radius && row.color === '#438e70');
  assert.deepEqual(green.map(({ x, y }) => [x, y]), [[400, 120]]);
  click(400, 120);
  assert.deepEqual(selected, [stage.id]);
});

test('双击连续下潜保留最近五步，切换模式并载入保存视野后逐步回到同一比例和中心', async t => {
  const { renderer, gesture, paint } = scene(t);
  await paint('detail', 0.56);
  const positions = [];
  for (let i = 0; i < 6; i++) {
    const { center, scale, mode } = renderer.getView();
    positions.push({ center, scale, mode });
    gesture('dblclick', 460, 135);
  }
  const saved = renderer.getView();
  assert.deepEqual(saved.viewHistory, positions.slice(-5));
  await renderer.setView({ ...saved, mode: 'ultra' });
  for (const expected of positions.slice(-5).reverse()) {
    renderer.previousView();
    const { center, scale, mode } = renderer.getView();
    assert.deepEqual({ center, scale, mode }, expected);
  }
  const last = renderer.getView();
  assert.equal(last.canReturnView, false);
  renderer.previousView();
  assert.deepEqual(renderer.getView(), last);
});

test('选中的设施只在选材和排摸 155 倍以上绘制楼内扇叶，缩回与取消选择均收起', async t => {
  const parent = {id:'hall',name:'东京交通会馆',kind:'facility',type:'大型商场',coordinates:{x:100,y:100},regionCode:'13'};
  const members = ['红茶屋','面包屋'].map((name,i)=>({...parent,id:'s'+i,name,kind:'poi'}));
  const {renderer,paint,drawn,click}=scene(t,[parent],{requestFacilityGroup:async()=>({parent,members})});
  renderer.setPlaceMarks({bodyIds:[parent.id],proseIds:[parent.id]});
  const hasFan=()=>drawn.some(row=>row.text?.includes('楼内共'));
  await paint('detail',1.6); click(400,120);
  await new Promise(resolve=>setTimeout(resolve,0));
  renderer.paintLayout({measure:true}); assert.ok(!hasFan());
  await paint('detail',155); click(400,120);
  await new Promise(resolve=>setTimeout(resolve,0));
  renderer.paintLayout({measure:true}); assert.ok(hasFan());
  for (const [mode,scale,expected] of [['detail',154,false],['map',620,false],['ultra',620,true]]) {
    await paint(mode,scale); assert.equal(hasFan(),expected);
  }
  await paint('ultra',155,[99,100]);
  const pixelX=()=>400+(parent.coordinates.x-renderer.getView().center[0])*renderer.getView().scale;
  const originalX=pixelX();
  renderer.zoom(1); renderer.zoom(1);
  assert.equal(renderer.getView().scale,620); assert.ok(Math.abs(pixelX()-originalX)<0.001);
  renderer.syncSelection(null);
  drawn.length=0; renderer.paintLayout({measure:true}); assert.ok(!hasFan());
});

test('远景点击相距 6.4 像素的设施圆心直接选中，重合的地点仍打开选择列表', async t => {
  const facility = (id,x) => ({id,name:id,kind:'facility',type:'大型体育馆',coordinates:{x,y:100},regionCode:'13'});
  const left=facility('中央体育场',100), right=facility('市立美术馆',104);
  const near=scene(t,[left,right]);
  near.renderer.setPlaceMarks({bodyIds:[left.id,right.id],proseIds:[left.id,right.id]});
  await near.paint('detail',1.6);
  near.click(400,120);
  assert.equal(near.renderer.getView().selectedId,left.id);
  near.click(406.4,120);
  assert.equal(near.renderer.getView().selectedId,right.id);
  assert.ok(!near.pickLists.includes(true));

  const overlap=scene(t,[left,facility(right.id,100)]);
  overlap.renderer.setPlaceMarks({bodyIds:[left.id,right.id],proseIds:[left.id,right.id]});
  await overlap.paint('detail',1.6);
  overlap.click(400,120);
  assert.ok(overlap.pickLists.includes(true));
  assert.equal(overlap.renderer.getView().selectedId,null);
});
