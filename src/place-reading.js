import {materialPackageId,resolveAutoPlaceTypeCategory,autoTypeReplaced} from './material-library.js';
import {mergePlaceExclusiveEntriesForPlace} from './place-exclusive-entries.js';
import {canonicalPlaceContext,placeIdentityIds} from './place-identities.js';

const add = (map,id,item) => { if (!map.has(id)) map.set(id,[]); map.get(id).push(item); };
const textLength = value => typeof value === 'string' && value.trim() ? Array.from(value).length : 0;
const readingRefreshers = new WeakMap();
export function refreshPlaceReadingBody(data,id) { readingRefreshers.get(data)?.(id); }

// LJ-R2-PLACE-READING: one projected place index feeds map marks, action counts and the reader.
export function createPlaceReadingIndex(data,store = {},available = ()=>true) {
  const packages=new Map(), byPlace=new Map(), byCategory=new Map(), bindings=new Map();
  const bodyIds=new Set(), exclusive=new Map(), chars=new Map(), overrides=store.livingJapanTextOverrides?.records || {};
  const library=data.materialLibrary || {}, authored=data.authorPlaceExclusiveEntries || data.placeExclusiveEntries || {};
  for(const p of data.packages || []){
    packages.set(p.id,p);
    if(!p.placeId || p.materialAnchor || p.materialFragmentId) continue;
    add(byPlace,p.placeId,p.id);
    if(p.activation?.kind?.includes('calendar'))continue;
    const raw=store.placeBodyOverrides?.[p.placeId]?.main?.body ?? overrides['P/'+p.id]?.body ?? p.body;
    const n=raw==null ? p.authorBodyRef?.length || 0 : textLength(raw);
    if(n || raw==null && (p.authorBodyRef?.hasText || p.hasBody)) bodyIds.add(p.placeId);
    if(n) chars.set(p.placeId,Math.max(chars.get(p.placeId)||0,n));
  }
  for(const [id,branches] of Object.entries(store.placeBodyOverrides || {})){
    if(typeof branches?.main?.body!=='string')continue;
    const n=textLength(branches.main.body);chars.set(id,n);
    if(n)bodyIds.add(id);else bodyIds.delete(id);
  }
  const proseIds=new Set(bodyIds);
  for(const id of new Set([...Object.keys(authored),...Object.keys(store.placeExclusiveEntries || {})])){
    const rows=mergePlaceExclusiveEntriesForPlace(id,authored[id],store.placeExclusiveEntries?.[id]);
    exclusive.set(id,rows);
    if(rows.length)bodyIds.add(id);
  }
  for(const b of Object.values(library.bindings || {})) add(bindings,b.entityId,b);
  for(const f of Object.values(library.fragments || {})){
    const p=packages.get(materialPackageId(f.id));
    if(!p || !available(p))continue;
    const override=overrides['P/'+p.id]?.body;
    const raw=override ?? p.body ?? f.body;
    if(String(raw??'').trim() || override==null && (f.sharedBodyRef?.hasText || raw==null && p.hasBody)) add(byCategory,f.categoryId,f);
  }
  readingRefreshers.set(data,packageId=>{
    const placeId=packages.get(packageId)?.placeId;
    if(!placeId)return;
    let count=0, has=false;
    for(const id of byPlace.get(placeId)||[]){
      const p=packages.get(id);
      if(p.activation?.kind?.includes('calendar'))continue;
      const raw=overrides['P/'+id]?.body ?? p.body;
      const n=raw==null ? p.authorBodyRef?.length || 0 : textLength(raw);
      count=Math.max(count,n);has ||= Boolean(n || raw==null && (p.authorBodyRef?.hasText || p.hasBody));
    }
    const personal=store.placeBodyOverrides?.[placeId]?.main?.body;
    if(typeof personal==='string'){count=textLength(personal);has=count>0;}
    chars.set(placeId,count);
    if(has)proseIds.add(placeId);else proseIds.delete(placeId);
    if(has || exclusive.get(placeId)?.length)bodyIds.add(placeId);else bodyIds.delete(placeId);
  });
  const identities=e=>[...new Set([e?.id,...placeIdentityIds(e,data)].filter(Boolean))];
  function entries(e){
    for(const id of identities(e)) if(exclusive.has(id)) return exclusive.get(id);
    return (e?.exclusiveEntries || []).filter(x=>!x.withdrawn);
  }
  function hasIndependentContent(e){return identities(e).some(id=>bodyIds.has(id)) || !!entries(e).length;}
  function stats(e){
    const ids=identities(e), standalone=entries(e), linked=ids.flatMap(id=>bindings.get(id)||[]);
    let inheritedOwn = null;
    const categories=new Set(linked.filter(b=>b.enabled!==false).map(b=>b.categoryId));
    const canonical=linked.length && (e?.canonicalPlace || canonicalPlaceContext(e,data));
    if(canonical)for(const link of linked)if(link.enabled===false)categories.delete(link.categoryId);
    if(!hasIndependentContent(e)){
      const auto=resolveAutoPlaceTypeCategory(e,data,(id,ownOnly)=>{
        const found=byCategory.get(id)?.some(f=>!ownOnly||f.ownBody);
        if(found && ownOnly && !categories.has(id))inheritedOwn=id;
        return found;
      });
      if(auto && linked.some(b=>b.categoryId===auto && b.enabled===false))categories.delete(auto);
      else if(auto && !autoTypeReplaced(auto,linked,library))categories.add(auto);
    }
    const fragments=[...new Map([...categories].flatMap(id=>(byCategory.get(id)||[]).filter(f=>id!==inheritedOwn||f.ownBody)).map(f=>[f.id,f])).values()];
    const count=Math.max(0,...ids.map(id=>chars.get(id)||0));
    const packageIds=[...new Set([...(e?.packageIds||[]),...ids.flatMap(id=>byPlace.get(id)||[])])].filter(id=>packages.has(id)&&!packages.get(id).materialAnchor);
    const hasProse=count>0||packageIds.some(id=>{const p=packages.get(id);return !p.materialFragmentId && p.body==null && (p.hasBody||p.authorBodyRef?.hasText) && overrides['P/'+id]==null && store.placeBodyOverrides?.[p.placeId]?.main==null});
    const boundCount=canonical?new Set(linked.map(b=>b.categoryId)).size:linked.length;
    return {hasProse,chars:count,packageIds,entries:standalone,indepCount:standalone.length,fragments,genCount:fragments.length,boundCount,needsLazyLoad:hasProse&&!count};
  }
  return {bodyIds,proseIds,hasIndependentContent,stats};
}
export function createPlaceReadingLookup(session,store,currentRevision){
  let cache;
  return function readPlaceIndex(){
    const engine=session.engine, data=engine.data, revision=currentRevision();
    if(cache?.data===data && cache.revision===revision)return cache.index;
    const saved=store.read(), settings=engine.normalizeSettings(saved.livingJapanSettings);
    const index=createPlaceReadingIndex(data,saved,p=>engine.packageEnabled(p,settings));
    cache={data,revision,index};
    return index;
  };
}
export function readingAction(stats,author){
  const {hasProse,chars,indepCount:i,genCount:g}=stats;
  if(hasProse)return {text:'查看正文'+(chars?' '+chars+'字':'')+(i||g?' · 词条 '+i+'/'+g:''),disabled:false};
  if(i)return {text:'查看独立词条 ('+i+')'+(g?' · 通用 '+g:''),disabled:false};
  if(g)return {text:'查看通用词条 ('+g+')',disabled:false,genericOnly:true};
  return {text:author?'＋撰写正文':'无可读正文',disabled:!author,empty:true,write:author};
}
