// LJ-R26-QUADTREE: every cell has the same world origin and divides into four when its pitch halves.
export function capitalQuotaPitch(scale) {
  const near = Math.max(0, Math.min(1, Math.log2(scale / 5.2) / Math.log2(18 / 5.2)));
  const targetPixels = 160 - 70 * near;
  return 2 ** Math.round(Math.log2(targetPixels / scale));
}

const overviewQuotas = {2: 1, 3: 2, 4: 3};
const regionalQuotas = {2: 2, 3: 4, 4: 6};

const countOnly = /^(?:[·・･•]\s*(?:[0-9０-９]+|[NＮ])\s*[处處]\s*)+$/iu;
export function capitalMapBaseName(row) {
  for (const value of [row?.name,row?.n]) {
    if (typeof value !== 'string') continue;
    const name = value.trim();
    if (name && !countOnly.test(name)) return name;
  }
  return '';
}

function comparePlaces(a, b) {
  return b.rank - a.rank || (b.childCount || 0) - (a.childCount || 0) ||
    (a.id < b.id ? -1 : a.id > b.id ? 1 : 0);
}

// A parent shares its capacity across its four children. An isolated place only competes locally.
// A failed icon or name collision consumes neither the child's slot nor the parent's slot.
export function fillCapitalMapQuota(candidates, scale, maxLayer, place, occupied = []) {
  const pitch = capitalQuotaPitch(scale);
  const quotas = scale < .85 ? overviewQuotas : regionalQuotas;
  const keyOf = (row, size) => Math.floor(row.x / size) + ',' + Math.floor(row.y / size);
  const broad = scale >= 0.45 && scale < 5.2;
  const lastLayer = broad ? Math.min(4,maxLayer) : Math.min(3,maxLayer);
  const counts = new Map(), parentCounts = new Map();
  const inherited = new Set(), selectedParents = new Set(), placed = new Map();
  function occupy(book, key, layer) {
    let slots = book.get(key);
    if (!slots) { slots = [0,0,0,0,0]; book.set(key,slots); }
    for (let level=layer;level<=lastLayer;level++) slots[level]++;
  }
  function hasRoom(book,key,layer,multiplier) {
    const slots = book.get(key);
    if (!slots) return true;
    for (let level=layer;level<=lastLayer;level++) {
      if (slots[level] >= multiplier*quotas[level]) return false;
    }
    return true;
  }
  const railCells = new Set(), railParents = new Map();
  for (const row of occupied) {
    const key = keyOf(row,pitch), parent = keyOf(row,2*pitch);
    if (inherited.has(row.id)) continue;
    if (row.retainedLayer) {
      const layer = row.retainedLayer;
      if (layer<2 || layer>lastLayer) continue;
      occupy(counts,key,layer);
      occupy(parentCounts,parent,layer);
      placed.set(row.id,layer);
      if (layer===3) selectedParents.add(parent);
    } else if (!railCells.has(key)) {
      railCells.add(key);
      // LJ-R47-QUOTA: rail still occupies the finer layers, with one stage slot left for a place.
      occupy(counts,key,quotas[2] > 1 ? 2 : 3);
      const hubs = railParents.get(parent) || 0;
      if (hubs<2) {
        railParents.set(parent,hubs+1);
        occupy(parentCounts,parent,hubs < 2*quotas[2]-1 ? 2 : 3);
      }
    }
    inherited.add(row.id);
  }

  const ranked = candidates.filter(capitalMapBaseName).sort(comparePlaces);
  // LJ-R29-CIVIC-VACANCY: a neighbourhood hall can stand alone, after the cell's stronger destinations.
  const emptyDetail = ranked.filter(row => row.emptyDetail), strongestInCell = new Map();
  if (emptyDetail.length && lastLayer >= 3) for (const row of ranked) {
    const key = keyOf(row,pitch);
    if (!strongestInCell.has(key)) strongestInCell.set(key,row.rank);
  }
  const waiting = new Set();
  const hasRetained = ranked.some(row => row.retainedLayer);
  for (let layer = 2; layer <= lastLayer; layer++) {
    // LJ-R27-CELL-SATURATION: an empty but physically blocked cell also has a finite trial budget.
    const misses = new Map();
    let offers = ranked.filter(row => row.layer===layer || waiting.has(row.id));
    if (hasRetained) {
      offers.sort((a,b) => b.rank-a.rank || Number(b.retainedLayer===layer)-Number(a.retainedLayer===layer) || comparePlaces(a,b));
    }
    if (layer===3) {
      offers = [...offers.filter(row=>!row.detailReserve && !row.emptyDetail), ...offers.filter(row=>row.detailReserve), ...emptyDetail];
    }
    for (const row of offers) {
      if (inherited.has(row.id) || placed.has(row.id)) continue;
      const key = keyOf(row, pitch), parent = keyOf(row, 2 * pitch);
      if (layer===3 && row.emptyDetail && (counts.has(key) || strongestInCell.get(key)>row.rank)) continue;
      const retainedHere = row.rank >= 300 && row.retainedLayer === layer;
      if (row.rank < 500 && !retainedHere && misses.get(key) >= 3) {
        if (layer < lastLayer) waiting.add(row.id);
        continue;
      }
      if (layer===3 && broad && row.detailReserve && selectedParents.has(parent)) {
        waiting.add(row.id);
        continue;
      }
      if (!hasRoom(counts,key,layer,1) || !hasRoom(parentCounts,parent,layer,2)) {
        if (layer < lastLayer) waiting.add(row.id);
        continue;
      }
      const result=place(row,layer);
      if (result!==true) {
        misses.set(key,(misses.get(key) || 0)+1);
        // An occupied icon footprint never clears as more marks arrive. Text reservations can.
        if (layer < lastLayer && result==='reserved') waiting.add(row.id);
        else waiting.delete(row.id);
        continue;
      }
      misses.delete(key);
      occupy(counts,key,layer);
      occupy(parentCounts,parent,layer);
      if (layer===3) selectedParents.add(parent);
      placed.set(row.id, layer);
    }
  }
  return placed;
}
