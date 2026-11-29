import { japanLandGroups } from '../data/japan-land-seams/index.js';

const resources = new Map();
const intersects = (a, b) => a[0] <= b[2] && a[1] <= b[3] && b[0] <= a[2] && b[1] <= a[3];

function readGroup(name) {
  if (!resources.has(name)) {
    const url = new URL('../data/japan-land-seams/' + name + '.json.gz', import.meta.url);
    const pending = fetch(url).then(async response => {
      if (!response.ok) throw new Error('日本陆面资料读取失败（' + response.status + '）');
      const bytes = new Uint8Array(await response.arrayBuffer());
      if (bytes[0] === 0x1f && bytes[1] === 0x8b) {
        const stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'));
        return new Response(stream).json();
      }
      return JSON.parse(new TextDecoder().decode(bytes));
    }).catch(error => { resources.delete(name); throw error; });
    resources.set(name, pending);
  }
  return resources.get(name);
}

// LJ-JAPAN-LAND-SEAMS: paint only verified physical surfaces behind the existing administrative map.
export function createJapanLandSeamPainter(redraw, onError) {
  const loaded = new Map();
  let visible = [], land = null, water = null;
  function acquire(name) {
    if (!loaded.has(name)) {
      loaded.set(name, []);
      readGroup(name).then(rows => { loaded.set(name, rows); redraw(); }, onError);
    }
    return loaded.get(name);
  }
  return (ctx, bounds, scale, colors) => {
    const groups = scale < 0.06 ? ['nationwide'] : scale < 0.3 ? ['overview'] : japanLandGroups.filter(group => intersects(group.b, bounds)).map(group => group.name);
    const next = groups.flatMap(acquire).filter(row => intersects(row.b, bounds));
    if (next.length !== visible.length || next.some((row, i) => row !== visible[i])) {
      visible = next;
      const dry = next.filter(row => !row.water).map(row => row.d);
      const wet = next.filter(row => row.water).map(row => row.d);
      land = dry.length ? new Path2D(dry.join('')) : null;
      water = wet.length ? new Path2D(wet.join('')) : null;
    }
    if (land) { ctx.fillStyle = colors.land; ctx.fill(land); }
    if (water) { ctx.fillStyle = colors.river; ctx.fill(water); }
  };
}

