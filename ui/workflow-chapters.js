const step = (id, title, text, action, params = {}, options = {}) => ({ id, title, text, action, params, ...options });
const scene = '4月12日，傍晚18:00，小雨。我们在示例县示例市木窗咖啡店。';
const rainScene = '4月12日，傍晚18:00。我们在示例县示例市木窗咖啡店，走到雨天檐下。天气：小雨。';
const dryScene = '7月12日，下午15:00。我们在示例县示例市木窗咖啡店，望向雨天檐下。天气：晴朗。';
// LJ-WORKFLOW-CONTENT-20261129
const overnightScene = (day, time) => `2026年11月${day}日，${time}。我们在示例县示例市木窗咖啡店，等夜场散席。`;
const overnightEntry = 'demo-overnight';

export const WORKFLOW_CHAPTERS = [
  {
    id: 'interface', label: '跟着一句聊天找写作资料',
    summary: '看一段咖啡店的剧情，再看看 AI 写作前能看到哪些资料。',
    steps: [
      step('purpose', '我们先去木窗咖啡店', '这是演示用的地方，接下来一直用它讲例子。想自己试就点标出来的地方。也可以点小窗的蓝色按钮看刚才那项操作。看完再点「下一步」。', 'map.select', { entity: 'cafe' }),
      step('story', '让故事里有个地方', '人物走进咖啡店时，外面正在下小雨。看底下这句聊天，店在哪儿、几点钟、什么天气，都可以顺着剧情写进去。', 'host.chat', { text: scene }, { surface: 'host' }),
      step('read', '看看这句话被读懂了多少', '「诊断」里先看地点、时间和天气。看到木窗咖啡店、傍晚和小雨，就知道这句话里的线索用上了。', 'diagnostic.preview'),
      step('assembled', '看看 AI 写之前会读到什么', '打开「提示词全文」，找找咖啡店的描写。这是按眼前这句聊天准备的资料，真写完一轮也可以回来查看当时用了什么。', 'diagnostic.show', { tab: 'prompt' }),
      step('pages', '平时想找什么，就去那一页', '找地方和路线去「地图」，读一处地点去「地区」，想知道这轮用了什么去「诊断」。现在打开的是可以调布局和主题的「常用设置」。', 'settings.open', { tab: 'common' }),
      step('entry', '下次从达摩回来', '单击达摩打开工作区。电脑右键、手机长按会打开快捷菜单。框住的「提示注入」是总开关，想暂时不带背景资料时，可在这里关掉。', 'host.quickMenu', {}, { surface: 'host' }),
    ],
  },
  {
    id: 'map', label: '在地图上找路',
    summary: '从木窗咖啡店走到林荫庭院，把路程接进故事。',
    steps: [
      step('search', '先找到木窗咖啡店', '在地图里搜店名。列表和地图上的数字是一一对应的，结果多的时候可以缩小地区，或点「总览本页」一起看。', 'map.search', { query: '木窗咖啡店' }),
      step('choose', '认准这一家', '点店名，地图会移过去，详情也换成这家店。只想看看它在哪儿，点旁边的图钉就行。', 'map.select', { entity: 'cafe' }),
      step('full', '把地图放大一点看', '全地图能腾出更多地方看周边，也能接着搜、缩放和设路线。几个点挤在一起时，从弹出的名单里挑。看够了，竖版和手机点左上角「返」，横版点顶栏「退出全图」。', 'map.full', { open: true }),
      step('append', '让店名自己带上地区', '用地点卡的「＋追加」，聊天框会添上这家店的完整称呼。看看下方新加的文字，可以直接接着写。', 'map.append', {}, { surface: 'host' }),
      step('origin', '人物从这里出发', '把咖啡店设为起点。路线区会记下来，可以放心去找目的地。', 'map.origin'),
      step('other-place', '再去找人物要去的庭院', '地点详情已经换成林荫庭院，路线还记得从木窗咖啡店出发。', 'map.select', { entity: 'court' }),
      step('destination', '走到林荫庭院', '把庭院设为终点，路线区就有两头了。写回程时，可以点两端之间的互换按钮。', 'map.destination'),
      step('travel', '走过去要多久', '选「步行」，看大约几分钟。写角色开车或骑车时，也可以改成对应方式。', 'map.travel', { mode: 'walking' }),
      step('depart', '把路程接进这段剧情', '点「追加路线」，低头看聊天框，两头的地点、走法和大约多久都已经加进去。你可以改完再发送。', 'map.depart', {}, { surface: 'host' }),
      step('favorite', '下次一按就回到这家店', '在「四个常用地点」里对一个空位点「用当前点」，取个短名再保存。以后点地图边上的「木窗」就能回来。手机上的「最近」和「暂存」是另外的找回办法。', 'settings.set', { scope: 'favorite', index: 0, entity: 'cafe', label: '木窗', save: true }),
    ],
  },
  {
    id: 'locations', label: '进会馆找店，再把它收藏',
    summary: '沿着地点的归属找店，看看正文和地图上的收藏标记。',
    steps: [
      step('hall', '先看店开在哪座会馆', '「地区」里选到的是庭院会馆。看名称上方的路径，知道这座会馆在林荫庭院里。', 'browse.locate', { entity: 'hall' }),
      step('children', '打开会馆里有哪些地方', '点「下级」，会馆里两家咖啡店就会列出来。写楼里的一处店或房间时，也可以这样一层层进去找。', 'browse.children', { entity: 'hall' }),
      step('cafe', '这家就是木窗咖啡店', '看店名旁的归属，确认它就在刚才那座会馆里。遇到同名店，也可以用这行信息分清是哪一家。', 'browse.locate', { entity: 'cafe' }),
      step('read', '写进门的场景前，先读读这家店', '这里能看到入口、长桌和座位的安排。地图上的一句话帮你认地点，店铺正文才有这些可以写进故事的细节。', 'place.read', { entity: 'cafe' }),
      step('return', '读完回到会馆看看', '沿着路径点回庭院会馆，还能继续看同一座楼里的另一家店。', 'browse.locate', { entity: 'hall' }),
      step('star', '以后常写这家店，就收藏它', '点「收藏」后，木窗咖啡店在同一层的名单里更好找。故事需要顺带介绍附近同类地点时，也会先选你收藏的，数量仍按你的设置。', 'browse.favorite', { entity: 'cafe', value: true }),
      step('map-star', '回地图确认这家店已收藏', '地点卡片右上角，定位键左边的金星表示已收藏。点击它可以取消收藏，再点一次就能加回来。', 'map.select', { entity: 'cafe' }, { target: '[data-map-title].lj-title-favorite' }),
      step('hide', '暂时用不到，可以先把它藏起来', '点「隐藏」以后，地图上少了这个点，这家店自己的介绍也会收起来。回「地区」还能找到它。', 'browse.hidden', { entity: 'cafe', value: true }),
      step('restore', '想再用时，原地打开', '再点一下「已隐藏」，咖啡店就会回到地图，收藏也还在。需要取消收藏时，再点它旁边的星。', 'browse.hidden', { entity: 'cafe', value: false }),
    ],
  },
  {
    id: 'edit', label: '给故事添一间自己的书屋',
    summary: '从一个空白地点开始，放上地图，再写下平时能用的描写。',
    steps: [
      step('new', '我们来给会馆添一间小书屋', '在作者模式的「地区」里打开新地点。这是空白草稿。可以在画面里亲手试，也可以用小窗的蓝色按钮操作。看完结果再点「下一步」。', 'place.open', { isNew: true, tab: 'data' }),
      step('identity', '书屋叫什么，开在什么地方', '名字写「临街小书屋」，类型选书店，把庭院会馆选作「直接上级」。保存后就能从会馆的「下级」找到它。', 'place.fill', { fields: { name: '临街小书屋', fullNames: '临街小书屋' }, parent: 'hall', type: '书店' }),
      step('pick', '把书屋的位置指给地图', '在「地图落点」点「选点」。放大看清临街的一侧，再落一个点。选偏了可以重新点。', 'place.pick'),
      step('back', '把刚选的位置带回草稿', '点「确认此位置」回到书屋，看看「地图落点」是不是填上了。刚才写好的名字和归属会随草稿保留。', 'place.confirmPosition', { longitude: 139.7042, latitude: 35.6899 }, { practice: true }),
      step('text', '给自己留一句介绍，再写进门会看到什么', '一句话可写「临街、靠窗有座」。平时一直能看到的书架、走道、桌子，可以放进「常驻正文」，写到这里时就能取用。', 'place.fill', { fields: { summary: '会馆临街一侧的小书屋，靠窗设有阅读座位。', body: '临街小书屋在会馆一层，书架沿墙排开，中央留出通道。玻璃窗旁放着两张阅读桌，门口与会馆走廊相接。' }, tab: 'text' }),
      step('save', '保存，书屋就进了会馆的名单', '点「保存地点」，你会回到会馆的清单，新建的书屋也在这里。以后用「只看更改」能快些找回自己加改的地点。', 'place.save'),
      step('reopen', '打开书屋，看看刚写的内容', '回到「正文与介绍」，刚才写的一句话和正文都能读到。以后再改这处地点，也是从它的详情进来。', 'place.open', { entity: 'new', tab: 'text' }),
    ],
  },
  {
    id: 'bindings', label: '让一家店用上现成的雨天描写',
    summary: '把同一段雨天描写接到地点上，再回聊天确认用得上。',
    steps: [
      step('open', '用会馆里的咖啡店试试公共词条', '书屋和木窗咖啡店都在同一座会馆。咖啡店已经有「木窗与长桌」，我们就借这家店，看看怎么加一段别处也能用的描写。', 'place.open', { entity: 'cafe', tab: 'bindings' }),
      step('add', '去找一段适合这家店的雨天描写', '用「＋添加词条」打开选择框。记得名字就直接搜，没想好也可以先按类别找。', 'bindings.add'),
      step('choose', '看到了，就勾「雨天檐下」', '勾好这项后，它会留在你的选择里。想再翻一页或换个词搜，已经勾好的也在。', 'bindings.choose', { material: 'rain' }),
      step('complete', '把选好的词条带回咖啡店', '点「完成选择」，再看店里的「附加词条」。这时清单里应该多出「雨天檐下」，可以先打开读一遍。', 'bindings.complete'),
      step('preview', '读读这段话，看看适不适合这家店', '看看写的是哪种雨、哪种环境。有几个版本时选合适的一份。如果哪天不想在这家店用它，可以暂停，别的地点仍能用。', 'bindings.preview', { material: 'rain' }),
      step('save', '让咖啡店记住这份词条', '点「保存地点」，以后写到这家店时，就会顺便查这段雨天资料。也会沿地点实际归属查最近两层上级配的词条。', 'place.save'),
      step('scene', '写一段下小雨的咖啡店场景', '这次聊天只写人到了这家店，外面下小雨。下一步看看刚加的描写能不能随地点一起找到。', 'host.chat', { text: scene }, { surface: 'host' }),
      step('result', '原来只写店名也能带出这段描写', '看「词条结果」里的「雨天檐下」。它是跟着咖啡店找到的。日后给它设置天气或时段，也会先看这一轮合不合适。', 'diagnostic.preview', { material: 'rain', matched: true }),
    ],
  },
  {
    id: 'packages', label: '改一段多处共用的描写',
    summary: '从咖啡店去词条页改正文，再回这家店核对。',
    steps: [
      step('place', '这回想改咖啡店现成的一段文字', '在「附加词条」里找「木窗与长桌」。我们想把窗边座位的朝向写得清楚一点。', 'place.open', { entity: 'cafe', tab: 'bindings' }),
      step('read', '先读一遍，确认改的是哪一份', '这份文字可能也给别的地点用。如果只想改木窗咖啡店独有的细节，就写在这家店自己的常驻正文里。', 'bindings.preview', { material: 'wood' }),
      step('go-material', '从这家店直接去改词条', '点「编辑 ↗」，就到了「木窗与长桌」的正文。看得到「返回地点编辑」，待会儿可以直接回刚才的草稿。', 'bindings.edit'),
      step('edit', '把长桌朝哪儿写清楚', '在编辑框里补上窗边长桌面向庭院、坐下能看到步道。想对照旧写法时，也能打开内置原文。', 'material.edit'),
      step('save', '保存的是这份词条', '保存后，别处用到同一个版本也会读到新文字。以后想撤回，可以只恢复这一份。', 'material.save', { text: '木框窗旁摆着一张长桌，桌面留出写字和放杯子的空处。靠窗座位朝向庭院，坐下后可以看见窗外的步道。' }),
      step('return', '回咖啡店接着写', '点「返回地点编辑」，会回到咖啡店草稿里刚才读的「木窗与长桌」。若还改了地点，回到草稿后记得点「保存地点」。', 'material.returnPlace'),
      step('verify', '在店里再读一次新文字', '重新看「木窗与长桌」，窗边长桌面向庭院那句已经在预览里了。', 'bindings.preview', { material: 'wood' }),
    ],
  },
  {
    id: 'conditions', label: '让雨天描写只在合适的时候出现',
    summary: '用四月小雨和七月晴天试一试，看看同一段文字什么时候会被选中。',
    steps: [
      step('reader', '这次给「雨天檐下」定个出现的时机', '长桌的描写平时就能用，雨天那段要看天气。在词条页找到「雨天檐下」，先读一眼标题和正文，认准要改的那一份。', 'material.reader', { material: 'rain' }),
      step('keyword', '给这段文字一个好找的名字', '把「雨天檐下」登记为「有效词」。以后在聊天中写到它，也能找到这段文字，地点原来挂好的词条照样用。', 'material.keywords', { keywords: ['雨天檐下'] }),
      step('open', '打开「编辑适用条件」', '从「资料信息」打开这张表。它管什么时候用这段话，正文要另存。', 'conditions.open'),
      step('fill', '这段写的是四月傍晚的小雨', '在条件里选 4 月和小雨，时刻填 15:00 到 20:59，地域不限。想贴合特定剧情，也可以用具体月日，或直接把时间写到分钟。', 'conditions.fill', { applicability: 'conditional', months: [4], startTime: '15:00', endTime: '20:59', weatherTypes: ['light_rain'], regionId: 'unrestricted' }),
      step('save', '把这几条条件保存下来', '保存后，月份、时刻和天气都合适才会用这段文字。一年到头都用得上的常见写景，也可以选「通用」。', 'conditions.save'),
      step('match', '先写四月那场小雨', '示例里，人走到雨天檐下，故事时间是四月 18:00，天气是小雨。来看看这段描写会不会跟着出现。', 'host.chat', { text: rainScene }, { surface: 'host' }),
      step('included', '这一次雨天描写用上了', '「词条结果」里可以看到「雨天檐下」被选中，全文也会带上它。', 'diagnostic.preview', { material: 'rain', matched: true }),
      step('change', '把故事挪到七月的晴天', '聊天还写着「雨天檐下」。这次改了月份和天气，可以对照同一段资料的结果。', 'host.chat', { text: dryScene }, { surface: 'host' }),
      step('excluded', '到了晴天，就用别的描写', '看「词条结果」里的「雨天檐下」。这轮能找到它，月份和天气没有对上，所以全文里看不到雨天那段。', 'diagnostic.preview', { material: 'rain', matched: false }),
    ],
  },
  {
    id: 'places', label: '想少带一些资料，想让环境写细一点',
    summary: '用同一个场景看两种变化。先调附近地点的介绍，再调 AI 要写多细。',
    steps: [
      step('scene', '还是木窗咖啡店，先看默认会带什么', '聊天里的地点、时间和天气都照旧。接下来只改一项设置，好在全文里看清变化。', 'host.chat', { text: scene }, { surface: 'host' }),
      step('before', '全文里顺带提到了另一家店', '找「石阶咖啡角」。和木窗咖啡店同在一个会馆，它在这里露个名字，再带一句介绍。', 'diagnostic.preview', { tab: 'prompt' }, { passages: [{ label: '邻店', text: '石阶咖啡角' }] }),
      step('zero', '这段剧情用不上邻店，先设成 0', '在「地点设置 → 附近与同级分类名额」找到咖啡馆一类，把数量改成 0，收藏也占这里的名额。若只是想让地图少显示一类，去「地图显示」。', 'settings.set', { scope: 'quota', key: 'in.dining.cafe-sweets.boutique-cafe', value: 0 }),
      step('result', '邻店收起来了，咖啡店自己的描写还在', '再看同一段聊天的全文，「石阶咖啡角」已经收起来了。木窗咖啡店自己的资料照旧按它的条件来。', 'diagnostic.preview', { tab: 'prompt' }, { passages: [{ label: '店里的常驻描写', text: '木窗咖啡店开在庭院会馆临街的一侧' }] }),
      step('quick', '同样一份资料，也可以请 AI 写得更细', '快捷菜单的「外围提示词强度」有背景、简写、标准和细写。想暂停各个地点自己的描写，可用同一菜单里的「具名地点正文」。', 'host.quickMenu', {}, { surface: 'host', target: '#living-japan-floating-menu .lj-entry-wrapper' }),
      step('detailed', '给这场戏选「细写」', '改成「细写」会当场记住。用的还是这段剧情挑出的资料，给 AI 的写法会更细。', 'host.quickMode', { mode: 'detailed' }, { surface: 'host' }),
      step('sync', '在设置里也能找到刚才选的「细写」', '「读取设置」显示同一个选择。想把输出改为简体或繁体，或者调整要读几轮前文，也是在这里。', 'settings.open', { tab: 'reading' }, { target: '[data-settings-reading="wrapperMode"]' }),
      step('history', '让它多看一点前面的故事', '把「回看 AI 回复」设为 2，就会往前看两条 AI 回复。填 0 就停止回看。', 'settings.set', { scope: 'reading', key: 'historyDepth', value: 2 }),
      step('save', '把刚填的回看设置存下来', '点底部「保存修改」，刚填的数字才会生效。', 'settings.save', { scope: 'reading' }),
      step('prompt', '看看细写时会怎样提醒 AI', '在「提示词全文」里看背景文字前后的说明。真写完一轮后，再读 AI 回复，看看这些细节用了多少。', 'diagnostic.preview', { tab: 'prompt' }),
    ],
  },
  {
    id: 'check', label: '资料没出来，先看看哪一步卡住了',
    summary: '给同一家店补齐称呼，再从诊断一路找到正文。',
    steps: [
      step('missing', '只提了店名，背景怎么还没出来', '底下这句只说「木窗咖啡店」。前文也没说是哪个地方，先去看扩展认出了什么。', 'host.chat', { text: '4月12日，傍晚18:00，小雨。我们走进木窗咖啡店。', clearHistory: true }, { surface: 'host' }),
      step('reason', '先看扩展认出的是哪里', '看「诊断」里的地点。还不能确定时，先检查区市和店名，尤其是前文也没交代位置的时候。', 'diagnostic.preview'),
      step('source', '想知道前文读到了哪里，就看「读取通道」', '这里能看到读了哪些聊天文字。遇到写过却没读进来的内容，可以从这页顺着查。', 'diagnostic.show', { tab: 'channels' }),
      step('settings', '顺手找到它读前文的设置', '这里可以调要看多远的前文、优先读哪部分。这次缺的是店名所在的地方，回聊天补几个字就好。', 'diagnostic.openSettings', { channel: 'IN' }),
      step('correct', '给咖啡店补上所属地区', '看底下新写的完整称呼。同一句里，「示例县示例市」放在店名前后都行。用地图「追加」时，才会把区名和店名按顺序填进输入框。', 'host.chat', { text: scene }, { surface: 'host' }),
      step('retry', '再看一次，这回认到咖啡店了', '「当前聊天预览」里可以先确认地点，再看背景资料。真正写完一轮，想核对当时用过的资料，就看「上一轮实际记录」。', 'diagnostic.preview'),
      step('text', '从结果里打开那段描写', '点「木窗与长桌」，就能读到具体的文字。碰到词条有名字却没有正文，也可以这样找回是哪一份。', 'diagnostic.openResult', { material: 'wood' }),
      step('whole', '最后确认这段文字真的进了全文', '从词条正文点「返回」，再看「提示词全文」。这里把这一轮准备的文字放在一起，需要别人帮忙看时可以复制。', 'diagnostic.preview', { tab: 'prompt' }, { passages: [{ label: '木窗与长桌', text: '木窗和长桌构成靠窗一侧的连续座位' }] }),
      step('macro', '第一次用自己的酒馆，把资料接到写作里', '在当前启用的写作提示词或世界书条目里找 {{livingjapan}}。找到了就能直接用，缺了再加一次。以后正常聊天就行。', 'illustration', { kind: 'macro', title: '怎么知道资料真的交给了 AI', stages: [ { title: '把位置留给地点资料', text: '在会随每轮发送的提示词或世界书条目里放入 {{livingjapan}}，保存并启用。酒馆会把这一处换成本轮的背景文字。' }, { title: '照常写一轮', text: '点达摩确认「提示注入」开着，写清人物在哪儿，再让 AI 回复。' }, { title: '回来看这一轮', text: '打开「诊断 → 上一轮实际记录」。想核对酒馆实际发送的文字，再打开这一轮的完整提示词，找一句地点描写。' } ] }, { surface: 'illustration' }),
    ],
  },
  {
    id: 'save', label: '把自己的内容留一份备份',
    summary: '先存好自己写的东西，再找程序和地区资料各自的更新入口。',
    steps: [
      step('entry', '准备换设备时，先来这里', '「备份与说明」里能导出自己做过的改动。手上有正在写的草稿时，先回去保存，再来做备份。', 'settings.open', { tab: 'backup' }, { target: '[data-settings-action="export"]' }),
      step('export', '把备份文件存到自己找得到的地方', '导出完成后，还要点「保存备份文件」。收藏、设置、写过的地点和词条，都能随这份文件带走。', 'illustration', { kind: 'export', title: '把自己的备份带走', stages: [ { title: '先存好正在写的草稿', text: '地点、词条和设置各自存好，备份才能带上这次修改。' }, { title: '导出已保存的内容', text: '在「备份与说明」点「导出用户备份」。' }, { title: '把文件留在自己找得到的地方', text: '点「保存备份文件」，等浏览器保存完成。' } ] }, { surface: 'illustration' }),
      step('import-preview', '准备恢复时，先看一下会改什么', '选好原来的备份后，可以先看新增哪些、覆盖哪些，哪些旧稿暂时没找到对应地点。看明白再确认。', 'illustration', { kind: 'import', title: '恢复之前先看一眼', stages: [ { title: '找出以前留下的备份', text: '点「导入备份」，选刚才保存的文件。' }, { title: '读预览', text: '看看哪些内容会补回来，哪些会盖掉现在的修改。' }, { title: '看对了再确认', text: '是要恢复的内容就点「确认导入」。暂时拿不准可以返回。' } ] }, { surface: 'illustration' }),
      step('import-result', '恢复好了，挑一处自己熟悉的地点看看', '打开常用地点，看看正文和收藏是否已经回来。如果有旧稿暂时对不上，原文件留在手里，以后还可以找。', 'illustration', { kind: 'import', title: '挑一处熟悉的地点看看', stages: [ { title: '看导入结果', text: '留意提示有没有旧稿没找到归属。' }, { title: '去看看以前写过的正文', text: '打开熟悉的地点，确认正文和收藏回来了。' }, { title: '原文件继续留着', text: '以后换设备，还可以用这份文件。' } ] }, { surface: 'illustration' }),
      step('program', '想换新版程序，从这里查', '先看「检查程序更新」的结果，有新版本时再决定要不要装。按提示刷新后，可以一起确认版本和自己的资料。', 'illustration', { kind: 'updates', title: '在程序里找新版本', stages: [ { title: '看看有没有新版', text: '打开「备份与说明」，点「检查程序更新」。' }, { title: '需要时再装', text: '看到要用的新版本，点「更新程序」。' }, { title: '刷新后看看', text: '重新打开扩展，核对显示的版本和自己的资料。' } ] }, { surface: 'illustration' }),
      step('packages', '想找别处的地图和地点，就看资料包', '「地区资料包」能看到哪些地图和资料可以下载。日本板块用首都圈资料包，等所需资料启用后，再回地图查地点。', 'illustration', { kind: 'packages', title: '让所需地区能在地图上查到', stages: [ { title: '打开「地区资料包」', text: '入口在「备份与说明」。' }, { title: '找需要的地图和资料', text: '看看所需地区的下载状态和版本。' }, { title: '启用以后回地图', text: '按地名或分类搜一处地点，看看资料是否已可查。' } ] }, { surface: 'illustration' }),
      step('return', '下次只回来看忘了的那一章', '点「结束演示」回到原来的工作。以后到「备份与说明」可以直接点「看这一章」，也可以从头再选一次身份。', 'settings.open', { tab: 'backup' }, { target: '[data-settings-action="workflow-chapter"]' }),
    ],
  },
];

const overnightChapter = {
  id: 'overnight', label: '让一场夜戏跨过午夜',
  summary: '给咖啡店只在某一晚出现的描写，看看过了午夜以后还会不会用。',
  steps: [
    step('overnight-entry', '这场夜戏只在木窗咖啡店发生', '地点详情的「点位专属条件词条」下面有一项「夜场散席」。故事里这次只写 11 月 28 日那场夜戏，就给原来的周六夜场添上月日。', 'place.exclusive', { entity: 'cafe', entryId: overnightEntry }),
    step('overnight-editor', '先打开表格，看它从几点到几点', '点「编辑」。原来是周六当地时间 22:00 开始，次日 06:00 结束。往下还能看到聊天里要提到的词，以及夜场的描写。', 'place.exclusive', { entity: 'cafe', entryId: overnightEntry, openEditor: true }),
    step('overnight-save', '只开这一晚，就把两个月日都填成 11-28', '点「保存」回到咖啡店详情。看「夜场散席」旁边的日期和时段，平常写这家店要用的「常驻正文」也照旧留着。', 'place.exclusive', { entity: 'cafe', entryId: overnightEntry, saveDates: ['11-28', '11-28'] }),
    step('overnight-late', '周六 23:10，人物到了咖啡店', '在下面的聊天框里看时间。已经过了夜场的开场时间，人物正在咖啡店等散席。', 'host.chat', { text: overnightScene(28, '23:10') }, { surface: 'host' }),
    step('overnight-late-result', '今夜的描写已经准备好了', '看「提示词全文」里的细节。店员收起空杯，店里只留着入口和靠窗的灯。', 'diagnostic.preview', { tab: 'prompt', exclusive: overnightEntry, matched: true }, { passages: [{ label: '留灯和收杯', text: '咖啡店只留入口和靠窗一排灯。店员把空杯收回柜台' }] }),
    step('overnight-next', '故事刚过午夜，到了周日 01:10', '人还在同一家店，等的是周六晚开场的那一场。把日期和时刻往后推，再看那段文字还在不在。', 'host.chat', { text: overnightScene(29, '01:10') }, { surface: 'host' }),
    step('overnight-next-result', '换了日期，还是同一场夜场', '全文里还能看到收杯和留灯。周日这一小段凌晨接着周六晚上，属于同一场夜戏。', 'diagnostic.preview', { tab: 'prompt', exclusive: overnightEntry, matched: true }, { passages: [{ label: '留灯和收杯', text: '咖啡店只留入口和靠窗一排灯。店员把空杯收回柜台' }] }),
    step('overnight-early', '再把故事拨回周六凌晨 01:10', '同样是凌晨一点多，推回前一天时，周六晚上还没到。看咖啡店会留下哪段描写。', 'host.chat', { text: overnightScene(28, '01:10') }, { surface: 'host' }),
    step('overnight-early-result', '周六凌晨太早，店里只有平常的描写', '全文还会写咖啡店平时的样子。这次找不到收杯和留灯，因为周六凌晨接的是周五晚。', 'diagnostic.preview', { tab: 'prompt', exclusive: overnightEntry, matched: false }, { passages: [{ label: '店里的常驻描写', text: '木窗咖啡店开在庭院会馆临街的一侧' }] }),
  ],
};

export const WORKFLOW_CHAPTER_OPTIONS = [...WORKFLOW_CHAPTERS.slice(0, 7), overnightChapter, ...WORKFLOW_CHAPTERS.slice(7)];

const introScene = '4月12日傍晚18:00，外头下着小雨，我们走进示例县示例市木窗咖啡店，在靠窗的桌边坐下。';
const introBody = '进门右手是窄柜台，靠窗是四把木椅。坐下就能看见庭院里的石板路。';
const introChapters = [
  {
    id: 'intro-story', label: '先写一句剧情',
    summary: '从一次普通的聊天开始。',
    demoChat: introScene,
    steps: [
      step('story', '下雨了，我们先到咖啡店坐坐', '地点、时间和天气可以顺着剧情写。遇到要动手的地方，可以点标出的控件，也可以用小窗的蓝色按钮。看完结果再点「下一步」。想让它自己往下演，再点顶栏的「自动播放」。设置和改稿只保存在这次练习里。', 'host.chat', { text: introScene }, { actionLabel: '显示示例剧情', surface: 'host' }),
      step('switch', '想让它帮你找背景，先看这个开关', '电脑右键点达摩，手机长按，就会打开这个菜单。框住的「提示注入」就是总开关。这里只认位置，平时开着，需要暂时停用背景资料才关。', 'host.quickMenu', {}, { actionLabel: '打开快捷菜单', surface: 'host', target: '#living-japan-floating-menu [data-setting="masterEnabled"]' }),
    ],
  },
  {
    id: 'intro-settings', label: '把设置调成自己的写法',
    summary: '亲手调一次描写详略和回看范围，再确认扩展读到了哪家店。',
    demoChat: '我们在窗边坐下，等雨停了再走。',
    demoHistory: ['<场景>4月12日傍晚18:00，小雨。地点：示例县示例市木窗咖啡店。</场景>\n下回想写的事：去庭院散步。'],
    steps: [
      step('open', '点齿轮，找到平时会用的设置', '「常用设置」第一项是界面模式。平时读资料、看地图用「用户」，要改地点和词条就选「作者」。这次只在示例里练。', 'settings.open', { tab: 'common' }, { actionLabel: '打开常用设置', practice: true, target: '[data-settings-common="interfaceMode"]' }),
      step('reading', '打开「读取设置」', '在这里选要往前读几条回复，也可以告诉 AI 想把环境写多细。简体或繁体也在这里选。', 'settings.open', { tab: 'reading' }, { actionLabel: '打开读取设置', practice: true, target: '[data-settings-reading="textScript"]' }),
      step('detail', '这场雨，试着让 AI 写细一点', '平常让地点资料作参考，用「背景」就行。这次想把店里的光线和雨声写出来，选一次「细写」。', 'settings.set', { scope: 'reading', key: 'wrapperMode', value: 'detailed' }, { actionLabel: '选择「细写」', practice: true }),
      step('history', '店名写在上一条回复里，往前找一找', '这次你只接了一句「我们在窗边坐下」。把回看层数填成 2，扩展最多往前找两条 AI 回复。填 0 就只看你这次的输入。', 'settings.set', { scope: 'reading', key: 'historyDepth', value: 2 }, { actionLabel: '填入 2 条', practice: true }),
      step('tag', '让它从回复里放地点的那一段找店名', '示例回复用 <场景> 和 </场景> 圈出了人物所在的地方。在「场馆与店铺」的「优先标签」填「场景」。自己的回复没有这种分段，就沿用原设置。', 'settings.set', { scope: 'priority', key: 'IN', value: '场景' }, { actionLabel: '填入「场景」', practice: true }),
      step('save', '点「保存修改」，让刚才的选择生效', '点设置页的「保存修改」，或点小窗的「保存练习设置」。保存后会停在这里。看好结果，点「下一步」去找店名的出处。', 'settings.save', { scope: 'reading' }, { actionLabel: '保存练习设置', practice: true }),
      step('source', '看它从哪一条回复找回了店名', '读取设置已保存。看「读取通道」里展开的这条旧回复。你只写了「在窗边坐下」，标出来的上一条 AI 回复里才有「木窗咖啡店」。回看上限填了 2，这里有 1 条可读。', 'diagnostic.preview', { tab: 'channels', expectedPlace: 'cafe', expectedWrapper: 'detailed', historyTag: '场景' }, { actionLabel: '查看店名出处', target: '.lj-channel-card:has([data-lj-diag-settings="IN"]) > details > ul > li:last-child' }),
      step('result', '再看刚才选的「细写」去了哪里', '打开「提示词全文」。开头写着可以从光线、空气和声音里挑细节，下面接着咖啡店的资料。你改的是给 AI 的写法提醒。', 'diagnostic.show', { tab: 'prompt' }, { actionLabel: '打开提示词全文', practice: true }),
    ],
  },
  {
    id: 'intro-map', label: '找到故事里的咖啡店',
    summary: '在地图上认准地点，再读一眼里面是什么样。',
    demoChat: introScene,
    steps: [
      step('search', '去地图上找木窗咖啡店', '在搜索框里打店名，看看列表里出现的是哪一家。', 'map.search', { query: '木窗咖啡店', entity: 'cafe' }, { actionLabel: '搜索咖啡店', practice: true }),
      step('choose', '点这家店，看看地图落在哪儿', '选中店名后，地图会移过去，旁边也会换成这家店的详情。', 'map.select', { entity: 'cafe' }, { actionLabel: '选中咖啡店', practice: true }),
      step('read', '进门会看见什么', '在地图上点「查看正文」，看看入口、柜台和窗边的长桌。下笔前翻一眼，就有能写进故事的细节。', 'place.read', { entity: 'cafe', from: 'map' }, { actionLabel: '打开地点正文', target: '.lj-reader-main .text-view' }),
    ],
  },
  {
    id: 'intro-preview', label: '看看这轮能用哪些资料',
    summary: '回到同一句聊天，确认地点和描写。',
    demoChat: introScene,
    steps: [
      step('return-story', '回到刚才进门的那一刻', '下面还是同一句聊天。现在可以看看，写到这些线索后，扩展会准备哪些描写。', 'host.chat', { text: introScene }, { actionLabel: '显示示例剧情', surface: 'host' }),
      step('preview', '看看它认出了地点、时间和天气没有', '「诊断」里点「刷新预览」。如果看到木窗咖啡店、18:00 和小雨，这句剧情里的线索就读进来了。', 'diagnostic.preview', { expectedPlace: 'cafe', expectedWeather: 'light_rain', expectedTime: '18:00' }, { actionLabel: '刷新预览', practice: true }),
      step('text', '看看能给 AI 用的文字', '「提示词全文」里能找到咖啡店的描写。以后写到别处，也可以回来查那一轮准备了什么。', 'diagnostic.show', { tab: 'prompt' }, { actionLabel: '打开提示词全文', practice: true, target: '.check11-reading pre,.lj-diagnostic-reading pre', passages: [{ label: '咖啡店的描写', text: '靠窗长桌面向庭院' }] }),
      WORKFLOW_CHAPTERS.find(chapter => chapter.id === 'check').steps.find(item => item.id === 'macro'),
    ],
  },
  {
    id: 'intro-author', label: '给这家店补两段能用的描写',
    summary: '先写这家店平时的样子，再加一段雨天时也能用的描写。',
    demoChat: introScene,
    steps: [
      step('author-settings', '让你写的地点正文能跟着剧情用上', '点齿轮，在「常用设置」找「具名地点正文」。打开后，聊到这家店时才能带上你写的常驻描写。示例里已经开着，接下来给它写一段。', 'settings.open', { tab: 'common' }, { actionLabel: '打开常用设置', practice: true, target: '[data-settings-common="namedPlaceBodiesEnabled"]' }),
      step('open-place', '这家店，可以加上你自己的细节', '在「地区」打开咖啡店的编辑，进到「正文与介绍」。回自己酒馆时如果只看得到正文，先去「常用设置 → 界面模式」选「作者模式」。', 'place.open', { entity: 'cafe', tab: 'text' }, { actionLabel: '打开地点编辑' }),
      step('write-place', '写下人物进门会看到什么', '在「常驻正文」里写平时都能看到的细节。比如吧台在右边，靠窗有四把木椅。', 'place.fill', { fields: { body: introBody }, tab: 'text' }, { actionLabel: '填入示例描写', target: '[data-place-body]' }),
      step('save-place', '把这段留给这家店', '点「保存地点」。回到详情后，可以读到刚写的窗边木椅。', 'place.save', {}, { actionLabel: '保存地点', practice: true, target: '[data-browse-detail] .lj-inline-prose-body' }),
      step('open-materials', '下雨时还想加一句檐下的描写', '回到这家店的「附加词条」。这里可以挑一段现成的文字，让它跟着这家店一起用。', 'place.open', { entity: 'cafe', tab: 'bindings' }, { actionLabel: '打开附加词条' }),
      step('add-material', '找找有没有写雨天屋檐的词条', '点「＋添加词条」，打开可以挑选的词条。也能直接搜名字。', 'bindings.add', {}, { actionLabel: '打开词条清单' }),
      step('choose-material', '勾上「雨天檐下」', '这段写的是檐口滴水，还有一条能避雨的窄带。选它给这家店用。', 'bindings.choose', { material: 'rain' }, { actionLabel: '勾选「雨天檐下」', practice: true }),
      step('finish-selection', '把选好的文字带回这家店', '点「完成选择」，看看附加词条里是否多出「雨天檐下」。', 'bindings.complete', {}, { actionLabel: '完成选择', practice: true }),
      step('save-material', '让咖啡店记住这份雨天词条', '点「保存地点」。回到详情后，在「关联公共词条」里就能看到刚加的「雨天檐下」。', 'place.save', { material: 'rain' }, { actionLabel: '保存地点', practice: true }),
      step('preview-author', '回到这场小雨，看看两段话都在不在', '点下面两个名字，就能在这一轮的全文里来回看。木椅是你为这家店写的，檐口的雨水来自可以共用的词条。', 'diagnostic.preview', { tab: 'prompt', material: 'rain', matched: true, promptIncludes: '靠窗是四把木椅' }, { actionLabel: '查看两段描写', target: '.check11-reading pre,.lj-diagnostic-reading pre', passages: [{ label: '店里的木椅', text: '靠窗是四把木椅' }, { label: '檐口的雨水', text: '雨水顺檐口落到石板边缘' }] }),
    ],
  },
];

export const WORKFLOW_ROLE_CHAPTERS = Object.freeze({
  user: Object.freeze(['intro-story', 'intro-settings', 'intro-map', 'intro-preview']),
  author: Object.freeze(['intro-story', 'intro-settings', 'intro-map', 'intro-preview', 'intro-author']),
});

export function workflowChapters(scope = 'all', role) {
  if (scope !== 'all') {
    const needsAuthor = ['edit', 'bindings', 'packages', 'conditions', 'overnight', 'intro-author'].includes(scope);
    if (needsAuthor && role === 'user') return [];
    return [...WORKFLOW_CHAPTER_OPTIONS, ...introChapters].filter(chapter => chapter.id === scope);
  }
  const chapterIds = Object.hasOwn(WORKFLOW_ROLE_CHAPTERS, role) ? WORKFLOW_ROLE_CHAPTERS[role] : null;
  return chapterIds ? introChapters.filter(chapter => chapterIds.includes(chapter.id)) : WORKFLOW_CHAPTERS.slice();
}

export function workflowSteps(scope = 'all', role) {
  return workflowChapters(scope, role).flatMap(chapter => chapter.steps.map((entry, index) => ({
    ...entry, id: `${chapter.id}:${entry.id}`, stepId: entry.id,
    chapterId: chapter.id, chapterLabel: chapter.label, chapterSummary: chapter.summary,
    chapterIndex: index, chapterCount: chapter.steps.length,
  })));
}

export function workflowStep(chapterId, index = 0, role) {
  if (!Number.isInteger(index) || index < 0) return null;
  return workflowSteps(chapterId, role)[index] || null;
}
