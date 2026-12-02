import { MATERIAL_LAYER_LABELS } from '../src/material-catalog.js';
import { diagnosticWording } from './diagnostic-reasons.js';

const listById = (rows = []) => new Map(rows.map(row => {
  const detail = typeof row === 'string' ? {id:row} : row;
  return [detail.packageId || detail.id, detail];
}));

function firstClosedSwitch(row, snapshot) {
  const {kind, layer, rawBlocker, path, placeId, id} = row;
  const place = kind === 'place' || kind === 'exclusive';
  if (snapshot.layers?.[layer] === false || rawBlocker === 'layer_off') return 'layer_off';
  const channelGroup = 'LJ_MATERIAL_LAYER_' + layer;
  if (place && snapshot.groups?.[channelGroup] === false) return 'control_group_off:' + channelGroup;
  if (place && (snapshot.namedPlaceBodiesEnabled === false || rawBlocker === 'named_places_off')) return 'named_places_off';
  const group = path.find(key => snapshot.groups?.[key] === false);
  if (group) return 'control_group_off:' + group;
  if (rawBlocker?.startsWith('control_group_off:')) return rawBlocker;
  if ((kind === 'place' && snapshot.placeSwitches?.[placeId] === false) || snapshot.packages?.[id] === false) return 'package_off';
  return rawBlocker;
}

// LJ-R11-DIAGNOSTIC-ENTRIES: only this run's evidence reaches the result list.
export function diagnosticEntries(record, {data = {}, packageById, placeById} = {}) {
  if (!record) return [];
  const d = record.diagnostics || {}, snapshot = d.switchSnapshot || {};
  if (snapshot.masterEnabled === false || d.reason === 'master_off' || d.placeMatch?.stopReason === 'master_disabled') {
    return [{id:'master_off',name:'自动提示注入（总开关）',status:'closed',source:'开关设置',
      reason:'顶栏「提示注入」总开关已关闭，本轮未自动带出资料',rawBlocker:'master_off',count:1}];
  }

  const pipeline = d.materialPipeline || {};
  const contexts = listById((pipeline.contexts || []).map(row => ({...row,id:row.entityId})));
  const direct = listById(d.placeMatch?.matches);
  const injected = listById(d.injectedPackages);
  const timed = new Map();
  for (const node of d.timeNodes || []) {
    for (const id of node.addedPackageIds || []) timed.set(id,node.label);
  }
  for (const id of record.packageIds || []) {
    if (!injected.has(id)) injected.set(id,{id});
  }
  const blocked = listById(d.blockedPackages), empty = listById(d.recognizedEmptyBodies);
  const duplicate = listById(d.duplicatesRemoved), recognized = listById(d.matchedBeforeLinks);
  const selected = listById(pipeline.selected);
  const exclusives = listById(d.placeExclusiveEntries?.evaluated);
  const emitted = new Map((d.emittedPlaces || []).map(point=>[point.placeId,point]));
  const points = listById((d.blockedPlaces || []).map(row=>({...row,id:row.placeId})));
  const evidence = new Map();
  for (const row of pipeline.evaluated || []) {
    if (!evidence.has(row.packageId)) evidence.set(row.packageId, []);
    evidence.get(row.packageId).push(row);
  }
  const fallbackPackages = packageById ? null : listById(data.packages);
  const pkg = packageById || (id => fallbackPackages.get(id));
  const groupLabels = new Map((data.controlGroups || []).map(group=>[group.controlGroupId,group.label || group.name]));
  const place = id => data.canonicalPlaceContexts?.rows?.[id] || placeById?.(id);
  const placeName = id => contexts.get(id)?.name || direct.get(id)?.displayName || place(id)?.name || '';
  const rows = [], branches = new Map(), bodyPlaces = new Set(), closedPoints = new Set();
  const recordKind = record.status === 'preview' || record.kind === 'preview' ? 'preview' : 'actual';

  function emit(row, detail, ev = {}, fragment, selection) {
    if (row.kind === 'place' && row.status === 'injected' && row.placeId) {
      if (row.id === 'place:'+row.placeId && bodyPlaces.has(row.placeId)) return;
      bodyPlaces.add(row.placeId);
    }
    if (row.status === 'closed') {
      row.rawBlocker = firstClosedSwitch(row, snapshot);
      const b = row.rawBlocker || '';
      if ((row.kind === 'place' || row.kind === 'exclusive') && row.placeId && b === 'package_off') {
        if (closedPoints.has(row.placeId)) return;
        closedPoints.add(row.placeId);
        const point = points.get(row.placeId);
        const name = point?.displayName || placeName(row.placeId) || (row.kind === 'place' ? row.name : '本地点');
        rows.push({id:'place:'+row.placeId,placeId:row.placeId,kind:'place',name,status:'closed',rawBlocker:b,
          source:'开关设置',reason:'「'+name+'」的地点正文已被单独关掉'});
        return;
      }
      const groupId = b.startsWith('control_group_off:') ? b.slice('control_group_off:'.length) : '';
      if (groupId || b === 'layer_off' || b === 'named_places_off') {
        const key = groupId || (b === 'layer_off' ? 'layer:'+row.layer : b);
        let branch = branches.get(key);
        if (!branch) {
          const adminId = groupId.startsWith('LJ_ADMIN_PLACE_') ? groupId.slice('LJ_ADMIN_PLACE_'.length) : '';
          const adminData = points.get(row.placeId) || detail;
          const name = adminId
            ? adminData.adminNames?.[adminData.adminPath?.indexOf(adminId)] || placeName(adminId) ||
              data.canonicalPlaceContexts?.adminNodes?.[adminId]?.name || groupLabels.get(groupId) || '该行政区'
            : groupLabels.get(groupId) || (b === 'named_places_off' ? '具名地点正文' : MATERIAL_LAYER_LABELS[row.layer]) || '资料';
          branch = {id:key,groupId,adminId,layer:row.layer,name:name+'（全组）',status:'closed',
            rawBlocker:b,source:'开关设置',label:name,affected:new Set(),names:new Set(),matched:new Set()};
          branches.set(key,branch); rows.push(branch);
        }
        branch.affected.add(row.id);
        if (ev.conditionsMatched === true || row.kind === 'place') branch.matched.add(row.id);
        if (row.placeId && (row.kind === 'place' || row.kind === 'exclusive')) branch.names.add(placeName(row.placeId) || points.get(row.placeId)?.displayName || row.name);
        return;
      }
    }
    const originId = ev.entityId || row.boundPlaceId || row.placeId;
    const originName = placeName(originId) || (row.kind === 'place' ? row.name : '');
    const wording = diagnosticWording({status:row.status,kind:row.kind,detail:{...detail,displayName:row.name},
      evidence:ev,fragment,storyState:d.restoredStoryState || d.channels?.TN?.state,originName,
      recordKind,previewInput:d.previewInput,selected:selection,conditionReason:ev.conditionReason,layer:row.layer});
    const output = row.kind === 'place' && row.status === 'injected' && emitted.get(row.placeId);
    if (output) {
      const parts = [];
      if (output.hasBody) parts.push('地点正文');
      if (output.hasIntroduction) parts.push('地点介绍');
      if (output.hasReferences) parts.push('周边参考');
      if (parts.length) wording.reason = (recordKind === 'preview' ? '这轮会附上' : '这轮已附上')+parts.join('、');
    }
    if (row.status === 'injected' && timed.get(row.id)) {
      wording.source = '按聊天里的「'+timed.get(row.id)+'」匹配';
      wording.reason = '符合这个时段的条件，'+(recordKind==='preview'?'会附上':'已附上')+'该时段的参考';
    }
    rows.push({...row,...wording});
  }

  const ids = new Set([...injected.keys(),...blocked.keys(),...empty.keys(),...evidence.keys(),
    ...exclusives.keys(),...duplicate.keys(),...recognized.keys()]);
  for (const id of ids) {
    const item = pkg(id) || {};
    if (item.materialAnchor) continue;
    const all = evidence.get(id) || [], exclusive = exclusives.get(id);
    const detail = injected.get(id) || blocked.get(id) || empty.get(id) || duplicate.get(id) || recognized.get(id) || {};
    const fragment = data.materialLibrary?.fragments?.[item.materialFragmentId || all[0]?.id];
    const kind = exclusive || item.placeExclusive ? 'exclusive' : (fragment || all.length || item.materialFragmentId || id.startsWith('LJ_FRAGMENT_') || id.startsWith('LJ_MAT_')) ? 'material' :
      (item.placeId || detail.placeId) ? 'place' : 'legacy';
    const selection = selected.get(id);
    const relevant = all.filter(e => e.attached || e.keyword || e.conditionsMatched === true);
    const directEvidence = relevant.find(e => e.keyword) || relevant.find(e => e.attached);
    const eligibleBlock = relevant.find(e => e.blocker && e.reason !== 'alternate_version');
    const directBlock = Boolean(detail.conditionsMatched || detail.attached || detail.keyword || detail.trigger && detail.source);
    const denied = exclusive?.blocker || (exclusive?.reason === 'disabled' ? 'exclusive_off' : null);
    let ev = exclusive || directEvidence || relevant[0] || {}, status;
    if (injected.has(id)) {
      status = 'injected';
      if (selection) ev = all.find(e => e.entityId === selection.entityId && e.keyword === selection.keyword &&
        e.allowed !== false && e.conditionsMatched) || ev;
    } else if (eligibleBlock || denied || (blocked.has(id) && (kind !== 'material' || relevant.length || !all.length && directBlock))) {
      status = 'closed'; ev = eligibleBlock || ev;
    } else if ((empty.has(id) && (!all.length || relevant.length)) || relevant.some(e => e.reason === 'empty_body') || exclusive?.reason === 'empty_body') {
      status = 'empty';
    } else if (duplicate.has(id) || exclusive || directEvidence || relevant.some(e => e.reason === 'alternate_version' || e.reason === 'pending_condition' || e.reason === 'no_phase_text') || (!all.length && recognized.has(id))) {
      status = 'unmet';
      if (duplicate.has(id)) ev = {...ev,reason:'duplicate_body'};
    } else continue;
    const placeId = exclusive?.placeId || item.canonicalPlaceId || item.placeId || detail.placeId || '';
    const point = points.get(placeId);
    const layer = ev.layer || item.layer || detail.layer || exclusive?.channel || fragment?.layer;
    const rawBlocker = eligibleBlock?.blocker || denied || point?.blocker || detail.blocker || '';
    const path = (kind === 'place' || kind === 'exclusive' ? point?.controlGroupIds : null) ||
      ev.controlGroupIds || detail.controlGroupIds || item.controlGroupIds || [];
    const name = detail.displayName || exclusive?.title || item.displayName || fragment?.title || placeName(placeId) || id;
    const row = {id,name,kind,layer,status,placeId,path,rawBlocker,custom:Boolean(detail.customText),isMaterial:kind==='material',
      exclusiveId:exclusive?.id || '',boundPlaceId:(ev.attached || ev.blocker === 'binding_off') ? ev.entityId || placeId : '',
      bindingCategoryId:fragment?.categoryId || '',fragmentId:fragment?.id || item.materialFragmentId || ''};
    emit(row,detail,ev,fragment,selection);
    // A second location may have paused its own binding while the same text was used elsewhere.
    const shownBindings = new Set(row.status === 'closed' && row.rawBlocker === 'binding_off' ? [row.boundPlaceId] : []);
    for (const binding of relevant) {
      if (!binding.attached || !binding.entityId || binding.blocker !== 'binding_off' || shownBindings.has(binding.entityId)) continue;
      shownBindings.add(binding.entityId);
      emit({...row,status:'closed',rawBlocker:'binding_off',boundPlaceId:binding.entityId},detail,binding,fragment);
    }
  }
  for (const [status, places] of [['closed',d.blockedPlaces || []],['injected',d.emittedPlaces || []]]) {
    for (const point of places) {
      const placeId = point.placeId, match = direct.get(placeId) || {};
      emit({id:'place:'+placeId,name:point.displayName || placeName(placeId) || placeId,kind:'place',status,placeId,layer:point.layer,
        path:point.controlGroupIds || [],rawBlocker:point.blocker || ''}, {...point,...match},match);
    }
  }
  for (const branch of branches.values()) {
    branch.count = branch.affected.size;
    if (branch.adminId || branch.rawBlocker === 'named_places_off') {
      const first = [...branch.names][0];
      branch.reason = '「'+branch.label+'」全组地点开关已关闭，'+(first ? '拦下了「'+first+'」'+(branch.names.size>1?'等地点':'')+'的资料' : '本轮没有带出这支的地点资料');
    } else {
      const matched = branch.matched.size, attached = branch.count - matched;
      branch.reason = '整个「'+branch.label+'」分支已关闭，'+(matched ? '拦下了本轮原本符合的 '+matched+' 段内容' : '')+
        (matched && attached ? '，另有 ' : '')+(attached ? attached+' 项与本轮地点或聊天直接相关' : '');
    }
    delete branch.affected; delete branch.matched; delete branch.names; delete branch.label;
  }
  return rows;
}
