import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {gunzipSync} from 'node:zlib';
import curated from '../data/capital-map-curated.js';
import {capitalCandidateProfile, capitalModeAllows} from '../src/map-levels.js';
import {capitalQuotaPitch, fillCapitalMapQuota} from '../src/capital-map-quota.js';
import {createRegionService} from '../src/catalog.js';

const scales = [.45,.6,.84999,.85,1.6,2.9,4,5.19999,5.2,5.20001,9.5,18,35];
const site = (id,rank,layer=2,x=0,y=0) => ({id,name:id,rank,layer,x,y});

test('铁路在四个相邻子格各有枢纽，最远一档仍给地标保留一个位置',()=>{
  const pitch=capitalQuotaPitch(.45);
  const hubs=[[0,0],[1,0],[0,1],[1,1]].map(([x,y],i)=>site('rail'+i,0,2,(x+.1)*pitch,(y+.1)*pitch));
  const locations=hubs.map((hub,i)=>site('written'+i,600,2,hub.x,hub.y));
  const placed=fillCapitalMapQuota(locations,.45,2,()=>true,hubs);
  assert.deepEqual([...placed],[['written0',2]]);
});

test('同子格和同父格的溢出有稿与收藏地点在所有倍率先于普通选材点获得名额',()=>{
  for (const scale of scales) for (const rank of [600,500]) for (const sharedParent of [false,true]) {
    const pitch=capitalQuotaPitch(scale), quota=scale<.85?1:2;
    const stage=[], overflow=[], shops=[];
    for(let i=0;i<quota*(sharedParent?2:1);i++) {
      const x=sharedParent && i>=quota ? pitch : 0;
      stage.push(site('A-stage'+i,600,2,x,0));
      overflow.push(site('B-overflow'+i,rank,2,x,sharedParent?pitch:0));
      shops.push(site('C-shop'+i,300,3,x,sharedParent?pitch:0));
    }
    const placed=fillCapitalMapQuota([...shops,...overflow,...stage],scale,3,()=>true);
    for(const row of stage) assert.equal(placed.get(row.id),2,row.id+' @ '+scale);
    for(const row of overflow) assert.equal(placed.get(row.id),3,row.id+' @ '+scale);
    assert.ok(shops.every(row=>!placed.has(row.id)));
  }
});

test('临时文字避让在 5.2 倍前后均能跨层重试，三次碰撞不能跳过后面的有稿或收藏',()=>{
  for (const scale of scales) {
    const rows=['a','b','c'].map(id=>site(id,600));
    rows.push(site('d-written',600),site('e-star',500),site('f-shop',100,3));
    const calls=[];
    const placed=fillCapitalMapQuota(rows,scale,3,(row,layer)=>{
      calls.push([row.id,layer]);
      if (row.id==='d-written') return layer===2?'reserved':true;
      return row.id==='e-star';
    });
    assert.deepEqual(calls.filter(([id])=>id==='d-written'),[['d-written',2],['d-written',3]]);
    assert.equal(placed.get('e-star'),2);
    assert.equal(placed.get('d-written'),3);
  }
});

test('上帧锚点仅在同分、同实际层保位，并重新通过当前帧的排布',()=>{
  const old={...site('z-old',500),retainedLayer:2};
  const first=site('a-new',500), written=site('written',600);
  const picks=(rows,place=()=>true)=>[...fillCapitalMapQuota(rows,.45,2,place).keys()];
  assert.deepEqual(picks([first,old]),['z-old']);
  assert.deepEqual(picks([first,old],row=>row!==old),['a-new']);
  assert.deepEqual(picks([first,old,written]),['written']);
  assert.deepEqual(picks([first,{...old,retainedLayer:3}]),['a-new']);
});

test('三次撞字后，有空额的原三档公共舞台仍须真实试排，同分新舞台继续限次',()=>{
  const prior={...site('04GAP',300),retainedLayer:3};
  const other=site('never-drawn',300);
  const blockers=['one','two','three'].map(id=>site(id,600,3));
  const stage=['a','b'].map(id=>({...site(id,600),retainedLayer:2}));
  const calls=[];
  const placed=fillCapitalMapQuota([other,prior,...blockers],5.2,3,(row,layer)=>{
    calls.push([row.id,layer]);return row.id===other.id;
  },stage);
  assert.deepEqual(calls,[['one',3],['three',3],['two',3],['04GAP',3]]);
  assert.ok(!placed.has(prior.id) && !placed.has(other.id));
  assert.equal(fillCapitalMapQuota([other,prior,...blockers],5.2,3,row=>row===prior,stage).get(prior.id),3);
});

test('八个已核实业态在广域精选和近中景分片选材都不出现，住宅有稿或收藏仍按原档显示',async()=>{
  const places=[
    ['00OP1','Fan Art工业','poi','in.living-work.plant-logistics.industrial-plant'],
    ['05AKI','女装沙龙 Leaf Style','poi','in.adult.video-dating.josou-salon'],
    ['05DNW','アールズ&麗','poi','in.adult.video-dating.josou-salon'],
    ['04HLC','Tornare日本桥滨町','facility','ex.residential-district.danchi-newtown-tower.bay-tower-district'],
    ['04LPL','胜哄View Tower','facility','ex.residential-district.danchi-newtown-tower.bay-tower-district'],
    ['04LI9','DEUX TOURS WEST','facility','in.living-work.housing-interior.tower-mansion'],
    ['02F3Z','Zto Auto & ニッコリ広場','poi','in.specialty.outdoor-living-pet.auto-moto-dealer'],
    ['088IH','饭岛石材','poi','in.specialty.outdoor-living-pet.butsudan-incense']
  ];
  const publishedIds=new Set(curated.map(([id])=>id));
  const localRows=[];
  for(const [id,name,kind,classificationId] of places) {
    const row={id,name,kind,classificationId,hasSummary:true};
    localRows.push({...row,coordinates:{x:1,y:2}});
    assert.ok(!publishedIds.has(id),id);
    for(const scale of scales.filter(value=>value<18)) assert.equal(capitalModeAllows(row,'detail',scale,false,false),false,id);
    if(!classificationId.startsWith('in.specialty.')) {
      assert.equal(capitalModeAllows(row,'ultra',34.99,false,false),false,id);
      assert.equal(capitalModeAllows(row,'ultra',35,false,false),true,id);
    }
  }
  localRows.push({id:'featured-cafe',name:'特色咖啡',kind:'poi',classificationId:'in.dining.cafe-sweets.boutique-cafe',hasSummary:true,coordinates:{x:1,y:2}});
  const index={runtimeSource:{kind:'overture'},views:[{code:'metro',regionCodes:['13'],mapPath:'map.json'}],
    canonicalPlaces:{parts:[],spatialIndex:{parts:[{path:'spatial.json',regionCodes:['13'],bounds:[0,0,8,8]}],stationParts:[]}}};
  const resources={'map.json':{mapAnchors:[],transport:{capitalRailVersion:1,railStations:[],railways:[]}},'spatial.json':{rows:localRows}};
  const service=createRegionService({index,baseUrl:'https://test.invalid/',fetcher:async url=>Response.json(resources[new URL(url).pathname.split('/').at(-1)])});
  for(const scale of [2.89,2.9,5.2,9.5,17.99]) {
    const view=await service.viewport('metro',[0,0,8,8],{mode:'detail',scale});
    for(const [id] of places) assert.ok(!view.entities.some(row=>row.id===id),id+' @ '+scale);
    assert.equal(view.entities.some(row=>row.id==='featured-cafe'),scale>=2.9);
  }
  const housing={name:'丰岛五丁目团地',kind:'facility',classificationId:'ex.residential-district.danchi-newtown-tower.kodan-ur-danchi',hasSummary:true};
  for(const [written,favorite,rank] of [[true,true,600],[false,true,500]]) {
    assert.deepEqual(capitalCandidateProfile(housing,{scale:.45,written,favorite}),{layer:2,rank,childCount:0});
  }
});

test('四个小型商户以普通精选出场，公共体育馆保留舞台资格，整表仍覆盖 251 个市区町村',()=>{
  const table=JSON.parse(gunzipSync(readFileSync(new URL('../data/capital-map-medium/place-directory.json.gz',import.meta.url))));
  const districts=new Set();
  for (const [id] of curated) {
    const admin=table.places[id]?.[5];
    assert.ok(admin,id); districts.add(admin);
  }
  assert.equal(districts.size,251);
  for(const id of ['08WYJ','06YQI','06J34','0B52C']) {
    const [,name,,,type,classificationId,kind]=curated.find(([key])=>key===id);
    for(const scale of [.45,2.9,9.5]) {
      const row={id,name,type,classificationId,kind,hasSummary:true};
      assert.deepEqual(capitalCandidateProfile(row,{scale}),{layer:3,rank:100,childCount:0},id);
    }
  }
  const gym={name:'市民综合体育馆',kind:'facility',classificationId:'in.culture-leisure.sports-onsen.civic-gym-budokan'};
  assert.deepEqual(capitalCandidateProfile(gym,{scale:.45}),{layer:2,rank:300,childCount:0});
});
