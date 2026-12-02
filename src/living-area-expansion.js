import { flattenPromptProse, promptItemLine, promptObject } from './prompt-prose.js';
import { canonicalPlaceContext } from './place-identities.js';
import { expandInternalPlaces, logicalRelatives, isSpatialShell, isPlaceContainer, normalizePlaceExpansion } from './place-expansion-options.js';
import { placeReferenceType, placeIntroduction } from './place-metadata.js';
import { selectPeerPlaces } from './peer-place-selection.js';
import { isHiddenPlace, normalizeHiddenPlaceIds } from './place-hidden.js';
import { isSpatialPlace } from './place-admin-context.js';

// LJ-HIERARCHY-LISTS-20261130: attached text follows its original two parent levels independently of the visible lists.
// LJ-MATERIAL-SCOPE-20261103: identity, two spatial parents for bindings, and place text have separate scopes.
// LJ-031: owned place prose uses one administrative group per node, regardless of material layer.
export const administrativePlaceGroupId = adminNodeId => 'LJ_ADMIN_PLACE_' + String(adminNodeId);
const administrativeId = value => typeof value === 'string' ? value : value?.id;
export function placeTextAdminPath(place, fallbackAdminPath = []) {
  return [...new Set([...(place?.adminPath?.length ? place.adminPath : fallbackAdminPath), place?.adminNodeId, place?.administrativeNodeId].map(administrativeId).filter(Boolean))];
}
// LJ-R22-PLACE-SWITCH: the channel controls spatial context; the individual switch controls only its prose.
export function placeChannelLayer(place, explicitLayer) {
  if (explicitLayer === 'IN' || explicitLayer === 'EX') return explicitLayer;
  const types = [place?.materialTypeId, place?.classificationId, place?.typeId, ...(place?.typePathIds || [])];
  return types.some(id => /^(?:in\.|layer:IN(?:$|[.:/]))/i.test(id)) ? 'IN' : 'EX';
}
export function placeTextGroupBlockReason(settings, place, fallbackAdminPath = [], explicitLayer) {
  if (settings.masterEnabled === false) return 'master_off';
  const layer = placeChannelLayer(place, explicitLayer);
  if (settings.layers?.[layer] === false) return 'layer_off';
  const root = 'LJ_MATERIAL_LAYER_' + layer;
  if (settings.groups?.[root] === false) return 'control_group_off:' + root;
  if (settings.namedPlaceBodiesEnabled === false) return 'named_places_off';
  const path = placeTextAdminPath(place, fallbackAdminPath);
  const blockedGroup = path.map(administrativePlaceGroupId).find(id => settings.groups?.[id] === false);
  if (blockedGroup) return 'control_group_off:' + blockedGroup;
  return null;
}
export function placeOwnBodyBlockReason(settings, place, fallbackAdminPath = [], explicitLayer) {
  return placeTextGroupBlockReason(settings, place, fallbackAdminPath, explicitLayer)
    || (settings.placeSwitches?.[place?.id || place?.placeId] === false ? 'package_off' : null);
}
export const placeTextBlockReason = placeOwnBodyBlockReason;

export function blockedPlaceDiagnostics(data, plan) {
  if (!plan?.placeTextBlockers?.size) return [];
  const nodes = new Map(Object.values(data.adminNodes || {}).map(node=>[node.id || node.adminNodeId,node]));
  return plan.entries.flatMap(({entity}) => {
    const blocker=plan.placeTextBlockers.get(entity.id);
    if (!blocker) return [];
    const path=placeTextAdminPath(entity), localNodes=[...(entity.adminNodes || []),...(entity.adminPath || []).filter(n=>typeof n==='object')];
    const adminNames=path.map(id=>{
      const node=localNodes.find(n=>n.id===id) || data.canonicalPlaceContexts?.adminNodes?.[id] || nodes.get(id);
      return node?.name || node?.label || node?.nameJa || null;
    });
    return [{placeId:entity.id,layer:placeChannelLayer(entity),displayName:entity.name || entity.label,adminPath:path,adminNames,controlGroupIds:path.map(administrativePlaceGroupId),blocker}];
  });
}

export function createLivingAreaExpansion(data, directPlaceIds, settings, options = {}) {
  const contexts = data.canonicalPlaceContexts || {}, rows = contexts.rows || {};
  const resolve = id => canonicalPlaceContext(id, data) || rows[id];
  const unique = values => [...new Map(values.filter(Boolean).map(row => [row.id, row])).values()];
  const eligible = row => isSpatialPlace(row, contexts.adminNodes);
  const relatives = (row, kind) => unique((row?.related || []).filter(edge => edge.kind === kind).map(edge => resolve(edge.id)));
  const parents = row => relatives(row, 'within').filter(eligible);
  const children = row => relatives(row, 'contains').filter(eligible);
  const ancestors = row => {
    const found = [], seen = new Set([row.id]), queue = parents(row).map(entity => ({ entity, depth: 1 }));
    while (queue.length) {
      const entry = queue.shift(), parent = entry.entity;
      if (seen.has(parent.id)) continue;
      seen.add(parent.id);
      found.push(entry);
      queue.push(...parents(parent).map(entity => ({ entity, depth: entry.depth + 1 })));
    }
    return found;
  };
  const expansion = normalizePlaceExpansion(settings.placeExpansion);
  const explicitAdminIds = new Set(options.explicitAdministrativePlaceIds || []);
  const subjects = settings.masterEnabled ? unique(directPlaceIds.map(resolve)).filter(row => eligible(row) || explicitAdminIds.has(row.id)) : [];
  const directIds = new Set(subjects.map(row => row.id)), materialContexts = new Map();
  const placeTextBlockers = new Map();
  const peerPlans = new Map(), selectionCache = options.peerPlaceSelectionCache || {};
  const entries = subjects.map(entity => {
    const ancestorsWithDepth = ancestors(entity);
    const up = row => logicalRelatives(row, parents, isSpatialShell), down = row => logicalRelatives(row, children, isSpatialShell);
    const level1 = up(entity), level2 = unique(level1.flatMap(up)), level3 = unique(level2.flatMap(up));
    const level4 = unique(level3.flatMap(up));
    const materialParents = unique([...level1, ...level2]);
    for (const row of [...materialParents.slice().reverse(), entity])
      materialContexts.set(row.id, { entity: row, attachedOnly: !directIds.has(row.id) });
    const blocker = placeTextGroupBlockReason(settings, entity);
    if (blocker) placeTextBlockers.set(entity.id, blocker);
    const showPlaceText = !blocker;
    if (!showPlaceText || explicitAdminIds.has(entity.id)) return { entity, materialParents, showPlaceText, administrativePlace: explicitAdminIds.has(entity.id) };
    const buildingParent = level1.some(row => !row.livingAreaRole && isPlaceContainer(row));
    const outer = unique([...level3, ...(buildingParent ? level4 : [])]).filter(row => row.livingAreaRole === 'large');
    const displayParents = unique([
      ...(expansion.parentEnabled ? level1 : []), ...(expansion.grandparentEnabled ? level2 : []),
      ...(expansion.outerAreaEnabled ? outer : []),
    ]).filter(row => row.id !== entity.id);
    for (const row of displayParents) {
      if (!materialContexts.has(row.id)) materialContexts.set(row.id, {entity:row, attachedOnly:!directIds.has(row.id)});
    }
    const parentRoles = new Map();
    for (const [depth, rows] of [level1, level2, level3, level4].entries()) {
      for (const row of rows) {
        if (parentRoles.has(row.id)) continue;
        const role = row.livingAreaRole === 'small' ? (depth === 0 || buildingParent && depth === 1 ? '所属片区' : '上级区域') : row.livingAreaRole === 'large' ?
          (depth >= 2 && !buildingParent || depth >= 3 ? '周边大圈' : '上级区域') :
          isPlaceContainer(row) ? '所在场所' : ['所属片区','上级区域','周边大圈','周边大圈'][depth];
        parentRoles.set(row.id, role);
      }
    }
    const parentIntroIds = new Set([
      ...(expansion.parentEnabled && expansion.parentSummary ? level1 : []),
      ...(expansion.grandparentEnabled && expansion.grandparentSummary ? level2 : []),
    ].map(row => row.id));
    const listed = new Set([...directIds, ...ancestorsWithDepth.map(entry => entry.entity.id)]);
    let omitted = false;
    function select(scope, candidates, totalLimit, internalLimit) {
      const selected = selectPeerPlaces(unique(candidates).filter(row => !listed.has(row.id) && !placeTextGroupBlockReason(settings, row)), {
        settings, totalLimit, internalLimit, introducedOnly: expansion.onlyIntroducedOrFavorite,
        favoritePlaceIds: settings.favoritePlaceIds, hiddenPlaceIds: settings.hiddenPlaceIds, data,
        cache: selectionCache[scope] ||= {}, ...(typeof options.random === 'function' ? { random: options.random } : {}),
      });
      peerPlans.set(scope, {parentId: scope, ...selected});
      if (expansion.showOmitted && selected.groups.some(g => g.quota > 0 && g.candidateIds.length > g.selectedIds.length)) omitted = true;
      for (const row of selected.rows) listed.add(row.id);
      return selected.rows;
    }
    const members = expandInternalPlaces(entity, expansion) && expansion.memberLimit
      ? select('in:' + entity.id, down(entity), expansion.memberLimit, expansion.memberPerCategory) : [];
    const peerLists = [], peerIntroIds = new Set();
    function siblings(prefix, owners, limit, summaries) {
      if (!owners.length || !limit) return;
      const selected = select(prefix + owners.map(x => x.parent.id).sort().join('|'),
        owners.flatMap(x => x.candidates), limit);
      for (const row of selected.filter(row => placeIntroduction(row, data).trim()).slice(0, summaries)) peerIntroIds.add(row.id);
      const assigned = new Set();
      for (const {parent, candidates} of owners) {
        const ids = new Set(candidates.map(row => row.id));
        const peers = selected.filter(row => ids.has(row.id) && !assigned.has(row.id));
        for (const row of peers) assigned.add(row.id);
        if (peers.length) peerLists.push({parent, peers});
      }
    }
    if (expansion.peers && (!isPlaceContainer(entity) || expansion.containerPeers)) {
      siblings('out:', level1.map(parent => ({parent, candidates: down(parent).filter(row => expansion.containerPeers || !row.livingAreaRole)})),
        expansion.peerLimit, expansion.peerSummaries);
    }
    function adjacentNodes(parent) {
      const owners = up(parent);
      if (owners.length) return owners.flatMap(down);
      return parent.livingAreaRole === 'large' && parent.adminNodeId
        ? Object.values(rows).filter(row => row.livingAreaRole === 'large' && row.adminNodeId === parent.adminNodeId) : [];
    }
    if (expansion.parentEnabled && expansion.parentPeersEnabled) siblings('p1:',
      level1.map(parent => ({parent, candidates: adjacentNodes(parent)})), expansion.parentPeerLimit, expansion.parentPeerSummaries);
    if (expansion.grandparentEnabled && expansion.grandparentPeersEnabled) siblings('p2:',
      level2.map(parent => ({parent, candidates: adjacentNodes(parent)})), expansion.grandparentPeerLimit, expansion.grandparentPeerSummaries);
    return { entity, omitted, members, peerLists, peerIntroIds, parentIntroIds, displayParents, parentRoles, ancestors: ancestorsWithDepth.map(item => item.entity).filter(row => !isSpatialShell(row)), materialParents, showPlaceText };
  });
  return { entries, directIds, expansion, preferRegional: ['nature_full','all','custom'].includes(settings.tnAutoRegional?.mode), placeTextBlockers, placeTextSettings: {
    masterEnabled: settings.masterEnabled, layers: settings.layers, namedPlaceBodiesEnabled: settings.namedPlaceBodiesEnabled,
    groups: settings.groups, placeSwitches: settings.placeSwitches,
  }, hiddenPlaceIds: normalizeHiddenPlaceIds(settings.hiddenPlaceIds), materialContexts: [...materialContexts.values()],
    peerSelections: [...peerPlans.values()].map(({ parentId, groups }) => ({ parentId, groups })) };
}

// LJ-R23-P3: choose a single owner for each package before arranging subjects and their surroundings.
export function renderLivingAreaExpansion(data, plan, packages, materialResult) {
  const hidden = new Set(plan.hiddenPlaceIds || []);
  const visible = row => row && !isHiddenPlace(row, hidden, data);
  const textVisible = row => visible(row) && !placeTextGroupBlockReason(plan.placeTextSettings, row);
  const library = data.materialLibrary;
  const selections = new Map();
  for (const row of materialResult.diagnostics.selected || []) {
    if (!selections.has(row.packageId)) selections.set(row.packageId, []);
    selections.get(row.packageId).push(row);
  }
  const blocks = new Map(), emittedIds = new Set(), placedIds = new Set(), duplicateIds = new Set(), placedMaterials = [], emittedPlaces = [];
  function block(row) {
    if (!blocks.has(row.id)) blocks.set(row.id, {row, own:[], attachments:[], types:new Map(), lists:new Map(), intro:'', context:'', show:false});
    return blocks.get(row.id);
  }
  for (const {entity, climateOnly} of plan.materialContexts) if (!climateOnly) block(entity);
  const directAncestorIds = new Set(plan.entries.flatMap(entry => (entry.ancestors || []).filter(row => plan.directIds.has(row.id)).map(row => row.id)));
  for (const item of packages) {
    if (!String(item.body || '').trim() || emittedIds.has(item.id)) continue;
    const hits = selections.get(item.id) || [];
    let owner, type = false;
    if (item.materialFragmentId) {
      if (!(plan.preferRegional && hits.some(hit => hit.regional))) {
        const bound = hits.filter(hit => hit.attached && blocks.has(hit.entityId));
        if (new Set(bound.map(hit => hit.entityId)).size > 1) duplicateIds.add(item.id);
        const hit = bound.find(hit => plan.directIds.has(hit.entityId) && !directAncestorIds.has(hit.entityId)) || bound[0];
        if (hit) { owner = blocks.get(hit.entityId); type = hit.typeReference; }
      }
    } else if (item.placeId) {
      owner = blocks.get(canonicalPlaceContext(item.placeId, data)?.id || item.placeId);
      if (owner && !item.placeExclusive && !plan.directIds.has(owner.row.id)) owner = null;
    }
    if (!owner) {
      if (hits.some(hit => hit.regional || hit.keyword || hit.calendar) || (!item.placeId && !item.materialFragmentId)) emittedIds.add(item.id);
      continue;
    }
    emittedIds.add(item.id); placedIds.add(item.id);
    if (item.materialFragmentId) placedMaterials.push({packageId:item.id, entityId:owner.row.id});
    if (type) {
      const category = library?.categories?.[item.categoryId]?.name || item.promptHeading?.title || item.displayName;
      if (!owner.types.has(category)) owner.types.set(category, []);
      owner.types.get(category).push(item);
    } else if (item.materialFragmentId || item.placeExclusive) owner.attachments.push(item);
    else if (!item.materialAnchor) owner.own.push(item);
  }
  const adminNodes = data.canonicalPlaceContexts?.adminNodes || {};
  const adminName = row => {
    const node = adminNodes[row.adminNodeId || row.adminPath?.at(-1)];
    if (!node || !visible(node)) return '';
    const parent = adminNodes[node.parentId];
    return (parent && visible(parent) && /(?:city|municipality)/.test(parent.kind || '') ? parent.name || parent.label || '' : '') + (node.name || node.label || '');
  };
  const pathFor = (row, ancestors) => [...new Set([adminName(row), ...ancestors.filter(visible).slice().reverse().map(parent => parent.name || parent.label)])]
    .filter(name => name && name !== row.name).join(' › ');
  const direct = new Set(), nearby = new Set(), listed = new Set();
  const memberLabel = '下属地点';
  function addList(target, label, rows, introIds) {
    if (!target.lists.has(label)) target.lists.set(label, []);
    for (const row of rows) {
      if (listed.has(row.id) || !textVisible(row)) continue;
      listed.add(row.id);
      const intro = introIds.has(row.id) && placeIntroduction(row, data).trim();
      target.lists.get(label).push({row, intro});
    }
  }
  const hasText = target => target.own.length || target.attachments.length || target.types.size;
  for (const entry of plan.entries) {
    const {entity} = entry, target = block(entity);
    if (directAncestorIds.has(entity.id)) nearby.add(target);
    else direct.add(target);
    if (!entry.showPlaceText || entry.administrativePlace) {
      target.show ||= Boolean(hasText(target));
      for (const parent of entry.materialParents) {
        const entryBlock = block(parent);
        if (hasText(entryBlock) && !plan.directIds.has(parent.id)) nearby.add(entryBlock);
      }
      continue;
    }
    target.show = true;
    if (!directAncestorIds.has(entity.id)) target.context = pathFor(entity, entry.ancestors || []);
    const summary = plan.expansion.currentSummary;
    target.intro = (summary === 'always' || summary === 'withoutBody' && !target.own.length) && textVisible(entity) ? placeIntroduction(entity, data).trim() : '';
    for (const parent of [...entry.displayParents, ...entry.materialParents]) {
      const other = block(parent);
      if (plan.directIds.has(parent.id) && !directAncestorIds.has(parent.id)) continue;
      if (entry.displayParents.includes(parent) && textVisible(parent)) {
        other.show = true;
        if (entry.parentIntroIds.has(parent.id)) other.intro = placeIntroduction(parent, data).trim();
      }
      if (!other.show && !hasText(other)) continue;
      other.context ||= entry.parentRoles.get(parent.id) || '';
      nearby.add(other);
    }
    for (const {parent, peers} of entry.peerLists) {
      let group = block(parent);
      if (!group.show || !textVisible(parent)) group = block({id:'nearby:' + parent.id, name:'附近地点'});
      group.show = true;
      if (!direct.has(group)) nearby.add(group);
      const role = entry.parentRoles.get(parent.id);
      const label = role === '周边大圈' ? '邻近大圈' : role === '上级区域' ? '相邻片区与场所' : '邻近场所';
      addList(group, label, peers, entry.peerIntroIds);
    }
    const intros = new Set(entry.members.filter(row => placeIntroduction(row, data).trim()).slice(0, plan.expansion.memberSummaries).map(row => row.id));
    addList(target, memberLabel, entry.members, intros);
    target.omitted ||= entry.omitted;
  }
  // LJ-R23-P4: retain the introduction quota, then group the remaining names by their recorded use.
  function renderList(label, rows) {
    if (!rows.length) return '';
    const lines = [], byType = new Map();
    for (const {row, intro} of rows) {
      const name = row.name || row.label;
      if (intro) lines.push('  - ' + name + '：' + flattenPromptProse(intro).replace(/[。．]+$/u,''));
      else {
        let type = row.livingAreaRole === 'small' ? '其余片区' : row.livingAreaRole === 'large' ? '其余大圈' : placeReferenceType(row);
        if (!type || /^(?:地点|其他|其它)$/.test(type)) type = '周边点位';
        if (!byType.has(type)) byType.set(type, []);
        byType.get(type).push(name);
      }
    }
    const concrete = [];
    for (const [type,names] of byType) {
      const group = type + '：' + names.join('、');
      if (type === '其余片区' || type === '其余大圈') continue;
      concrete.push(group);
    }
    if (concrete.length) lines.push('  - ' + concrete.join('；'));
    for (const role of ['其余片区','其余大圈']) if (byType.has(role)) lines.push('  - ' + role + '：' + byType.get(role).join('、'));
    return '- ' + label + '：\n' + lines.join('\n');
  }
  function render(target, requireContent = false) {
    if (!target.show && !hasText(target)) return '';
    const {row} = target, name = row.name || row.label, parts = [];
    if (target.intro) parts.push(flattenPromptProse(target.intro));
    for (const item of target.own) {
      const body = flattenPromptProse(item.body), heading = '【' + name + '】\n';
      parts.push(body.startsWith(heading) ? body.slice(heading.length) : body);
    }
    parts.push(...target.attachments.map(item => promptItemLine(item, library)));
    if (target.own.length) {
      for (const items of target.types.values()) for (const item of items) {
        placedIds.delete(item.id);
        emittedIds.delete(item.id);
      }
    } else for (const [type, items] of target.types) {
      const bodies = items.map(item => flattenPromptProse(item.body)).join('\n');
      parts.push('- [同类参考 · ' + type + ']：' + bodies);
    }
    const lists = [...target.lists].map(([label, rows]) => renderList(label, rows)).filter(Boolean);
    parts.push(...lists);
    // LJ-R24-NEARBY: place hierarchy is already carried by the direct point's breadcrumb.
    if (requireContent && !parts.some(part => part.trim())) return '';
    if (target.omitted) parts.push('还有未列出的地点。');
    if (plan.directIds.has(row.id) && textVisible(row) && (target.own.length || target.intro || lists.length)) {
      emittedPlaces.push({placeId:row.id,displayName:name,hasBody:Boolean(target.own.length),hasIntroduction:Boolean(target.intro),hasReferences:Boolean(lists.length)});
    }
    return promptObject(visible(row) ? name : '', target.context, parts);
  }
  const directText = [...direct].map(row => render(row)).filter(Boolean).join('\n\n');
  const nearbyText = [...nearby].filter(row => !direct.has(row)).map(row => render(row, true)).filter(Boolean).join('\n\n');
  return {text:[directText,nearbyText].filter(Boolean).join('\n\n'), directText, nearbyText, placedPackageIds:[...placedIds], emittedPackageIds:[...emittedIds],
    duplicatePackageIds:[...duplicateIds], placedMaterials:placedMaterials.filter(row => placedIds.has(row.packageId)), emittedPlaces};
}
