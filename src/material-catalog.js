import { EX_PLACE_TAXONOMY_V3, IN_PLACE_TAXONOMY_V3 } from './place-taxonomy-v3.js';
// LJ-MATERIAL-CATALOG-01: empty classification paths and explicit climate regions share stable identities.
export const MATERIAL_LAYER_LABELS = {
  TN: '天气与四季',
  EX: '街区与户外',
  IN: '场馆与店铺',
  EV: '节庆与活动',
};

// LJ-EVENT-DATE-DEFAULTS-20261103: initial writing windows shared by event bodies and new fragments.
const eventDateDefaults = new Map(Object.entries({
  'ev.calendar.new-year': { months: [1], monthParts: [0] },
  'ev.calendar.coming-of-age': { months: [1], monthParts: [0, 1] },
  'ev.calendar.setsubun': { months: [2], monthParts: [0] },
  'ev.calendar.hina-matsuri': { startDate: '02-21', endDate: '03-10' },
  'ev.calendar.equinox': { months: [3, 9], monthParts: [1, 2] },
  'ev.calendar.childrens-day': { startDate: '04-25', endDate: '05-10' },
  'ev.calendar.tanabata': { months: [7, 8], monthParts: [0] },
  'ev.calendar.obon': { months: [7, 8], monthParts: [1] },
  'ev.calendar.moon-viewing': { months: [9, 10] },
  'ev.calendar.shichi-go-san': { months: [10, 11] },
  'ev.calendar.year-end': { months: [12], monthParts: [2] },
  'ev.calendar.christmas': { months: [12] },
  'ev.calendar.halloween': { months: [10] },
  'ev.traditional.setsubun': { months: [2], monthParts: [0] },
  'ev.traditional.new-year': { startDate: '12-21', endDate: '01-10' },
}));

export function defaultMaterialConditions(categoryId) {
  const conditions = eventDateDefaults.get(categoryId);
  return conditions ? structuredClone(conditions) : {};
}

const family = (id, name, layer, children, options = {}) => [
  { id, name, parentId: null, layer, ...options },
  ...children.map(([suffix, label, parentId = id]) => ({ id: `${id}.${suffix}`, name: label, parentId, layer })),
];

export const LEGACY_TN_CATEGORY_REDIRECTS = {
  'tn.light.dawn': 'tn.light.slot-03-06',
  'tn.light.sunrise': 'tn.light.slot-06-09',
  'tn.light.morning': 'tn.light.slot-09-12',
  'tn.light.noon': 'tn.light.slot-12-15',
  'tn.light.afternoon': 'tn.light.slot-15-18',
  'tn.light.sunset': 'tn.light.slot-15-18',
  'tn.light.twilight': 'tn.light.slot-18-21',
  'tn.light.night': 'tn.light.slot-21-24',
  'tn.wildlife.birds.common': 'tn.wildlife.birds',
  'tn.wildlife.birds.common.sparrow': 'tn.wildlife.birds',
  'tn.wildlife.birds.common.crow': 'tn.wildlife.birds',
  'tn.wildlife.birds.common.pigeon': 'tn.wildlife.birds',
  'tn.wildlife.birds.common.swallow': 'tn.wildlife.birds',
  'tn.wildlife.birds.common.kite': 'tn.wildlife.birds',
  'tn.wildlife.birds.common.heron': 'tn.wildlife.birds',
  'tn.wildlife.birds.common.duck': 'tn.wildlife.birds',
  'tn.wildlife.birds.common.gull': 'tn.wildlife.birds',
  'tn.wildlife.birds.common.migratory': 'tn.wildlife.birds',
  'tn.wildlife.insects.common': 'tn.wildlife.insects',
  'tn.wildlife.insects.common.cicada': 'tn.wildlife.insects',
  'tn.wildlife.insects.common.cricket': 'tn.wildlife.insects',
  'tn.wildlife.insects.common.firefly': 'tn.wildlife.insects',
  'tn.wildlife.insects.common.butterfly': 'tn.wildlife.insects',
  'tn.wildlife.insects.common.dragonfly': 'tn.wildlife.insects',
  'tn.wildlife.insects.common.bee': 'tn.wildlife.insects',
  'tn.wildlife.insects.common.mosquito': 'tn.wildlife.insects',
};

export const RETIRED_LEGACY_SCAFFOLD_PREFIXES = [
  'ex.architecture', 'ex.greenery', 'ex.street-objects', 'ex.daily-use', 'ex.users', 'ex.communities',
  'ex.living-conditions', 'ex.sounds-smells', 'ex.operating-state', 'in.content-parts', 'in.community',
];
export const isLegacyVenueScaffold = id => /^(?:in\.content-parts|in\.community)(?:\.|$)/u.test(id || '');
export const ZERO_PROSE_PLACE_TYPE_IDS = new Set([
  ...EX_PLACE_TAXONOMY_V3.filter(row => row.id === 'ex.living-belt' || row.id.startsWith('ex.living-belt.')).map(row => row.id),
  'in.retail.home-kiosk.general-specialty-shop', 'in.culture-leisure.sports-onsen.ball-court-ground',
]);
export const BUILTIN_MATERIAL_CATEGORIES = [
  ...family('tn.light', '天光与昼夜', 'TN', [
    ['slot-00-03', '午夜至三点'], ['slot-03-06', '三点至六点'], ['slot-06-09', '六点至九点'], ['slot-09-12', '九点至正午'],
    ['slot-12-15', '正午至十五点'], ['slot-15-18', '十五点至十八点'], ['slot-18-21', '十八点至二十一点'], ['slot-21-24', '二十一点至午夜'],
    ['moonlight', '月光与星辰'], ['daylength', '昼夜长短'],
  ], { autoRegional: true }),
  ...family('tn.temperature', '温度与体感', 'TN', [
    ['severe-cold', '严寒'], ['cold', '寒冷'], ['cool', '凉意'], ['mild', '温和'], ['warm', '暖意'],
    ['hot', '炎热'], ['extreme-heat', '酷热'], ['humid-heat', '湿热'], ['wind-chill', '风中寒意'],
    ['day-night-difference', '昼夜温差'], ['indoor-outdoor-difference', '室内外温差'],
  ], { autoRegional: true }),
  ...family('tn.weather', '天气与空气', 'TN', [
    ['climate-baseline', '旬期气候与空气基准'],
    ['clear', '晴朗'], ['cloudy', '多云'], ['overcast', '阴天'], ['rain', '降雨'], ['showers', '阵雨'],
    ['heavy-rain', '强降雨'], ['snow', '降雪'], ['blizzard', '风雪'], ['wind', '风'], ['strong-wind', '强风'],
    ['typhoon', '台风天气'], ['thunder', '雷雨'], ['fog', '雾'], ['humidity', '潮湿空气'], ['dry-air', '干燥空气'],
  ], { autoRegional: true }),
  ...family('tn.seasonal', '季节生活', 'TN', [
    ['spring-transition', '春季换季生活'], ['rainy-season', '梅雨期生活'], ['summer-cooling', '盛夏避暑与降温'],
    ['summer-evening', '夏季晚间生活'], ['typhoon-season', '台风季生活'], ['autumn-transition', '秋季换季生活'],
    ['winter-heating', '冬季取暖'], ['snow-season', '积雪期生活'], ['snow-removal', '冬季除雪'],
    ['seasonal-household', '季节家务与居家用品'], ['seasonal-street-use', '季节性街边停留'],
  ], { autoRegional: true }),
  ...family('tn.clothing', '季节衣着', 'TN', [
    ['light', '轻薄衣着'], ['layers', '换季叠穿'], ['coat', '秋冬外套'], ['heavy-winter', '严寒防寒衣着'],
    ['rainwear', '雨具与防雨衣着'], ['snowwear', '雪天衣着与鞋履'], ['sun-protection', '防晒衣着与用品'],
    ['summer-fabrics', '夏季衣料'], ['winter-accessories', '围巾手套等冬季配件'], ['indoor-adjustment', '进出室内时的衣着调整'],
  ], { autoRegional: true }),
  ...family('tn.surface', '地表与路面', 'TN', [
    ['dry', '干燥地面'], ['wet', '湿润路面'], ['puddles', '积水'], ['mud', '泥泞'],
    ['fresh-snow', '新雪覆盖'], ['packed-snow', '压实积雪'], ['ice', '路面结冰'], ['snowmelt', '融雪与雪水'],
    ['frost', '霜'], ['fallen-leaves', '落叶覆盖'], ['heat', '受热路面'], ['sand-dust', '浮沙与尘土'],
  ], { autoRegional: true }),
  ...family('tn.plants', '植物与植被', 'TN', [
    ['sakura', '樱花'], ['ume', '梅花'], ['peach', '桃花'], ['magnolia', '木兰与玉兰'], ['camellia', '山茶'],
    ['azalea', '杜鹃'], ['wisteria', '紫藤'], ['hydrangea', '绣球'], ['iris', '鸢尾与花菖蒲'], ['lotus', '荷花与睡莲'],
    ['sunflower', '向日葵'], ['cosmos', '波斯菊'], ['red-spider-lily', '彼岸花'], ['osmanthus', '桂花'],
    ['ginkgo', '银杏'], ['maple', '枫与槭'], ['pine', '松树'], ['cedar-cypress', '杉与桧'], ['bamboo', '竹'],
    ['evergreen-broadleaf', '常绿阔叶树'], ['subtropical', '亚热带植物'], ['reeds', '芦苇与水边草本'],
    ['grass', '草地与野草'], ['moss-ferns', '苔藓与蕨类'], ['street-trees', '行道树'], ['garden-flowers', '花坛与庭院花草'],
  ], { autoRegional: true }),
  ...family('tn.wildlife', '生物与动物活动', 'TN', [
    ['birds', '鸟类'], ['insects', '昆虫'], ['mammals', '哺乳动物'], ['amphibians-reptiles', '两栖与爬行动物'],
    ['freshwater', '淡水生物'], ['marine', '海岸与海洋生物'],
  ], { autoRegional: true }),

  ...EX_PLACE_TAXONOMY_V3.map(({ id, name, parentId, layer, nodeRole, prefix, iconId }) => ({ id, name, parentId, layer, nodeRole, prefix, iconId })),
  { id: 'ex.streetscape-puzzle', name: '街面通用物件、建筑外立面与街区状态拼图', parentId: null, layer: 'EX', nodeRole: 'material_tag' },
  { id: 'ex.streetscape-puzzle.street-objects', name: '街角公共物件与道路附属构造', parentId: 'ex.streetscape-puzzle', layer: 'EX', nodeRole: 'material_tag' },
  { id: 'ex.streetscape-puzzle.street-objects.utility-pole-mirror', name: '电线杆架空线网与窄巷转角凸面镜', parentId: 'ex.streetscape-puzzle.street-objects', layer: 'EX', nodeRole: 'material_tag' },
  { id: 'ex.streetscape-puzzle.street-objects.guardrail-bollard-tactile', name: '人行道防护栏、车止石柱与视觉盲道砖', parentId: 'ex.streetscape-puzzle.street-objects', layer: 'EX', nodeRole: 'material_tag' },
  { id: 'ex.streetscape-puzzle.street-objects.postbox-payphone-board', name: '街角红色邮筒、公用电话亭与町会揭示板', parentId: 'ex.streetscape-puzzle.street-objects', layer: 'EX', nodeRole: 'material_tag' },
  { id: 'ex.streetscape-puzzle.street-objects.garbage-station-net', name: '社区垃圾集积所与防乌鸦回收网', parentId: 'ex.streetscape-puzzle.street-objects', layer: 'EX', nodeRole: 'material_tag' },
  { id: 'ex.streetscape-puzzle.street-objects.election-poster-realty', name: '街边选举海报栏、防犯标语牌与不动产招贴架', parentId: 'ex.streetscape-puzzle.street-objects', layer: 'EX', nodeRole: 'material_tag' },
  { id: 'ex.streetscape-puzzle.street-objects.shop-awning-noren-shutter', name: '临街商铺遮雨棚、暖帘挂杆与闭店金属卷帘门', parentId: 'ex.streetscape-puzzle.street-objects', layer: 'EX', nodeRole: 'material_tag' },
  { id: 'ex.streetscape-puzzle.building-facade', name: '街区典型建筑外立面与院落围界', parentId: 'ex.streetscape-puzzle', layer: 'EX', nodeRole: 'material_tag' },
  { id: 'ex.streetscape-puzzle.building-facade.nagaya-machiya-lattice', name: '低层木造长屋与传统町家木格子立面', parentId: 'ex.streetscape-puzzle.building-facade', layer: 'EX', nodeRole: 'material_tag' },
  { id: 'ex.streetscape-puzzle.building-facade.tiled-zakkyo-sleeve-sign', name: '瓷砖贴面中小杂居楼与外挂铁梯袖招牌立面', parentId: 'ex.streetscape-puzzle.building-facade', layer: 'EX', nodeRole: 'material_tag' },
  { id: 'ex.streetscape-puzzle.building-facade.concrete-glass-curtain', name: '现代清水混凝土与玻璃幕墙商业办公立面', parentId: 'ex.streetscape-puzzle.building-facade', layer: 'EX', nodeRole: 'material_tag' },
  { id: 'ex.streetscape-puzzle.building-facade.ikkodate-wall-hedge-gate', name: '独栋住宅矮石墙、修剪绿篱与金属门柱院门', parentId: 'ex.streetscape-puzzle.building-facade', layer: 'EX', nodeRole: 'material_tag' },
  { id: 'ex.streetscape-puzzle.building-facade.apartment-corridor-balcony', name: '集合住宅外廊、逃生隔板晾衣阳台与底楼驻轮棚外景', parentId: 'ex.streetscape-puzzle.building-facade', layer: 'EX', nodeRole: 'material_tag' },
  { id: 'ex.streetscape-puzzle.planting-construction', name: '街面植栽微景与施工空铺日常切面', parentId: 'ex.streetscape-puzzle', layer: 'EX', nodeRole: 'material_tag' },
  { id: 'ex.streetscape-puzzle.planting-construction.street-tree-grate-bed', name: '城市道路行道树列、树池护栅与街角花坛', parentId: 'ex.streetscape-puzzle.planting-construction', layer: 'EX', nodeRole: 'material_tag' },
  { id: 'ex.streetscape-puzzle.planting-construction.alley-potted-plants', name: '窄巷民居门前密集花盆与塑料箱盆栽列', parentId: 'ex.streetscape-puzzle.planting-construction', layer: 'EX', nodeRole: 'material_tag' },
  { id: 'ex.streetscape-puzzle.planting-construction.vacant-shutter-lot', name: '空铺招租卷帘街面与待拆围栏空地', parentId: 'ex.streetscape-puzzle.planting-construction', layer: 'EX', nodeRole: 'material_tag' },
  { id: 'ex.streetscape-puzzle.planting-construction.roadwork-night-marshal', name: '市政道路管线开挖与夜间交通诱导施工围挡', parentId: 'ex.streetscape-puzzle.planting-construction', layer: 'EX', nodeRole: 'material_tag' },
  { id: 'ex.streetscape-puzzle.ambient-community', name: '跨街区环境声味与社群日常切面', parentId: 'ex.streetscape-puzzle', layer: 'EX', nodeRole: 'material_tag' },
  { id: 'ex.streetscape-puzzle.ambient-community.rail-elevated-rumble', name: '铁道沿线电车轰鸣、架线颤音与过路风震', parentId: 'ex.streetscape-puzzle.ambient-community', layer: 'EX', nodeRole: 'material_tag' },
  { id: 'ex.streetscape-puzzle.ambient-community.exhaust-laundry-scent', name: '后巷换气扇油烟、烘焙豆香与阳台柔顺剂气味', parentId: 'ex.streetscape-puzzle.ambient-community', layer: 'EX', nodeRole: 'material_tag' },
  { id: 'ex.streetscape-puzzle.ambient-community.multilang-bulletin-chat', name: '多语种生活告示、町会回览板与街角邻里寒暄', parentId: 'ex.streetscape-puzzle.ambient-community', layer: 'EX', nodeRole: 'material_tag' },
  ...family('ex.architecture', '建筑外观', 'EX', [
    ['height', '楼层与建筑高度'], ['wood', '木造外观'], ['brick', '砖砌外观'], ['concrete', '混凝土外观'],
    ['glass', '玻璃外墙'], ['nagaya', '长屋'], ['machiya', '町家'], ['mixed-use', '商住楼'],
    ['aged', '老旧建筑外观'], ['renovated', '翻修后的外观'], ['roof', '屋顶与檐口'], ['facade', '立面与墙面'],
    ['windows', '窗户与阳台'], ['fences', '围墙与院门'],
  ]),
  ...family('ex.greenery', '植物与绿化', 'EX', [
    ['street-trees', '行道树'], ['garden-trees', '庭院树'], ['hedges', '绿篱'], ['flowerbeds', '花坛'],
    ['potted-plants', '盆栽'], ['lawn', '草地'], ['flowers', '草花'], ['vines', '藤蔓与攀援植物'],
    ['community-gardens', '社区种植'], ['waterside-plants', '水边植被'],
  ]),
  ...family('ex.street-objects', '街面物件', 'EX', [
    ['signboards', '招牌'], ['shop-signs', '店招'], ['shop-lights', '店铺灯具'], ['streetlights', '路灯'],
    ['utility-poles', '电线杆与架空线'], ['vending-machines', '自动贩卖机'], ['benches', '长椅'],
    ['guardrails', '护栏'], ['bicycles', '停放的自行车'], ['awnings', '遮雨棚'], ['shutters', '卷帘门'],
    ['noticeboards', '告示板'], ['mailboxes', '邮筒'], ['bins', '垃圾容器与收集点'], ['cones', '路锥与临时围挡'],
  ]),
  ...family('ex.daily-use', '日常使用', 'EX', [
    ['shopping', '日常采购'], ['commuting', '通勤'], ['after-school', '放学时的使用'], ['walking', '散步'],
    ['running', '跑步'], ['cycling', '骑行'], ['dog-walking', '遛狗'], ['waiting', '等候'], ['queuing', '排队'],
    ['delivery', '送货与装卸'], ['cleaning', '清扫'], ['staying', '停留与休息'], ['meeting', '约见与交谈'],
    ['playing', '日常玩耍'], ['practice', '日常练习'], ['viewing', '观看与观赏'],
  ]),
  ...family('ex.users', '使用人群', 'EX', [
    ['residents', '居民'], ['students', '学生'], ['office-workers', '上班族'], ['shopkeepers', '店主与店员'],
    ['workers', '工人与作业人员'], ['audiences', '观众'], ['domestic-visitors', '国内游客'],
    ['foreign-visitors', '外国游客'], ['families', '亲子与家庭'], ['older-adults-living-alone', '独居长者'],
    ['children', '儿童'], ['young-adults', '青年'], ['older-adults', '长者'],
  ]),
  ...family('ex.communities', '社区与社群', 'EX', [
    ['long-term-residents', '长期居住群体'], ['student-renters', '学生租住群体'], ['older-residents', '老龄居民群体'],
    ['multinational', '多国居民与交流'], ['music', '音乐社群'], ['art', '艺术社群'], ['lgbtq', 'LGBTQ社群'],
    ['resident-organizations', '町会、自治会与居民组织'], ['language-culture', '语言与文化社群'],
    ['mutual-aid', '社区互助'],
  ]),
  ...family('ex.living-conditions', '居住与生活状况', 'EX', [
    ['housing-cost', '居住成本'], ['rental', '租住状况'], ['short-stay', '短期居住'], ['simple-lodging', '简易住宿'],
    ['public-housing', '公共住宅'], ['income', '收入状况'], ['employment', '就业状况'],
    ['student-housing', '学生居住'], ['company-housing', '企业宿舍与社宅'], ['housing-tenure', '自有与租赁居住'],
  ]),
  ...family('ex.sounds-smells', '声音与气味', 'EX', [
    ['traffic', '车辆声音'], ['railway', '铁路声音'], ['shops', '店铺声音'], ['music', '音乐'], ['voices', '人声'],
    ['school', '学校声音'], ['machinery', '机器与作业声音'], ['cooking', '烹饪气味'], ['seaside', '海边气味'],
    ['plants', '植物气味'], ['water', '水声'], ['animals', '动物与鸣虫声音'],
  ]),
  ...family('ex.operating-state', '营业与维护状态', 'EX', [
    ['open', '营业期间'], ['closed-hours', '休息与闭店时段'], ['vacant-shop', '空铺'], ['construction', '施工期间'],
    ['cleaning', '清扫维护'], ['repairs', '修缮期间'], ['seasonal-decoration', '季节装饰'],
    ['permanent-closure', '停业后的状态'], ['opening-preparation', '开业准备'],
  ]),

  ...IN_PLACE_TAXONOMY_V3.map(({ id, name, parentId, layer, nodeRole, prefix, iconId }) => ({ id, name, parentId, layer, nodeRole, prefix, iconId })),
  ...family('in.content-parts', '内容部位', 'IN', [
    ['introduction', '简介与身份'], ['exterior', '外观'], ['entrance', '入口'], ['layout', '内部布局'],
    ['floors', '楼层与分区'], ['seating', '座位'], ['display', '陈列'], ['equipment', '设备'], ['signage', '标识'],
    ['light', '光线'], ['sound', '声音'], ['smell', '气味'], ['usage', '使用方式'], ['people', '使用人群'],
  ]),

  ...family('ev.calendar', '年中行事', 'EV', [
    ['new-year', '正月与新年行事'], ['coming-of-age', '成人行事'], ['setsubun', '节分'], ['hina-matsuri', '女儿节'],
    ['equinox', '春秋彼岸'], ['childrens-day', '端午与儿童节'], ['tanabata', '七夕'], ['obon', '盂兰盆行事'],
    ['moon-viewing', '赏月行事'], ['shichi-go-san', '七五三'], ['year-end', '岁末行事'],
    ['christmas', '圣诞季活动'], ['halloween', '万圣节活动'],
  ]),
  ...family('ev.traditional', '传统祭礼与宗教活动', 'EV', [
    ['shrine-festival', '神社祭礼'], ['mikoshi-floats', '神轿与山车巡行'], ['temple-rites', '寺院法会与参拜活动'],
    ['setsubun', '节分撒豆'], ['bon-dance', '盆踊'], ['traditional-dance', '传统舞蹈巡演'],
    ['new-year', '年末年初行事'], ['local-rites', '地方传统仪式'],
  ]),
  ...family('ev.seasonal', '季节观赏与户外活动', 'EV', [
    ['flowers', '花季活动'], ['autumn-leaves', '红叶活动'], ['illumination', '灯光与点灯活动'], ['fireworks', '烟火大会'],
    ['snow-ice', '雪冰活动'], ['waterfront', '海岸与水边季节活动'], ['stargazing', '观星活动'], ['seasonal-opening', '季节性户外开放'],
  ]),
  ...family('ev.performance', '音乐、戏剧与街头演出', 'EV', [
    ['music-festival', '音乐祭'], ['theater-festival', '剧场节'], ['street-music', '街头音乐'], ['marching', '巡行演奏'],
    ['dance', '舞蹈演出'], ['street-artists', '街头艺人活动'], ['public-performance', '公共空间表演'], ['open-air-film', '露天电影与放映'],
  ]),
  ...family('ev.art', '艺术、展览与创作交流', 'EV', [
    ['art-festival', '艺术节'], ['neighborhood-exhibition', '街区展览'], ['gallery-events', '画廊联合活动'],
    ['open-studio', '开放工作室'], ['craft-exhibition', '工艺展示'], ['creative-workshop', '创作体验'],
    ['books-authors', '读书与作者活动'], ['local-history', '历史与地方文化展示'],
  ]),
  ...family('ev.food', '饮食、物产与店铺联动', 'EV', [
    ['food-festival', '饮食节'], ['themed-food', '咖喱等主题饮食活动'], ['tasting', '酒类品鉴'], ['regional-products', '地方物产活动'],
    ['market-festival', '市场节庆'], ['shop-tour', '店铺巡游活动'], ['shopping-street', '商店街联合活动'], ['temporary-dining', '期间限定餐饮空间'],
  ]),
  ...family('ev.markets', '市集、交易与交换', 'EV', [
    ['weekend', '周末市集'], ['antiques', '古物市'], ['flea-market', '跳蚤市场'], ['handmade', '手作市集'],
    ['farmers', '农产品市集'], ['books-records', '书市与唱片市'], ['exchange', '社区交换活动'], ['temporary', '临时集市'],
  ]),
  ...family('ev.sports', '运动、游憩与竞赛', 'EV', [
    ['community-sports', '地区运动会'], ['running-cycling', '跑步与自行车活动'], ['ball-games', '球类比赛'],
    ['traditional-games', '传统竞技'], ['walking', '街区步行活动'], ['outdoor-experience', '户外体验'],
    ['family-play', '亲子游憩'], ['open-practice', '公开练习与表演赛'],
  ]),
  ...family('ev.community', '社区、教育与公共参与', 'EV', [
    ['neighborhood', '町会与自治会活动'], ['school-festival', '学校文化祭'], ['campus-open', '校园开放'],
    ['residents', '居民交流'], ['cleanup', '社区清扫'], ['gardening', '园艺与绿地维护'], ['disaster-drill', '防灾演练'],
    ['lectures', '公共讲座'], ['volunteering', '志愿服务'],
  ]),
  ...family('ev.civic', '社群、纪念与公共表达', 'EV', [
    ['pride', 'Pride与LGBTQ社群活动'], ['language-culture', '国别或语言社群文化活动'], ['local-anniversary', '地方纪念活动'],
    ['remembrance', '追悼活动'], ['celebration', '公共庆祝'], ['issue-exhibition', '议题展览'],
    ['assembly-parade', '集会与游行'], ['cross-community', '跨社群交流'],
  ]),
];

export const MATERIAL_REGIONS = [
  { id: 'jp', name: '明确适用全国', parentId: null },
  { id: 'hokkaido', name: '北海道', parentId: 'jp', prefectureCodes: ['01'] },
  { id: 'tohoku', name: '东北', parentId: 'jp', prefectureCodes: ['02', '03', '04', '05', '06', '07'] },
  { id: 'kanto', name: '关东甲信', parentId: 'jp', prefectureCodes: ['08', '09', '10', '11', '12', '13', '14', '19', '20'] },
  { id: 'hokuriku', name: '北陆', parentId: 'jp', prefectureCodes: ['15', '16', '17', '18'] },
  { id: 'tokai', name: '东海', parentId: 'jp', prefectureCodes: ['21', '22', '23', '24'] },
  { id: 'kinki', name: '近畿', parentId: 'jp', prefectureCodes: ['25', '26', '27', '28', '29', '30'] },
  { id: 'chugoku', name: '中国地方', parentId: 'jp', prefectureCodes: ['31', '32', '33', '34'] },
  { id: 'shikoku', name: '四国', parentId: 'jp', prefectureCodes: ['36', '37', '38', '39'] },
  { id: 'kyushu-n', name: '九州北部与山口', parentId: 'jp', prefectureCodes: ['35', '40', '41', '42', '43', '44'] },
  { id: 'kyushu-s', name: '九州南部', parentId: 'jp', prefectureCodes: ['45', '46'] },
  { id: 'okinawa', name: '冲绳', parentId: 'jp', prefectureCodes: ['47'] },
  { id: 'metro', name: '首都城市圈', searchAliases: ['首都圈'], parentId: 'kanto', prefectureCodes: ['11', '12', '13', '14'] },
  { id: 'kitakanto-koshin', name: '北关东·甲信', parentId: 'kanto', prefectureCodes: ['08', '09', '10', '19', '20'] },
  { id: 'hokkaido-sw', name: '道央·道南', parentId: 'hokkaido' },
  { id: 'hokkaido-nw', name: '道北·日本海侧', parentId: 'hokkaido' },
  { id: 'hokkaido-east', name: '道东·鄂霍次克', parentId: 'hokkaido' },
  { id: 'tohoku-nihonkai', name: '东北日本海侧', parentId: 'tohoku', prefectureCodes: ['02', '05', '06'] },
  { id: 'tohoku-pacific', name: '东北太平洋侧', parentId: 'tohoku', prefectureCodes: ['03', '04', '07'] },
  { id: 'tokai-coast', name: '东海沿岸平原', parentId: 'tokai', prefectureCodes: ['22', '23', '24'] },
  { id: 'tokai-gifu', name: '岐阜·飞驒', parentId: 'tokai', prefectureCodes: ['21'] },
  { id: 'kinki-central', name: '京阪神与近畿内陆', parentId: 'kinki', prefectureCodes: ['25', '26', '27', '28', '29'] },
  { id: 'kinki-wakayama', name: '纪南·和歌山', parentId: 'kinki', prefectureCodes: ['30'] },
  { id: 'kinki-north', name: '北近畿日本海侧', parentId: 'kinki' },
  { id: 'sanin', name: '山阴', parentId: 'chugoku', prefectureCodes: ['31', '32'] },
  { id: 'sanyo', name: '山阳', parentId: 'chugoku', prefectureCodes: ['33', '34'] },
  { id: 'shikoku-seto', name: '四国濑户内侧', parentId: 'shikoku', prefectureCodes: ['37', '38'] },
  { id: 'shikoku-pacific', name: '四国太平洋侧', parentId: 'shikoku', prefectureCodes: ['36', '39'] },
  { id: 'kyushu-s-main', name: '南九州本土', parentId: 'kyushu-s', prefectureCodes: ['45', '46'] },
  { id: 'okinawa-main', name: '冲绳本岛', parentId: 'okinawa' },
  { id: 'sakishima', name: '先岛诸岛', parentId: 'okinawa' },
  { id: 'amami', name: '奄美', parentId: 'kyushu-s' },
];
