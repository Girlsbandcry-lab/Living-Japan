import test from 'node:test';
import assert from 'node:assert/strict';
import {buildCapitalPlaceDirectory,applyCapitalPlaceDirectory,capitalTenantOwners,changedFacilityParents} from '../src/capital-map-directory.js';
import {capitalCandidateProfile,capitalOrdinaryVisible,cutMapName} from '../src/map-levels.js';
import {fillCapitalMapQuota} from '../src/capital-map-quota.js';

test('狭窄画布短名保留分馆和街区方位，普通店名仍从头截取',()=>{
  const width = text => Array.from(text).reduce((n,c)=>n+(c.charCodeAt(0)>0x2e7f?1:.56),0);
  for(const suffix of ['东街区','西街区','南館','北棟','ANNEX','West Wing','Tower','２号館']){
    const name='海港生活购物长廊 '+suffix;
    const short=cutMapName(name,8);
    assert.ok(short.endsWith('…'+suffix),short);
    assert.ok(width(short)<=8,short);
    assert.equal(cutMapName(name,50),name);
    assert.ok(width(cutMapName(name,2))<=2);
  }
  assert.ok(cutMapName('购物长廊日本桥ANNEX',7).endsWith('…ANNEX'));
  assert.equal(cutMapName('浅草日常食堂 Coffee',4),'浅草日常…');
  assert.equal(cutMapName('浅草日常食堂 MONEYTOWER',4),'浅草日常…');
});

test('按同ID正式表面名和直接下级校准锚点，跨区母楼按真实父边查找', async()=>{
  const node=(id,name,kind,type,childCount,parents=[])=>({id,name,childCount,parents:parents.map(id=>({id})),
    adminNodeId:'district',peer:{kind,materialTypeId:type,typePathIds:['layer:IN',type]}});
  const shop='in.dining.teishoku-fast.diner',mall='in.complex-amenities.mall-building.shopping-mall';
  const nodes={east:{nodes:[node('hall','港口购物中心3','facility',mall,2),node('hotel','港口酒店','facility','in.living-work.hotel-lodging.business-hotel',1),
    node('town','港口街区','life_area','ex.commercial-street.arcade-shotengai.local-shotengai',2)]},
    west:{nodes:[node('shop','店','poi',shop,0,['hall','hotel']),node('outside','街边店','poi',shop,0,['town'])]}};
  const dir=await buildCapitalPlaceDirectory([{path:'east'},{path:'west'}],p=>nodes[p],
    ['old','missing','hotel','town'],async id=>id==='old'?{id:'hall'}:null);
  const anchor=applyCapitalPlaceDirectory({id:'old',name:'旧名',shortName:'过时',childCount:99,x:2,y:5},dir);
  assert.deepEqual([anchor.id,anchor.name,anchor.childCount,anchor.shortName,anchor.x,anchor.y],['hall','港口购物中心3',2,undefined,2,5]);
  assert.equal(applyCapitalPlaceDirectory({id:'missing',name:'未知'},dir),null);
  assert.equal(capitalTenantOwners(dir).get('shop'),'venue');
  assert.equal(capitalTenantOwners(dir).has('outside'),false);
  assert.deepEqual(anchor.typePathIds,['layer:IN',mall]);
});
test('个人改名、隐藏或重复陈述原归属无需重数；真实迁移、撤下与新建只重数受影响的母体',()=>{
  const directory={children:{east:['both','moved','removed'],west:['both'],other:['kept']}};
  assert.deepEqual(changedFacilityParents(directory,[]),[]);
  assert.deepEqual(changedFacilityParents(directory,[['both',['west','east','east']],['kept',['other']]]),[]);
  assert.deepEqual(changedFacilityParents(directory,[['both',['west']]]),['east']);
  assert.deepEqual(new Set(changedFacilityParents(directory,[['moved',['west']],['removed',[]],['new',['third']]])),new Set(['east','west','third']));
});
test('有限字宽下保留不同馆号，排摸日常店从35倍开始而精选店继续参加选材',()=>{
  const name='Urban Dock LaLaport丰洲';
  for(const n of ['2','3','12号馆'])assert.ok(cutMapName(name+n,10).endsWith('…'+n));
  assert.equal(cutMapName('丰洲3',10),'丰洲3');
  const store={name:'小餐厅',kind:'poi',materialTypeId:'in.dining.teishoku-fast.diner'};
  for(const s of [9.5,18,34.99])assert.equal(capitalCandidateProfile(store,{scale:s}),null);
  assert.equal(capitalCandidateProfile(store,{scale:35}).layer,4);
  assert.equal(capitalCandidateProfile({...store,hasSummary:true},{scale:2.9}).layer,3);
  assert.equal(capitalOrdinaryVisible({...store,hasSummary:true},9.5),true);
});
test('正式公民馆仅在选材空格递补，地区役所、正文、收藏及公园社寺各按自身资格排位',()=>{
  const at=(type,extra={})=>capitalCandidateProfile({name:'同一个测试名称',kind:'facility',materialTypeId:type,...extra},{scale:1.6});
  const hall='in.public-welfare.civic-welfare.kominkan',municipal='in.public-welfare.gov-police-fire.city-ward-hall';
  const civic={id:'civic',name:'公民馆',x:10,y:10,...at(hall)};
  const town={id:'town',name:'市役所',x:11,y:10,...at(municipal)};
  const shrine={id:'shrine',name:'地区神社',x:12,y:10,...at('in.religion.shrine.grand-shrine')};
  const visible=(points,layer,occupied=[])=>[...fillCapitalMapQuota(points,1.6,layer,()=>true,occupied)];
  assert.equal(at(hall).layer,4);
  assert.ok(civic.rank<town.rank);
  assert.deepEqual(visible([civic],2),[]);
  assert.deepEqual(visible([civic],3),[['civic',3]]);
  assert.deepEqual(visible([civic],3,[{id:'hub',x:10,y:11}]),[]);
  assert.deepEqual(visible([civic,shrine],3),[['shrine',2]]);
  assert.deepEqual(visible([civic,town],3),[]);
  assert.deepEqual(visible([civic,town],4),[['town',4],['civic',4]]);
  assert.equal(at(hall,{capitalWritten:true}).rank,600);
  assert.equal(at(hall,{capitalFavorite:true}).rank,500);
  assert.equal(at(hall,{hasSummary:true}).layer,3);
  assert.equal(at('in.complex-amenities.mall-building.zakkyo-biru',{childCount:1}),null);
  assert.equal(at('in.culture-leisure.zoo-theme-tower.theme-park').layer,2);
});
