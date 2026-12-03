// node scripts/build-capital-medium-map.mjs <installed-region-packs.json> [output-directory]
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createHash } from 'node:crypto';
import { gzipSync, gunzipSync } from 'node:zlib';
import { createCanonicalPlaces } from '../src/canonical-places.js';
import { capitalShopTier } from '../src/map-levels.js';
import { isRetiredLivingArea } from '../src/living-area-retirement.js';
import { isSecondaryDisplayPoint, isHiddenAggregateDisplayPoint } from '../src/place-display-representatives.js';

const repo = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const statePath = process.argv[2];
const outputDir = process.argv[3] || path.join(repo, 'data/capital-map-medium');
const manifest = JSON.parse(fs.readFileSync(statePath)).packages.metro.installed.manifest;
const index = manifest.nationalManifestFragment;
const spatial = index.canonicalPlaces.spatialIndex;
const mapSpec = index.views.find(view => view.code === 'metro');
const directories = index.canonicalPlaces.geographicIndex.parts;
const hashes = parts => parts.map(part => part.sha256);
const hash = bytes => createHash('sha256').update(bytes).digest('hex');
const sourceDigest = hash(JSON.stringify([mapSpec.sha256, ...hashes(spatial.stationParts), ...hashes(spatial.parts), ...hashes(directories)]));
const bundles = new Map();

function read(resourcePath) {
  const name = 'data/national/' + resourcePath;
  const file = manifest.files[name];
  if (!bundles.has(file.chunkId)) {
    const source = path.join(path.dirname(statePath), 'living-japan-pack-' + file.chunkId + '.json.gz');
    bundles.set(file.chunkId, JSON.parse(gunzipSync(fs.readFileSync(source))).files);
    if (bundles.size > 3) bundles.delete(bundles.keys().next().value);
  }
  const bytes = Buffer.from(bundles.get(file.chunkId)[name], 'base64');
  if (hash(bytes) !== file.sha256) throw new Error('原包分片与清单不符 ' + resourcePath);
  return JSON.parse(gunzipSync(bytes));
}

const map = read(mapSpec.mapPath);
const priority = new Set([...map.transport.railStations, ...map.mapAnchors, ...index.adminNodes].map(row => row.id));
const facilities = map.mapAnchors.filter(row => row.kind === 'facility' || row.mapPriority === 'facility');
const facilityIds = new Set(facilities.map(row => row.id));
const districts = new Map(), groups = new Map();
const wanted = new Set(facilities.filter(row => row.childCount == null).map(row => row.id));
function keepParentDirectories(row) {
  for (const id of row.activationParentIds || []) if (facilityIds.has(id)) wanted.add(id);
}
for (const row of [...map.mapAnchors, ...map.transport.railStations]) keepParentDirectories(row);

// Keep duplicates and representative links in the stream. They cannot safely fill a cell
// before the runtime knows which preceding source shards intersect the requested box.
const preserve = new Set(spatial.stationParts.flatMap(part => read(part.path).rows.map(row => row.id)));
const seen = new Set(), counts = new Map();
let independentPositions = true;
const tileFor = (x, y) => Math.floor(x / 128) + '_' + Math.floor(y / 128);
for (const part of spatial.parts) {
  const [west, north, east, south] = part.bounds;
  const tile = tileFor(west, north);
  if (tile !== tileFor(east, south)) throw new Error('原分片跨越了128单位地理格 ' + part.path);
  counts.set(tile, (counts.get(tile) || 0) + part.count);
  for (const row of read(part.path).rows) {
    if (facilityIds.has(row.id) && row.adminNodeId) districts.set(row.id, row.adminNodeId);
    if (capitalShopTier(row) >= 2) keepParentDirectories(row);
    if (seen.has(row.id)) { preserve.add(row.id); independentPositions = false; }
    seen.add(row.id);
    if (row.writingRepresentativeId && row.writingRepresentativeId !== row.id) {
      independentPositions = false;
      preserve.add(row.id);
      preserve.add(row.writingRepresentativeId);
    }
  }
}

// Read the exact same verified owner membership as the running map. An incomplete
// directory stays in the ordinary runtime lookup instead of being stored as empty.
const canonical = createCanonicalPlaces({ index, read: async source => read(source) });
const owners = facilities.filter(row => wanted.has(row.id) && districts.has(row.id))
  .sort((a, b) => districts.get(a.id).localeCompare(districts.get(b.id)));
for (const owner of owners) {
  const members = await canonical.facilityMemberIds(owner.id, { regionCode: owner.regionCode, adminNodeId: districts.get(owner.id) });
  if (members) groups.set(owner.id, members);
}

const cells = new Set(), dense = new Map();
for (const part of spatial.parts) {
  const tile = tileFor(part.bounds[0], part.bounds[1]);
  if (counts.get(tile) < 4000) continue;
  if (!dense.has(tile)) dense.set(tile, {});
  const output = dense.get(tile)[part.path] = [];
  for (const row of read(part.path).rows) {
    if (isRetiredLivingArea(row) || isSecondaryDisplayPoint(row) || isHiddenAggregateDisplayPoint(row)) continue;
    if (row.writingRepresentativeId && row.writingRepresentativeId !== row.id) {
      output.push(row);
      continue;
    }
    if (priority.has(row.id)) continue;
    const { x, y } = row.coordinates || {};
    if (!Number.isFinite(x) || !Number.isFinite(y) || tileFor(x, y) !== tile) {
      throw new Error('原包坐标未落在登记的世界格 ' + row.id);
    }
    if (capitalShopTier(row) >= 2 || preserve.has(row.id)) {
      output.push(row);
      continue;
    }
    const key = Math.floor(x / 8) + ',' + Math.floor(y / 8);
    if (!cells.has(key)) {
      cells.add(key);
      output.push(row);
    }
  }
}

fs.mkdirSync(outputDir, { recursive: true });
let bytes = 0, rows = 0;
for (const [tile, parts] of dense) {
  const districtsHere = Object.fromEntries(facilities.filter(row => tileFor(row.x, row.y) === tile && districts.has(row.id))
    .map(row => [row.id, districts.get(row.id)]));
  const members = Object.fromEntries(Object.keys(districtsHere).filter(id => groups.has(id)).map(id => [id, groups.get(id)]));
  const data = gzipSync(JSON.stringify({ parts, districts: districtsHere, members }), { level: 9 });
  fs.writeFileSync(path.join(outputDir, tile + '.json.gz'), data);
  bytes += data.length;
  rows += Object.values(parts).reduce((sum, records) => sum + records.length, 0);
}
fs.writeFileSync(path.join(outputDir, 'index.js'), [
  '// Generated by scripts/build-capital-medium-map.mjs from the installed metro package.',
  'export const mediumSourceDigest = ' + JSON.stringify(sourceDigest) + ';',
  'export const independentPositions = ' + independentPositions + ';',
  'export const mediumTiles = new Set(' + JSON.stringify([...dense.keys()].sort()) + ');',
  '',
].join('\n'));
console.log({ tiles: dense.size, rows, bytes, sourceDigest });
