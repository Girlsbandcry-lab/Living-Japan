import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { isDeepStrictEqual } from 'node:util';
import { gzipSync,gunzipSync } from 'node:zlib';
import { decodePlaceRows } from '../../src/regional-place-codec.js';
import { buildStationNameRules,createStationPresenter } from '../../src/station-presentation.js';
import { presentCatalogEntity } from '../../src/place-metadata.js';
import { surfaceNameOf,registeredActivationNames,surfaceContextActivationNames } from '../../src/place-surface-names.js';
import { NATIONAL,pack,sha,readJson,save,RegionOutput } from './region-v2-io.mjs';
import { searchTuple,searchBytes,writeTable } from './region-v2-places.mjs';

function local(root,name) {
  const target=path.resolve(root,name);
  assert.ok(target.startsWith(path.resolve(root)+path.sep),'Resource outside release '+name);
  return target;
}
export class PublishedRegions {
  constructor(root,catalog=readJson(path.join(root,'catalog.json'))) {
    this.root=root;this.catalog=catalog;
    this.listings=new Map(catalog.packages.map(p=>[p.id,p]));
    this.manifests=new Map();this.blocks=new Map();
    for(const listing of catalog.packages) {
      const raw=fs.readFileSync(local(root,listing.manifestUrl));
      assert.equal(sha(raw),listing.manifestSha256);
      const manifest=JSON.parse(raw);
      assert.equal(manifest.schemaVersion,2);
      assert.equal(manifest.id,listing.id);
      this.manifests.set(manifest.id,manifest);
      for(const block of manifest.chunks) this.blocks.set(block.id,block);
    }
    this.core=this.manifests.get('metro').nationalManifestFragment.canonicalPlaces;
    this.reserve=this.manifests.get('metro-reserve').nationalManifestFragment.canonicalPlaces;
    this.tableByDistrict=new Map();
    for(const table of [...this.core.placeTables,...this.reserve.placeTables]) {
      this.tableByDistrict.set(table.districtCode+':'+Number(!!table.reserve),table);
    }
    this.locator=this.read('metro',this.core.placeLocatorPath);
    this.deltas=new Map();
    this.previousDelta=this.core.placeDeltaPath?this.read('metro',this.core.placeDeltaPath):{districts:{},removed:[]};
    for(const id of this.previousDelta.removed) this.deltas.set(id,null);
    for(const [district,rows] of Object.entries(this.previousDelta.districts)) for(const row of rows) this.deltas.set(row.id,{district,row});
    this.memo=new Map();
  }
  read(id,name) { return this.resource(id,NATIONAL+name); }
  resource(id,name) {
    const manifest=this.manifests.get(id),resource=manifest.files[name];
    assert.ok(resource,'Missing '+id+' '+name);
    const block=resource.chunkId, bytes=fs.readFileSync(local(this.root,'chunks/'+block+'.gz'));
    assert.equal(sha(bytes),block);
    const value=JSON.parse(gunzipSync(bytes));
    return resource.member===undefined?value:value[resource.member];
  }
  table(desc) {
    return decodePlaceRows(this.read(desc.reserve?'metro-reserve':'metro',desc.path));
  }
  location(key) {
    const id=this.locator.aliases[key]||key;
    if(this.deltas.has(id)) {
      const edit=this.deltas.get(id);
      return edit?{id,lane:0,district:edit.district}:null;
    }
    if(!/^[0-9A-T][0-9A-Z]{4}$/.test(id)) return null;
    const n=parseInt(id,36),ranges=this.locator.spans;
    let low=0,high=ranges.length-1;
    while(low<=high) {
      const mid=(low+high)>>1,span=ranges[mid];
      if(n<span[0]) high=mid-1;
      else if(n>span[1]) low=mid+1;
      else return {id,lane:span[3],district:this.locator.districts[span[2]]};
    }
    return null;
  }
  row(id) {
    const found=this.location(id);
    if(!found||found.lane===2) return null;
    const edit=this.deltas.get(found.id);
    if(edit) return edit.row;
    const desc=this.tableByDistrict.get(found.district+':'+found.lane);
    if(!this.memo.has(desc.path)) {
      if(this.memo.size>=8) this.memo.delete(this.memo.keys().next().value);
      this.memo.set(desc.path,new Map(this.table(desc).map(row=>[row.id,row])));
    }
    return this.memo.get(desc.path).get(found.id);
  }
}

export function extract(root,selection) {
  const view=new PublishedRegions(root),districts={};
  const seen=new Set();
  for(const key of selection.ids) {
    const record=view.row(key),place=view.location(key);
    assert.ok(record,'Unknown or excluded ID: '+key);
    if(seen.has(record.id)) continue;
    seen.add(record.id);
    const row=structuredClone(record);
    // A promotion explicitly retains the selected identity. Parent containers already reside in the mandatory core.
    (districts[place.district]||=[]).push(row);
  }
  return {districts,removed:[]};
}

const cmp=(a,b)=>a<b?-1:a>b?1:0;
const relationIds=row=>(row?.related||[]).filter(ref=>ref.kind==='within');
const groupById=rows=>{
  const byId=new Map();
  for(const row of rows) { if(!byId.has(row.id)) byId.set(row.id,[]); byId.get(row.id).push(row); }
  return byId;
};
function newModes(row,previous,old) {
  const sameWords=old && ['name','searchAliases','activationAliases','conditionalTriggers','fullNames','chainBrand','chainBrandAliases','surfaceNeedsContext']
    .every(key=>JSON.stringify(old[key])===JSON.stringify(row[key]));
  let rows;
  if(sameWords && ['regionCode','adminNodeId','kind','coordinates','activationParentIds'].every(key=>
    isDeepStrictEqual(old[key],row[key]))) return previous;
  if(sameWords) rows=previous.map(mode=>({...mode}));
  else {
    const fullNames=[...new Set([surfaceNameOf(row),...registeredActivationNames(row)].filter(Boolean))];
    const conditional=surfaceContextActivationNames(row);
    const lookupTerms=[...new Set([...fullNames,...conditional,row.chainBrand,...(row.chainBrandAliases||[])].filter(Boolean))];
    rows=[{id:row.id,name:row.name,nameSurfaceVersion:row.nameSurfaceVersion||1,fullNames,lookupTerms,
      ...(conditional.length&&{conditionalTriggers:conditional}),...(row.chainBrand&&{chainBrand:row.chainBrand}),
      ...(row.chainBrandAliases&&{chainBrandAliases:row.chainBrandAliases})}];
  }
  for(const record of rows) {
    record.kind=row.kind;record.regionCode=row.regionCode;record.adminNodeId=row.adminNodeId;
    if(row.activationParentIds) record.activationParentIds=row.activationParentIds;
    else delete record.activationParentIds;
    if(Number.isFinite(row.coordinates?.x)) record.xy=[row.coordinates.x,row.coordinates.y].map(n=>Math.round(n*1000)/1000);
    else delete record.xy;
  }
  return rows;
}
function copyImmutable(src,dest) {
  if(fs.existsSync(dest)) return;
  fs.mkdirSync(path.dirname(dest),{recursive:true});
  try { fs.linkSync(src,dest); }
  catch { fs.copyFileSync(src,dest,fs.constants.COPYFILE_EXCL); }
}
function withXY(row,projection) {
  const c=row.coordinates;
  if(c && !Number.isFinite(c.x) && Number.isFinite(c.longitude) && Number.isFinite(c.latitude)) {
    row.coordinates={...c,x:c.longitude*projection.xScale+projection.xOffset,y:c.latitude*projection.yScale+projection.yOffset};
  }
  return row;
}
function descriptors(view) { return [...view.core.placeTables,...view.reserve.placeTables]; }
function compactLocator(locator,state,removed) {
  const keys=new Map();
  for(const [lo,hi,di,lane] of locator.spans) for(let id=lo;id<=hi;id++) keys.set(id,[di,lane]);
  const districtIndex=new Map(locator.districts.map((code,i)=>[code,i])),cross=new Map();
  for(const [id,{district,lane,row}] of state) {
    keys.set(parseInt(id,36),[districtIndex.get(district),lane]);
    for(const ref of relationIds(row)) {
      const parent=state.get(ref.id);
      if(parent && parent.district!==district) {
        if(!cross.has(ref.id)) cross.set(ref.id,new Set());
        cross.get(ref.id).add(district);
      }
    }
  }
  for(const id of removed) {
    const found=keys.get(parseInt(id,36));
    if(found) found[1]=2;
  }
  const spans=[];
  for(const [id,[district,lane]] of [...keys].sort(([a],[b])=>a-b)) {
    const last=spans.at(-1);
    if(last && last[1]+1===id && last[2]===district && last[3]===lane) last[1]=id;
    else spans.push([id,id,district,lane]);
  }
  return {...locator,spans,crossDistricts:Object.fromEntries([...cross].map(([id,ds])=>[id,[...ds].sort()]))};
}

function applyEdits(view,patch,projection) {
  const state=new Map(),base=new Map();
  for(const desc of descriptors(view)) for(const row of view.table(desc)) {
    const item={row,district:desc.districtCode,lane:Number(Boolean(desc.reserve))};
    assert.ok(!state.has(row.id),'Duplicate base ID '+row.id);
    state.set(row.id,item);base.set(row.id,item);
  }
  const previous=new Map(view.deltas),edits=new Map(previous);
  const requested=new Set(),ids=new Set(view.locator.districts);
  const admin=new Set(view.manifests.get('metro').nationalManifestFragment.adminNodes.map(a=>a.id));
  for(const id of patch.removed||[]) {
    assert.ok(state.has(id)||previous.has(id),'Unknown removed ID '+id);
    assert.ok(!requested.has(id));requested.add(id);edits.set(id,null);
  }
  for(const [district,rows] of Object.entries(patch.districts||{})) {
    assert.ok(ids.has(district),'Unknown district '+district);
    const desc=view.tableByDistrict.get(district+':0');
    for(const row of rows) {
      assert.ok(/^[0-9A-T][0-9A-Z]{4}$/.test(row.id) && row.name,'Incomplete official row');
      assert.ok(!admin.has(row.id)&&!Object.hasOwn(view.locator.aliases,row.id),'Reserved administrative or retired alias ID '+row.id);
      assert.ok(!requested.has(row.id),'Conflicting operations '+row.id);requested.add(row.id);
      assert.ok(desc.adminNodeIds.includes(row.adminNodeId)&&desc.regionCodes.includes(row.regionCode),'Administrative home mismatch '+row.id);
      edits.set(row.id,{district,row:withXY(structuredClone(row),projection)});
    }
  }
  const parents=new Set(),touched=new Set();
  for(const [id,edit] of edits) {
    const old=base.get(id);
    if(old) { touched.add(old.district); for(const ref of relationIds(old.row)) parents.add(ref.id); }
    if(!edit) { state.delete(id);continue; }
    if(edit.row.parents) {
      const listed=(edit.row.related||[]).filter(r=>r.kind!=='within');
      const original=new Map(relationIds(edit.row).map(r=>[r.id,r]));
      for(const ref of edit.row.parents) {
        const data=typeof ref==='string'?{id:ref}:ref;
        listed.push({...original.get(data.id),...data,kind:'within'});
      }
      edit.row.related=listed;
      delete edit.row.parents;
    }
    parents.add(id);for(const ref of relationIds(edit.row)) parents.add(ref.id);
    touched.add(edit.district);
    state.set(id,{...edit,lane:0});
  }
  const children=new Map(), parentNodes=new Map();
  for(const [id,{row,lane}] of state) {
    for(const ref of relationIds(row)) {
      const owner=state.get(ref.id);
      assert.ok(owner?.lane===0||admin.has(ref.id),'Missing official owner '+id+' -> '+ref.id);
      if(!lane && parents.has(ref.id)) {
        if(!children.has(ref.id)) children.set(ref.id,[]);
        children.get(ref.id).push({id,kind:'contains',...(ref.membershipKind&&{membershipKind:ref.membershipKind})});
      }
      if(owner && lane===0) {
        if(!parentNodes.has(id)) parentNodes.set(id,[]);
        parentNodes.get(id).push(ref.id);
      }
    }
  }
  const done=new Set(),visiting=new Set();
  function visit(id) {
    if(done.has(id)) return;
    assert.ok(!visiting.has(id),'Parent cycle at '+id);
    visiting.add(id);for(const parent of parentNodes.get(id)||[]) visit(parent);
    visiting.delete(id);done.add(id);
  }
  for(const id of parentNodes.keys()) visit(id);
  for(const id of parents) {
    const item=state.get(id);
    if(!item) continue;
    const original=item.row,existing=(original.related||[]).filter(ref=>ref.kind==='contains');
    const existingById=new Map(existing.map(ref=>[ref.id,ref]));
    const actual=(children.get(id)||[]).map(ref=>existingById.get(ref.id)||ref);
    const order=new Map(existing.map((ref,i)=>[ref.id,i]));
    actual.sort((a,b)=>(order.get(a.id)??Infinity)-(order.get(b.id)??Infinity)||cmp(a.id,b.id));
    if(JSON.stringify(existing)===JSON.stringify(actual)) continue;
    const row={...original,related:[...(original.related||[]).filter(ref=>ref.kind!=='contains'),...actual],
      childCount:actual.length,hasChildren:Boolean(actual.length)};
    state.set(id,{...item,row});edits.set(id,{district:item.district,row});touched.add(item.district);
  }
  const changedLanes=new Set();
  for(const [id,edit] of edits) {
    const prior=base.get(id);
    if(prior) changedLanes.add(prior.district+':'+prior.lane);
    if(edit) changedLanes.add(edit.district+':0');
  }
  return {state,base,edits,touched,requested,changedLanes};
}

function effectiveModes(view,patch,result) {
  const old=groupById(view.read('metro',view.core.placeActivationPath).rows);
  const explicit=groupById(patch.activationRows||[]),prior=groupById(view.previousDelta.activationRows||[]);
  const updated=new Map(old),delta=[];
  for(const [id,edit] of result.edits) {
    if(!edit) { updated.delete(id);continue; }
    const base=result.base.get(id);
    const priorRow=view.deltas.has(id)?view.deltas.get(id)?.row:base?.lane===0?base.row:null;
    const modes=explicit.get(id)||newModes(edit.row,prior.get(id)||old.get(id)||[],priorRow);
    for(const row of modes) {
      assert.equal(row.id,id);assert.ok(!Object.hasOwn(row,'originalName'));
      assert.equal(row.name,edit.row.name,'Activation name disagrees with row '+id);
    }
    updated.set(id,modes);delta.push(...modes);
  }
  for(const id of explicit.keys()) assert.ok(result.edits.get(id),'Activation row without update '+id);
  return {delta,all:[...updated.values()].flat().sort((a,b)=>cmp(a.id,b.id))};
}

function outputEdition(view,dest,patch,mode,result,activation,delta,projection) {
  const catalog=structuredClone(view.catalog);
  const metro=view.manifests.get('metro'),reserve=view.manifests.get('metro-reserve');
  const now=patch.updatedAt||new Date().toISOString();
  const version=patch.version||view.catalog.version+'+'+sha(pack(patch)).slice(0,10);
  assert.notEqual(version,view.catalog.version);
  const manifests=[structuredClone(metro),structuredClone(reserve)], writers=manifests.map(m=>new RegionOutput(dest,m.id));
  const [coreSpec,reserveSpec]=manifests.map(m=>m.nationalManifestFragment.canonicalPlaces);
  const stockSearch=[view.read('metro',view.core.placeSearchPath),view.read('metro-reserve',view.reserve.placeSearchPath)];
  const labels=new Map(coreSpec.categories.map(c=>[c.id,c.name]));
  const runtime=view.resource('metro','data/runtime/runtime.json');
  const stationPresenter=createStationPresenter(buildStationNameRules(runtime));
  const present=row=>{
    const shown=stationPresenter(row);
    return shown?.displayType==='铁路车站'?shown:presentCatalogEntity(shown,{placeMetadata:runtime.placeMetadata});
  };
  const lanes=[new Map(),new Map()],coverage=[0,1].map(()=>({sourcePlaces:0,structurePlaces:0,poiPlaces:0,facilityPlaces:0,located:0,relatedEdges:0}));
  for(const {district,lane,row} of result.state.values()) {
    const laneMap=lanes[lane];
    if(!laneMap.has(district)) laneMap.set(district,[]);
    laneMap.get(district).push(row);
    const c=coverage[lane];c[row.source?.namespace==='overture'?'sourcePlaces':'structurePlaces']++;
    if(row.kind==='poi') c.poiPlaces++; if(row.kind==='facility') c.facilityPlaces++;
    if(Number.isFinite(row.coordinates?.longitude)&&Number.isFinite(row.coordinates?.latitude)) c.located++;
    c.relatedEdges+=(row.related||[]).length;
  }
  const locator=compactLocator(view.locator,result.state,[...result.edits].filter(([,edit])=>!edit).map(([id])=>id));
  const updateDesc=(spec,original,output,lane)=>{
    const byDistrict=new Map(spec.placeTables.map(d=>[d.districtCode,d]));
    const adminSet=new Set(metro.nationalManifestFragment.adminNodes.map(row=>row.id));
    for(const district of result.touched) {
      if(!result.changedLanes.has(district+':'+lane)) continue;
      const old=byDistrict.get(district)||view.tableByDistrict.get(district+':0');
      const originalDirect=new Set(Object.values(old.adminDirectIds||{}).flat());
      const list=lanes[lane].get(district)||[];
      const direct=Object.fromEntries(old.adminNodeIds.map(id=>[id,[]]));
      for(const row of list) {
        const base=result.base.get(row.id)?.row;
        const same=base && base.adminNodeId===row.adminNodeId && JSON.stringify(relationIds(base))===JSON.stringify(relationIds(row));
        if(same ? originalDirect.has(row.id):!relationIds(row).length||relationIds(row).some(ref=>adminSet.has(ref.id))) direct[row.adminNodeId].push(row.id);
      }
      const target={placeTables:[]}, desc={...old,adminDirectIds:direct};
      if(!list.length) {
        byDistrict.delete(district);
        if(mode==='compact' && old.path) delete original.files[NATIONAL+old.path];
        continue;
      }
      // The hot edition changes effective directory counts while retaining the installed base blocks.
      if(mode==='hot') {
        const prior=byDistrict.get(district);
        if(prior) Object.assign(prior,{count:list.length,adminDirectIds:direct,adminCounts:Object.fromEntries(Object.entries(direct).map(([k,v])=>[k,v.length]))});
        continue;
      }
      const copy=list.map(row=>withXY({...row},projection));
      writeTable(district,copy,Boolean(lane),output,target,desc);
      byDistrict.set(district,target.placeTables[0]);
    }
    spec.placeTables=[...byDistrict.values()].sort((a,b)=>cmp(a.districtCode,b.districtCode));
    const count=coverage[lane];
    spec.counts={...spec.counts,...count,canonicalPlaces:count.sourcePlaces+count.structurePlaces};
  };
  for(const writer of writers) writer.district=(_code,name,bytes)=>writer.raw(name,bytes);
  updateDesc(coreSpec,manifests[0],writers[0],0);updateDesc(reserveSpec,manifests[1],writers[1],1);
  if(mode==='hot') {
    coreSpec.placeDeltaPath='canonical/place-tables/current-delta.json.gz';
    writers[0].json(coreSpec.placeDeltaPath,delta);
  } else {
    if(coreSpec.placeDeltaPath) delete manifests[0].files[NATIONAL+coreSpec.placeDeltaPath];
    delete coreSpec.placeDeltaPath;
    writers[0].json(coreSpec.placeLocatorPath,locator);
    writers[0].json(coreSpec.placeActivationPath,{rows:activation.all});
    for(let lane=0;lane<2;lane++) {
      const kept=stockSearch[lane].rows.filter(([id])=>!result.edits.has(id));
      if(!lane) for(const edit of result.edits.values()) if(edit) kept.push(searchTuple(edit.row,present(edit.row),labels));
      writers[lane].raw(NATIONAL+(lane?reserveSpec:coreSpec).placeSearchPath,searchBytes(kept));
    }
  }
  const counts=coverage.map(c=>c.sourcePlaces+c.structurePlaces);
  coreSpec.counts.reservePlaces=counts[1];coreSpec.counts.excludedPlaces=locator.spans.reduce((n,[lo,hi,,lane])=>n+(lane===2?hi-lo+1:0),0);
  for(let lane=0;lane<2;lane++) {
    const writer=writers[lane],m=manifests[lane],listing=catalog.packages.find(p=>p.id===m.id);
    Object.assign(m.files,writer.files);
    const reachable=new Set(Object.values(m.files).map(f=>f.chunkId));
    const blocks=new Map([...m.chunks.map(c=>[c.id,c]),...writer.blocks]);
    m.chunks=[...reachable].map(id=>blocks.get(id)).sort((a,b)=>cmp(a.id,b.id));
    const {located,relatedEdges,...stats}=coverage[lane];
    const change={version,title:'地区地点更新',details:patch.notice||'更新正式地点及其归属。'};
    Object.assign(m,{version,updatedAt:now,notice:change.details,changelog:[change,...m.changelog],
      coverage:{...m.coverage,...stats,description:(lane?'街角储备 ':'正式地点 ')+counts[lane]+' 个。',
        ...(!lane&&{officialPlaces:counts[0],reservePlaces:counts[1],excludedPlaces:coreSpec.counts.excludedPlaces})}});
    delete m.contentSha256;m.contentSha256=sha(pack(m));
    const bytes=pack(m),digest=sha(bytes),manifestUrl='manifests/'+digest+'.json';
    save(local(dest,manifestUrl),bytes);
    Object.assign(listing,{version,updatedAt:now,notice:m.notice,changelog:m.changelog,coverage:m.coverage,contentSha256:m.contentSha256,
      manifestSha256:digest,manifestUrl,chunks:m.chunks.map(({sha256,bytes})=>({sha256,bytes})),
      ownDownloadBytes:m.chunks.reduce((n,c)=>n+c.bytes,0)});
  }
  const packages=new Map(catalog.packages.map(p=>[p.id,p]));
  function dependencies(id,blocks) {
    const p=packages.get(id);
    for(const dep of p.dependencies) dependencies(dep,blocks);
    for(const c of p.chunks) blocks.set(c.sha256,c.bytes);
  }
  for(const p of packages.values()) {
    if(!fs.existsSync(local(dest,p.manifestUrl))) copyImmutable(local(view.root,p.manifestUrl),local(dest,p.manifestUrl));
    const all=new Map();dependencies(p.id,all);p.downloadBytes=[...all.values()].reduce((x,y)=>x+y,0);
    for(const {sha256:id} of p.chunks) {
      const name='chunks/'+id+'.gz';
      if(!fs.existsSync(local(dest,name))) copyImmutable(local(view.root,name),local(dest,name));
    }
  }
  Object.assign(catalog,{version,updatedAt:now,notice:patch.notice||'更新正式地点及其归属。'});
  delete catalog.contentSha256;catalog.contentSha256=sha(pack(catalog));
  return catalog;
}

export function publish(root,patch,destination,{compact=false}={}) {
  const dest=path.resolve(destination);
  assert.notEqual(path.resolve(root),dest);
  assert.ok(!fs.existsSync(dest)||!fs.readdirSync(dest).length,'Choose an empty release destination');
  const view=new PublishedRegions(root);
  const projection=readJson(fileURLToPath(new URL('../../data/region-framework.json',import.meta.url))).nationalManifest.projection;
  const result=applyEdits(view,patch,projection),activation=effectiveModes(view,patch,result);
  assert.ok(result.requested.size||compact,'No updates');
  const delta={districts:{},removed:[],activationRows:activation.delta};
  for(const [id,edit] of result.edits) {
    if(!edit) delta.removed.push(id);
    else (delta.districts[edit.district]||=[]).push(edit.row);
  }
  const changedBlocks=new Set();
  for(const key of result.changedLanes) {
    const desc=view.tableByDistrict.get(key);
    if(!desc) continue;
    const id=desc.reserve?'metro-reserve':'metro';
    changedBlocks.add(view.manifests.get(id).files[NATIONAL+desc.path].chunkId);
  }
  const replacementBytes=[...changedBlocks].reduce((n,id)=>n+view.blocks.get(id).bytes,0);
  const deltaBytes=gzipSync(pack(delta),{level:7}).length;
  const mode=compact||result.touched.size<=1||deltaBytes>=Math.min(1500000,replacementBytes)?'compact':'hot';
  const catalog=outputEdition(view,dest,patch,mode,result,activation,delta,projection);
  const candidate=new PublishedRegions(dest,catalog);
  for(const [id,edit] of result.edits) {
    const actual=candidate.row(id);
    if(!edit) assert.equal(actual,null);
    else assert.deepEqual(actual,edit.row,'Effective identity failed before catalog switch: '+id);
  }
  const checkModes=mode==='compact'?candidate.read('metro',candidate.core.placeActivationPath).rows
    :[...view.read('metro',view.core.placeActivationPath).rows.filter(row=>!result.edits.has(row.id)),...candidate.previousDelta.activationRows];
  const signatures=rows=>rows.map(row=>JSON.stringify(row)).sort();
  assert.deepEqual(signatures(checkModes),signatures(activation.all));
  if(fs.existsSync(path.join(view.root,'audit'))) fs.cpSync(path.join(view.root,'audit'),path.join(dest,'audit'),{recursive:true});
  const report={mode,districts:[...result.touched].sort(),editedIds:result.edits.size,deltaBytes,replacementBytes,version:catalog.version};
  save(path.join(dest,'audit','latest-update.json'),pack(report));
  save(path.join(dest,'catalog.json'),pack(catalog));
  return report;
}

if(process.argv[1]&&path.resolve(process.argv[1])===fileURLToPath(import.meta.url)) {
  const [command,root,input,out,...options]=process.argv.slice(2);
  if(command==='extract') {
    assert.ok(!fs.existsSync(out),'Choose a new output file');
    save(out,pack(extract(root,readJson(input))));
  } else if(command==='apply') console.log(publish(root,readJson(input),out,{compact:options.includes('--compact')}));
  else throw new Error('Use extract REGION_PACKS_V2 SELECTION.json NEW_EDITS.json or apply REGION_PACKS_V2 EDITS.json NEW_RELEASE_DIR [--compact]');
}
