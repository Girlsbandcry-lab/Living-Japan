// LJ-R26-QUADTREE: every cell has the same world origin and divides into four when its pitch halves.
export function capitalQuotaPitch(scale) {
  const near = Math.max(0, Math.min(1, Math.log2(scale / 5.2) / Math.log2(18 / 5.2)));
  const targetPixels = 160 - 70 * near;
  return 2 ** Math.round(Math.log2(targetPixels / scale));
}

const quotas = {2: 2, 3: 4};

function comparePlaces(a, b) {
  return b.rank - a.rank || (b.childCount || 0) - (a.childCount || 0) ||
    (a.id < b.id ? -1 : a.id > b.id ? 1 : 0);
}

// A parent shares its capacity across its four children. An isolated place only competes locally.
// A failed icon or name collision consumes neither the child's slot nor the parent's slot.
export function fillCapitalMapQuota(candidates, scale, maxLayer, place, occupied = []) {
  const pitch = capitalQuotaPitch(scale);
  const keyOf = (row, size) => Math.floor(row.x / size) + ',' + Math.floor(row.y / size);
  const counts = new Map(), parentCounts = new Map();
  const inherited = new Set();
  for (const row of occupied) {
    const key = keyOf(row, pitch);
    if (!counts.has(key)) {
      const parent = keyOf(row, 2 * pitch);
      counts.set(key, 1);
      parentCounts.set(parent, Math.min(2, (parentCounts.get(parent) || 0) + 1));
    }
    inherited.add(row.id);
  }

  const placed = new Map();
  const ranked = [...candidates].sort(comparePlaces);
  for (let layer = 2; layer <= Math.min(3, maxLayer); layer++) {
    for (const row of ranked) {
      if (row.layer !== layer || inherited.has(row.id) || placed.has(row.id)) continue;
      const key = keyOf(row, pitch), parent = keyOf(row, 2 * pitch);
      const used = counts.get(key) || 0, parentUsed = parentCounts.get(parent) || 0;
      if (used >= quotas[layer] || parentUsed >= 2 * quotas[layer] || !place(row, layer)) continue;
      counts.set(key, used + 1);
      parentCounts.set(parent, parentUsed + 1);
      placed.set(row.id, layer);
    }
  }
  return placed;
}
