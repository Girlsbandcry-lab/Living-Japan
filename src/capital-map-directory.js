import { capitalBuildingKind } from './map-levels.js';

// LJ-R29-MAP-DIRECTORY: labels, counts and direct indoor parents come from the browsable directory.
export async function buildCapitalPlaceDirectory(parts, read, ids, resolveAlias) {
  const places = {}, indoor = {}, children = {}, redirects = {}, counts = {};
  const wanted = new Set(ids), found = new Set();
  function facts(node) {
    const peer=node.peer || {};
    return [node.name,peer.kind,peer.materialTypeId || peer.typePathIds?.at(-1),peer.type,node.childCount,node.adminNodeId,peer.typePathIds];
  }
  for (const part of parts) {
    for (const node of (await read(part.path)).nodes || []) {
      const peer = node.peer || {};
      if (wanted.has(node.id)) {
        places[node.id] = facts(node);
        found.add(node.id);
      }
      if (peer.kind !== 'facility' || !node.childCount) continue;
      counts[node.id] = node.childCount;
      const kind = capitalBuildingKind({...peer, childCount:node.childCount});
      if (kind === 'ordinary' || kind === 'venue') indoor[node.id] = kind;
    }
  }
  for (const id of wanted) {
    if (found.has(id)) continue;
    const canonical = await resolveAlias(id);
    if (canonical?.id && canonical.id !== id) redirects[id] = canonical.id;
  }
  const redirected = new Set(Object.values(redirects));
  for (const part of parts) {
    for (const node of (await read(part.path)).nodes || []) {
      if (redirected.has(node.id) && !places[node.id]) {
        places[node.id] = facts(node);
      }
      for (const parent of node.parents || []) {
        const id = typeof parent === 'string' ? parent : parent.id;
        if (counts[id]) (children[id] ||= []).push(node.id);
      }
    }
  }
  return {places, redirects, indoor, children, counts};
}

export function applyCapitalPlaceDirectory(anchor, directory) {
  if (!directory) return anchor;
  const id = directory.redirects[anchor.id] || anchor.id, facts = directory.places[id];
  if (!facts?.[0]?.trim()) return null;
  const [name, kind, typeId, displayType, childCount, adminNodeId, path] = facts;
  const row = {...anchor, id, name, kind:kind || anchor.kind, adminNodeId, childCount, directoryChildCount:childCount};
  if (typeId) Object.assign(row, {typeId, materialTypeId:typeId, classificationId:typeId, typePathIds:path || [typeId]});
  if (displayType) row.displayType = row.type = displayType;
  if (id !== anchor.id || name !== anchor.name) delete row.shortName;
  return row;
}

export function capitalTenantOwners(directory) {
  const owners = new Map();
  for (const [parent, ids] of Object.entries(directory.children)) {
    const kind = directory.indoor[parent];
    if (!kind) continue;
    for (const id of ids) if (!owners.has(id) || kind === 'venue') owners.set(id,kind);
  }
  return owners;
}

export function changedFacilityParents(directory, changes) {
  const edits=new Map(changes.map(([child,parents])=>[child,new Set(parents)]));
  const affected=new Set();
  for (const [parent,children] of Object.entries(directory.children)) {
    for (const child of children) {
      const desired=edits.get(child);
      if (desired && !desired.delete(parent)) affected.add(parent);
    }
  }
  for (const desired of edits.values()) for (const id of desired) affected.add(id);
  return [...affected];
}
