import { canonicalPlaceContext } from './place-identities.js';
import { expandInternalPlaces, isBuilding, isFloorSection, isPlaceContainer, normalizePlaceExpansion } from './place-expansion-options.js';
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
export function placeTextBlockReason(settings, place, fallbackAdminPath = []) {
  if (settings.masterEnabled === false) return 'master_off';
  if (settings.namedPlaceBodiesEnabled === false) return 'named_places_off';
  const path = placeTextAdminPath(place, fallbackAdminPath);
  const blockedGroup = path.map(administrativePlaceGroupId).find(id => settings.groups?.[id] === false);
  if (blockedGroup) return 'control_group_off:' + blockedGroup;
  if (settings.placeSwitches?.[place?.id || place?.placeId] === false) return 'package_off';
  return null;
}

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
    return [{placeId:entity.id,displayName:entity.name || entity.label,adminPath:path,adminNames,controlGroupIds:path.map(administrativePlaceGroupId),blocker}];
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
    const chain = ancestorsWithDepth.map(entry => entry.entity);
    const materialParents = ancestorsWithDepth.filter(entry => entry.depth <= 2).map(entry => entry.entity);
    for (const row of [...materialParents.slice().reverse(), entity])
      materialContexts.set(row.id, { entity: row, attachedOnly: !directIds.has(row.id) });
    const blocker = placeTextBlockReason(settings, entity);
    if (blocker) placeTextBlockers.set(entity.id, blocker);
    const showPlaceText = !blocker;
    if (!showPlaceText || explicitAdminIds.has(entity.id)) return { entity, materialParents, showPlaceText, administrativePlace: explicitAdminIds.has(entity.id) };
    const large = entity.livingAreaRole === 'large' ? entity : chain.find(row => row.livingAreaRole === 'large');
    const directParents = parents(entity);
    const displayParents = [];
    const seen = new Set([entity.id]);
    const limit = {off: 0, building: 1, street: 2, area: 3}[expansion.parentScope];
    let generation = directParents;
    for (let depth = 1; depth <= limit && generation.length; depth++) {
      const next = [];
      for (const row of generation) {
        if (seen.has(row.id)) continue;
        seen.add(row.id);
        if (expansion.parentScope === 'building' && !isBuilding(row) || expansion.parentScope === 'street' && row.livingAreaRole === 'large') continue;
        displayParents.push(row);
        if (!(row.livingAreaRole === 'large' || expansion.parentScope === 'street' && row.livingAreaRole === 'small')) next.push(...parents(row));
      }
      generation = next;
    }
    let omitted = false;
    function select(scope, candidates, internal) {
      if (!peerPlans.has(scope)) {
        const selected = selectPeerPlaces(candidates.filter(row => !directIds.has(row.id) && !placeTextBlockReason(settings, row)), {
          settings, internalLimit: internal ? expansion.memberPerCategory : undefined,
          totalLimit: internal ? expansion.memberLimit : expansion.peerLimit, introducedOnly: expansion.listStyle === 'introduced',
          favoritePlaceIds: settings.favoritePlaceIds, hiddenPlaceIds: settings.hiddenPlaceIds, data,
          cache: selectionCache[scope] ||= {}, ...(typeof options.random === 'function' ? { random: options.random } : {}),
        });
        peerPlans.set(scope, { parentId: scope, ...selected });
      }
      const plan = peerPlans.get(scope);
      if (expansion.showOmitted && plan.groups.some(g => g.quota > 0 && g.candidateIds.length > g.selectedIds.length)) omitted = true;
      return plan.rows;
    }
    let members = [];
    if (expandInternalPlaces(entity, expansion) && expansion.memberLimit) {
      let candidates = children(entity);
      if (candidates.length && candidates.every(isFloorSection)) {
        const deeper = unique(candidates.flatMap(children)).filter(row => !isFloorSection(row));
        if (deeper.length) candidates = deeper;
      }
      members = select('in:' + entity.id, candidates, true);
    }
    const peerLists = [], peerIntroIds = new Set();
    if (expansion.peers && expansion.peerLimit && (!isPlaceContainer(entity) || expansion.containerPeers && isBuilding(entity))) {
      const owners = directParents.map(parent => ({ parent, children: children(parent).filter(row => !row.livingAreaRole) }));
      const scope = directParents.map(row => row.id).sort().join('|');
      const selected = select('out:' + scope, unique(owners.flatMap(owner => owner.children)), false);
      for (const row of selected.filter(row => placeIntroduction(row, data).trim()).slice(0, expansion.peerSummaries)) peerIntroIds.add(row.id);
      const assigned = new Set();
      for (const {parent, children: own} of owners) {
        const ids = new Set(own.map(row => row.id));
        const peers = selected.filter(row => ids.has(row.id) && !assigned.has(row.id));
        for (const row of peers) assigned.add(row.id);
        if (peers.length) peerLists.push({ parent, peers });
      }
    }
    const largeParents = relatives(large, 'within');
    const peerAreas = large && settings.expandPeerLivingAreas && expansion.parentScope !== 'off'
      ? (largeParents.length ? unique(largeParents.flatMap(children)) : Object.values(rows).filter(row => row.adminNodeId === large.adminNodeId))
        .filter(row => row.livingAreaRole === 'large' && row.id !== large.id && !directIds.has(row.id)) : [];
    return { entity, omitted, members, peerLists, peerIntroIds, displayParents, peerAreas, materialParents, showPlaceText };
  });
  return { entries, directIds, expansion, placeTextBlockers, placeTextSettings: {
    masterEnabled: settings.masterEnabled, namedPlaceBodiesEnabled: settings.namedPlaceBodiesEnabled,
    groups: settings.groups, placeSwitches: settings.placeSwitches,
  }, hiddenPlaceIds: normalizeHiddenPlaceIds(settings.hiddenPlaceIds), materialContexts: [...materialContexts.values()],
    peerSelections: [...peerPlans.values()].map(({ parentId, groups }) => ({ parentId, groups })) };
}

// LJ-SPACE-OUTPUT-20261103: introductions, owned material and peer references retain their own spatial meaning.
export function renderLivingAreaExpansion(data, plan, packages, materialResult) {
  const hidden = new Set(plan.hiddenPlaceIds || []);
  const visible = row => row && !isHiddenPlace(row, hidden, data);
  const visiblePlaceText = row => visible(row) && !placeTextBlockReason(plan.placeTextSettings, row);
  const identity = id => canonicalPlaceContext(id, data)?.id || id;
  const packageMap = new Map(packages.map(item => [item.id, item]));
  const selections = materialResult.diagnostics.selected || [];
  const attachedIds = new Set(selections.filter(row => row.attached).map(row => row.packageId));
  const globalIds = new Set(selections.filter(row => (row.regional || row.keyword || row.calendar) && !attachedIds.has(row.packageId)).map(row => row.packageId));
  const attached = new Map();
  for (const row of selections) if (row.attached) {
    if (!attached.has(row.entityId)) attached.set(row.entityId, []);
    attached.get(row.entityId).push(row.packageId);
  }
  const directPackages = new Map();
  for (const item of packages) if (item.placeId && !item.materialFragmentId && plan.directIds.has(identity(item.placeId))) {
    const id = identity(item.placeId);
    if (!directPackages.has(id)) directPackages.set(id, []);
    directPackages.get(id).push(item.id);
  }
  const placedIds = new Set(), emittedIds = new Set(), duplicateIds = new Set(), detailedIds = new Set(), content = new Map();
  const placedMaterials = [], emittedOwnBodies = new Set();
  const reserve = item => {
    const body = String(item?.body || '').trim();
    if (!body) return '';
    if (emittedIds.has(item.id)) { duplicateIds.add(item.id); return ''; }
    emittedIds.add(item.id); return body;
  };
  for (const item of packages) if (globalIds.has(item.id) || !item.placeId && !item.materialFragmentId) reserve(item);
  for (const { entity, climateOnly } of plan.materialContexts) {
    if (climateOnly) continue;
    const direct = directPackages.get(entity.id) || [], bound = attached.get(entity.id) || [];
    const isEvent = id => packageMap.get(id)?.layer === 'EV';
    const isExclusive = id => Boolean(packageMap.get(id)?.placeExclusive);
    if (direct.some(id => !isEvent(id) && String(packageMap.get(id)?.body || '').trim())) detailedIds.add(entity.id);
    content.set(entity.id, [...new Set([
      ...direct.filter(id => !isEvent(id) && !isExclusive(id)),
      ...direct.filter(id => !isEvent(id) && isExclusive(id)),
      ...bound.filter(id => !isEvent(id)),
      ...bound.filter(isEvent),
      ...direct.filter(isEvent),
    ])].filter(id => !globalIds.has(id)));
  }
  const takeContent = row => {
    const bodies = [];
    for (const id of content.get(row.id) || []) {
      const body = reserve(packageMap.get(id));
      if (!body) continue;
      placedIds.add(id);
      const item=packageMap.get(id);
      if (item.materialFragmentId) placedMaterials.push({ packageId: id, entityId: row.id });
      else if (item.placeId && !item.placeExclusive && !item.materialAnchor) emittedOwnBodies.add(row.id);
      bodies.push(body);
    }
    content.delete(row.id);
    return bodies.join('\n\n');
  };
  const adminNodes = data.canonicalPlaceContexts?.adminNodes || {};
  const adminTitle = row => {
    const node = adminNodes[row.adminNodeId || row.adminPath?.at(-1)];
    if (!node) return '';
    const parent = adminNodes[node.parentId];
    return (parent && visible(parent) && /(?:city|municipality)/.test(parent.kind || '') ? parent.name || parent.label || '' : '') + (visible(node) ? node.name || node.label || '' : '');
  };
  const options = plan.expansion || normalizePlaceExpansion(), output = [], blocks = new Map(), displayedAdmins = new Set();
  function block(row, heading = false, introduction = undefined) {
    let entry = blocks.get(row.id);
    if (!entry) {
      entry = { row, body: takeContent(row), heading: false, introduction: '', lists: [], listed: new Set() };
      blocks.set(row.id, entry); output.push(entry);
    }
    entry.heading ||= heading;
    if (introduction !== undefined) entry.introduction = introduction;
    return entry;
  }
  function appendList(entry, rows, introIds) {
    const upper = [], lower = new Map(), lines = [];
    for (const row of rows) {
      if (entry.listed.has(row.id) || !visiblePlaceText(row)) continue;
      entry.listed.add(row.id);
      const name = row.name || row.label, summary = introIds.has(row.id) && placeIntroduction(row, data).trim();
      if (summary) upper.push(name + '：' + summary);
      else {
        const type = placeReferenceType(row);
        if (options.listStyle === 'lines') lines.push(name + '（' + type + '）');
        else { if (!lower.has(type)) lower.set(type, []); lower.get(type).push(name); }
      }
    }
    const text = [...upper, ...[...lower].map(([type, names]) => type + '：' + names.join('、')), ...lines].join('\n');
    if (text) entry.lists.push(text);
  }
  for (const entry of plan.entries) {
    const { entity, materialParents } = entry;
    if (!entry.showPlaceText) {
      for (const row of [...materialParents.slice().reverse(), entity]) if (content.get(row.id)?.length) block(row);
      continue;
    }
    const title = adminTitle(entity);
    if (title && !displayedAdmins.has(title)) { displayedAdmins.add(title); output.push('### ' + title); }
    if (entry.administrativePlace) {
      if (content.get(entity.id)?.length) block(entity, true);
      continue;
    }
    const allowed = new Set(entry.displayParents.filter(row => visiblePlaceText(row) && placeIntroduction(row, data).trim())
      .slice(0, options.parentSummaries).map(row => row.id));
    for (const row of entry.displayParents.slice().reverse()) {
      if (!plan.directIds.has(row.id) && visiblePlaceText(row)) block(row, true, allowed.has(row.id) ? placeIntroduction(row, data).trim() : undefined);
    }
    for (const row of materialParents.slice().reverse()) {
      if (!plan.directIds.has(row.id) && content.get(row.id)?.length) block(row);
    }
    if (entry.peerAreas.length) {
      const names = entry.peerAreas.filter(visiblePlaceText).map(row => row.name || row.label);
      if (names.length) {
        const text = '【周边街区】\n' + entry.peerAreas.filter(visiblePlaceText).map(row => {
          const summary = placeIntroduction(row, data).trim();
          return summary ? (row.name || row.label) + '：' + summary : row.name || row.label;
        }).join('\n');
        if (!output.includes(text)) output.push(text);
      }
    }
    for (const {parent, peers} of entry.peerLists) {
      const headingRow = visiblePlaceText(parent) && (entry.displayParents.some(row => row.id === parent.id) || plan.directIds.has(parent.id))
        ? parent : { id: 'nearby:' + parent.id, name: '附近地点' };
      appendList(block(headingRow, true), peers, entry.peerIntroIds);
    }
    const showSummary = options.currentSummary === 'always' || options.currentSummary === 'withoutBody' && !detailedIds.has(entity.id);
    const own = block(entity, true, showSummary && visiblePlaceText(entity) ? placeIntroduction(entity, data).trim() : '');
    const memberIntros = new Set(entry.members.filter(row => placeIntroduction(row, data).trim()).slice(0, options.memberSummaries).map(row => row.id));
    appendList(own, entry.members, memberIntros);
    if (entry.omitted) own.lists.push('还有未列出的地点。');
  }
  const emittedPlaces = [];
  const sections = output.map(entry => {
    if (typeof entry === 'string') return entry;
    const {row, heading, body, introduction, lists} = entry;
    const name = row.name || row.label, showTitle = (heading || body) && name && visible(row);
    const title = showTitle ? '【' + name + '】' + (introduction ? '：' + introduction : '') : '';
    const repeatedTitle = '【' + name + '】\n';
    const bodyText = title && body.startsWith(repeatedTitle) ? body.slice(repeatedTitle.length).trimStart() : body;
    const contents = [bodyText, ...lists].filter(Boolean).join('\n\n');
    if (showTitle && plan.directIds.has(row.id) && visiblePlaceText(row)) {
      const hasBody=Boolean(bodyText && emittedOwnBodies.has(row.id)), hasIntroduction=Boolean(introduction), hasReferences=lists.length>0;
      if (hasBody || hasIntroduction || hasReferences) emittedPlaces.push({placeId:row.id,displayName:name,hasBody,hasIntroduction,hasReferences});
    }
    return title && contents ? title + (bodyText ? '\n\n' : '\n') + contents : title || contents;
  }).filter(Boolean);
  return { text: sections.join('\n\n'), placedPackageIds: [...placedIds], duplicatePackageIds: [...duplicateIds], emittedPackageIds: [...emittedIds], placedMaterials, emittedPlaces };
}
