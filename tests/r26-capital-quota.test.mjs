import assert from 'node:assert/strict';
import test from 'node:test';
import {capitalQuotaPitch, fillCapitalMapQuota} from '../src/capital-map-quota.js';

const candidate = (id, rank, x=12, y=16, layer=2, childCount=0) => ({id, x, y, layer, rank, childCount});
const always = () => true;

test('geographic cells subdivide on powers of two on both sides of the world origin', () => {
  const scales = [0.45, 0.85, 1.6, 2.5, 2.9, 4, 5.2, 9.5, 18, 35, 45, 72, 155, 320, 620];
  const coords = [-395.25, -127, -0.5, 0, 18, 496.3];
  let previous = capitalQuotaPitch(scales[0]);
  for (const scale of scales) {
    const width = capitalQuotaPitch(scale);
    assert.equal(Number.isInteger(Math.log2(width)), true);
    assert.ok(width <= previous);
    for (const x of coords) {
      assert.equal(Math.floor(Math.floor(x/width)/(previous/width)), Math.floor(x/previous));
    }
    previous = width;
  }
});

test('rank, facility size and stable identity break ties independently of input order', () => {
  const rows = [candidate('a',2), candidate('z',3), candidate('b',2,12,16,2,7), candidate('c',2,12,16,2,7)];
  const first = fillCapitalMapQuota(rows, 2.9, 2, always);
  assert.deepEqual([...first], [['z',2], ['b',2]]);
  assert.deepEqual([...fillCapitalMapQuota([...rows].reverse(), 2.9, 2, always)], [...first]);
});

test('a rejected name consumes no quota and a quiet cell can show its lowest eligible destination', () => {
  const rows = [candidate('clipped',5), candidate('usable',4), candidate('next',3), candidate('far',1,-28,16)];
  assert.deepEqual([...fillCapitalMapQuota(rows, 2.5, 2, r => r.id !== 'clipped')], [['usable',2],['next',2],['far',2]]);
});

test('each finer mode retains the same stage winners before filling its remaining slots with shops', () => {
  const rows = [candidate('stage-a',4),candidate('stage-b',3),candidate('stage-c',1),
    candidate('shop-a',7,12,16,3),candidate('shop-b',5,12,16,3),candidate('shop-c',1,12,16,3)];
  const stage = fillCapitalMapQuota(rows, 2.5, 2, always);
  const detail = fillCapitalMapQuota(rows, 2.5, 3, always);
  assert.deepEqual([...detail], [...stage, ['shop-a',3], ['shop-b',3]]);
});

test('an inherited transport cluster leaves room for a destination and never selects its own ID again', () => {
  const rails = [candidate('gateway',9),candidate('second-gateway',8)];
  const rows = [...rails,candidate('stage',4),candidate('reserve',3),candidate('shop',6,12,16,3)];
  assert.deepEqual([...fillCapitalMapQuota(rows, 2.5, 3, always, rails)], [['stage',2],['shop',3]]);
});

test('zooming into child cells keeps previous winners and opens space for lower-ranked neighbours', () => {
  const rows = [candidate('A',5,8),candidate('B',4,40),candidate('C',3,72),candidate('D',2,100)];
  const before = fillCapitalMapQuota(rows, 1.6, 2, always);
  const after = fillCapitalMapQuota(rows, 4, 2, always);
  assert.equal(before.size,2);
  for (const id of before.keys()) assert.ok(after.has(id));
  assert.equal(after.size,4);
});

test('a busy parent cell leaves lower-ranked neighbours for its finer zoom without starving an isolated town', () => {
  const p = capitalQuotaPitch(1.6);
  const rows = [];
  for (let i=0;i<16;i++) {
    const x=(i % 2 + 0.3)*p, y=(Math.floor(i/2) % 2 + 0.3)*p;
    rows.push(candidate('candidate-'+i,20-i,x,y));
    rows.push(candidate('shop-'+i,20-i,x,y,3));
  }
  rows.push(candidate('other-town',1,4.3*p,0.3*p));
  const stage=fillCapitalMapQuota(rows,1.6,2,always), detail=fillCapitalMapQuota(rows,1.6,3,always);
  assert.ok(stage.has('other-town'));
  assert.equal(stage.size,5);
  assert.equal(detail.size,9);
  const zoomed=fillCapitalMapQuota(rows,2.9,3,always);
  for(const id of detail.keys()) assert.ok(zoomed.has(id));
  assert.ok(zoomed.size>detail.size);
});

test('every real one-line shop enters selection at the broadest detail threshold without a star or personal manuscript', async () => {
  const {default:stores}=await import('../data/capital-map-curated.js');
  const {capitalCandidateProfile}=await import('../src/map-levels.js');
  assert.equal(stores.length,1224);
  for(const [id,name,longitude,latitude,type,classificationId,kind] of stores) {
    const row={id,name,type,classificationId,kind,coordinates:{longitude,latitude},hasSummary:true};
    assert.equal(capitalCandidateProfile(row,{scale:0.45})?.layer,3,id);
  }
});

test('a region served by four separate rail hubs can still name a destination', () => {
  const pitch=capitalQuotaPitch(1.6);
  const rail=[0,1,2,3].map(i=>candidate('rail'+i,9,((i%2)+.2)*pitch,(Math.floor(i/2)+.2)*pitch));
  const row=candidate('destination',6,.35*pitch,.35*pitch);
  assert.ok(fillCapitalMapQuota([row],1.6,2,always,rail).has(row.id));
});
