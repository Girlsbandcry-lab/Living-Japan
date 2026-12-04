import assert from 'node:assert/strict';
import test from 'node:test';
import { createLivingAreaExpansion, renderLivingAreaExpansion } from '../src/living-area-expansion.js';
import { createCanonicalContextPreparer } from '../src/place-identities.js';
import { normalizePlaceExpansion } from '../src/place-expansion-options.js';
import { selectPeerPlaces } from '../src/peer-place-selection.js';
import { validateComponentFile } from '../src/portable-components.js';
import { effectivePeerQuota } from '../src/peer-quota-profiles.js';
import { mergePlaceTopology } from '../src/place-topology.js';
import { applyPlaceEdit } from '../src/place-edits.js';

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
  assert.match(wider, /### 【大片区】（上级区域）/);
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
  assert.match(text, /### 【中野百老汇】（大片区 › 周边街圈）\n楼内正文\n- 下辖地点：\n  - 咖啡店：咖啡店简介\n  - 书店：隔壁书店、站边旧书店/);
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
  assert.match(output.text,/### 【市场前站】\n- 下辖地点：\n  - 有简介店：当地简介/);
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
  assert.match(all.directText,/中野百老汇 › 三层）/);
  assert.doesNotMatch(all.nearbyText,/三层/);
  assert.doesNotMatch(all.text,/### 【三层】|街面营业/);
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

test('catalog topology survives sparse author content and personal reparenting still replaces only the direct parents', () => {
  const home = {id:'30001',name:'原楼',kind:'facility',livingAreaRole:'small',adminNodeId:'30090',adminPath:['30090'],
    childCount:2, summary:'原简介', related:[{kind:'contains',id:'30002',order:1}, {kind:'within',id:'30003'}, {kind:'near',id:'30004'}]};
  const author = {name:'作者名',kind:'content_object',related:[
    {kind:'contains', id:'30002', order:9}, {kind:'near',id:'30002'}, {kind:'contains',id:'30005'}]};
  const merged=mergePlaceTopology(home,author);
  for (const key of ['kind','livingAreaRole','adminNodeId','adminPath','summary','childCount']) assert.deepEqual(merged[key],home[key]);
  assert.deepEqual(merged.related,[...home.related,author.related[1],author.related[2]]);
  assert.equal(merged.name,author.name);
  assert.equal(mergePlaceTopology(home,{summary:''}).summary,'');
  const personal=applyPlaceEdit(merged,{placeEdits:{overrides:{'30001':{summary:'',parentId:'30091'}}}});
  assert.equal(personal.summary,'');
  assert.deepEqual(personal.related.filter(e=>e.kind==='within').map(e=>e.id),['30091']);
  assert.deepEqual(personal.related.filter(e=>e.kind!=='within'),merged.related.filter(e=>e.kind!=='within'));
});

test('introduced-only uses actual enabled body slots and exclusive entries independently of introduction budgets', () => {
  const owner=row('31000','楼',{kind:'facility'});
  const children=Array.from({length:14},(_,i)=>row(String(31001+i),'地点'+(i+1)));
  children[0].summary='短介绍';
  connect(owner,...children);
  const data=graph(owner,...children);
  const pkg=(i,content)=>({id:'P'+i,placeId:children[i-1].id,...content});
  data.packages=[pkg(3,{body:'作者正文'}),pkg(4,{authorBodyRef:{hasText:true}}),pkg(5,{body:'原稿'}),pkg(6,{body:'原稿'}),pkg(7,{body:'关闭的稿'}),pkg(11,{body:'仅共用片段',materialFragmentId:'fragment'}),pkg(12,{}),pkg(13,{body:''})];
  data.runtimeTextManifest={bodies:{P12:'legacy-shard'}};
  data.personalTextOverrides={'P/P5':{body:'个人覆写'},'P/P6':{body:' '},'V/season/P13':{packageId:'P13',body:'季节独立稿'}};
  data.placeExclusiveEntries={[children[7].id]:[{enabled:true,body:'专属'}],[children[8].id]:[{enabled:false,body:'暂停'}],
    [children[9].id]:[{enabled:true,body:' '},{withdrawn:true,body:'已撤'}]};
  const set=settings({favoritePlaceIds:[children[1].id],placeSwitches:{[children[6].id]:false},
    placeExpansion:{onlyIntroducedOrFavorite:true,memberPerCategory:20,memberLimit:50,showOmitted:true}});
  const result=preview(data,owner,set), own=result.sections.find(info=>info.layer==='in');
  assert.equal(own.totalCandidateCount,14);assert.equal(own.filteredByIntroducedOnly,6);
  assert.deepEqual(new Set(own.outputIds),new Set([1,2,3,4,5,8,12,13].map(i=>children[i-1].id)));
  assert.deepEqual(own.introductionIds,[children[0].id]);
  assert.match(result.text,/还有未列出的地点。/);
  assert.doesNotMatch(result.text,/季节独立稿|作者正文|个人覆写|仅共用片段|关闭的稿/);
  const withoutSummaries=preview(data,owner,{...set,placeExpansion:{...set.placeExpansion,memberSummaries:0}});
  assert.deepEqual(withoutSummaries.sections[0].introductionIds,[]);
  assert.deepEqual(new Set(withoutSummaries.sections[0].outputIds),new Set(own.outputIds));
});

test('zero quotas and zero introduced survivors keep omission notes local and exclude adult and hidden points from the base', () => {
  const owner=row('32000','母楼',{kind:'facility'}), a=row('32001','白板店'), b=row('32002','已隐藏'),
    adult=row('32003','晚间场所',{materialTypeId:'风'}), only=row('32004','同街另一楼',{kind:'facility',summary:'楼简介'}),
    area=row('32005','片区',{livingAreaRole:'small'}), region=row('32006','上级区域',{livingAreaRole:'large'});
  connect(region,area);connect(area,owner,only);connect(owner,a,b,adult);
  const data=graph(owner,a,b,adult,area,only,region);
  function run(opts={},adultPlacesMode='hidden'){
    return preview(data,owner,settings({adultPlacesMode,hiddenPlaceIds:[b.id],placeExpansion:{
      peers:true,containerPeers:true,showOmitted:true,memberLimit:0,...opts}}));
  }
  const result=run(), own=result.sections.find(r=>r.layer==='in'), peers=result.sections.find(r=>r.layer==='out');
  assert.deepEqual([own.linkedCount,own.totalCandidateCount,own.adultFiltered,own.truncatedByLimit,own.outputIds.length],[3,1,1,1,0]);
  assert.deepEqual(peers.outputIds,[only.id]);assert.equal(peers.truncatedByLimit,0);
  assert.match(result.directText,/- 下辖地点：\n还有未列出的地点。/);
  assert.doesNotMatch(result.nearbyText,/还有未列出的地点/);
  assert.match(result.nearbyText,/【上级区域】（上级区域）/);
  assert.equal(run({onlyIntroducedOrFavorite:true,memberLimit:10}).sections[0].filteredByIntroducedOnly,1);
  assert.doesNotMatch(run({showOmitted:false}).text,/还有未列出的地点/);
  const open=run({memberLimit:10},'night_open').sections[0];
  assert.equal(open.totalCandidateCount,2);assert.ok(open.outputIds.includes(adult.id));
  assert.ok(run({members:'off',peers:false}).sections.every(info=>!['in','out'].includes(info.layer)));
});

test('introduced-only promotes tenants through empty buildings without crossing area, hidden, adult, or already qualified buildings', () => {
  const parent=row('33000','区域',{livingAreaRole:'small'}), empty=row('33001','楼甲',{kind:'facility'}),
    inner=row('33002','楼乙',{kind:'facility'}), chosen=row('33003','著述店',{summary:'本店简介'}),
    blank=row('33004','白板店'), qualified=row('33005','星标母楼',{kind:'facility'}),
    hidden=row('33006','隐藏楼',{kind:'facility'}), district=row('33007','相邻带',{livingAreaRole:'small'}),
    blocked=row('33008','成人楼',{kind:'facility',materialTypeId:'风'});
  const forbidden=[qualified,hidden,district,blocked].map((owner,i)=>{const p=row(String(33100+i),'不递补'+i,{summary:'有介绍'});connect(owner,p);return p;});
  connect(parent,empty,qualified,hidden,district,blocked);connect(empty,inner);connect(inner,chosen,blank,empty);
  const data=graph(parent,empty,inner,chosen,blank,qualified,hidden,district,blocked,...forbidden);
  const run=onlyIntroducedOrFavorite=>preview(data,parent,settings({favoritePlaceIds:[qualified.id],hiddenPlaceIds:[hidden.id],
    placeExpansion:{onlyIntroducedOrFavorite,memberPerCategory:20,memberLimit:60}}));
  const plain=run(false).sections[0];
  assert.ok(plain.outputIds.includes(empty.id));assert.ok(!plain.outputIds.includes(chosen.id));
  const promoted=run(true).sections[0];
  assert.deepEqual(new Set(promoted.outputIds),new Set([qualified.id,chosen.id]));assert.equal(promoted.outputIds.length,2);
  delete district.livingAreaRole;
  for (const kind of ['area','life_area']) {
    district.kind=kind;
    assert.ok(!run(true).sections[0].outputIds.includes(forbidden[2].id));
  }
});

test('outer area can sit beyond four nested named buildings; toggling its own setting controls exactly one area label', () => {
  const chain=Array.from({length:7},(_,i)=>row(String(34000+i),'层级'+i,
    i===6?{livingAreaRole:'large'}:i===5?{livingAreaRole:'small'}:i?{kind:'facility'}:{}));
  for(let i=1;i<chain.length;i++)connect(chain[i],chain[i-1]);
  const data=graph(...chain),run=outerAreaEnabled=>preview(data,chain[0],settings({placeExpansion:{outerAreaEnabled}}));
  assert.equal(run(true).outputContexts.filter(r=>r.id===chain[6].id&&r.role==='周边大圈').length,1);
  assert.ok(!run(false).outputContexts.some(r=>r.id===chain[6].id));
});

test('an unnamed ordinary container and bare floor pass through unless independently written or favorited; named buildings remain intact', () => {
  const root=row('35000','园区',{livingAreaRole:'small'}), unnamed=row('35001','',{kind:'facility'}),floor=row('35002','B2F',{kind:'facility_section'}),
    shop=row('35003','内店'), building=row('35004','有名字的楼',{kind:'facility'}), tenant=row('35005','另一内店');
  connect(root,unnamed,building);connect(unnamed,floor);connect(floor,shop);connect(building,tenant);
  const data=graph(root,unnamed,floor,shop,building,tenant);
  const names = opts => preview(data,root,settings(opts)).sections[0].outputIds;
  assert.deepEqual(new Set(names({})),new Set([shop.id,building.id]));
  const direct=preview(data,shop,settings());
  assert.match(direct.directText,/【内店】（园区 › B2F）/);
  assert.doesNotMatch(direct.nearbyText,/【B2F】|【】/);
  for(const sentinel of ['无','暂无','無','暫無']) {
    Object.assign(unnamed,{name:sentinel,originalName:'历史原件名',editorTitle:'编辑器独名'});
    assert.deepEqual(new Set(names({})),new Set([shop.id,building.id]));
    const prompt=preview(data,shop,settings()).text;
    assert.doesNotMatch(prompt,/暂无|暫無| › [无無] › |历史原件名|编辑器独名/);
  }
  const side=row('35006','平行楼');connect(side,shop);
  data.canonicalPlaceContexts.rows[side.id]=side;
  shop.floorLabel='B2F';
  assert.match(preview(data,shop,settings()).directText,/【内店】（园区 › B2F）/);
  delete shop.floorLabel;shop.floor='休息层';
  assert.match(preview(data,shop,settings()).directText,/【内店】（园区 › B2F › 休息层）/);
  assert.deepEqual(new Set(names({favoritePlaceIds:[floor.id]})),new Set([floor.id,building.id]));
  data.packages=[{id:'floor-body',placeId:floor.id,body:'仅作验收'}];
  assert.deepEqual(new Set(names({})),new Set([floor.id,building.id]));
});

test('tenant promotion follows personal moves in projected directory rows, including entry into a previously empty building', async () => {
  const oldArea=row('36000','原街区',{livingAreaRole:'small'}),newArea=row('36001','新街区',{livingAreaRole:'small'}),
    oldBuilding=row('36002','老楼',{kind:'facility'}),newBuilding=row('36003','新楼',{kind:'facility'}),
    shop=row('36004','被搬动的店',{summary:'真实短介绍'});
  connect(oldArea,oldBuilding);connect(newArea,newBuilding);connect(oldBuilding,shop);
  const directory=graph(oldArea,newArea,oldBuilding,newBuilding,shop).canonicalPlaceContexts.rows;
  const data={},fetched=[];
  const prepare=await createCanonicalContextPreparer({data,index:{canonicalPlaces:{},runtimeSource:{kind:'overture'}},catalog:{
    resolveRequestPlace:async id=>{fetched.push(id);return directory[id];},
    requestPeerRows:async ids=>ids.map(id=>{
      const {related,...e}=directory[id],members=related.filter(r=>r.kind==='contains').map(r=>r.id);
      return {...e,canonicalIndexOnly:true,hasSummary:!!e.summary,childCount:members.length,listedMemberIds:members};
    })
  }});
  const moved={...shop,related:[{id:newBuilding.id,kind:'within'}]};
  const engine={data:{...data,canonicalPlaceContexts:{...data.canonicalPlaceContexts,rows:{[shop.id]:moved}},
    placeEdits:{overrides:{[shop.id]:{parentId:newBuilding.id}}}}};
  const set=settings({placeExpansion:{onlyIntroducedOrFavorite:true,peers:false}});
  const run=async id=>(await prepare.prepareRequest([],set,{engine,calendarTrial:true,focusPlaceId:id})).livingExpansion.entries[0].members.map(x=>x.id);
  assert.deepEqual(await run(oldArea.id),[]);
  assert.deepEqual(await run(newArea.id),[shop.id]);
  assert.deepEqual(fetched,[oldArea.id,newArea.id]);
});
