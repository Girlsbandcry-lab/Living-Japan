import { deferred } from './helpers/deferred.mjs';
import assert from 'node:assert/strict';
import test from 'node:test';
import { createCatalog, createRegionService } from '../src/catalog.js';
import { createCanonicalPlaces } from '../src/canonical-places.js';

const baseUrl = 'https://example.test/';
const index = { regions: [{ code: '13', mapPath: 'map.json' }] };
const opts = { mode: 'ultra', scale: 40, limit: 50 };
const point = (x, y, name) => [x, y, 0, name, [], '', '', 'shop', name, '', 'fixture'];
const area = (id, b) => ({ id, name: id, mapPriority: 'smallArea', x: b[0], y: b[1], livingAreaBounds: b });
test('metro overlapping pans and nested views reuse projected shard rows, reapply filters and release samples on clear', async () => {
  const rows = [3,8,12].map(x=>({id:'p'+x,name:'Point '+x,kind:'poi',coordinates:{x,y:2}}));
  const index = {runtimeSource:{kind:'overture'},views:[{code:'metro',regionCodes:['13']}],
    canonicalPlaces:{parts:[],spatialIndex:{parts:[{path:'s',regionCodes:['13'],bounds:[0,0,20,20]}],stationParts:[]}}};
  let projections = 0, reads = 0;
  const places = createCanonicalPlaces({index,read:async()=>{reads++;return {rows}},
    project:point=>{projections++;return [point.x,point.y]}});
  const take=async (left,right,allow=()=>true) => {
    const result=[];
    await places.viewport('metro',[left,0,right,10],{mode:'ultra',visible:allow,
      consider(x,y,hydrate) { if(x>=left && x<=right) result.push(hydrate().id); }});
    return result;
  };
  assert.deepEqual(await take(2,10),['p3','p8']);
  assert.deepEqual(await take(6,14),['p8','p12']);
  assert.deepEqual(await take(6,10,row=>row.id!=='p8'),[]);
  assert.equal(reads,1); assert.equal(projections,3);
  places.clear();
  assert.deepEqual(await take(6,10),['p8']);
  assert.equal(reads,2); assert.equal(projections,6);
});
function service(data, beforeRead) {
  return createRegionService({ index, baseUrl, fetcher: async () => {
    await beforeRead?.();
    return Response.json(data);
  } });
}

test('contained views reselect the center area, roads after the cap and raw points before deduplication', async () => {
  const near = [10, 10, 30, 30], wide = [0, 0, 100, 100];
  const data = {
    transport: { capitalRailVersion: 1, railStations: [], railways: [] },
    mapAnchors: [area('context-wide', [35, 35, 60, 60]), area('context-narrow', [15, 15, 25, 25])],
    poi: { cats: '店', list: [point(4, 4, 'Twin'), point(16, 16, 'Twin'), point(17, 19, 'Third')] },
    roads: [...Array.from({ length: 160 }, (_, i) => ({ d: 'outer' + i, b: [2, 2, 3, 3] })),
      { d: 'inner', b: [14, 14, 18, 18] }],
  };
  const catalog = service(data);
  const old = await catalog.viewport('13', wide, opts);
  assert.equal(old.roads.length, 160);
  const inside = await catalog.viewport('13', near, opts);
  assert.deepEqual(inside, await service(data).viewport('13', near, opts));
  assert.deepEqual(inside.roads.map(r => r.d), ['inner']);
  assert.deepEqual(inside.contextAreas.map(row => row.id), ['context-narrow']);
  assert.equal(inside.entities.find(row => row.name === 'Twin').coordinates.x, 16);
  assert.equal(catalog.stats().viewportPointReuses, 1);
});

test('a smaller sampling grid, changed inputs and superseded scopes keep their original selection', async () => {
  const rows = Array.from({ length: 100 }, (_, i) => point(i, 12, 'Place-' + i));
  const data = { poi: { cats: '店', list: rows } };
  const catalog = service(data), view = { ...opts, scale: 4, requestScope: 'map', requestVersion: 1 };
  const wide = [0, 0, 200, 150], narrow = [0, 0, 30, 30];
  await catalog.viewport('13', wide, view);
  const inside = await catalog.viewport('13', narrow, { ...view, requestVersion: 2 });
  assert.deepEqual(inside, await service(data).viewport('13', narrow, view));
  assert.equal(catalog.stats().viewportEnvelopeHits, 1);
  assert.equal(catalog.stats().viewportPointReuses, 0);
  await catalog.viewport('13', narrow, { ...view, requestVersion: 3, editedIds: ['P'] });
  assert.equal(catalog.stats().viewportEnvelopeHits, 1);
  assert.equal((await catalog.viewport('13', narrow, view)).count, 0);
});

test('eight exact views retain the most recently used one and a cancelled read never fills a slot', async () => {
  const gate = deferred(), started = deferred();
  const catalog = service({}, () => { started.resolve(); return gate.promise; });
  const move = i => [i, 0, i + 1, 1];
  const pending = catalog.viewport('13', move(0), { ...opts, requestScope: 'map', requestVersion: 1 });
  await started.promise;
  catalog.cancelViewport('map', 2);
  gate.resolve();
  assert.equal((await pending).count, 0);
  assert.equal(catalog.stats().viewportCacheEntries, 0);
  const first = await catalog.viewport('13', move(0), opts);
  const second = await catalog.viewport('13', move(1), opts);
  for (let i = 2; i < 8; i++) await catalog.viewport('13', move(i), opts);
  assert.equal(await catalog.viewport('13', move(0), opts), first);
  await catalog.viewport('13', move(8), opts);
  assert.equal(await catalog.viewport('13', move(0), opts), first);
  assert.notEqual(await catalog.viewport('13', move(1), opts), second);
  assert.equal(catalog.stats().viewportCacheEntries, 8);
});

test('changing the ordered spatial shards rereads duplicate identities from the remaining shard', async () => {
  const parts = [{ path: 'west', bounds: [0, 0, 10, 10] }, { path: 'east', bounds: [54, 54, 70, 70] }];
  const index = { regions: [{ code: '13', mapPath: 'map.json' }], runtimeSource: { kind: 'overture' },
    canonicalPlaces: { parts: [], spatialIndex: { stationParts: [], parts } } };
  const row = (name, x) => ({ id: 'same', name, kind: 'poi', coordinates: { x, y: x } });
  const files = { 'map.json': {}, west: { rows: [row('West', 4)] }, east: { rows: [row('East', 58)] } };
  const create = () => createRegionService({ index, baseUrl, fetcher: async url => Response.json(files[new URL(url).pathname.split('/').at(-1)]) });
  const cached = create();
  const wide = await cached.viewport('13', [0, 0, 100, 100], opts);
  assert.deepEqual(wide.entities.map(r => r.name), ['West']);
  const bounds = [55, 55, 65, 65];
  const inside = await cached.viewport('13', bounds, opts);
  assert.deepEqual(inside, await create().viewport('13', bounds, opts));
  assert.deepEqual(inside.entities.map(r => r.name), ['East']);
  assert.equal(cached.stats().viewportPointReuses, 0);
});

test('layout owners share members, keep their own presentation and respect new favorites and district data', async t => {
  const original = Object.getOwnPropertyDescriptor(globalThis, 'Worker');
  let directoryReads = 0;
  const row = id => ({ id, name: id, kind: 'facility', regionCode: '13', coordinates: { x: 1, y: 1 } });
  class WorkerFixture {
    postMessage({ id, method, args }) {
      let result;
      if (method === 'init') result = true;
      else if (method === 'canonicalFacilityMemberIds') {
        directoryReads++;
        result = args[1].adminNodeId === 'district' ? ['member-A', 'member-B'] : ['other'];
      } else if (method === 'canonicalPeerRows') result = args[0].map(row);
      else if (method === 'canonicalResolve') {
        const key = args[0];
        result = key.startsWith('favorite-') ? { ...row(key), related: [
          { kind: 'within', membershipKind: 'facility_member', id: 'member-' + key.at(-1) },
        ] } : row(key);
      } else throw new Error('Unexpected method ' + method);
      queueMicrotask(() => this.onmessage({ data: { id, result: structuredClone(result) } }));
    }
    terminate() {}
  }
  Object.defineProperty(globalThis, 'Worker', { configurable: true, value: WorkerFixture });
  t.after(() => { if (original) Object.defineProperty(globalThis, 'Worker', original); else delete globalThis.Worker; });
  const catalog = createCatalog({ baseUrl, packSnapshot: {}, fetcher: async () => Response.json({
    runtimeSource: { kind: 'overture' }, regions: [], canonicalPlaces: { parts: [] },
  }) });
  t.after(() => catalog.destroy());
  const owner = { ...row('building'), canonicalIndexOnly: true, adminNodeId: 'district', name: 'Wide view' };
  const group = (who, id) => catalog.requestFacilityGroup('building', { owner: who, favoriteIds: ['favorite-' + id] });
  const first = await group(owner, 'A'), narrow = await group({ ...owner, name: 'Narrow view' }, 'A');
  assert.equal(first.parent.name, 'Wide view');
  assert.equal(narrow.parent.name, 'Narrow view');
  assert.equal(first.members, narrow.members);
  assert.equal(directoryReads, 1);
  assert.deepEqual(first.members.filter(r => r.capitalFavoriteContainer).map(r => r.id), ['member-A']);
  const changed = await group(owner, 'B');
  assert.deepEqual(changed.members.filter(r => r.capitalFavoriteContainer).map(r => r.id), ['member-B']);
  assert.deepEqual((await group({ ...owner, adminNodeId: 'elsewhere' }, 'B')).memberIds, ['other']);
});
