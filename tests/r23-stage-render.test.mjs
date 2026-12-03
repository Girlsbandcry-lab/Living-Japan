import assert from 'node:assert/strict';
import test from 'node:test';
import { createNationalMap, paintEntityCircleIcon } from '../src/national-map.js';
import { capitalAreaColor } from '../src/capital-area-colors.js';
import { mapPointIconId } from '../src/map-point-icons.js';
import { capitalQuotaPitch } from '../src/capital-map-quota.js';

function area(id, name, x) {
  return {
    id, name, kind: 'life_area', regionCode: '13', livingAreaRole: 'large', mapPriority: 'largeArea',
    displayAnchorCoordinates: { x, y: 100 }, livingAreaBounds: [x - 8, 92, x + 8, 108],
  };
}

// Capture the public renderer's actual draw and pointer calls with a deterministic canvas.
function scene(t, areas = [], catalogOptions = {}, rendererOptions = {}) {
  const width = 800, height = 240, drawn = [], selected = [], pickLists = [], listeners = new Map();
  const oldMedia = globalThis.matchMedia;
  globalThis.matchMedia = query => ({ matches: query.includes('reduced-motion') });
  t.after(() => { if (oldMedia) globalThis.matchMedia = oldMedia; else delete globalThis.matchMedia; });
  let arcs = [];
  const savedAlpha = [];
  const context = new Proxy({
    globalAlpha: 1,
    save() { savedAlpha.push(this.globalAlpha); },
    restore() { this.globalAlpha = savedAlpha.pop() ?? 1; },
    measureText: value => ({ width: String(value).length * 10 }),
    beginPath() { arcs = []; },
    arc(x, y, radius) { arcs.push({ x, y, radius }); },
    fill() { for (const arc of arcs) drawn.push({ ...arc, color: this.fillStyle }); },
    stroke(path) { if (path?.source) drawn.push({ path: path.source, color: this.strokeStyle, lineWidth: this.lineWidth, alpha: this.globalAlpha }); },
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
    ...rendererOptions,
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

test('舞台、选材以分类印色居中写片区名，干净地名只作底纹，工程名仅留目录', async t => {
  const stage = area('002B2', '盆栽村周边', 78), directory = area('hidden', '品川临海与八潮', 100);
  const watermark = area('watermark', '惠比寿', 122);
  const { renderer, paint, drawn, selected, click } = scene(t, [stage, directory, watermark]);
  renderer.setPlaceMarks({ bodyIds: [stage.id, directory.id], proseIds: [stage.id] });
  for (const [mode, theme, ink] of [['map', 'day', '#535a82'], ['detail', 'night', '#b5beed']]) {
    renderer.setTheme(theme);
    await paint(mode);
    const words = drawn.filter(row => row.text).map(row => row.text).join('');
    const areaWords = drawn.filter(row => row.color === ink).map(row => row.text || '').join('');
    assert.ok(areaWords.includes(stage.name), areaWords);
    assert.ok(words.includes(watermark.name), words);
    assert.ok(!words.includes(directory.name), words);
    const firstGlyph=drawn.find(row=>row.color===ink && row.text===stage.name[0]);
    assert.equal(firstGlyph.x+stage.name.length*5,191);
    assert.ok(!drawn.some(row=>row.radius && row.color===ink));
    assert.ok(!drawn.some(row => row.radius && row.y === 120 && [400, 609].includes(row.x)));
  }
  click(400, 120);
  click(609, 120);
  assert.deepEqual(selected, []);
  click(178, 120);
  assert.deepEqual(selected, [stage.id]);
});

test('广域目的地和普通有稿街区都可在鸟瞰和中景显示，碰撞时仍按实在可用的文字位置', async t => {
  const stage = {...area('0484Y', '银座四丁目交叉口周边', 100), childCount:70}, local = area('046ML', '番町', 165);
  const { renderer, paint, drawn, selected, click } = scene(t, [stage,local]);
  renderer.setPlaceMarks({ bodyIds: [stage.id,local.id], proseIds: [stage.id,local.id] });
  await paint('map', 0.56);
  const glyph=()=>drawn.filter(row=>row.text).map(row=>row.text).join('');
  assert.ok(glyph().includes(stage.name)); assert.ok(!glyph().includes(local.name));
  assert.ok(!drawn.some(row=>row.radius));
  click(400, 120);
  assert.deepEqual(selected, [stage.id]);
  await paint('map', 2.9);
  assert.ok(glyph().includes(local.name));
  assert.ok(!drawn.some(row=>row.radius && Math.abs(row.x-(400+65*2.9))<0.01));
  const other=scene(t,[local]);other.renderer.setPlaceMarks({bodyIds:[local.id],proseIds:[local.id]});
  await other.paint('map',.56,[165,100]);assert.ok(other.drawn.map(row=>row.text||'').join('').includes(local.name));
  other.click(400,120);assert.deepEqual(other.selected,[local.id]);
});

test('明确EX叶、个人改类和混合片区在日夜使用对应色组', async t => {
  const waterfront = { ...area('0484Y', '水岸', 92), typePathIds: ['layer:EX', 'ex.waterfront-coast.river-canal-greenway.canal-boardwalk'] };
  const unknown = area('new', '混合片区', 108);
  const { renderer, paint, drawn } = scene(t, [waterfront, unknown]);
  renderer.setPlaceMarks({ bodyIds: [waterfront.id, unknown.id], proseIds: [waterfront.id, unknown.id] });
  for (const [theme, green, neutral, amber, bronze, purple] of [
    ['day', '#276f50', '#576971', '#805900', '#874831', '#933b62'],
    ['night', '#8ed9b2', '#a3b6c1', '#f8cc65', '#e2a68b', '#f3a6cc'],
  ]) {
    renderer.setTheme(theme);
    await paint('ultra', 9.5);
    const painted = (name, ink) => drawn.filter(row => row.color === ink && row.text).map(row => row.text).join('').includes(name);
    assert.ok(painted(waterfront.name, green));
    assert.ok(painted(unknown.name, neutral));
    assert.equal(capitalAreaColor({ id: '0484Y' }, theme), amber);
    assert.equal(capitalAreaColor({ ...waterfront, typeId: 'ex.center-work.port-industrial-zone.fishing-port-town' }, theme), bronze);
    assert.equal(capitalAreaColor({ ...waterfront, typeId: 'ex.nightlife-alley.yokocho-guard.micro-yokocho' }, theme), purple);
  }
});

test('在共同视野内平移三次，固定地图网格中的两处公园始终各有完整圆标与名字',async t=>{
  const parks=[['park-a','甲园',85],['park-b','乙园',106]].map(([id,name,x])=>({
    id,name,kind:'facility',type:'公园',mapPriority:'facility',regionCode:'13',coordinates:{x,y:100}
  }));
  const h=scene(t,parks);h.renderer.setPlaceMarks({bodyIds:parks.map(p=>p.id),proseIds:parks.map(p=>p.id)});
  await h.paint('map',2.5);
  const check=()=>{
    const words=h.drawn.map(row=>row.text||'').join('');
    for(const park of parks) {
      assert.ok(words.includes(park.name),words);
      const center=h.renderer.getView().center,x=400+(park.coordinates.x-center[0])*2.5,y=120+(100-center[1])*2.5;
      assert.ok(h.drawn.some(row=>row.radius===9 && Math.abs(row.x-x)<.01 && Math.abs(row.y-y)<.01),park.name);
    }
  };
  check();
  for(const [dx,dy] of [[35,0],[-37,36],[0,-45]]) {
    h.gesture('pointerdown',220,120);h.gesture('pointermove',220+dx,120+dy);h.gesture('pointerup',220+dx,120+dy);
    const view=h.renderer.getView();await h.paint('map',2.5,view.center);check();
  }
});

test('轻拖后仍向目录读取完整的父格，同一格不能因为第二次少读西半边而改选',async t=>{
  const boxes=[],h=scene(t,[],{viewport:async(_code,box)=>{boxes.push(box.slice());return {anchors:[],entities:[]};}});
  for(const x of [487,517]) await h.paint('ultra',1.2,[x,450]);
  const pitch=2*capitalQuotaPitch(1.2);
  assert.ok(boxes.length>=2);
  for(const box of boxes.slice(-2)) for(const edge of box) assert.equal(Math.abs(edge%pitch),0);
});

test('稀疏区两个相邻景点分别显名，三家近到不能并排画圆的名店保留一家的完整标志',async t=>{
  const make=(id,name,x,y,kind,type,extra={})=>({id,name,kind,type,regionCode:'13',coordinates:{x,y},...extra});
  const park=make('00XXL','姆明谷公园',91,79,'facility','公园',{mapPriority:'facility'});
  const museum=make('00XX9','metsa village',110,75,'facility','公园',{mapPriority:'facility'});
  const shops=[['00XAW','夢彩菓すずき',100,100],['00XBT','新岛田屋',103,98],['0F0DM','长寿庵',100.7,98.8]]
    .map(([id,name,x,y])=>make(id,name,x,y,'poi','餐饮店',{materialTypeId:'in.dining.teishoku-fast.diner',hasSummary:true}));
  const rows=[park,museum,...shops],h=scene(t,[],{viewport:async()=>({entities:rows,anchors:[park,museum],
    sourceLayers:{'00XXL':2,'00XX9':2,'00XAW':3,'00XBT':3,'0F0DM':3}})});
  h.renderer.setPlaceMarks({bodyIds:[park.id,museum.id],favoriteIds:rows.map(p=>p.id)});
  for (const zoom of [2.5,4]) {
    await h.paint('detail',zoom);
    const words=h.drawn.map(row=>row.text||'').join('');
    for (const place of [park,museum,shops[0]]) assert.ok(words.includes(place.name),zoom+' '+words);
    assert.ok(h.drawn.some(row=>row.radius===7 && row.x===400 && row.y===120));
  }
});

test('舞台与选材同看收藏店真坐标，普通公园可在隔壁格补入，多档切换保留同一舞台',async t=>{
  const make=(id,name,x,classificationId,kind)=>({id,name,kind,classificationId,regionCode:'13',coordinates:{x,y:100}});
  const park=make('park','临街游园',99,'ex.parks-gardens.urban-forest-park.metro-forest-park','facility');
  const second=make('second','沿溪公园',166,'ex.parks-gardens.urban-forest-park.metro-forest-park','facility');
  const shop=make('shop','收藏小店',100,'in.dining.teishoku-fast.diner','poi');
  const h=scene(t,[],{viewport:async()=>({entities:[park,second,shop],anchors:[park,second]})});
  h.renderer.setPlaceMarks({favoriteIds:[shop.id]});
  for(const mode of ['detail','map','ultra','map']){
    await h.paint(mode,2.5);
    const words=h.drawn.map(row=>row.text||'').join('');
    assert.ok(words.includes(second.name),words);assert.ok(!words.includes(park.name),words);
    assert.equal(words.includes(shop.name),mode!=='map',words);
  }
});

test('同一格的有稿片区占标题位，普通地名水印不把其余空间全部写满',async t=>{
  const a=area('a','中町',75),b=area('b','西町',106),c=area('c','城西',250);
  const rows=[a,b,c].map(row=>({...row,livingAreaBounds:[row.displayAnchorCoordinates.x-90,60,row.displayAnchorCoordinates.x+90,140]}));
  const h=scene(t,rows);h.renderer.setPlaceMarks({bodyIds:[a.id],proseIds:[a.id]});
  for(const mode of ['map','detail','ultra']){
    await h.paint(mode,1.6,[160,100]);
    const text=h.drawn.map(row=>row.text||'').join('');
    assert.ok(text.includes(a.name),text);assert.ok(!text.includes(b.name),text);
  }
});

test('专科门诊、牙科与综合医院各用自己的标志，医院内商家与兽医仍按本类显示', () => {
  const type = 'in.medical-life.hospital-clinic.';
  const icon = (materialTypeId, name) => mapPointIconId({ materialTypeId, name });
  assert.equal(icon(type + 'general-hospital', '圣路加国际病院'), 'hospital_cross');
  assert.equal(icon(type + 'general-hospital', '圣路加国际医院附属诊所·预防医疗中心'), 'clinic_stethoscope');
  assert.equal(icon(type + 'inpatient-ward', '住院病栋'), 'hospital_cross');
  assert.equal(icon(type + 'internal-pediatric', '街角小儿科'), 'clinic_stethoscope');
  assert.equal(icon(type + 'dental-clinic', '牙科'), 'dental_tooth');
  assert.equal(icon('in.medical-life.pharmacy-vet.vet-grooming', '银座宠物诊所'), 'vet_hospital');
  assert.equal(icon('in.dining.cafe-sweets.chain-cafe', '圣路加国际病院店'), icon('in.dining.cafe-sweets.chain-cafe', '咖啡店'));
});

test('日夜道路在近景使用街沿和街芯，彩色线路名仅出现在动线，地铁在18倍后退淡', async t => {
  const original = globalThis.Path2D;
  globalThis.Path2D = class { constructor(source) { this.source = source; } };
  t.after(() => { if (original) globalThis.Path2D = original; else delete globalThis.Path2D; });
  const roads = ['mw', 'tr', 'pr', 'se', 'te'].map((k, i) => ({ k, d: `M80,${96+i}L120,${96+i}` }));
  const rail = { id: 'test-line', n: '测试线', d: 'M70,100L130,100', c: '#ce4e40', railTier: 'core' };
  const { renderer, paint, drawn } = scene(t, [], {
    viewport: async () => ({ entities: [], anchors: [], roads }),
    loadRegion: async () => ({ map: { bounds: [0,0,900,600], capitalRailVersion: 1, land: [], labels: [], railways: [rail] } }),
  });
  for (const [theme, mid, outer, inner] of [
    ['day', '#d5cdc0', '#cbc2b2', '#fbfaf6'], ['night', '#253a52', '#2d4561', '#142336'],
  ]) {
    renderer.setTheme(theme);
    const labels = () => drawn.map(row => row.text || '').join('');
    for (const [mode, scale, expectedWidths] of [['map',5.2,[1.5]],['detail',18,[1.5]],['ultra',45,[5,3.4]],['detail',155,[9,6.8]]]) {
      await paint(mode, scale);
      for (const road of roads) {
        const strokes = drawn.filter(row => row.path === road.d);
        assert.deepEqual(strokes.map(row => row.color), scale < 24 ? [mid] : [outer,inner]);
        const multiplier = road.k === 'te' ? 0.8 : road.k === 'se' ? 0.9 : 1;
        expectedWidths.forEach((width, i) => assert.ok(Math.abs(strokes[i].lineWidth * scale - width * multiplier) < 1e-6));
      }
      assert.equal(drawn.find(row => row.path === rail.d)?.alpha, scale >= 18 ? 0.38 : 1);
      assert.ok(!labels().includes(rail.n));
    }
    await paint('schem', 45);
    assert.ok(labels().includes(rail.n));
    assert.ok(!drawn.some(row => roads.some(road => road.d === row.path)));
  }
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

test('具名馆内的店在155倍以前归楼，普通写字楼的独立简介店始终留在选材和排摸', async t=>{
  const spot=(id,name,x,kind,type,extra={})=>({id,name,kind,type,regionCode:'13',coordinates:{x,y:100},...extra});
  const venue=spot('hall','GINZA SIX',92,'facility','购物中心',{mapPriority:'facility',capitalFavoriteContainer:true,capitalContentContainer:true});
  const bookstore=spot('books','茑屋书店',95,'facility','书店',{mapPriority:'facility',hasSummary:true});
  const office=spot('ordinary','コンワビル',110,'facility','办公楼',{mapPriority:'facility'});
  const sushi=spot('sushi','新富鮨',106,'poi','板前寿司店',{hasSummary:true});
  const rows=[venue,bookstore,office,sushi], groups={hall:[bookstore],ordinary:[sushi]};
  const h=scene(t,[],{viewport:async()=>({entities:rows,anchors:[venue,bookstore,office],sourceLayers:{hall:2,books:3,ordinary:4,sushi:3},
    buildingKinds:{hall:'venue',ordinary:'ordinary'},tenantBuildings:{books:'venue',sushi:'ordinary'}}),
    requestFacilityGroup:async id=>({parent:rows.find(e=>e.id===id),members:groups[id] || []})});
  for (const zoom of [9.5,35]) for (const layer of ['map','detail','ultra']) {
    await h.paint(layer,zoom);
    const text=h.drawn.map(r=>r.text || '').join('');
    assert.ok(text.includes('GINZA SIX'),[layer,zoom,text].join(' / '));
    assert.ok(!text.includes('茑屋书店'));
    assert.equal(text.includes('新富鮨'),layer!=='map');
  }
});

test('有楼内稿的银座 Place 即使档案标为杂居楼，在155倍和620倍仍可用母楼打开扇叶', async t=>{
  const parent={id:'04DJV',name:'银座 Place',kind:'facility',mapPriority:'facility',type:'杂居楼',capitalContentContainer:true,capitalNotableMemberCount:1,regionCode:'13',coordinates:{x:100,y:100}};
  const tenant={id:'04DJW',name:'NISSAN CROSSING',kind:'poi',type:'展厅',regionCode:'13',coordinates:{x:102,y:100}};
  const h=scene(t,[],{viewport:async()=>({entities:[parent],anchors:[parent],buildingKinds:{'04DJV':'venue'},sourceLayers:{'04DJV':2}}),
    requestFacilityGroup:async()=>({parent,members:[tenant,{...tenant,id:'tenant2',name:'楼内第二店'}]})});
  for (const zoom of [155,620]) {
    h.renderer.syncSelection(null);
    await h.paint('detail',zoom);
    assert.ok(h.drawn.map(r=>r.text || '').join('').includes(parent.name),'母楼名称 '+zoom);
    h.click(400,120);
    await new Promise(resolve=>setTimeout(resolve,0));
    h.renderer.paintLayout({measure:true});
    assert.equal(h.renderer.getView().selectedId,parent.id);
    assert.ok(h.drawn.some(row=>row.text?.includes('楼内共')),'点击可展开 '+zoom);
  }
});

test('普通办公楼在45倍由视口摘要保留店名和图标，155倍排摸再读取楼内名册', async t=>{
  const coords={x:100,y:100}, shop={id:'04GAI',name:'新富鮨',kind:'poi',type:'板前寿司店',regionCode:'13',coordinates:coords,hasSummary:true};
  const office={...shop,id:'04GAB',name:'コンワビル',kind:'facility',type:'办公楼',mapPriority:'facility',coordinates:{x:102,y:100},hasSummary:false};
  const {hasSummary,...lightShop}=shop;
  const member={...lightShop,id:'other',name:'另家店'};
  let groupReads=0;
  const h=scene(t,[],{viewport:async()=>({entities:[shop,office],anchors:[office],sourceLayers:{'04GAI':3,'04GAB':4},
    buildingKinds:{'04GAB':'ordinary'},tenantBuildings:{'04GAI':'ordinary'}}),
    requestFacilityGroup:async()=>{groupReads++;return {parent:office,members:[lightShop,member]};}});
  for (const mode of ['detail','ultra']) {
    await h.paint(mode,45);
    assert.equal(h.renderer.getView().selectedId,null);
    assert.ok(h.drawn.map(r=>r.text || '').join('').includes(shop.name),'店名 '+mode);
    assert.ok(h.drawn.some(r=>r.x===400 && r.y===120 && r.radius>=8),'独立图标 '+mode);
  }
  assert.equal(groupReads,0);
  await h.paint('ultra',155);
  assert.ok(groupReads>0);
});

test('同一视野任意换档，已出地名保留相同坐标，四档额外资料不能重排三档', async t => {
  const poi = (id, name, x, extra={}) => ({id,name,type:'餐厅',kind:'poi',regionCode:'13',coordinates:{x,y:100},...extra});
  const station = poi('transit','东京站',62,{type:'车站',kind:'station',mapRole:'station',railLineCount:12});
  const museum = poi('stage','近代美术馆',81,{kind:'facility',type:'美术馆',materialTypeId:'in.culture-leisure.museum-gallery.art-museum',mapPriority:'landmark',anchorRole:'landmark'});
  const restaurant = poi('featured','有特色的小店',101,{shortIntro:'街角的老店'});
  const shop = poi('everyday','街角面包店',123);
  const extra = poi('new-museum','街头展厅',101.1,{type:'美术馆',classificationId:'in.culture-leisure.museum-gallery.art-museum'});
  const rows = {schem:[station],map:[station,museum],detail:[station,museum,restaurant],ultra:[extra,shop,restaurant,station,museum]};
  const sourceLayers = {transit:1,stage:2,featured:3,everyday:4,'new-museum':4};
  const fixture = scene(t,[],{viewport:async(_code,_bounds,{mode})=>({entities:rows[mode],anchors:rows[mode].filter(row=>row===museum),sourceLayers})});
  const names = new Set(Object.values(rows).flat().map(row=>row.name));
  const snapshots = new Map();
  for (const mode of ['ultra','schem','detail','map','ultra','detail']) {
    await fixture.paint(mode,6.5);
    const glyphs = fixture.drawn.filter(row=>row.text);
    const labels = new Map();
    for (const name of names) {
      const start = glyphs.findIndex((row,index) => row.text === name[0] && glyphs.slice(index,index+name.length).map(glyph=>glyph.text).join('') === name);
      if (start >= 0) labels.set(name,[glyphs[start].x,glyphs[start].y]);
    }
    if (snapshots.has(mode)) assert.deepEqual(labels,snapshots.get(mode));
    snapshots.set(mode,labels);
  }
  for (const [index,mode] of ['schem','map','detail','ultra'].entries()) {
    assert.ok(snapshots.get(mode).has([station,museum,restaurant,shop][index].name),mode+' '+[...snapshots.get(mode).keys()]);
    if (!index) continue;
    for (const [name,position] of snapshots.get(['schem','map','detail'][index-1])) assert.deepEqual(snapshots.get(mode).get(name),position);
  }
});

test('地标与换乘站同坐标时保留完整站名，空间不足的地标只画2.75像素微点', async t => {
  const point = {regionCode:'13',coordinates:{x:100,y:100}};
  const station = {...point,id:'station',name:'换乘总站',kind:'station',type:'车站',mapRole:'station',railLineCount:11};
  const tower = {...point,id:'051X1',name:'东京铁塔',kind:'facility',type:'观景塔',materialTypeId:'ex.streets-bridges.deck-tunnel-landmark.outdoor-tower-monument',mapPriority:'landmark',anchorRole:'landmark'};
  const fixture = scene(t,[station,tower]);
  for (const mode of ['map','detail','ultra','map']) {
    await fixture.paint(mode,6.5);
    const text = fixture.drawn.map(row=>row.text||'').join('');
    assert.ok(text.includes(station.name),mode);
    assert.ok(!text.includes(tower.name),mode);
    assert.ok(fixture.drawn.some(row=>row.x===400 && row.y===120 && row.radius===2.75),mode);
  }
});

test('实物地点使用自身EX叶的日夜图标色，室内文化体育仍走本类', () => {
  const examples = [
    ['09N23','立石吞兵卫横丁','ex.nightlife-alley.yokocho-guard.micro-yokocho','#933b62','#f3a6cc'],
    ['05YHN','合羽桥道具街','ex.commercial-street.specialty-ethnic.wholesale-book-street','#805900','#f8cc65'],
    ['064DS','上野恩赐公园','ex.parks-gardens.urban-forest-park.metro-forest-park','#276f50','#8ed9b2'],
    ['0ANEE','东京体育场','in.culture-leisure.sports-onsen.soccer-stadium','#1e6fa8','#70b8f0'],
  ];
  for (const [id,name,classificationId,day,night] of examples) {
    for (const [theme,color] of [['day',day],['night',night]]) {
      const strokes = [];
      const ctx = new Proxy({stroke(){strokes.push(this.strokeStyle);}}, {get:(target,key)=>key in target ? target[key] : ()=>{}});
      const canvas = {ownerDocument:{defaultView:{devicePixelRatio:1}},style:{},getContext:()=>ctx};
      paintEntityCircleIcon(canvas,{id,name,classificationId,materialTypeId:classificationId},theme);
      assert.equal(strokes[0],color,name+' '+theme);
    }
  }
});

test('低倍国家地标可覆盖次站轻环，贴近控件时只换文字方向', async t => {
  const point = {regionCode:'13',coordinates:{x:100,y:100}};
  const station = {...point,id:'secondary',name:'神田站',kind:'station',type:'车站',mapRole:'station',railLineCount:5};
  const tower = {...point,id:'051X1',name:'东京铁塔',kind:'facility',type:'观景塔',materialTypeId:'ex.streets-bridges.deck-tunnel-landmark.outdoor-tower-monument',mapPriority:'landmark',anchorRole:'landmark'};
  const button = {left:410,right:485,top:102,bottom:138};
  const fixture = scene(t,[station,tower],{},{getPickObstacles:()=>[button]});
  for (const mode of ['map','detail','ultra']) {
    await fixture.paint(mode,1.2);
    assert.ok(fixture.drawn.some(row=>row.radius===10 && row.x===400 && row.y===120),mode+' 应保留原坐标的完整圆标');
    const glyph = fixture.drawn.find(row=>row.text==='东');
    assert.ok(glyph && glyph.x<400,mode+' 地名应避开右侧实物控件');
  }
});

test('千代田区的行政名称给皇居正圆让位，两者都能辨认', async t => {
  const palace = {id:'047Y7',name:'皇居',kind:'facility',regionCode:'13',materialTypeId:'ex.historic-sando.castle-heritage.palace-villa-heritage',mapPriority:'landmark',coordinates:{x:100,y:100}};
  const district = {id:'capital-admin-13101',n:'千代田区',x:100,y:100,span:200};
  const fixture = scene(t,[palace],{
    loadRegion:async()=>({map:{bounds:[0,0,900,600],capitalRailVersion:1,land:[],labels:[district],railways:[]}}),
  });
  for (const mode of ['map','detail','ultra']) {
    await fixture.paint(mode,1.2);
    assert.ok(fixture.drawn.some(row=>row.radius===10 && row.x===400 && row.y===120),mode);
    assert.ok(fixture.drawn.some(row=>row.text==='皇'),mode);
    const admin = fixture.drawn.find(row=>row.text==='千');
    assert.ok(admin && (admin.x>=412 || admin.x<=348 || Math.abs(admin.y-120)>12),mode);
  }
});

test('同一街口的两家一句话名店从18倍放大到35、45、72倍均保留', async t => {
  const places = [['A','甲店',99.6],['B','乙店',102]].map(([id,name,x]) => ({
    id,name,kind:'poi',regionCode:'13',type:'餐厅',coordinates:{x,y:100},hasSummary:true,
  }));
  const {paint,drawn} = scene(t,places);
  for (const scale of [18,34.99,35,45,72]) {
    await paint('detail',scale);
    const names = drawn.map(item => item.text || '').join('');
    for (const {name} of places) assert.ok(names.includes(name),scale+'倍应保留'+name);
  }
});

test('地名只靠近画布或控件边缘时保留完整圆和字',async t=>{
  const park={id:'edge-park',name:'公园',kind:'facility',type:'公园',regionCode:'13',mapPriority:'facility',coordinates:{x:100,y:124.7}};
  const h=scene(t,[park],{},{getPickObstacles:()=>[{left:432.5,right:490,top:218,bottom:239}]});
  h.renderer.setPlaceMarks({bodyIds:[park.id]});
  await h.paint('map',4.5);
  assert.ok(h.drawn.map(row=>row.text||'').join('').includes(park.name));
  assert.ok(h.drawn.some(row=>row.x===400 && Math.abs(row.y-231.15)<.01 && row.radius===9));
});
