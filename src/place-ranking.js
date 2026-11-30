import {effectivePeerQuota} from './peer-quota-profiles.js';
import {peerPlaceCategoryId} from './peer-place-selection.js';
import {normalizeSearchText} from './search-text.js';

const collator=new Intl.Collator('zh-Hans',{numeric:true,sensitivity:'base'});
const legal=/^(?:\s*[（(](?:株|合|資|资|社|一社|財|财|仮|カブ)[)）]\s*)+/u;
const noise=/^(?:\([^)]*\)|（[^）]*）|【[^】]*】|「[^」]*」|[\p{P}\p{S}\s])+/u;
const standardType=/konbini|convenience-store|gas-station|fuel-station|parking|unmanned-gym|24h-gym/u;
const standardName=/^(?:7[- ]?eleven|seven[- ]?eleven|罗森|lawson|全家|familymart|chocozap|エニタイムフィットネス|anytime fitness|eneos|times停车)/iu;

export function displayPlaceName(row){
  const raw=row?.name || row?.label;
  if(!raw || !legal.test(raw))return row;
  const cleaned=raw.replace(legal,'');
  if(!cleaned)return row;
  const archived=row.originalName && row.originalName!==raw ? [...new Set([row.originalName,...(row.originalNames||[])])] : row.originalNames;
  return {...row,name:cleaned,...(row.label===raw?{label:cleaned}:{}),originalName:raw,...(archived?{originalNames:archived}:{})};
}
const nameCache=new Map();
const nameSlots = new Array(8192);
let nextNameSlot = 0;
function nameKey(value){
  const cached=nameCache.get(value);
  if(cached)return cached;
  const raw=String(value||'').normalize('NFKC').trim();
  const text=raw.replace(noise,'') || raw.replace(/[\p{P}\p{S}]/gu,'') || raw;
  const language=/^[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}]/u.test(text)?0:/^[A-Za-z]/u.test(text)?1:/^\p{N}/u.test(text)?2:1;
  const entry={text,language};
  if (nameCache.size === nameSlots.length) nameCache.delete(nameSlots[nextNameSlot]);
  nameSlots[nextNameSlot] = value;
  nextNameSlot = (nextNameSlot + 1) % nameSlots.length;
  nameCache.set(value,entry);
  return entry;
}
function compareKeys(a,b){return a.language-b.language || collator.compare(a.text,b.text);}
export function compareNaturalPlaceName(a,b){return compareKeys(nameKey(a),nameKey(b));}

// LJ-R12-PLACE-RANK: all visible place lists share one set of precomputed keys before pagination.
export function createPlaceRank(context={}, query='',categoryId=''){
  const sets=Object.fromEntries(['favorites','favoriteContainers','bodies','bodyContainers','bindings'].map(k=>[k,new Set(context[k] || [])]));
  const settings=context.settings || {}, quotas=new Map(), rows=new WeakMap(), search=categoryId?'':normalizeSearchText(query);

  function exactTerm(name){
    const entry=nameKey(name);
    return (entry.folded ??= normalizeSearchText(name))===search;
  }
  function key(item){
    const e=item.entity || item, meta=e.peer || e;
    const name=e.name || e.label || '', id=e.id;
    const type=peerPlaceCategoryId(meta);
    if(!quotas.has(type))quotas.set(type,effectivePeerQuota(settings,type));
    const named=search && (exactTerm(name) || e.searchAliases?.some(exactTerm));
    const administrative=e.isAdministrative || e.isNavigation || e.type==='行政区' || ['country','prefecture','special_ward','municipality','city','town','village','ward'].includes(e.kind);
    const area=e.livingAreaRole || meta.livingAreaRole, railway=meta.kind==='station' || e.mapRole==='station' || meta.officialRail || type==='in.transport.station';
    const container=Boolean(e.hasChildren || e.childCount>0 || e.searchHasChildren);
    const structure=administrative?0:area?1:railway || container?2:3;
    const has=set=>set.has(id) || Boolean(e.legacyPlaceId && set.has(e.legacyPlaceId)) || (e.allSourceIds || e.sourceIds)?.some(alias=>set.has(alias));
    const star=has(sets.favorites)?0:sets.favoriteContainers.has(id)||e.capitalFavoriteContainer?1:2;
    const word=has(sets.bodies)||e.bodyStatus==='builtin'||e.bodyStatus==='custom'?0:sets.bodyContainers.has(id)||e.capitalContentContainer?1:has(sets.bindings)||e.hasSummary||e.summary||meta.summary?2:3;

    const chain=standardType.test(type)||standardName.test(name);
    const intentional=categoryId && (meta.typePathIds||[]).includes(categoryId) || /便利店|超商|停车|加油站|健身|罗森|lawson|全家|familymart|7.?eleven|chocozap|eneos|anytime/iu.test(search);
    const demote=settings.peerQuotaScene==='uniform' && chain && !intentional;
    return {exact:named?0:1,structure,star,word,quota:quotas.get(type),demote:+demote,name:nameKey(name),id:String(id||'')};
  }
  function prepare(item){
    if(!rows.has(item))rows.set(item,key(item));
    return rows.get(item);
  }
  const compare=(a,b)=>a.exact-b.exact || a.structure-b.structure || a.star-b.star || a.word-b.word || b.quota-a.quota || a.demote-b.demote;
  const natural=(a,b)=>compareKeys(a.name,b.name) || (a.id<b.id?-1:a.id>b.id?1:0);
  return {prepare,compare,natural,sort(items){const keyed=Array.from(items,item=>({item,k:prepare(item)}));keyed.sort((a,b)=>compare(a.k,b.k)||natural(a.k,b.k));return keyed.map(v=>v.item);}};
}
