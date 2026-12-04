import assert from 'node:assert/strict';
import test from 'node:test';
import { readFile } from 'node:fs/promises';
import { qualifiedInjectionName } from '../src/injection-names.js';
import { createBaselineEngine } from '../src/baseline.js';

const runtime=JSON.parse(await readFile(new URL('../data/empty-runtime.json',import.meta.url),'utf8'));
const adminNodes=[
  {id:'00010',kind:'prefecture',name:'东京都'},
  {id:'00011',kind:'special_ward',name:'新宿区',parentId:'00010'},
  {id:'00012',kind:'special_ward',name:'涩谷区',parentId:'00010'},
  {id:'00013',kind:'special_ward',name:'港区',parentId:'00010'},
];
const place=(id,name,admin,fields={})=>({id,name,nameSurfaceVersion:1,kind:'poi',adminNodeId:admin,regionCode:'13',fullNames:[name],...fields});
const town=place('10001','歌舞伎町','00011',{kind:'life_area',livingAreaRole:'large',xy:[0,0]});
const street=place('10002','剧场街','00011',{kind:'street',activationParentIds:[town.id],xy:[1,1]});
const shop=(id,name,xy)=>place(id,name,'00011',{chainBrand:'罗森',activationParentIds:[street.id,town.id],xy});
const near=shop('10003','罗森 近店',[1,1]), far=shop('10004','罗森 远店',[20,20]);
const lion=place('10005','名曲喫茶 Lion','00012'), roppongi=place('10006','六本木','00013',{kind:'street'});
const namesake=place('10007','新宿','00012');
const otherChain=place('10008','罗森','00012',{chainBrand:'罗森'});
const secondNamesake=place('10009','新宿','00013');
const rows=[town,street,near,far,lion,roppongi,namesake,otherChain,secondNamesake];
runtime.adminNodes=adminNodes;
runtime.canonicalPlaceContexts={rows:{},aliases:{},adminNodes:Object.fromEntries(adminNodes.map(n=>[n.id,n]))};
const engine=createBaselineEngine(runtime);
const match=(texts,options={})=>engine.resolveCanonicalPlaceMatchDetailed(texts.map((text,i)=>({text,source:i?'history':'current_user',historyIndex:i})),rows,{},options).directPlaceIds;

test('space fragments compose independently of the order of district, street and chain name',()=>{
  for(const text of ['新宿区歌舞伎町的剧场街，进了家罗森','进了家罗森，外头歌舞伎町正下大雨，新宿今夜风很冷',
    '剧场街的罗森，歌舞伎町，新宿区','罗森（新宿区歌舞伎町剧场街）','新宿区。罗森。剧场街。歌舞伎町。']){
    assert.deepEqual(match([text]),[near.id],text);
    assert.deepEqual(match([text],{favoritePlaceIds:[far.id]}),[far.id],text);
    assert.deepEqual(match([text],{favoritePlaceIds:[near.id],authoredBodyPlaceIds:[far.id]}),[far.id],text);
  }
});
test('an unbroken older location can qualify the new name, and moving to another ward ends its scope',()=>{
  assert.deepEqual(match(['去了名曲喫茶 Lion（东京都涩谷区）']),[lion.id]);
  assert.deepEqual(match(['东京都涩谷区，名曲喫茶 Lion']),[lion.id]);
  assert.deepEqual(match(['进了家罗森','东京都新宿区歌舞伎町剧场街']),[near.id]);
  assert.deepEqual(match(['还是在罗森','下雨了','东京都新宿区歌舞伎町剧场街']),[near.id]);
  assert.deepEqual(match(['离开涩谷后乘电车到了港区六本木','东京都涩谷区的名曲喫茶 Lion']),[roppongi.id]);
  assert.deepEqual(match(['东京都涩谷区名曲喫茶 Lion，离开涩谷后乘电车到了港区六本木']),[roppongi.id]);
  assert.deepEqual(match(['东京都涩谷区名曲喫茶 Lion，离开涩谷后乘电车到港区六本木']),[roppongi.id]);
  assert.deepEqual(match(['东京都涩谷区名曲喫茶 Lion，离开涩谷后乘电车到六本木']),[]);
  assert.deepEqual(match(['东京都涩谷区名曲喫茶 Lion，乘电车到六本木']),[]);
  assert.deepEqual(match(['东京都涩谷区名曲喫茶 Lion，我们在店里等到六本木闭店时间']),[lion.id]);
  assert.deepEqual(match(['东京都港区','东京都新宿区的罗森']),[]);
});
test('date, weekday and written clock parts appear in either order',()=>{
  for(const text of ['晚上八点半，2026年5月4日这天','2026年5月4日晚上八点半','20:30，周一，2026年5月4日','周一，2026年5月4日20:30']){
    const state=engine.resolveTimeState([{text}]);
    assert.equal(state.date.day,4);
    assert.equal(state.date.month,5);
    assert.equal(state.clockEndpoint.minutes,1230);
    assert.equal(state.effectiveWeekday,1);
  }
});

test('追加和出发写出的直属父名消解同名母子，单写子点仍可往返',()=>{
  const big=place('21001','北部街区','00011',{kind:'life_area',livingAreaRole:'large'});
  const area=place('21002','花园一丁目','00011',{kind:'life_area',livingAreaRole:'small',activationParentIds:[big.id]});
  const local=place('21003','花园一丁目','00011',{kind:'neighborhood',activationParentIds:[area.id,big.id]});
  const resolve=text=>engine.resolveCanonicalPlaceMatchDetailed([{text,source:'current_user',historyIndex:0}],[big,area,local]).directPlaceIds;
  assert.deepEqual(resolve('东京都 新宿区 北部街区 花园一丁目'),[area.id]);
  assert.deepEqual(resolve('东京都 新宿区 花园一丁目'),[local.id]);
  const route='<!--traffic info： 从 西口书店处出发 步行，至 东京都 新宿区 北部街区 花园一丁目（目的地），所需时间约7分钟 -->';
  const [entry]=engine.collectChannelEntries([{is_user:true,mes:route}],'EX',4,'preview',engine.normalizeSettings({}));
  assert.deepEqual(resolve(entry.text),[area.id]);
});

test('地址略过纯技术空壳和子名已含的母楼，不误吞银座八丁目或楼层',()=>{
  const meta={adminNodes:[{id:'00001',name:'中央区',kind:'ward'}]};
  const area={id:'00002',name:'参道一带',kind:'life_area',livingAreaRole:'small'};
  const building={id:'00003',name:'成田山新胜寺',kind:'facility'};
  const shell={id:'00004',name:'载入组',kind:'wrapper'};
  const row={id:'00005',name:'成田山新胜寺 总门',kind:'poi',nameSurfaceVersion:1,adminNodeId:'00001',injectionParents:[shell,building,area]};
  assert.equal(qualifiedInjectionName(row,meta),'中央区 参道一带 成田山新胜寺 总门');
  row.name='银座八丁目';building.name='银座';
  assert.equal(qualifiedInjectionName(row,meta),'中央区 参道一带 银座 银座八丁目');
  shell.kind='facility';shell.name='六楼';assert.equal(qualifiedInjectionName(row,meta),'中央区 参道一带 银座 六楼 银座八丁目');
});
