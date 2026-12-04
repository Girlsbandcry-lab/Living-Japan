import {surfaceNameOf} from './place-surface-names.js';

// LJ-R8-QUOTAS: the same limits apply to stored profiles and visible inputs.
export const expansionCountLimits = {
  grandparentPeerLimit: 30, grandparentPeerSummaries: 15, parentPeerLimit: 40, parentPeerSummaries: 20, memberPerCategory: 20, memberLimit: 60, peerLimit: 60,
  memberSummaries: 30, peerSummaries: 30,
};
export function clampPlaceCount(value, maximum, fallback = 0) {
  if (value == null || typeof value !== 'number' && (typeof value !== 'string' || !value.trim())) return fallback;
  const number = Number(value);
  return Number.isNaN(number) ? fallback : Math.min(maximum, Math.max(0, Math.trunc(number)));
}

// LJ-R22-SPATIAL: each displayed generation owns its sibling quota and introduction budget.
export const expansionDefaults = {
  grandparentEnabled: true, grandparentSummary: true, grandparentPeersEnabled: false,
  grandparentPeerLimit: 6, grandparentPeerSummaries: 2, outerAreaEnabled: false,
  parentEnabled: true, parentSummary: true, parentPeersEnabled: false, parentPeerLimit: 8, parentPeerSummaries: 3,
  currentSummary: 'withoutBody', peers: true, peerLimit: 15, peerSummaries: 6, containerPeers: false,
  members: 'all', memberPerCategory: 4, memberLimit: 24, memberSummaries: 8, memberSceneQuotas: false,
  onlyIntroducedOrFavorite: false, showOmitted: false,
};
export const summaryLimits = {
  grandparentPeerSummaries: 'grandparentPeerLimit', parentPeerSummaries: 'parentPeerLimit',
  peerSummaries: 'peerLimit', memberSummaries: 'memberLimit',
};
export function normalizePlaceExpansion(input = {}) {
  const value = input || {}, result = { ...expansionDefaults };
  for (const key of Object.keys(expansionDefaults)) {
    if (typeof result[key] === 'boolean' && typeof value[key] === 'boolean') result[key] = value[key];
  }
  if (['always','withoutBody','off'].includes(value.currentSummary)) result.currentSummary = value.currentSummary;
  if (['all','areas','off'].includes(value.members)) result.members = value.members;
  for (const [key, maximum] of Object.entries(expansionCountLimits)) result[key] = clampPlaceCount(value[key], maximum, result[key]);
  for (const [summary, limit] of Object.entries(summaryLimits)) result[summary] = Math.min(result[summary], result[limit]);
  return result;
}

// A physical floor sits inside its building and does not consume a spatial generation.
export function logicalRelatives(subject, adjacent, transparent = isFloorSection) {
  const seen = new Set([subject.id]), result = [], pending = [...adjacent(subject)];
  for (let index = 0; index < pending.length; index++) {
    const row = pending[index];
    if (seen.has(row.id)) continue;
    seen.add(row.id);
    if (transparent(row)) pending.push(...adjacent(row));
    else result.push(row);
  }
  return result;
}
export const isStreetArea = row => Boolean(row?.livingAreaRole || ['street','neighborhood'].includes(row?.kind));
export const isAreaBoundary = row => isStreetArea(row) || ['area','life_area'].includes(row?.kind);
export const isBuilding = row => ['station','facility','facility_section'].includes(row?.kind);
export const isPlaceContainer = row => isStreetArea(row) || row?.kind === 'station' || row?.childCount > 0 || row?.related?.some(edge => edge.kind === 'contains');
export function expandInternalPlaces(row, options) {
  return options.members !== 'off' && (isStreetArea(row) || options.members === 'all' && isPlaceContainer(row));
}
export function isFloorSection(row) {
  return row?.kind === 'floor' ||
    /^(?:(?:地下|地上|负|Ｂ|B)?[一二三四五六七八九十百\d０-９]+(?:楼|层|階|F)|(?:B|地下)[\d０-９]+)(?:[东西南北]区)?$/iu.test(String(row?.name || '').trim());
}

export function isSpatialShell(row,hasContent) {
  if (!row || isAreaBoundary(row)) return false;
  const structural = isFloorSection(row) || row.technicalShell || ['technical_shell','wrapper'].includes(row.kind) ||
    !surfaceNameOf(row) && (isBuilding(row) || isPlaceContainer(row));
  if (!structural) return false;
  return !(hasContent ?? (row.summary?.trim() || row.hasSummary || row.body?.trim() || row.hasBody || row.packageIds?.length ||
    row.exclusiveEntries?.some(entry=>entry.enabled!==false && entry.body?.trim())));
}
