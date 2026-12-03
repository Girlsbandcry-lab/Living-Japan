import assert from 'node:assert/strict';
import test from 'node:test';
import {capitalCandidateProfile} from '../src/map-levels.js';
import {createCatalog,createRegionService} from '../src/catalog.js';

test('地图候选池保留全部真实锚点、正文和两类收藏，纯单店在选材层参与配额', async t => {
  const initial = Object.getOwnPropertyDescriptor(globalThis,'Worker');
  const park = (id,x) => ({id,name:id,type:'滨水公园',kind:'facility',materialTypeId:'ex.open-space.waterfront-park',mapPriority:'facility',coordinates:{x,y:80}});
  const candidates = [park('sparse',80),park('beside-written-shop',240),park('dense',400)];
  const shop = (id,x) => ({id,name:id,type:'咖啡店',kind:'poi',materialTypeId:'in.dining.cafe-sweets.boutique-cafe',
    coordinates:{x,y:80},related:[],canonicalPlace:true});
  const shops = [shop('my-cafe',600),shop('written-shop',760),shop('builtin-shop',920),shop('already-a-park',82),shop('city-shop',400)];
  const entryOnly = shop('entry-only',690);
  shops.push(entryOnly);
  const favorites = ['my-cafe','builtin-shop','already-a-park','city-shop'];
  class View {
    postMessage({id,method,args}) {
      const result = method === 'init' ? true : method === 'canonicalResolve' ? shops.find(row=>row.id===args[0]) : {
        entities:candidates,anchors:candidates,contextAreas:[],sourceLayers:Object.fromEntries(candidates.map(row=>[row.id,2])),
      };
      assert.ok(['init','viewport','canonicalResolve'].includes(method),method);
      queueMicrotask(()=>this.onmessage({data:{id,result:structuredClone(result)}}));
    }
    terminate() {}
  }
  Object.defineProperty(globalThis,'Worker',{configurable:true,value:View});
  t.after(()=>initial ? Object.defineProperty(globalThis,'Worker',initial) : delete globalThis.Worker);
  const catalog = createCatalog({baseUrl:'https://example.test/',packSnapshot:{},baseData:{defaultSettings:{builtinFavoritePlaceIds:['builtin-shop']}},
    fetcher:async()=>Response.json({runtimeSource:{kind:'overture'},regions:[],canonicalPlaces:{parts:[]}})});
  t.after(()=>catalog.destroy());
  for (const mode of ['map','detail','ultra']) {
    const view=await catalog.viewport('metro',[0,0,1000,200],{mode,scale:2.5,
      priorityIds:[...favorites,'written-shop','entry-only'],favoriteIds:favorites,bodyIds:['written-shop','entry-only'],proseIds:['written-shop']});
    const byId=new Map(view.entities.map(row=>[row.id,row]));
    assert.deepEqual([...byId.keys()].sort(),[...candidates,...shops].map(row=>row.id).sort());
    const profile = id=>capitalCandidateProfile(byId.get(id),{scale:2.5});
    assert.ok(candidates.every(row=>profile(row.id).layer===2));
    assert.ok(shops.filter(row=>row!==entryOnly).every(row=>profile(row.id).layer===3));
    assert.equal(profile(entryOnly.id),null);
    assert.equal(byId.get(entryOnly.id).capitalWritten,undefined);
    assert.ok(byId.get('my-cafe').capitalPersonalFavorite);
    assert.ok(byId.get('builtin-shop').capitalFavorite);
    assert.ok(!byId.get('builtin-shop').capitalPersonalFavorite);
    assert.ok(profile('written-shop').rank>profile('my-cafe').rank);
    assert.deepEqual(profile('my-cafe'),profile('builtin-shop'));
  }
});

test('远景显示设施自己的具名成员数与零成员，不为显示数量读取子目录',async () => {
  const rows=[{id:'building',kind:'facility',mapPriority:'facility',childCount:17,x:4,y:5},
    {id:'empty',kind:'poi',mapPriority:'facility',childCount:0,x:6,y:8},
    {id:'area',kind:'life_area',mapPriority:'smallArea',childCount:99,x:3,y:3}];
  const map={mapAnchors:rows.map(row=>({...row,name:row.id})),transport:{capitalRailVersion:1,railStations:[],railways:[]}};
  const reads=[];
  const catalog=createRegionService({baseUrl:'https://map.test/',index:{regions:[{code:'13',mapPath:'map.json'}]},
    fetcher:async url=>{reads.push(new URL(url).pathname);return Response.json(map);}});
  const viewport=await catalog.viewport('13',[0,0,10,10],{mode:'map',scale:2.5});
  assert.deepEqual(viewport.mapMemberCounts,{building:17,empty:0});
  assert.deepEqual(reads,['/data/national/map.json']);
});
