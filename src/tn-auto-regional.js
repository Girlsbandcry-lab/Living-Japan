// LJ-TN-AUTO-REGIONAL-20261130: regional suggestions and explicit place/keyword matches have independent controls.
export const tnModes = {
  urban_daily: '城市日常（默认）', nature_full: '郊野与公园', all: '全部开启',
  bound_only: '仅按地点关联', custom: '自定义',
};
const headings = {
  'tn.light': '天光与夜色', 'tn.weather': '天气与空气', 'tn.temperature': '气温与体感', 'tn.clothing': '日常衣着',
  'tn.surface': '街面与地面', 'tn.seasonal': '时令起居', 'tn.plants': '草木景致', 'tn.wildlife': '鸟兽虫鱼',
};
const cityNature = new Set(['tn.plants.street-trees', 'tn.plants.ginkgo', 'tn.plants.maple', 'tn.plants.sakura', 'tn.plants.grass', 'tn.wildlife.birds']);

export function normalizeTnAutoRegional(value) {
  return {
    mode: Object.hasOwn(tnModes, value?.mode) ? value.mode : 'urban_daily',
    customEnabledIds: [...new Set(Array.isArray(value?.customEnabledIds) ? value.customEnabledIds.filter(id => typeof id === 'string' && id) : [])],
  };
}

export function tnLeafChoices(library) {
  const rows = Object.values(library?.categories || {}).filter(row => row.layer === 'TN');
  const parents = new Set(rows.map(row => row.parentId));
  return rows.filter(row => !parents.has(row.id)).map(row => {
    let root = row, automatic = Boolean(row.autoRegional);
    while (library.categories[root.parentId]) {
      root = library.categories[root.parentId];
      automatic ||= Boolean(root.autoRegional);
    }
    return { id: row.id, name: row.name, group: root.id, groupName: headings[root.id] || root.name, automatic };
  });
}

export function regionalTnIds(choices, value) {
  const { mode, customEnabledIds } = normalizeTnAutoRegional(value);
  if (mode === 'bound_only') return new Set();
  const custom = new Set(customEnabledIds);
  return new Set(choices.filter(row => {
    if (mode === 'custom') return custom.has(row.id);
    if (mode === 'all') return true;
    if (!Object.hasOwn(headings, row.group)) return row.automatic;
    if (mode === 'nature_full') return true;
    if (row.group === 'tn.plants' || row.group === 'tn.wildlife') return cityNature.has(row.id);
    return row.id !== 'tn.surface.mud';
  }).map(row => row.id));
}

function sliceLabel(title, leaf) {
  const cleaned = (title || '').replace(/[·・]\s*\d{1,2}月[^·・]*$/u, '')
    .replace(/[（(](?:晴|阴|多云|降雨|降雪|小雨|大雨|已[经]?停雨|停雨|积雪|强风|风雪|雷雨|台风|雨雪|天气)[^（）()]*[）)]/gu, '').trim();
  if (!cleaned || cleaned === leaf) return '';
  const parts = cleaned.split(/[·・]/u).map(part => part.trim()).filter(Boolean);
  if (parts[0] === leaf && parts[1]?.startsWith(leaf)) parts.shift();
  return parts.join('·');
}

export function renderRegionalTn(items, library) {
  const hasSlot = items.some(item => item.categoryId?.startsWith('tn.light.slot-'));
  const grouped = new Map(), counts = new Map();
  for (const item of items) {
    const id = item.categoryId;
    if (hasSlot && id === 'tn.light.daylength') continue;
    const group = id && Object.keys(headings).find(key => id === key || id.startsWith(key + '.')) || '';
    if (!grouped.has(group)) grouped.set(group, []);
    grouped.get(group).push(item);
    if (id) counts.set(id, (counts.get(id) || 0) + 1);
  }
  return [...Object.keys(headings), ''].filter(key => grouped.has(key)).map(key => {
    const paragraphs = grouped.get(key).map(item => {
      const label = counts.get(item.categoryId) > 1 && sliceLabel(library?.fragments?.[item.materialFragmentId]?.title || item.displayName, library?.categories?.[item.categoryId]?.name);
      return label ? label + '：' + item.body : item.body;
    });
    return (key ? '【' + headings[key] + '】\n' : '') + paragraphs.join('\n\n');
  }).join('\n\n');
}
