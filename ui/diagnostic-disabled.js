import {MATERIAL_LAYER_LABELS} from '../src/material-catalog.js';
import {categoryPath,materialGroupId,materialLayerGroupId,materialRegionGroupId,materialRegionPath} from '../src/material-library.js';
import {normalizeTnAutoRegional} from '../src/tn-auto-regional.js';

const adminPrefix='LJ_ADMIN_PLACE_';
const tnNotes={
  urban_daily:'天气与四季当前设为「城市日常」，郊野花木（如紫藤、绣球）与鱼虫兽类默认仅在挂接地点时带出。',
  nature_full:'天气与四季当前设为「郊野与公园」，日常天象、郊野花木和鸟兽虫鱼会随地域自动带出。',
  bound_only:'天气与四季当前设为「仅按地点关联」，不随区域自动带出。',
  custom:'天气与四季当前设为「自定义」，只有勾选的分类会随区域自动带出。',
};

// LJ-R12-DISABLED-OVERVIEW: current switches are independent of the recorded chat outcome.
export function currentDisabledScopes(settings={},data={},placeById=()=>null) {
  const rows=[], groups=settings.groups || {}, library=data.materialLibrary;
  const closed=Object.keys(groups).filter(id=>groups[id]===false), closedSet=new Set(closed);
  const adminNodes=data.canonicalPlaceContexts?.adminNodes || {};
  const admin=id=>adminNodes[id] || placeById(id) || data.adminNodes?.find(node=>node.id===id);
  function insideClosedAdmin(id) {
    const seen=new Set();
    while (id && !seen.has(id)) {
      if (closedSet.has(adminPrefix+id)) return true;
      seen.add(id);id=admin(id)?.parentId;
    }
    return false;
  }
  const common=(id,title)=>rows.push({kind:'common',id,title,action:'去开启 ›'});
  if (settings.masterEnabled===false) common('masterEnabled','提示注入总开关已关闭');
  else {
    for (const [layer,label] of Object.entries(MATERIAL_LAYER_LABELS)) {
      if (settings.layers?.[layer]===false) common('layer:'+layer,label+'通道已关闭');
    }
    if (settings.namedPlaceBodiesEnabled===false) common('namedPlaceBodiesEnabled','具名地点正文总开关已关闭');
    else {
      for (const key of closed.filter(id=>id.startsWith(adminPrefix))) {
        const id=key.slice(adminPrefix.length), node=admin(id);
        if (!insideClosedAdmin(node?.parentId)) rows.push({kind:'admin',id,title:(node?.name || node?.label || '行政区 '+id)+'的地点全组已关闭',action:'去开启 ›'});
      }
      for (const [id,on] of Object.entries(settings.placeSwitches || {})) {
        if (on!==false) continue;
        const point=placeById(id) || data.canonicalPlaceContexts?.rows?.[id];
        if (point?.adminPath?.some(entry=>insideClosedAdmin(typeof entry==='string'?entry:entry.id)) || insideClosedAdmin(point?.adminNodeId)) continue;
        rows.push({kind:'point',id,title:(point?.name || point?.label || '地点 '+id)+'的单点开关已关闭',action:'去开启 ›'});
      }
    }
    const catalog=new Map((data.controlGroups || []).map(g=>[g.controlGroupId,g]));
    for (const id of closed) {
      if (id.startsWith(adminPrefix)) continue;
      const group=catalog.get(id);
      if (!group || group.mode==='singleton' || settings.layers?.[group.layer]===false) continue;
      const top=materialLayerGroupId(group.layer), ancestors=[];
      let name=group.label || group.name;
      if (id!==top) ancestors.push(top);
      if (library && id.startsWith('LJ_MATERIAL_REGION_')) {
        const regionId=decodeURIComponent(id.slice('LJ_MATERIAL_REGION_'.length));
        const chain=materialRegionPath(library,regionId).filter(r=>library.isolatedBoard || r.id!=='jp' || r.id===regionId);
        ancestors.push(...chain.slice(0,-1).map(r=>materialRegionGroupId(r.id)));
      } else if (library && id.startsWith('LJ_MATERIAL_') && id.includes('/')) {
        const [reg,cat]=id.slice('LJ_MATERIAL_'.length).split('/').map(decodeURIComponent);
        if (reg) {
          const region=materialRegionPath(library,reg).filter(r=>library.isolatedBoard || r.id!=='jp' || r.id===reg);
          ancestors.push(...region.map(r=>materialRegionGroupId(r.id)));
          if (region.length) name=region.at(-1).name+' · '+name;
        }
        ancestors.push(...categoryPath(library,cat).slice(0,-1).map(c=>materialGroupId(c.id,reg)));
      } else {
        let parent=group.parentControlGroupId;
        while (parent && !ancestors.includes(parent)) { ancestors.push(parent);parent=catalog.get(parent)?.parentControlGroupId; }
      }
      if (!ancestors.some(key=>closedSet.has(key))) rows.push({kind:'group',id,title:name+'全组已关闭',action:'去开启 ›'});
    }
  }
  const mode=normalizeTnAutoRegional(settings.tnAutoRegional).mode;
  if (tnNotes[mode] && Object.values(library?.categories || {}).some(cat=>cat.layer==='TN')) {
    rows.push({kind:'scope',id:'layer:TN',title:tnNotes[mode],action:'去调整范围 ›'});
  }
  return rows;
}
