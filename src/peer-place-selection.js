import { METRO_POINT_CATEGORIES, METRO_POINT_GROUPS, metroPointCategoryIds } from './metro-point-categories.js';
import { MAP_POINT_CATEGORIES, MAP_POINT_GROUPS, mapPointCategoryIds } from './map-point-categories.js';
import { effectivePeerQuota } from './peer-quota-profiles.js';
import { placeIntroduction } from './place-metadata.js';
import { chainPlaceIdentity } from './chain-place-names.js';
import { isFavoritePlace, normalizeFavoritePlaceIds } from './place-favorites.js';
import { isHiddenPlace, normalizeHiddenPlaceIds } from './place-hidden.js';

// LJ-PEER-QUOTAS-20261102: one concrete category owns each peer quota; category ancestors never inherit it.
export const DEFAULT_PEER_PLACE_QUOTA = 5;
export const PEER_PLACE_CATEGORIES = [
  ...METRO_POINT_CATEGORIES,
  ...MAP_POINT_CATEGORIES.map(row => ({ ...row, layer: 'legacy' })),
];
export const PEER_PLACE_GROUPS = [
  ...METRO_POINT_GROUPS,
  ...MAP_POINT_GROUPS.map(row => ({ ...row, layer: 'legacy' })),
];

export function normalizePeerPlaceQuotas(value) {
  return Object.fromEntries(Object.entries(value && typeof value === 'object' && !Array.isArray(value) ? value : {})
    .filter(([id, quota]) => id && typeof quota === 'number' && Number.isSafeInteger(quota) && quota >= 0));
}

const categoryIds = new Set(PEER_PLACE_CATEGORIES.map(row => row.id));
export function peerPlaceCategoryId(row) {
  const specific = row?.typePathIds?.findLast(id => categoryIds.has(id));
  if (specific) return specific;
  const concrete = metroPointCategoryIds(row)[0];
  if (concrete) return concrete;
  if (categoryIds.has(row?.materialTypeId)) return row.materialTypeId;
  if (row?.kind === 'station' || row?.officialRail) return 'in.transport.station';
  return mapPointCategoryIds(row)[0] || 'other';
}

function draw(rows, limit, random) {
  if (rows.length <= limit) return rows;
  const shuffled = [...rows];
  for (let i = 0; i < limit; i++) {
    const at = i + Math.floor(random() * (shuffled.length - i));
    [shuffled[i], shuffled[at]] = [shuffled[at], shuffled[i]];
  }
  const selected = new Set(shuffled.slice(0, limit).map(row => row.id));
  return rows.filter(row => selected.has(row.id));
}

export function selectPeerPlaces(rows, { quotas, favoritePlaceIds, hiddenPlaceIds, settings, internalLimit, totalLimit = Infinity, introducedOnly = false, data = {}, cache = {}, random = Math.random } = {}) {
  const amounts = normalizePeerPlaceQuotas(quotas), favorites = new Set(normalizeFavoritePlaceIds(favoritePlaceIds));
  const hidden = new Set(normalizeHiddenPlaceIds(hiddenPlaceIds)), categories = new Map(), copies = new Map();
  const records = [];
  for (const row of rows) {
    if (isHiddenPlace(row, hidden, data)) continue;
    const summary = placeIntroduction(row, data).trim(), marked = isFavoritePlace(row, favorites, data);
    if (introducedOnly && !marked && !summary) continue;
    const brand = chainPlaceIdentity(row, data)?.chainBrand;
    const copy = brand && summary ? JSON.stringify([brand, summary]) : null;
    if (copy) copies.set(copy, (copies.get(copy) || 0) + 1);
    records.push({ row, marked, summary, copy });
  }
  const ranks = new Map();
  for (const { row, marked, summary, copy } of records) {
    const rank = marked ? (summary ? 0 : 1) : !summary ? 4 : copy && copies.get(copy) > 1 ? 3 : 2;
    ranks.set(row.id, rank);
    const id = peerPlaceCategoryId(row);
    if (!categories.has(id)) categories.set(id, []);
    categories.get(id).push(row);
  }
  const groups = [...categories].map(([categoryId, candidates]) => ({
    categoryId, quota: settings ? effectivePeerQuota(settings, categoryId, internalLimit) : amounts[categoryId] ?? DEFAULT_PEER_PLACE_QUOTA,
    candidateIds: candidates.map(row => row.id), favoriteIds: candidates.filter(row => ranks.get(row.id) < 2).map(row => row.id),
  }));
  const key = JSON.stringify([totalLimit, groups.map(group => [group.categoryId, group.quota,
    group.candidateIds.map(id => [id, ranks.get(id)]).sort(([a], [b]) => a.localeCompare(b))
  ]).sort(([a], [b]) => a.localeCompare(b))]);
  function rankedDraw(candidates, limit) {
    const selected = [];
    for (let rank = 0; rank <= 4 && selected.length < limit; rank++) {
      selected.push(...draw(candidates.filter(row => ranks.get(row.id) === rank), limit - selected.length, random));
    }
    return selected;
  }
  let chosen = cache.key === key ? cache.chosen : cache.prediction?.key === key ? cache.prediction.chosen : null;
  if (!chosen) {
    const chosenByType = groups.map(group => rankedDraw(categories.get(group.categoryId), group.quota));
    const retained = new Set(rankedDraw(chosenByType.flat(), totalLimit).map(row => row.id));
    chosen = Object.fromEntries(groups.map((group, index) => [group.categoryId, chosenByType[index].map(row => row.id).filter(id => retained.has(id))]));
  }
  cache.key = key; cache.chosen = chosen;
  const byId = new Map(rows.map(row => [row.id, row]));
  return { rows: Object.values(chosen).flat().sort((a,b) => ranks.get(a) - ranks.get(b)).map(id => byId.get(id)),
    groups: groups.map(group => ({ ...group, selectedIds: [...chosen[group.categoryId]] })) };
}
