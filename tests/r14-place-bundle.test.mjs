import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {createMapContentLibrary} from '../src/map-content-library.js';
import {createContentReleases, canonicalContent} from '../src/content-releases.js';
import {cleanAuthorFile} from '../src/author-prose.js';

const bundle = JSON.parse(await readFile(new URL('../data/materials/japan-metro-places-SDQ20261128-v3.json', import.meta.url)));
const source = await readFile(new URL('../src/bootstrap.js', import.meta.url), 'utf8');
const official = [...source.match(/previousReleaseHashes:\[([^\]]*)\]/)[1].matchAll(/'([a-f0-9]{64})'/g)].map(m => m[1]);

test('官方同版地点档采用东京角色街新主名并保留旧名，个人同版不被替换', async () => {
  const {mapId, authorId, workId, version} = bundle;
  const previous = structuredClone(bundle);
  const old = previous.places.find(p => p.id === '03YUH');
  old.name = '东京动漫画人物街';
  old.searchAliases = ['东京角色街'];
  const saved = new Map();
  const transportFor = name => ({
    read: async () => structuredClone(saved.get(name) ?? null),
    write: async value => saved.set(name, structuredClone(value)),
  });
  const releases = createContentReleases(transportFor);
  async function installAndOpen(work) {
    const file = canonicalContent(cleanAuthorFile(work));
    const hash = await releases.hash(file), plan = await releases.planAuthor(file);
    await releases.save(file, hash, plan);
    const selected = JSON.stringify([authorId, workId]);
    const catalog = {format:'living-japan-author-catalog', schemaVersion:2, maps:[
      {mapId, selected, geometries:[], works:[{authorId, workId, version, title:work.title, hash, indexHash:plan.indexHash, proseVersion:1}]},
    ]};
    saved.set('living-japan-author-catalog.json', catalog);
    const library = createMapContentLibrary({knownBoards:[mapId], transportFor, loadBundledPlaces:async () => ({work:bundle, favoriteIds:[], previousReleaseHashes:official})});
    const active = await library.active(mapId);
    assert.deepEqual(saved.get('living-japan-author-catalog.json'), catalog);
    return {hash, row:active.places.find(p => p.id === '03YUH')};
  }
  const migrated = await installAndOpen(previous);
  assert.ok(official.includes(migrated.hash));
  assert.equal(migrated.row.name, '东京角色街');
  assert.deepEqual(migrated.row.searchAliases, ['东京动漫画人物街']);
  assert.equal(migrated.row.originalName, '東京キャラクターストリート');
  old.name = '个人改名';
  const personal = await installAndOpen(previous);
  assert.ok(!official.includes(personal.hash));
  assert.equal(personal.row.name, '个人改名');
});
