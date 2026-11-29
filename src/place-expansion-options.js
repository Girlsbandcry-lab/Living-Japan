export const expansionDefaults = {
  currentSummary: 'always', parentScope: 'street', parentSummaries: 2,
  members: 'all', memberPerCategory: 4, memberSummaries: 8, memberLimit: 24,
  peers: true, peerSummaries: 6, peerLimit: 15, containerPeers: false, listStyle: 'grouped',
};

export function normalizePlaceExpansion(input = {}) {
  const value = input || {}, result = { ...expansionDefaults };
  for (const [key, choices] of Object.entries({
    currentSummary: ['always', 'withoutBody', 'off'], parentScope: ['off', 'building', 'street', 'area'],
    members: ['all', 'areas', 'off'], listStyle: ['grouped', 'introduced', 'lines'],
  })) if (choices.includes(value[key])) result[key] = value[key];
  for (const key of ['parentSummaries','memberPerCategory','memberSummaries','memberLimit','peerSummaries','peerLimit']) {
    if (Number.isSafeInteger(value[key]) && value[key] >= 0) result[key] = value[key];
  }
  for (const key of ['peers','containerPeers']) if (typeof value[key] === 'boolean') result[key] = value[key];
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
