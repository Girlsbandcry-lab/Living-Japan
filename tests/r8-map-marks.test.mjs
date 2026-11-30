import test from 'node:test';
import assert from 'node:assert/strict';
import { createCatalog } from '../src/catalog.js';
import { placeMarkGeometry, placeMarkIcon, placeMarkColors } from '../src/favorite-star.js';
import {readFile} from 'node:fs/promises';
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {fileURLToPath} from 'node:url';
const read=path=>readFile(new URL('../'+path,import.meta.url),'utf8');

test('画布实绘验证日夜骑边、筛选下父楼保持清晰、展开后书签回到成员',async()=>{
  // The canvas recording fixture owns a simulated frame clock in its own process.
  await promisify(execFile)(process.execPath,[fileURLToPath(new URL('./map-favorite-star.test.mjs',import.meta.url))]);
});

test('地图/自定义板共用左上单标、左书签右星与两套日夜细描边',async()=>{
 for(const [f,b] of [[true,false],[false,true],[true,true]]){
  const mark=placeMarkGeometry(f,b,33,45,13);
  assert.ok(Math.abs(33-mark.x-13*.72)<.001);assert.ok(Math.abs(45-mark.y-13*.72)<.001);
  if(f&&b){assert.ok(mark.bookX<mark.x-mark.radius*1.5);assert.ok(mark.left<mark.bookX);assert.ok(placeMarkIcon(f,b).indexOf('lj-mark-book')<placeMarkIcon(f,b).indexOf('lj-mark-star'));}
  else assert.equal(mark.bookX,mark.x);
 }
 const css=await read('ui/place-reading.css');
 for(const pal of Object.values(placeMarkColors))for(const value of Object.values(pal))assert.ok(css.includes(value));
 assert.ok(css.includes('.lj-board-marker>.lj-place-medal{position:absolute;right:calc(86%'));
 const src=await read('src/national-map.js');
 assert.ok(src.includes('drawCircleIcon(iconContext,entity,13,13,11.5'));
 assert.ok(src.includes("iconHost.insertAdjacentHTML('beforeend',placeMarkIcon(fav,content))"));
 assert.ok(!src.includes("nameLine.insertAdjacentHTML('afterbegin',placeMarkIcon"));
});

test('真实目录从标记成员按代向上到子楼和父楼；更换标记后不沿用上次状态',async t=>{
 const parent='051X1',nested='051X2',shop='051XQ',station='ring',section='section';
 const row=(id,kind,within,ring)=>({id,name:id,kind,coordinates:{x:10,y:10},regionCode:'13',...(ring?{officialRail:{mapStationId:ring}}:{}),
  related:within?[{kind:'within',membershipKind:'facility_member',id:within}]:[]});
 const rows=new Map([row(station,'station'),row(section,'station',null,station),row('railshop','poi',section),row(parent,'facility'),row(nested,'facility',parent),row(shop,'poi',nested)].map(x=>[x.id,x]));
 for(const child of rows.values())for(const edge of child.related.filter(x=>x.kind==='within'))rows.get(edge.id).related.push({kind:'contains',membershipKind:'facility_member',id:child.id});
 const calls=[];
 class WorkerFixture {
  postMessage({id,method,args}){calls.push(method);let result;
   if(method==='init')result=true;
   else if(method==='canonicalResolve')result=rows.get(args[0])||null;
   else if(method==='canonicalFacilityMemberIds')result=[...rows.values()].filter(r=>r.related.some(e=>e.id===args[0])).map(r=>r.id);
   else if(method==='canonicalPeerRows'||method==='canonicalResolveLights')result=args[0].map(k=>rows.get(k));
   else if(method==='viewport')result={entities:[],anchors:[],contextAreas:[],editedPriorities:{ring:{...rows.get(station),mapRole:'station'}}};
   else throw Error('Unexpected '+method);
   queueMicrotask(()=>this.onmessage({data:{id,result:structuredClone(result)}}));
  }terminate(){}
 }
 const original=Object.getOwnPropertyDescriptor(globalThis,'Worker');
 Object.defineProperty(globalThis,'Worker',{value:WorkerFixture,configurable:true});
 t.after(()=>original?Object.defineProperty(globalThis,'Worker',original):delete globalThis.Worker);
 const catalog=createCatalog({baseUrl:'https://example.test/',packSnapshot:{},fetcher:async()=>Response.json({runtimeSource:{kind:'overture'},regions:[],canonicalPlaces:{parts:[]}})});
 const get=async (favoriteIds,bodyIds)=>catalog.viewport('metro',[0,0,200,200],{priorityIds:[...new Set([...favoriteIds,...bodyIds])],favoriteIds,bodyIds,mode:'detail'});
 let view=await get([shop],[shop,'railshop']);assert.ok(view.favoriteContainerIds.includes(parent)&&view.favoriteContainerIds.includes(nested));
 for(const id of [parent,nested,station])assert.ok(view.contentContainerIds.includes(id),id);
 assert.ok(!view.favoriteContainerIds.includes(station));
 const owner={...rows.get(parent),adminNodeId:'district',capitalFavoriteContainer:true,capitalContentContainer:true};
 const group=await catalog.requestFacilityGroup(parent,{favoriteIds:[shop],bodyIds:[shop,'railshop'],owner});
 assert.ok(group.members.some(x=>x.id===nested && x.capitalFavoriteContainer && x.capitalContentContainer));
 view=await get([],['railshop']);assert.ok(!view.contentContainerIds.includes(parent));assert.equal(view.favoriteContainerIds.length,0);assert.ok(calls.includes('canonicalResolve'));
});
