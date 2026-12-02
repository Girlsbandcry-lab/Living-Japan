import assert from 'node:assert/strict';
import test from 'node:test';
import { createLivingAreaExpansion, renderLivingAreaExpansion } from '../src/living-area-expansion.js';
import { createCanonicalContextPreparer } from '../src/place-identities.js';
import { normalizePlaceExpansion } from '../src/place-expansion-options.js';
import { selectPeerPlaces } from '../src/peer-place-selection.js';
import { validateComponentFile } from '../src/portable-components.js';
import { effectivePeerQuota } from '../src/peer-quota-profiles.js';

const food = 'in.retail.convenience-super.konbini';
const books = 'in.specialty.books-craft-music.local-bookstore';
const row = (id, name, extra = {}) => ({ id, name, kind: 'poi', related: [], ...extra });
const settings = (options = {}) => ({ masterEnabled: true, groups: {}, peerQuotaScene: 'uniform', peerUniformQuota: 5, ...options });
function connect(parent, ...children) {
  for (const child of children) {
    parent.related.push({ kind: 'contains', id: child.id });
    child.related.push({ kind: 'within', id: parent.id });
  }
}
function graph(...rows) {
  return { canonicalPlaceContexts: { rows: Object.fromEntries(rows.map(entry => [entry.id, entry])), aliases: {}, adminNodes: {} } };
}
function preview(data, subject, set, packages = [], selected = []) {
  const plan = createLivingAreaExpansion(data, [subject.id], set, { random: () => 0 });
  return { ...renderLivingAreaExpansion(data, plan, packages, { diagnostics: { selected } }), plan };
}
function shoppingStreet() {
  const region = row('10001', '大片区', { livingAreaRole: 'large', summary: '大区简介' });
  const street = row('10002', '周边街圈', { livingAreaRole: 'small', summary: '街圈简介' });
  const outside = row('10003', '无关街圈', { livingAreaRole: 'small' });
  const mall = row('10004', '中野百老汇', { kind: 'facility', summary: '大楼简介' });
  const shop = row('10005', '咖啡店', { summary: '咖啡店简介', displayType: '咖啡店' });
  const neighbor = row('10006', '隔壁书店', { summary: '书店简介', displayType: '书店' });
  const second = row('10007', '站边旧书店', { displayType: '书店' });
  connect(region, street, outside); connect(street, mall); connect(mall, shop, neighbor, second);
  return { region, street, mall, shop, neighbor, second, data: graph(region, street, outside, mall, shop, neighbor, second) };
}

test('a shop shows its own introduction, keeps parent material and respects independent parent and outer-area settings', () => {
  const { data, shop, mall } = shoppingStreet();
  const packages = [{ id: 'body', placeId: shop.id, body: '店铺独立正文' }, { id: 'attachment', placeId: mall.id, materialFragmentId: 'tag', body: '楼内材料' }];
  const bound = [{ attached: true, packageId: 'attachment', entityId: mall.id }];
  const render = options => preview(data, shop, settings({ placeExpansion: options }), packages, bound).text;
  const normal = render({});
  assert.match(normal, /### 【周边街圈】（所属片区）\n街圈简介/);
  assert.match(normal, /### 【中野百老汇】（所在场所）\n大楼简介/);
  assert.match(normal, /### 【咖啡店】（大片区 › 周边街圈 › 中野百老汇）\n店铺独立正文/);
  assert.doesNotMatch(normal, /### 【大片区】|无关街圈/);
  const exclusive = {id:'season', placeId:shop.id, placeExclusive:true, body:'季节专属资料'};
  assert.match(preview(data,shop,settings({placeExpansion:{currentSummary:'withoutBody'}}),[exclusive]).text,/### 【咖啡店】（大片区 › 周边街圈 › 中野百老汇）\n咖啡店简介/);
  const building = render({grandparentEnabled:false});
  assert.match(building, /【中野百老汇】/);
  assert.doesNotMatch(building, /### 【周边街圈】/);
  const wider = render({ outerAreaEnabled:true, grandparentSummary:false });
  assert.match(wider, /【咖啡店】（大片区 › 周边街圈 › 中野百老汇）/);
  assert.doesNotMatch(wider, /### 【大片区】（上级区域）/);
  assert.doesNotMatch(wider, /大区简介|街圈简介|无关街圈/);
  assert.match(render({parentEnabled:false,grandparentEnabled:false, currentSummary:'withoutBody'}), /楼内材料/);
  assert.doesNotMatch(render({parentEnabled:false,grandparentEnabled:false, currentSummary:'withoutBody'}), /大楼简介|咖啡店简介|### 【周边街圈】/);
  data.placeEdits = { overrides: { [shop.id]: {summary: ''} } };
  assert.match(render({}), /### 【咖啡店】（大片区 › 周边街圈 › 中野百老汇）\n店铺独立正文/);
});

test('a named building prints one heading, its own material first and grouped members immediately below', () => {
  const {data, mall} = shoppingStreet();
  const set = settings({ placeExpansion: {memberSummaries: 1} });
  const {text, plan} = preview(data, mall, set, [{id: 'body', placeId: mall.id, body: '【中野百老汇】\n楼内正文' }]);
  assert.equal(text.match(/【中野百老汇】/g).length, 1);
  assert.equal(plan.entries[0].members.length, 3);
  assert.deepEqual(plan.entries[0].peerLists, []);
  assert.match(text, /### 【中野百老汇】（大片区 › 周边街圈）\n楼内正文\n- 下属地点：\n  - 咖啡店：咖啡店简介\n  - 书店：隔壁书店、站边旧书店/);
  assert.doesNotMatch(text, /书店简介|内部直属地点/);
  const lines = preview(data, mall, settings({placeExpansion:{memberSummaries:0}})).text;
  assert.match(lines, /书店：隔壁书店、站边旧书店/);
  assert.doesNotMatch(lines, /隔壁书店（书店）/);
  const off = preview(data, mall, settings({placeExpansion:{members:'areas'}}));
  assert.equal(off.plan.entries[0].members.length, 0);
});

test('category and total limits protect favorites even against many chain summaries, reranking the fixed pick after edits', () => {
  const items = [
    row('20001','分店甲', {typePathIds:[food],chainBrand:'品牌',summary:'同一段'}),
    row('20002','分店乙', {typePathIds:[food],chainBrand:'品牌',summary:'同一段'}),
    row('20003','独立店', {typePathIds:[food],chainBrand:'品牌',summary:'单店独有'}),
    row('20004','无简介收藏', {typePathIds:[food]}),
    row('20005','有简介收藏', {typePathIds:[books],summary:'收藏简介'}),
    row('20006','普通无简介', {typePathIds:[books]}),
  ];
  const cache = {}, favorites = ['20004','20005'];
  const select = (opts = {}) => selectPeerPlaces(items, {settings: settings(),favoritePlaceIds:favorites,cache,random:()=>0, ...opts}).rows.map(x=>x.id);
  assert.deepEqual(select({internalLimit:1,totalLimit:2}), ['20005','20004']);
  assert.deepEqual(select({internalLimit:5,totalLimit:1}), ['20005']);
  assert.deepEqual(select({internalLimit:5,totalLimit:3}), ['20005','20004','20003']);
  assert.equal(select({introducedOnly:true}).includes('20004'), true);
  assert.equal(select({introducedOnly:true}).includes('20006'), false);
  const before = cache.key;
  items[5].summary = '新写简介';
  assert.equal(select({introducedOnly:true}).includes('20006'), true);
  assert.notEqual(cache.key, before);
});

test('a 54-member fixture keeps declared per-category, description and total limits independent', () => {
  const market = row('06HY5','市场前', {livingAreaRole:'small'}), children = [];
  for (let i=0; i<54; i++) children.push(row((30000+i).toString(), '店名'+i, {displayType:i%2?'书店':'杂货店', typePathIds:[i%2?books:food], ...(i<40?{summary:'介绍'+i}:{})}));
  connect(market,...children);
  const cfg = settings({favoritePlaceIds:[children[50].id],placeExpansion:{memberPerCategory:4,memberSummaries:1,memberLimit:5}});
  const {text,plan} = preview(graph(market,...children),market,cfg);
  const chosen = plan.entries[0].members;
  assert.equal(plan.peerSelections[0].groups.flatMap(g=>g.candidateIds).length,54);
  assert.equal(chosen.length,5);
  assert.ok(chosen.some(r=>r.id===children[50].id));
  assert.equal(text.match(/：介绍\d+/g).length,1);
  for (const r of chosen) assert.ok(text.includes(r.name));
  assert.match(text,/：店名50/);
});

test('adult mask, internal amounts and total zero remain independent of the nearby preset', () => {
  const set = settings({peerPlaceQuotas:{[food]:0,'in.adult':4}});
  assert.equal(effectivePeerQuota(set,food),0);
  assert.equal(effectivePeerQuota(set,food,3),3);
  assert.equal(effectivePeerQuota(set,'in.adult',3),0);
  assert.equal(effectivePeerQuota({...set,adultPlacesMode:'preset'},'in.adult',3),3);
  const area = row('40001','测试街',{typeId:'ex.nightlife-alley.neon-entertainment.fuzoku-district'});
  const hotels = ['40002','40003'].map(id=>row(id,id,{typeId:'in.adult.love-hotel.urban-love-hotel'}));
  assert.deepEqual(selectPeerPlaces([area,...hotels],{settings:set}).rows,[]);
  assert.equal(selectPeerPlaces(hotels,{settings:{peerQuotaScene:'daily',adultPlacesMode:'night_open'}}).rows.length,2);
  const {mall,data} = shoppingStreet();
  assert.deepEqual(preview(data,mall,settings({placeExpansion:{memberLimit:0,peerLimit:0}})).plan.entries[0].members,[]);
  assert.deepEqual(normalizePlaceExpansion().memberLimit,24);
});

test('the real request path resolves a station’s floors once and loads candidate introductions before choosing', async () => {
  const station = row('06I2O','市场前站',{kind:'station'}), floor = row('41001','B1',{kind:'facility_section'});
  const blank = row('41002','空白店',{typePathIds:[food]}), written = row('41003','有简介店',{typePathIds:[food],summary:'当地简介'});
  const cleared = row('41004','清空店',{typePathIds:[food],summary:'旧简介'});
  connect(station,floor); connect(floor,blank,written,cleared);
  const actual = graph(station,floor,blank,written,cleared).canonicalPlaceContexts.rows;
  const data = {placeEdits:{overrides:{[cleared.id]:{summary:''}}}}, fetched = [], detailBatches = [];
  const catalog = {
    activationCandidates: async()=>[station],
    resolveRequestPlace: async id => { fetched.push(id); return actual[id]; },
    requestPeerRows: async (ids,owner,opts = {}) => {
      if (opts.includeSummaries) { detailBatches.push(ids); return ids.map(id=>actual[id]); }
      return ids.map(id=>{const {summary,related,...base}=actual[id];return {...base,canonicalIndexOnly:true,hasSummary:Boolean(summary)};});
    },
  };
  const prepare = await createCanonicalContextPreparer({data,catalog,index:{canonicalPlaces:{},runtimeSource:{kind:'overture'}}});
  const engine = {data, collectChannelEntries:()=>[{text:'市场前站'}], resolveCanonicalPlaceMatches:()=>[station.id]};
  const config = settings({placeExpansion:{memberLimit:1}});
  const result = await prepare.prepareRequest([],config,{engine});
  assert.deepEqual(fetched,[station.id,floor.id]);
  assert.deepEqual(detailBatches,[[written.id]]);
  assert.deepEqual(result.livingExpansion.entries[0].members.map(r=>r.id),[written.id]);
  const output = renderLivingAreaExpansion(data,result.livingExpansion,[],{diagnostics:{selected:[]}});
  assert.match(output.text,/### 【市场前站】\n- 下属地点：\n  - 有简介店：当地简介/);
  assert.doesNotMatch(output.text,/B1|清空店|旧简介/);
});

test('four independent spatial budgets flatten physical floors and deduplicate shared store relationships', () => {
  const {data,region,street,mall,shop,neighbor,second} = shoppingStreet();
  const floor = row('10101','三层',{kind:'facility_section'});
  const restaurant = row('10102','楼外餐馆',{displayType:'餐馆',summary:'街面营业'});
  const outer = row('10103','围合片区',{livingAreaRole:'large'});
  Object.assign(data.canonicalPlaceContexts.rows,{[floor.id]:floor,[restaurant.id]:restaurant,[outer.id]:outer});
  mall.related = mall.related.filter(e => e.id !== shop.id && e.id !== neighbor.id);
  shop.related=[];neighbor.related=[];
  connect(mall,floor);connect(floor,shop,neighbor);connect(street,restaurant,neighbor);connect(outer,region);
  const cfg={parentPeersEnabled:true,grandparentPeersEnabled:true,outerAreaEnabled:true,peerLimit:2,
    parentPeerLimit:2,grandparentPeerLimit:1,parentPeerSummaries:0,peerSummaries:1};
  const render=extra=>preview(data,shop,settings({placeExpansion:{...cfg,...extra}}));
  const all=render({});
  assert.match(all.text,/### 【中野百老汇】（所在场所）\n大楼简介/);
  assert.match(all.text,/餐馆：楼外餐馆/);
  assert.match(all.text,/隔壁书店：书店简介/);
  assert.equal(all.text.split('隔壁书店').length,2);
  assert.doesNotMatch(all.text,/三层|街面营业/);
  const types=all.plan.peerSelections.map(x=>x.parentId.split(':')[0]);
  assert.deepEqual(types,['out','p1','p2']);
  assert.doesNotMatch(render({parentPeersEnabled:false}).text,/楼外餐馆/);
  assert.doesNotMatch(render({grandparentEnabled:false}).text,/无关街圈|【周边街圈】/);
  assert.ok(render({peers:false}).plan.peerSelections.every(x=>!x.parentId.startsWith('out:')));
  const container=preview(data,street,settings({placeExpansion:{members:'off',containerPeers:true}}));
  assert.match(container.text,/无关街圈/);
  const floorChildren=preview(data,mall,settings()).plan.entries[0].members.map(x=>x.id);
  assert.deepEqual(new Set(floorChildren),new Set([shop.id,neighbor.id,second.id]));
});

test('four-level settings export and import only the currently available choices', () => {
  const current=normalizePlaceExpansion({outerAreaEnabled:true, onlyIntroducedOrFavorite:true, grandparentPeersEnabled:true,
    grandparentPeerLimit:120,grandparentPeerSummaries:99,parentPeerLimit:0,parentPeerSummaries:20});
  assert.equal(current.grandparentPeerLimit,30);assert.equal(current.grandparentPeerSummaries,15);
  assert.equal(current.parentPeerSummaries,0);
  const config=placeExpansion=>({format:'living-japan-config',schemaVersion:1,mapId:'metro',authorId:'writer',
    workId:'prefs',title:'地点设置',version:1,settings:{placeExpansion}});
  assert.deepEqual(normalizePlaceExpansion(current),current);
  assert.equal(validateComponentFile(config(current)).valid,true);
  assert.equal(validateComponentFile(config({listStyle:'lines',parentScope:'off'})).valid,false);
  assert.deepEqual(normalizePlaceExpansion({parentScope:'off',listStyle:'introduced'}),normalizePlaceExpansion());
});
