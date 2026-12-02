// LJ-MAP-LEVELS-20261031: object roles and zoom bands are shared by all three layouts.
export function mapLevelPolicy(mode, scale) {
  const near = scale > 1 / 0.62, street = scale > 1 / 0.3;
  return { mode, near, street, regionAnchor: scale > (1 / 0.3) * Math.exp(1), close: scale > 1 / 0.03,
    regions: true, featured: mode === 'schem' || mode !== 'map' && near,
    stations: mode === 'schem' || mode !== 'map' && near,
    ordinary: mode === 'ultra' && street,
    regionCircles: mode !== 'ultra', capitalBand: capitalZoomBand(scale) };
}

// LJ-R23-M3: gesture stops and marker-density bands serve separate purposes.
// LJ-R24-FULL-VIEW: complete mainland bounds in the capital railway projection.
export const CAPITAL_FULL_BOUNDS = [-1960, -1650, 3740, 3120];
export const CAPITAL_ZOOM_STEPS = [0.08, 0.14, 0.25, 0.45, 0.85, 1.6, 2.9, 5.2, 9.5, 18, 35, 72, 155, 320, 620];
export const CAPITAL_MAX_SCALE = CAPITAL_ZOOM_STEPS.at(-1);
export function capitalFitScale(width, height) {
  return Math.min(Math.max(120, width) / 5700, Math.max(120, height) / 4770) * 0.88;
}
export function minCapitalScale(width, height) {
  return Math.min(0.055, capitalFitScale(width, height));
}
export function capitalStepScale(scale, delta, minimum = CAPITAL_ZOOM_STEPS[0]) {
  const steps = minimum < CAPITAL_ZOOM_STEPS[0] ? [minimum, ...CAPITAL_ZOOM_STEPS] : CAPITAL_ZOOM_STEPS;
  const stops = delta > 0 ? steps : [...steps].reverse();
  const next = stops.filter(stop => delta > 0 ? stop > scale + 1e-6 : stop < scale - 1e-6);
  return next[Math.min(next.length, Math.abs(delta)) - 1] ?? scale;
}
export const CAPITAL_ZOOM_BANDS = [
  { band: 1, min: 0, max: 0.28, name: '首都圈全境' },
  { band: 2, min: 0.28, max: 2, name: '都县' },
  { band: 3, min: 2, max: 5, name: '区' },
  { band: 4, min: 5, max: 13, name: '街区群' },
  { band: 5, min: 13, max: 33, name: '街区' },
  { band: 6, min: 33, max: 100, name: '街' },
  { band: 7, min: 100, max: 250, name: '楼' },
  { band: 8, min: 250, max: CAPITAL_MAX_SCALE, name: '店' },
];
export function capitalZoomBand(scale) {
  const value = Number.isFinite(scale) ? Math.max(0, scale) : 0;
  return CAPITAL_ZOOM_BANDS.find(row => value < row.max)?.band || 8;
}

export const mapPointRole = entity => entity?.mapRole || (entity?.kind === 'map-region' ? 'region' :
  entity?.kind === 'station' || entity?.type === '车站' || ['train_station', 'light_rail_and_subway_station'].includes(entity?.subtype) ? 'station' : 'ordinary');

export const mapRolePriority = entity => ({ region: 0, featured: 1, station: 2, ordinary: 3 })[mapPointRole(entity)] ?? 3;

// The two railway sources use different names for the same physical service.
// Keep their geometry separate, but publish one visual identity for labels and stations.
const RAIL_STYLES = {
  'rail-jr-east-yamanote': ['山手线', '#9acd32', 'core'],
  'rail-jr-east-keihin-tohoku': ['京滨东北线', '#00b2e5', 'core'],
  'rail-jr-east-chuo': ['中央线', '#f15a22', 'major'],
  'rail-jr-east-chuo-sobu': ['总武线', '#ffd400', 'major'],
  'rail-jr-east-sobu': ['总武线', '#ffd400', 'major'],
  'rail-jr-east-saikyo': ['埼京线', '#00ac9a', 'major'],
  'rail-jr-east-shonan-shinjuku': ['湘南新宿线', '#e21f26', 'major'],
  'rail-jr-east-tokaido': ['东海道线', '#f68b1e', 'major'],
  'rail-jr-east-yokosuka': ['横须贺线', '#0067c0', 'major'],
  'rail-jr-east-keiyo': ['京叶线', '#c9242f', 'major'],
  'rail-jr-east-takasaki': ['高崎线', '#f68b1e', 'major'],
  'rail-jr-east-utsunomiya': ['东北线', '#f68b1e', 'major'],
  'rail-jr-east-joban': ['常磐线', '#1daf7e', 'major'],
  'rail-jr-east-yokohama': ['横滨线', '#2a9b50', 'local'],
  'rail-jr-east-nambu': ['南武线', '#e8b800', 'local'],
  'rail-jr-east-musashino': ['武藏野线', '#f15a22', 'local'],
  'rail-jr-east-sagami': ['相模线', '#009793', 'branch'],
  'rail-jr-east-hachiko': ['八高线', '#a8a39d', 'branch'],
  'rail-jr-east-kawagoe': ['川越线', '#a8a39d', 'branch'],
  'rail-jr-east-tsurumi': ['鹤见线', '#ffd400', 'branch'],
  'rail-jr-east-negishi': ['根岸线', '#00b2e5', 'major'],
  'rail-tokyo-metro-ginza': ['银座线', '#ff9500', 'core'],
  'rail-tokyo-metro-marunouchi': ['丸之内线', '#f62e36', 'core'],
  'rail-tokyo-metro-hibiya': ['日比谷线', '#b5b5ac', 'core'],
  'rail-tokyo-metro-tozai': ['东西线', '#00a7db', 'major'],
  'rail-tokyo-metro-chiyoda': ['千代田线', '#00bb85', 'major'],
  'rail-tokyo-metro-yurakucho': ['有乐町线', '#d7c447', 'major'],
  'rail-tokyo-metro-hanzomon': ['半藏门线', '#8f76d6', 'major'],
  'rail-tokyo-metro-namboku': ['南北线', '#00ac9b', 'major'],
  'rail-tokyo-metro-fukutoshin': ['副都心线', '#9c5e31', 'major'],
  'rail-toei-asakusa': ['浅草线', '#ef454a', 'major'],
  'rail-toei-mita': ['三田线', '#0079c2', 'major'],
  'rail-toei-shinjuku': ['新宿线', '#6cbb5a', 'major'],
  'rail-toei-oedo': ['大江户线', '#b6007a', 'major'],
  'rail-keio-line': ['京王线', '#dd0077', 'major'],
  'rail-keio-inokashira': ['京王井之头线', '#000088', 'local'],
  'rail-keio-new-line': ['京王新线', '#dd0077', 'local'],
  'rail-keio-sagamihara': ['京王相模原线', '#dd0077', 'local'],
  'rail-keio-takao': ['京王高尾线', '#dd0077', 'branch'],
  'rail-keio-dobutsuen': ['京王动物园线', '#dd0077', 'branch'],
  'rail-keio-keibajo': ['京王竞马场线', '#dd0077', 'branch'],
  'rail-odakyu-odawara': ['小田急线', '#2288cc', 'major'],
  'rail-odakyu-enoshima': ['小田急江ノ岛线', '#2288cc', 'local'],
  'rail-odakyu-tama': ['小田急多摩线', '#2288cc', 'local'],
  'rail-tokyu-toyoko': ['东急东横线', '#da0442', 'major'],
  'rail-tokyu-den-en-toshi': ['东急田园都市线', '#20a288', 'major'],
  'rail-tokyu-meguro': ['东急目黑线', '#009cd8', 'local'],
  'rail-tokyu-ikegami': ['东急池上线', '#009f40', 'local'],
  'rail-tokyu-tamagawa': ['东急多摩川线', '#ae0378', 'local'],
  'rail-tokyu-oimachi': ['东急大井町线', '#f18c43', 'local'],
  'rail-tokyu-setagaya': ['东急世田谷线', '#fcc800', 'branch'],
  'rail-tokyu-kodomonokuni': ['东急こどもの国线', '#0068b7', 'branch'],
  '东急新横滨线': ['东急新横滨线', '#a1764a', 'local'],
  'rail-tobu-sky-tree': ['东武晴空塔线', '#0f6cc3', 'major'],
  'rail-tobu-tojo': ['东武东上线', '#004098', 'major'],
  'rail-tobu-nikko': ['东武日光线', '#0f6cc3', 'local'],
  'rail-tobu-noda': ['东武野田线', '#2aa7b0', 'local'],
  'rail-seibu-ikebukuro': ['西武池袋线', '#f3a400', 'major'],
  'rail-seibu-shinjuku': ['西武新宿线', '#36a2dd', 'major'],
  'rail-seibu-haijima': ['西武拜岛线', '#0099d8', 'local'],
  'rail-seibu-kokubunji': ['西武国分寺线', '#0099d8', 'local'],
  'rail-seibu-tamagawa': ['西武多摩川线', '#f6b817', 'local'],
  'rail-seibu-tamako': ['西武多摩湖线', '#f6b817', 'local'],
  'rail-seibu-sayama': ['西武狭山线', '#e7a014', 'branch'],
  'rail-seibu-yamaguchi': ['西武山口线', '#e7a014', 'branch'],
  'rail-seibu-chichibu': ['西武秩父线', '#f3a400', 'branch'],
  'rail-keikyu-main': ['京急线', '#e5171f', 'major'],
  'rail-keikyu-kurihama': ['京急久里滨线', '#e5171f', 'local'],
  'rail-keikyu-zushi': ['京急逗子线', '#e5171f', 'local'],
  'rail-keikyu-daishi': ['京急大师线', '#e5171f', 'branch'],
  'rail-keisei-main': ['京成线', '#005aaa', 'major'],
  'rail-keisei-oshiage': ['京成押上线', '#005aaa', 'major'],
  'rail-keisei-narita-sky-access': ['京成成田空港线', '#005aaa', 'major'],
  'rail-keisei-chiba': ['京成千叶线', '#005aaa', 'local'],
  'rail-keisei-chihara': ['京成千原线', '#005aaa', 'local'],
  'rail-keisei-higashi-narita': ['京成东成田线', '#005aaa', 'branch'],
  'rail-keisei-kanamachi': ['京成金町线', '#005aaa', 'branch'],
  'rail-keisei-matsudo': ['京成松户线', '#005aaa', 'branch'],
  'rail-hokuso-hokuso': ['北总线', '#1a5cad', 'major'],
  'rail-sotetsu-main': ['相铁本线', '#0066b3', 'major'],
  'rail-sotetsu-izumino': ['相铁いずみ野线', '#0066b3', 'local'],
  'rail-shin-keisei': ['新京成线', '#ef5a29', 'local'],
  'rail-tsukuba-express': ['筑波快线', '#2e3192', 'major'],
  'rail-rinkai': ['临海线', '#00418e', 'major'],
  'rail-yurikamome': ['百合鸥号', '#0068b7', 'major'],
  'rail-tama-monorail': ['多摩单轨铁路', '#ff6600', 'local'],
  'rail-nippori-toneri': ['日暮里・舍人线', '#d53a77', 'local'],
  'rail-tokyo-sakura-tram': ['都电荒川线', '#009f40', 'local'],
  'rail-saitama-rapid': ['埼玉高速铁道线', '#00866b', 'local'],
  'rail-minatomirai': ['みなとみらい线', '#1c3f94', 'major'],
  'rail-enoden': ['江ノ岛电铁线', '#1e7f4f', 'local'],
  'rail-shonan-monorail': ['湘南单轨铁路', '#00479d', 'local'],
  'rail-yokohama-blue': ['横滨市营地铁蓝线', '#0070c0', 'major'],
  'rail-yokohama-green': ['横滨市营地铁绿线', '#00a33e', 'local'],
  'rail-hakone-tozan': ['箱根登山铁道', '#f15a22', 'local'],
  'rail-hakone-cable': ['箱根登山缆车', '#f15a22', 'branch'],
  'rail-hakone-ropeway': ['箱根空中缆车', '#f15a22', 'branch'],
  'rail-izu-hakone-sunzu': ['伊豆箱根铁道骏豆线', '#2f6eb5', 'local'],
  'rail-izu-hakone-daiyuzan': ['大雄山线', '#2f6eb5', 'local'],
  'rail-gakunan': ['岳南电车线', '#005baa', 'branch'],
  'rail-izu-kyuko': ['伊豆急行线', '#0094c8', 'local'],
  'rail-izu-hakone': ['伊豆箱根铁道线', '#2f6eb5', 'local'],
  'rail-chichibu': ['秩父本线', '#0070c0', 'local'],
  'rail-jr-east-gotemba': ['御殿场线', '#f08300', 'local'],
  'rail-jr-east-ito': ['伊东线', '#f68b1e', 'local'],
  'rail-jr-east-sobu-rapid': ['总武线', '#0067c0', 'major'],
  'rail-jr-east-narita': ['成田线', '#00b261', 'local'],
  'rail-jr-east-uchibo': ['内房线', '#00b2e5', 'local'],
  'rail-jr-east-sotobo': ['外房线', '#f15a22', 'local'],
  'rail-jr-east-togane': ['东金线', '#f15a22', 'branch'],
  'rail-jr-east-kururi': ['久留里线', '#00b2e5', 'branch'],
  'rail-jr-east-kashima': ['鹿岛线', '#c56b31', 'branch'],
  'rail-kominato': ['小凑铁道线', '#8d4d29', 'local'],
  'rail-isumi': ['いすみ线', '#f2b700', 'local'],
  'rail-choshi': ['铫子电気铁道线', '#a0473d', 'branch'],
  'rail-ryutetsu': ['流山线', '#b39b00', 'branch'],
  'rail-chiba-monorail-1': ['千叶都市モノレール1号线', '#28429a', 'local'],
  'rail-chiba-monorail-2': ['千叶都市モノレール2号线', '#28429a', 'local'],
  'rail-yamaman-yukarigaoka': ['ユーカリが丘线', '#74c7be', 'branch'],
  'rail-disney-resort': ['迪士尼度假区线', '#4bb5e5', 'branch'],
  'rail-toyo-rapid': ['东叶高速线', '#3f9a3f', 'local'],
  'rail-saitama-new-shuttle': ['伊奈线', '#f2b700', 'local',
  ],
  'rail-shibayama': ['芝山铁道线', '#2f8f5b', 'branch'],
};
const MLIT_NAMES = [
  [/^东日本旅客铁道 /, ''], [/^东海旅客铁道 /, ''], [/^东京地下铁 \d+号线/, ''],
  [/^东京都 \d+号线/, ''], [/^横滨市 1号线$/, '横滨市营地铁蓝线'], [/^横滨市 3号线$/, '横滨市营地铁蓝线'],
  [/^横滨市 4号线$/, '横滨市营地铁绿线'], [/^东武铁道 伊势崎线$/, '东武晴空塔线'],
  [/^东武铁道 东上本线$/, '东武东上线'], [/^东武铁道 /, '东武'],
  [/^西武铁道 西武秩父线$/, '西武秩父线'], [/^西武铁道 /, '西武'],
  [/^京王电铁 /, '京王'], [/^京滨急行电铁 本线$/, '京急线'], [/^京滨急行电铁 /, '京急'],
  [/^小田急电铁 小田原线$/, '小田急线'], [/^小田急电铁 /, '小田急'],
  [/^东急电铁 东急新横滨线$/, '东急新横滨线'], [/^东急电铁 /, '东急'],
  [/^相模铁道 /, ''], [/^京成电铁 本线$/, '京成线'], [/^京成电铁 /, '京成'],
  [/^首都圏新都市铁道 常磐新线$/, '筑波快线'], [/^横滨高速铁道 みなとみらい21线$/, 'みなとみらい线'],
  [/^小田急箱根 铁道线$/, '箱根登山铁道'], [/^小田急箱根 钢索线$/, '箱根登山缆车'],
  [/^舞滨リゾートライン ディズニーリゾートライン$/, '迪士尼度假区线'],
  [/^横滨シーサイドライン 金泽シーサイドライン$/, '金泽シーサイドライン'],
  [/^千叶都市モノレール 1号线$/, '千叶都市モノレール1号线'], [/^千叶都市モノレール 2号线$/, '千叶都市モノレール2号线'],
];
const COLOR_OVERRIDES = {
  相铁本线:'#0066b3', 相铁いずみ野线:'#0066b3', 相铁新横滨线:'#0066b3',
  江の岛线:'#00479d', 金泽シーサイドライン:'#f68b1e', 伊奈线:'#f2b700', 秩父本线:'#0070c0', いすみ线:'#f2b700',
  大山钢索线:'#0090d4', 箱根登山缆车:'#f15a22', 东急目黑线:'#009cd8', 东急池上线:'#009f40',
  东急多摩川线:'#ae0378', 东急世田谷线:'#fcc800', 东急新横滨线:'#a1764a',
  东海道新干线:'#578d98', 御殿场线:'#f08300',
  京急线:'#e5171f', 京急久里滨线:'#e5171f', 京急逗子线:'#e5171f', 京急大师线:'#e5171f',
  西武池袋线:'#f3a400', 西武新宿线:'#36a2dd', 西武山口线:'#e7a014', 西武狭山线:'#e7a014', 西武秩父线:'#f3a400',
  东武日光线:'#0f6cc3', 东武越生线:'#004098', 京成成田空港线:'#005aaa',
  有乐町线:'#d7c447', 东西线:'#00a7db', 新宿线:'#6cbb5a',
  筑波快线:'#2e3192', 埼玉高速铁道线:'#00866b', 北总线:'#1a5cad', 迪士尼度假区线:'#4bb5e5',
  横滨市营地铁蓝线:'#0070c0', 横滨市营地铁绿线:'#00a33e', みなとみらい线:'#1c3f94',
  流山线:'#b39b00', 江ノ岛电铁线:'#1e7f4f',
};
const railRank = { core: 0, major: 1, local: 2, branch: 3 };
const CANONICAL_RAIL_STYLES = {};
for (const style of Object.values(RAIL_STYLES)) {
  const previous = CANONICAL_RAIL_STYLES[style[0]];
  CANONICAL_RAIL_STYLES[style[0]] = [style[0], previous?.[1] || style[1], previous && railRank[previous[2]] < railRank[style[2]] ? previous[2] : style[2]];
}
export function capitalRailName(record) {
  const raw = String(record?.n || record?.name || record?.id || '').trim();
  const direct = RAIL_STYLES[record?.id]?.[0] || RAIL_STYLES[raw]?.[0];
  if (direct) return direct;
  for (const [pattern, replacement] of MLIT_NAMES) if (pattern.test(raw)) return raw.replace(pattern, replacement).trim();
  if (record?.id?.startsWith('mlit-') && raw.includes(' ')) return raw.slice(raw.indexOf(' ') + 1).trim();
  return raw.replace(/^JR(.+?)(?:（线路设施）|\(线路设施\))?$/, '$1').replace(/（线路设施）|\(线路设施\)/g, '').trim();
}
export function capitalRailColor(record) {
  const name = capitalRailName(record), raw = String(record?.n || record?.name || '');
  const calibrated = COLOR_OVERRIDES[name] || CANONICAL_RAIL_STYLES[name]?.[1] || RAIL_STYLES[record?.id]?.[1] || RAIL_STYLES[name]?.[1];
  if (calibrated) return calibrated;
  if (record?.id?.startsWith('mlit-') && raw.startsWith('东日本旅客铁道 ')) return '#2a9b50';
  return record?.c || '#94a8af';
}
export function capitalRailIdentity(record) {
  const direct = RAIL_STYLES[record?.id];
  const name = capitalRailName(record);
  return { name, color: capitalRailColor(record), railTier: CANONICAL_RAIL_STYLES[name]?.[2] || direct?.[2] || record?.railTier || 'local' };
}
export function capitalRailStationLines(station, railways = []) {
  const byId = new Map(railways.map(row => [row.id, row]));
  return [...new Set((station?.lineIds || []).map(id => capitalRailName(byId.get(id) || { id })).filter(Boolean))];
}
export function capitalStationLineCount(station, railways) {
  if (railways) return capitalRailStationLines(station, railways).length;
  if (Number.isFinite(station?.railLineCount)) return station.railLineCount;
  return new Set(station?.railLines || station?.lineIds || []).size;
}
export function capitalRailLevel(mode, scale) { return capitalZoomBand(scale); }
// LJ-R23-M1: geographical coverage and local station identity complement interchange counts.
export function capitalPeripheral(row) {
  const c = row?.coordinates || row?.displayAnchorCoordinates || row;
  const lon = Number(c?.longitude), lat = Number(c?.latitude);
  if (!Number.isFinite(lon) || !Number.isFinite(lat)) return Boolean(row?.peripheral);
  const near = (x,y,km) => Math.hypot((lon-x)*90.7,(lat-y)*111) < km;
  return !near(139.745,35.68,9) && !near(139.636,35.454,4.5);
}
export function pathSegments(d) {
  const segments = []; let command = '', current = null, numbers = [], segment = null;
  for (const token of String(d || '').match(/[MLZmlz]|-?\d*\.?\d+(?:e[-+]?\d+)?/gi) || []) {
    if (/^[MLZmlz]$/.test(token)) { command = token; numbers = []; if (/^Z$/i.test(token)) { current = null; segment = null; } continue; }
    if (!/^[ML]$/i.test(command)) continue;
    numbers.push(Number(token)); if (numbers.length < 2) continue;
    const point = [numbers[0], numbers[1]]; numbers = [];
    if (command === 'M' || command === 'm' || !current) { current = point; segment = [point]; segments.push(segment); command = 'L'; }
    else { segment.push(point); current = point; }
  }
  return segments;
}
export function pointInSegments(x, y, rings) {
  let inside = false;
  for (const ring of rings) {
    for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
      const a = ring[i], b = ring[j];
      if ((a[1] > y) !== (b[1] > y) && x < (b[0] - a[0]) * (y - a[1]) / (b[1] - a[1]) + a[0]) inside = !inside;
    }
  }
  return inside;
}

const overviewGatewayNames = new Set('秩父 西武秩父 熊谷 铫子 成田 馆山 木更津 箱根汤本 小田原 镰仓 高尾山口 川越'.split(' '));
export const capitalOverviewGateway = station => overviewGatewayNames.has(String(station.name || station.n || '').replace(/[站駅]$/u, ''));
const excursionGatewayNames = new Set('镰仓 江之岛 片濑江之岛 箱根汤本 强罗 小田原 川越 本川越 秩父 西武秩父 成田 木更津 馆山 高尾山口 奥多摩 逗子 热海'.split(' '));
const excursionGateway = station => excursionGatewayNames.has(String(station.name || station.n || '').replace(/[站駅]$/u,''));
export function markMunicipalStations(stations, areas) {
  const nearby = stations.filter(station => capitalPeripheral(station));
  for (const station of nearby) if (excursionGateway(station)) station.municipalGateway = true;
  for (const area of areas || []) {
    if (!/[市町村]$/u.test(area.n) || !area.b || !area.d) continue;
    const [left,top,right,bottom] = area.b;
    const center = [(left+right)/2,(top+bottom)/2], name = area.n.slice(0,-1);
    const choices = nearby.filter(s => s.x>=left && s.x<=right && s.y>=top && s.y<=bottom);
    if (!choices.length) continue;
    const rings = pathSegments(area.d);
    const ranked = choices.filter(station => pointInSegments(station.x, station.y, rings)).map(s => ({s, same:s.name.replace(/[站駅]$/u,'')===name, distance:Math.hypot(s.x-center[0],s.y-center[1])}));
    ranked.sort((a,b)=>Number(b.same)-Number(a.same) || capitalStationLineCount(b.s)-capitalStationLineCount(a.s) || a.distance-b.distance);
    if (ranked.length) ranked[0].s.municipalGateway = true;
  }
}
export function capitalRailVisible(record, level, scale, mode) {
  if (scale < 0.28) return ['core','major'].includes(record.railTier);
  return true; // Keep the transit network in all four views once the bay is in view.
}
export function capitalRailWidth(mode, tier) {
  const widths = mode === 'schem' ? [2.8, 2.2, 1.5, 1] : [1.35, 1.05, 0.75, 0.55];
  return widths[railRank[tier]] ?? 0.55;
}
const broadInterchanges = new Set('东京 新宿 涩谷 池袋 品川 上野 北千住 横滨 大宫'.split(' '));
const broadSecondaryStations = new Set('大手町 神田 新桥 饭田桥 日暮里 西日暮里'.split(' '));
export function capitalBroadHub(station) {
  const name = String(station.name || station.n || '').replace(/[站駅]$/u,'');
  return !broadSecondaryStations.has(name) && (broadInterchanges.has(name) || capitalStationLineCount(station) >= 8 || capitalOverviewGateway(station) || excursionGateway(station));
}
export function capitalStationLabelVisible(station, mode, scale) {
  if (mode !== 'schem' && scale < 2.9) return capitalBroadHub(station);
  if (scale < 0.28) return capitalOverviewGateway(station) || capitalStationLineCount(station) >= 8;
  if (capitalOverviewGateway(station) || excursionGateway(station) || station.municipalGateway && scale >= 1.6) return true;
  const band = capitalZoomBand(scale), count = capitalStationLineCount(station);
  return count >= ({ 1: 8, 2: 5, 3: 3, 4: 2, 5: 1 }[band] || 1);
}
export function capitalStationAnchorVisible(station, mode, scale, railways) {
  if (scale < 0.28) return capitalOverviewGateway(station) || capitalStationLineCount(station) >= 8;
  if (capitalOverviewGateway(station) || excursionGateway(station) || station.municipalGateway && scale >= 1.6) return true;
  const band = capitalZoomBand(scale), count = capitalStationLineCount(station, railways);
  const minimum = ({ 1: 5, 2: 3, 3: 2, 4: 1 }[band] || 1);
  return count >= minimum;
}
export function capitalStationAnchors(stations, bounds, mode, scale, railways) {
  const [left, top, right, bottom] = bounds, points = [];
  for (const station of stations) {
    if (station.x < left || station.x > right || station.y < top || station.y > bottom) continue;
    if (capitalStationAnchorVisible(station, mode, scale, railways)) points.push(station);
  }
  return points;
}

// LJ-R23-M2: a building is admitted by its own significance or its strongest tenant.
export const isCapitalCompassLandmark = row => ['047Y7','051X1','069RF','06ZHF','0C7E2'].includes(row?.id);
const broadPrincipalStages = new Set('047Y7 0484Y 051X1 05WC1 069RF 064DS 086K5 058PG'.split(' '));
export const capitalPrincipalStage = row => broadPrincipalStages.has(row.id);
function buildingClass(row) {
  return [row.typeId, row.materialTypeId, row.type, row.displayType].filter(Boolean).join(' ');
}
function shoppingDestination(row) {
  if (row.kind!=='facility') return 0;
  const type=row.type || row.displayType || '', material=row.materialTypeId || row.classificationId || '';
  const name=row.name || row.n || '';
  if (/^(?:百货|百货店|百货商场|大型购物中心)$/u.test(type) ||
      /(?:三越|伊势丹|松屋|高岛屋|松坂屋).*?(?:本馆|主馆)$/u.test(name) && row.childCount>=50) return 2;
  if (isGenericCommercialOrOfficeBuilding(row)) return 0;
  if (/mall-department|ex\.center\.complex/u.test(material) || /商场与百货|商业综合体/u.test(type)) {
    return row.childCount>=50 ? 2 : row.childCount>=5 ? 3 : 0;
  }
  return /in\.(?:specialty\.books|food\.food-hall|culture\.|entertainment\.(?:theater|cinema|music))/u.test(material) ||
    /书店|旧书|餐饮集合|美术馆|剧场|文化会馆/u.test(type) ? 3 : 0;
}
function streetShopScore(row) {
  const type=[row.materialTypeId,row.classificationId,row.displayType,row.type,row.subtype,row.categoryCode].filter(Boolean).join(' ');
  if (/in\.(?:specialty|subculture)\b|独立商店|专业商店|书店|書店|文具|乐器|珠宝/u.test(type)) return 35;
  if (/in\.(?:food|nightlife)\b|dining|drinking|restaurant|cafe|bar\b|餐|咖啡|酒吧|居酒屋|面包|甜点|小吃|喫茶|^食$|^酒$|^咖$/iu.test(type)) return 32;
  if (/in\.(?:specialty|subculture|retail)\b|retail|shop|store|零售|商店|服饰|服装|精品|文具|乐器|珠宝|食品|花店|纪念品|玩具/iu.test(type)) return 30;
  if (/in\.(?:culture|entertainment)\b|文娱|娱乐|画廊|剧场|劇場|影院/iu.test(type)) return 25;
  return 0;
}
// LJ-R25-FACILITY-TENANTS: keep destination buildings and ordinary office blocks distinct.
export function capitalBuildingKind(row) {
  if (row?.kind!=='facility') return '';
  if (/^(?:GINZA\s*SIX|东京交通会馆|东京中城|六本木之丘)$/iu.test(row.name || '')) return 'venue';
  if (isGenericCommercialOrOfficeBuilding(row)) return 'ordinary';
  return shoppingDestination(row) || /博物馆|美术馆|剧场|剧院|文化会馆|音乐厅|映画館/u.test(buildingClass(row)) ? 'venue' : '';
}
export function capitalTenantTier(row, written=false, favorite=false) {
  return written ? 0 : favorite ? 1 : capitalShopTier(row)>=2 ? 2 : 3;
}
export function capitalStreetSelection(row) {
  if (isGenericCommercialOrOfficeBuilding(row) || routineCare(row)) return false;
  const type=buildingClass(row), name=row.name || row.n || '';
  if (/连锁|连锁店|大型卖场|便利店/u.test(type)) return false;
  return /specialty\.books|画廊|书店|古书|小剧场|演艺场所/u.test(type) ||
    streetShopScore(row)>0 && (/(?:旗舰店|本舗|老铺|老舗)/u.test(name) ||
      /(?:本店|总店)\s*$/u.test(name) && (
        /自家烘焙|复古|调酒师|独立/u.test(type) ||
        /dining|drinking|in\.food/u.test(type) && /专门/u.test(type) ||
        /stationery|musical-instruments|文具|乐器/u.test(type)
      ));
}
export function isGenericCommercialOrOfficeBuilding(row) {
  return /office-bldg|commercial-bldg|zakkyo|living-work\.(?:offices|coworking)|办公设施|办公楼|写字楼|共享办公|办公杂居|商业杂居|婚礼教堂|婚礼会场|贷会议室|出租会议室/iu.test(buildingClass(row))
    || /ビル|Building|BLDG|メゾン|コーポ|ハイツ|マンション|号[館馆]|[別别][館馆]|アネックス|GEMS\s/iu.test(row.name || row.n || '');
}
function routineCare(row) {
  return /诊所|诊疗所|診療所|门诊部|检验室|检验所|理疗室|整体院|鍼灸院|整骨院|接骨院|治療院|クリニック|clinic/iu.test(buildingClass(row)+' '+(row.name || row.n || ''));
}
function campusOrHospital(row) {
  return /大学|校区|校园|医院|病院/u.test(buildingClass(row)+' '+(row.name || row.n || ''));
}
function majorPublicStage(row) {
  const text = buildingClass(row), name = row.name || row.n || '';
  if (/GINZA\s*SIX|六本木之丘|六本木ヒルズ|东京中城|东京交通会馆|东京国际论坛|Ginza Six/iu.test(name)) return true;
  if (/百货.*(?:本[店馆]|总店)|(?:三越|伊势丹|高岛屋|松屋|松坂屋).*本[店馆]|大型购物中心|超大型综合体|国际机场|国际客运港|大型体育场|大型体育馆|综合竞技场|国家体育场|巨蛋|会展中心/u.test(text+' '+name)) return true;
  if (/大学校区|大学校园|大学主楼|三级医院|大学附属医院|综合医院|国立医院|都市公园|大型公园|历史庭园|国立公园|国家公园|国立博物馆|公立博物馆|国家博物馆|公立美术馆|都立美术馆|大型博物馆|大型美术馆/u.test(text+' '+name) || row.type === '大学') return true;
  if (row.anchorRole==='landmark' || row.mapPriority==='landmark') {
    return /公园|庭园|神社|神宫|寺院|大学|医院|博物馆|美术馆|体育场|竞技场|机场|客运港|百货/u.test(text) && !/街心|儿童游乐场|社区小公园|诊所|小型展厅/u.test(text);
  }
  return isCapitalCompassLandmark(row);
}
export function capitalShopTier(row, written = false, star = false) {
  const intro = Boolean(row.shortIntro || row.summary || row.hasSummary || row.placeMetadata?.shortIntro);
  return written ? 4 : star && intro ? 3 : star || intro ? 2 : 1;
}
// Authored writing areas which are destinations for a metropolitan or cross-prefectural trip.
const regionalDestinations = new Set('00SBH 01Z0B 02C9U 02Y5X 03QFR 03VFL 0484Y 058PG 07S7R 0CEY1 0DJ6A 0DNIS 0DTDB 0DZQB 0EF4D 0EETI'.split(' '));
const cityDestinations = new Set('0391D 04FVS 05FW5 05J2Z 07DF2 08G2H 09QTH 0A95W 0BHMH 0DDF2 0DHNR 0E7W9 0EEB4 0EFNT'.split(' '));
export function capitalAuthoredAreaVisible(row, scale) {
  return scale >= 2.9 || regionalDestinations.has(row.id) || scale >= 0.85 && cityDestinations.has(row.id);
}
export function capitalRegionalStage(row) {
  const text = buildingClass(row), name = row.name || row.n || '';
  if (/诊所|门诊|研究室|研究所|学部|学科|科室|实验室|附属中学|食堂/u.test(text+' '+name)) return false;
  return /大学校区|大学校园|大学主楼|大学附属医院|综合医院|国立医院|三级医院|地方百货|商场与百货|百货商店/u.test(text) ||
    row.type === '大学' || /(?:大学(?:病院|附属医院)?|综合医院|総合病院|百货店)$/u.test(name);
}
export function capitalBroadAreaMode(row,mode,scale) {
  if (scale >= 2.9 || mode === 'ultra' && scale >= 0.45) return true;
  return regionalDestinations.has(row.id) || scale >= 0.85 && cityDestinations.has(row.id);
}
function individualShop(row) {
  const type = [buildingClass(row),row.classificationId,row.subtype].join(' ');
  return /(?:dining|drinking|retail|restaurant|趣味零售|饮食|餐饮|饭店|餐厅|料理|食堂|居酒屋|酒场|酒吧|咖啡|茶馆|面包|甜点|洋果子|文具|书店|纪念品|服装店|零售|独立商店)/iu.test(type) && !/百货|商业综合体|购物中心/u.test(type);
}
export function capitalOrdinaryVisible(row, scale) {
  if (isGenericCommercialOrOfficeBuilding(row)) return scale >= (capitalPeripheral(row) ? 18 : 35);
  return scale >= 5.2;
}
export function capitalModeAllows(row, mode, scale, written, favorite) {
  if (mode === 'schem') return isCapitalCompassLandmark(row) && scale >= 0.28;
  const role = row.livingAreaRole || ({largeArea:'large',smallArea:'small'})[row.anchorRole || row.mapPriority];
  if (role) return written ? (scale < 5.2 ? capitalBroadAreaMode(row,mode,scale) : capitalAuthoredAreaVisible(row,scale)) : (role === 'large' ? scale >= 0.85 : scale >= 5.2);
  if (scale < 0.28) return false;
  const near = capitalOrdinaryVisible(row,scale);
  const generic = isGenericCommercialOrOfficeBuilding(row);
  const significant = row.capitalNotableMemberCount || 0;
  const major = majorPublicStage(row);
  if (isCapitalCompassLandmark(row) || capitalPrincipalStage(row) || /^(?:GINZA\s*SIX|六本木之丘|东京中城)$/iu.test(row.name || '')) return true;
  if (scale < 5.2) {
    const regional = capitalRegionalStage(row);
    if ((scale >= 2.9 || !regional && !campusOrHospital(row)) && !individualShop(row) && !generic && !routineCare(row) && major) return true;
    if (mode === 'map') return false;
    const tier = capitalShopTier(row,written,favorite);
    if (scale >= 0.45 && (written || favorite || tier >= 3 || significant >= 4) || scale >= 1 && tier >= 2) return true;
    return mode === 'ultra' && scale >= 0.45 && regional;
  }
  if (written) return true;
  const stage = (major && !generic && !routineCare(row) && (scale >= 2.9 || !campusOrHospital(row))) || significant >= 5 ||
    generic && /GINZA\s*SIX|六本木之丘|东京中城/iu.test(row.name || '');
  if (stage) return true;
  if (scale>=5.2) {
    const destination=shoppingDestination(row);
    if (destination===2 || destination===3 && scale>=9.5 && mode!=='map') return true;
  }
  if (mode === 'map') return false;
  if (generic) return mode === 'ultra' && near;
  if (scale>=35 && capitalStreetSelection(row)) return true;
  if (favorite || significant >= 3 || row.kind !== 'facility' && capitalShopTier(row) >= 2) return scale >= 2.9;
  return mode === 'ultra' && near;
}
export function capitalAnchorVisible(row, mode, scale) {
  return capitalModeAllows(row,mode,scale,false,false);
}
function capitalNormalAtBand(row, mode, band) {
  const definition = CAPITAL_ZOOM_BANDS[band - 1];
  const scale = definition.max === CAPITAL_MAX_SCALE ? CAPITAL_MAX_SCALE : definition.max - 1e-7;
  const kind = row?.anchorRole || row?.mapPriority;
  if (kind) {
    return capitalAnchorVisible(row, mode, scale);
  }
  const role = mapPointRole(row);
  if (role === 'station') return capitalStationAnchorVisible(row, mode, scale);
  if (role === 'ordinary') return mode === 'ultra' && band >= 5;
  if (role === 'featured') return mode !== 'schem' && mapLevelPolicy(mode, scale).featured;
  return true;
}

// Favorites and written places retain their own role and mode, but enter two bands early.
// Testing each band's normal rule avoids weakening station interchange thresholds.
export function capitalEmphasizedVisible(row, mode, scale, { label = false } = {}) {
  const current = capitalZoomBand(scale);
  for (let entry = 1; entry <= CAPITAL_ZOOM_BANDS.length; entry++) {
    const definition = CAPITAL_ZOOM_BANDS[entry - 1];
    const sample = definition.max === CAPITAL_MAX_SCALE ? CAPITAL_MAX_SCALE : definition.max - 1e-7;
    const normal = label && mapPointRole(row) === 'station' && !row?.mapPriority
      ? capitalStationLabelVisible(row, mode, sample) : capitalNormalAtBand(row, mode, entry);
    if (normal) return current >= Math.max(1, entry - 2);
  }
  return false;
}

export function capitalPointPriority(row, mode, scale) {
  const band = capitalZoomBand(scale);
  if (routineCare(row)) return 0;
  if (mapPointRole(row) === 'station') return 90 + capitalStationLineCount(row);
  if (row.mapPriority === 'largeArea') return mode === 'map' && band <= 3 ? 85 : 25;
  if (row.mapPriority === 'smallArea') return mode === 'map' || band === 4 ? 75 : 45;
  if (scale>=5.2 && isGenericCommercialOrOfficeBuilding(row) && !majorPublicStage(row)) return 12;
  if (row.mapPriority === 'landmark') return 80;
  if (row.mapPriority === 'facility' && scale<5.2) return 70 + Math.min(9,Math.log10(Math.max(1,row.childCount || 1))*4);
  if (majorPublicStage(row)) return 65;
  if (capitalShopTier(row) >= 2) return 45;
  const destination=shoppingDestination(row);
  if (destination) return destination===2 ? 64 : 41;
  return streetShopScore(row) || (row.mapPriority==='facility' ? 12 : 15);
}
export function capitalClusterThreshold(scale) {
  const band = capitalZoomBand(scale);
  return band === 6 ? 10 : band === 7 ? 4 : band >= 8 ? 2 : Infinity;
}

// Most living-area names end in a generic locality suffix. Map labels drop it unless the short form would be a
// single character, name a station or an anchored place, or repeat the name of an overlapping area.
export const CAPITAL_AREA_SUFFIX = /(?:周边|一带|附近|生活圈|地域|地区)$/;
export function capitalAreaLabels(anchors = [], stations = []) {
  const isArea = row => row.mapPriority === 'largeArea' || row.mapPriority === 'smallArea';
  const areas = anchors.filter(row => isArea(row) && row.livingAreaBounds && row.name);
  const reserved = new Set([...stations, ...anchors.filter(row => !isArea(row))].map(row => row.name));
  const claimed = new Map(), labels = {};
  const overlaps = (a, b) => !(a[2] < b[0] || a[0] > b[2] || a[3] < b[1] || a[1] > b[3]);
  const claim = (name, bounds) => { if (claimed.has(name)) claimed.get(name).push(bounds); else claimed.set(name, [bounds]); };
  for (const row of areas) claim(row.name, row.livingAreaBounds);
  for (const kind of ['largeArea', 'smallArea']) for (const row of areas) {
    if (row.mapPriority !== kind || !CAPITAL_AREA_SUFFIX.test(row.name)) continue;
    const short = row.name.replace(CAPITAL_AREA_SUFFIX, ''), bounds = row.livingAreaBounds;
    if (short.length < 2 || /[站駅]$/.test(short) || reserved.has(short) || claimed.get(short)?.some(other => overlaps(other, bounds))) continue;
    labels[row.id] = short; claim(short, bounds);
  }
  return labels;
}

export function presentationForRegion(data, code, included = []) {
  const codes = new Set(included.length ? included : [String(code)]);
  const inRegion = entity => code === '00' || codes.has(entity.regionCode);
  const regions = (data.regions || []).filter(inRegion), anchorIds = new Set(regions.map(row => row.displayAnchorPlaceId).filter(Boolean));
  return { ...data, regions, featured: (data.featured || []).filter(inRegion), anchorPlaces: (data.anchorPlaces || []).filter(row => anchorIds.has(row.id)) };
}
