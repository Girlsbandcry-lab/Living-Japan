import { canonicalPlaceContext } from './place-identities.js';
import { formatPlaceReference, placeIntroduction } from './place-metadata.js';
import { selectPeerPlaces } from './peer-place-selection.js';
import { isHiddenPlace, normalizeHiddenPlaceIds } from './place-hidden.js';
import { isSpatialPlace } from './place-admin-context.js';

// LJ-DIRECT-STREET-NEIGHBORHOOD: an explicitly matched street or neighborhood can refer to its own direct members.
export function usesDirectMemberScope(row) {
  return row.livingAreaRole === 'small' || (row.kind === 'street' || row.kind === 'neighborhood')
    && (row.related || []).some(edge => edge.kind === 'contains');
}

// LJ-MATERIAL-SCOPE-20261103: identity, two spatial parents for bindings, and place text have separate scopes.
// LJ-031: owned place prose uses one administrative group per node, regardless of material layer.
export const administrativePlaceGroupId = adminNodeId => 'LJ_ADMIN_PLACE_' + String(adminNodeId);
const administrativeId = value => typeof value === 'string' ? value : value?.id;
export function placeTextBlockReason(settings, place, fallbackAdminPath = []) {
  if (settings.masterEnabled === false) return 'master_off';
  if (settings.namedPlaceBodiesEnabled === false) return 'named_places_off';
  const path = [...new Set([...(place?.adminPath?.length ? place.adminPath : fallbackAdminPath), place?.adminNodeId, place?.administrativeNodeId].map(administrativeId).filter(Boolean))];
  const blockedGroup = path.map(administrativePlaceGroupId).find(id => settings.groups?.[id] === false);
  if (blockedGroup) return 'control_group_off:' + blockedGroup;
  if (settings.placeSwitches?.[place?.id || place?.placeId] === false) return 'package_off';
  return null;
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
    const small = entity.livingAreaRole === 'small' ? entity : chain.find(row => row.livingAreaRole === 'small');
    const large = entity.livingAreaRole === 'large' ? entity : chain.find(row => row.livingAreaRole === 'large');
    const directParents = parents(entity);
    const directMemberScope = usesDirectMemberScope(entity);
    const peerCandidates = directMemberScope ? children(entity).filter(row => !row.livingAreaRole)
      : entity.livingAreaRole === 'large' ? []
        : unique(directParents.flatMap(children)).filter(row => row.id !== entity.id && !row.livingAreaRole);
    const parentId = directMemberScope ? entity.id : directParents.map(row => row.id).sort().join('|') || entity.id;
    if (entity.livingAreaRole !== 'large' && !peerPlans.has(parentId)) {
      const selected = selectPeerPlaces(peerCandidates.filter(row => !directIds.has(row.id)), {
        quotas: settings.peerPlaceQuotas, favoritePlaceIds: settings.favoritePlaceIds, hiddenPlaceIds: settings.hiddenPlaceIds, data,
        cache: selectionCache[parentId] ||= {}, ...(typeof options.random === 'function' ? { random: options.random } : {}),
      });
      peerPlans.set(parentId, { parentId, ...selected });
    }
    const peers = peerPlans.get(parentId)?.rows || [];
    const smallAreas = large && entity.livingAreaRole !== 'small' ? children(large).filter(row => row.livingAreaRole === 'small') : [];
    const largeParents = relatives(large, 'within');
    const peerAreas = large && settings.expandPeerLivingAreas
      ? (largeParents.length ? unique(largeParents.flatMap(children)) : Object.values(rows).filter(row => row.adminNodeId === large.adminNodeId))
        .filter(row => row.livingAreaRole === 'large' && row.id !== large.id && !directIds.has(row.id)) : [];
    return { entity, small, large, peers, smallAreas, peerAreas, parent: directParents[0],
      directMemberScope, peerScopeId: parentId, materialParents, showPlaceText };
  });
  return { entries, directIds, placeTextBlockers, placeTextSettings: {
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
  const placedMaterials = [];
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
      if (packageMap.get(id)?.materialFragmentId) placedMaterials.push({ packageId: id, entityId: row.id });
      bodies.push(body);
    }
    content.delete(row.id);
    return bodies.join('\n\n');
  };
  const introducedIds = new Set();
  const takeIntroduction = row => {
    if (!visiblePlaceText(row) || introducedIds.has(row.id) || detailedIds.has(row.id)) return '';
    const intro = placeIntroduction(row, data).trim();
    if (intro) introducedIds.add(row.id);
    return intro;
  };
  const line = row => formatPlaceReference(row, takeIntroduction(row));
  const adminNodes = data.canonicalPlaceContexts?.adminNodes || {};
  const adminTitle = row => {
    const node = adminNodes[row.adminNodeId || row.adminPath?.at(-1)];
    if (!node) return '';
    const parent = adminNodes[node.parentId];
    return (parent && visible(parent) && /(?:city|municipality)/.test(parent.kind || '') ? parent.name || parent.label || '' : '') + (visible(node) ? node.name || node.label || '' : '');
  };
  const sections = [], displayedAdmins = new Set(), displayedLarge = new Set(), displayedNearby = new Set(), displayedPeers = new Set();
  const addContent = (row, { introduction = true, heading = false } = {}) => {
    const body = takeContent(row);
    const intro = introduction ? takeIntroduction(row) : '';
    const text = [intro, body].filter(Boolean).join('\n\n');
    if (!visible(row)) {
      if (body) sections.push(body);
    } else if (body || heading && row.livingAreaRole === 'large' && !plan.directIds.has(row.id)) {
      sections.push('【' + row.name + '】' + (text ? '\n' + text : ''));
    } else if (intro || heading) {
      sections.push(formatPlaceReference(row, intro));
    }
  };
  const ownReferenceScopes = new Set(plan.entries.filter(entry => entry.directMemberScope).map(entry => entry.peerScopeId));
  for (const entry of plan.entries) {
    const { entity, large, materialParents, peerScopeId } = entry;
    const outward = materialParents.slice().reverse();
    if (!entry.showPlaceText) {
      for (const row of [...outward, entity]) addContent(row, { introduction: false });
      continue;
    }
    const title = adminTitle(entity);
    if (title && !displayedAdmins.has(title)) { displayedAdmins.add(title); sections.push('### ' + title); }
    if (large && visiblePlaceText(large) && !displayedLarge.has(large.id)) {
      displayedLarge.add(large.id);
      addContent(large, { heading: true });
      const smallAreas = entry.smallAreas.filter(visiblePlaceText);
      if (smallAreas.length) sections.push(smallAreas.map(line).join('\n'));
    }
    if (entry.administrativePlace) {
      addContent(entity, { introduction: false });
      continue;
    }
    const peerAreas = entry.peerAreas.filter(row => visiblePlaceText(row) && !displayedPeers.has(row.id));
    if (peerAreas.length) {
      peerAreas.forEach(row => displayedPeers.add(row.id));
      sections.push('【周边街区】\n' + peerAreas.map(line).join('\n'));
    }
    for (const row of outward) {
      if (row.id === large?.id || plan.directIds.has(row.id)) continue;
      addContent(row);
    }
    if (entity.livingAreaRole === 'large') continue;
    if (!displayedNearby.has(peerScopeId)) {
      displayedNearby.add(peerScopeId);
      const peers = entry.peers.filter(row => visiblePlaceText(row) && !plan.directIds.has(row.id));
      if (peers.length) {
        const headingSource = entry.directMemberScope ? entity : entry.parent;
        const suffix = ownReferenceScopes.has(peerScopeId) ? '内的地点' : '内的其他地点';
        const heading = visible(headingSource) ? headingSource.name + suffix : '相关地点';
        sections.push('【' + heading + '】\n' + peers.map(line).join('\n'));
      }
    }
    addContent(entity, { heading: true });
  }
  return { text: sections.join('\n\n'), placedPackageIds: [...placedIds], duplicatePackageIds: [...duplicateIds], emittedPackageIds: [...emittedIds], placedMaterials };
}
