// LJ-R8-QUOTAS: the same limits apply to stored profiles and visible inputs.
export const expansionCountLimits = {
  parentSummaries: 10, memberPerCategory: 20, memberLimit: 60, peerLimit: 60,
  memberSummaries: 30, peerSummaries: 30,
};
export function clampPlaceCount(value, maximum, fallback = 0) {
  if (value == null || typeof value !== 'number' && (typeof value !== 'string' || !value.trim())) return fallback;
  const number = Number(value);
  return Number.isNaN(number) ? fallback : Math.min(maximum, Math.max(0, Math.trunc(number)));
}

export const expansionDefaults = {
  currentSummary: 'always', parentScope: 'street', parentSummaries: 2,
  members: 'all', memberPerCategory: 4, memberSummaries: 8, memberLimit: 24,
  peers: true, peerSummaries: 6, peerLimit: 15, containerPeers: false, showOmitted: false, memberSceneQuotas: false, listStyle: 'grouped',
};

export function normalizePlaceExpansion(input = {}) {
  const value = input || {}, result = { ...expansionDefaults };
  for (const [key, choices] of Object.entries({
    currentSummary: ['always', 'withoutBody', 'off'], parentScope: ['off', 'building', 'street', 'area'],
    members: ['all', 'areas', 'off'], listStyle: ['grouped', 'introduced', 'lines'],
  })) if (choices.includes(value[key])) result[key] = value[key];
  for (const [key, maximum] of Object.entries(expansionCountLimits)) {
    result[key] = clampPlaceCount(value[key], maximum, result[key]);
  }
  result.memberSummaries = Math.min(result.memberSummaries, result.memberLimit);
  result.peerSummaries = Math.min(result.peerSummaries, result.peerLimit);
  for (const key of ['peers','containerPeers','showOmitted','memberSceneQuotas']) if (typeof value[key] === 'boolean') result[key] = value[key];
  return result;
}

export const isStreetArea = row => Boolean(row?.livingAreaRole || ['street','neighborhood'].includes(row?.kind));
export const isBuilding = row => ['station','facility','facility_section'].includes(row?.kind);
export const isPlaceContainer = row => isStreetArea(row) || isBuilding(row);
export function expandInternalPlaces(row, options) {
  return options.members !== 'off' && (isStreetArea(row) || options.members === 'all' && isBuilding(row));
}
export function isFloorSection(row) {
  return row?.kind === 'facility_section' || row?.kind === 'floor' ||
    /^(?:(?:地下|地上|负|Ｂ|B)?[一二三四五六七八九十百\d０-９]+(?:楼|层|階|F)|(?:B|地下)[\d０-９]+)(?:[东西南北]区)?$/iu.test(String(row?.name || '').trim());
}
