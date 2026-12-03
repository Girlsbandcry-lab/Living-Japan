import { mediumSourceDigest, mediumTiles, independentPositions } from '../data/capital-map-medium/index.js';
import { packSha256 } from './region-pack-resources.js';

// These samples retain the first ordinary source row of each eight-unit world cell,
// all reviewed introductions, and identities shared with the station stream.
export function createCapitalMediumMap(index, placeMetadata, read) {
  const metro = index.views?.find(view => view.code === 'metro');
  const spatial = index.canonicalPlaces?.spatialIndex;
  const overrides = [placeMetadata?.entities, placeMetadata?.detailLinks].some(table =>
    Object.values(table || {}).some(row => row?.summary || row?.hasSummary));
  if (!metro?.sha256 || !spatial?.parts || overrides) return null;

  let matchingSource;
  const tiles = new Map(), districts = new Map(), members = new Map();
  function checkSource() {
    const regions = new Set(metro.regionCodes);
    const hashes = parts => (parts || []).filter(part =>
      !part.regionCodes || part.regionCodes.some(code => regions.has(code))).map(part => part.sha256);
    const identity = JSON.stringify([metro.sha256, ...hashes(spatial.stationParts), ...hashes(spatial.parts),
      ...hashes(index.canonicalPlaces.geographicIndex?.parts)]);
    return packSha256(new TextEncoder().encode(identity)).then(hash => hash === mediumSourceDigest);
  }
  async function block(part,onFileRead) {
    if (!part.bounds) return null;
    const tile = Math.floor(part.bounds[0]/128) + '_' + Math.floor(part.bounds[1]/128);
    if (!mediumTiles.has(tile) || !(await (matchingSource ||= checkSource()))) return null;
    if (!tiles.has(tile)) {
      onFileRead?.('medium');
      const request = read('data/capital-map-medium/' + tile + '.json.gz',true).then(data => {
        if (tiles.get(tile) !== request) return null;
        for (const [id, district] of Object.entries(data.districts)) districts.set(id,district);
        for (const [id, children] of Object.entries(data.members)) members.set(id,children);
        return new Map(Object.entries(data.parts).map(([path, rows]) => [path,{rows}]));
      }).catch(() => null);
      tiles.set(tile,request);
    }
    return (await tiles.get(tile))?.get(part.path);
  }
  return { block, districts, members, independentPointStream: () => independentPositions && (matchingSource ||= checkSource()),
    clear() { tiles.clear(); districts.clear(); members.clear(); } };
}
