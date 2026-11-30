import { interfaceMode } from './interface-mode.js';

const step = (page, target, title, summary, text, options = {}) => ({ page, target, title, summary, text, ...options });
const editorEntry = '[data-action="browse-edit"],[data-action="browse-add"]';
const regionEntry = '#loc10List,#regionList';
const modeEntry = ['[data-mode-switch="author"]','[data-mode-cycle]'];
const modeHint = '请从顶栏点「作者」，或在「设置 → 常用设置 → 界面模式」切换到作者模式。';
const selectedRegion = { fallbackTarget:regionEntry, missingHint:'在地区清单选中一个地点，查看它的详情和可用操作。' };
const selectedMap = { retainPages:['map','fullmap'], fallbackTarget:'[data-map-query]', missingHint:'先在地图或搜索结果中选中地点。全地图如已收起地点目录，请点「展开目录」。' };
const exclusive = { authorOnly:true, fallbackTarget:['[data-exclusive-action="edit"]','[data-exclusive-action="create"]',regionEntry], missingHint:'在地区页选中地点，在详情的「专属词条」中点「编辑」或「＋新增专属词条」。只有支持该功能的点位会显示可操作的入口。' };
const editing = tab => ({ authorOnly:true, open:'place:'+tab, fallbackTarget:editorEntry, missingHint:'先选中一个可编辑的地点。从详情进编辑，或使用「＋新增」打开空白草稿。已有草稿会保留。' });
const reading = {open:'reader',fallbackTarget:['[data-material-action="read"]','[data-material-read]','.lj-material-search input'],missingHint:'先选一个实际词条并打开正文；无内容也能查看。没有适合的条目可略过，不必建立教学资料。'};
const condition = {open:'conditions',authorOnly:true,fallbackTarget:['[data-reader="conditions"]','[data-reader-info] > summary','[data-material-read]'],missingHint:'打开一份词条正文，从「资料信息」进入「适用条件」。如表单选了「通用」，请切到「按条件」才会显示可填项目。固定地域的版本不会显示地域下拉。'};
const narrow = ui => ui.layout !== 'desktop';

// LJ-DETAILED-GUIDE-20261103: ten live walkthroughs share safe entry actions and host/modal-aware highlighting.
export const GUIDE_CHAPTERS = [
  {id:'interface',label:'窗口与故事小日历'},{id:'map',label:'地图、搜索与路线'},
  {id:'locations',label:'地区、正文与收藏'},{id:'edit',label:'新增和编辑地点'},
  {id:'bindings',label:'地点挂接词条'},{id:'packages',label:'词条目录与正文'},
  {id:'conditions',label:'独立有效词与适用条件'},{id:'places',label:'常用、读取与地点设置'},
  {id:'check',label:'诊断与提示词'},{id:'save',label:'作品、备份与更新'},
];
const groups = {
  interface:[
    step('map','#living-japan-open',"从达摩入口打开",
      "要找地点、看后台取了什么资料时，点聊天旁的达摩。",
      "达摩只负责开关 Living Japan 的面板。聊天框里正在写的文字留在原处，打开窗口也不会发消息。",
      {surface:'host'}),
    step('map','#living-japan-open',"拖动入口和贴边收起",
      "达摩挡住输入框或聊天内容时，把它拖到顺手的一侧。",
      "松手时记住入口位置，靠边会贴住，闲置后可缩成窄条。想找回入口，鼠标移过去或点窄条。手机上想看快捷菜单时按住不动，想搬走达摩时再拖动。",
      {surface:'host'}),
    step('map','#living-japan-floating-menu',"右键或长按看快捷开关",
      "电脑右键点达摩，手机长按，快速调整写作要求和资料开关。",
      "「背景、简写、标准、细写」改变送给写作 AI 的描写要求。地点正文和下面四类词条各自控制，改动立即保存。比如只暂停节庆，已经单独设好的天气和地点正文可以继续用。",
      {surface:'host',open:'quick-menu',fallbackTarget:'#living-japan-open'}),
    step('map','.nav7,.top .nav',"五个页面各管一件事",
      "用顶栏换工作区，当前页的按钮会亮起来。",
      "地图找位置和路线；地区查某个地点及它下面的店铺；词条找能在多处共用的资料；诊断看取材结果；齿轮打开设置。想找一篇咖啡店自己的正文，先去地区查这家店。"),
    step('map','[data-window-grip]',"按六点柄移动窗口",
      "电脑窗口遮住聊天时，拖顶栏的六点柄。",
      "拖的是整个 Living Japan 窗口，地图里的点和路线随着窗口一起搬动。横版和竖版分别记住窗口所在位置。",
      {when:ui=>ui.layout!=='mobile'}),
    step('map','[data-resize-edge]',"拖边缘调整大小",
      "内容挤在一起时，拖右边、底边或右下角。",
      "双击缩放柄可恢复适配大小。用键盘时先选中缩放柄，再用方向键调整、回车复原。电脑横版和竖版分别记住大小，手机由屏幕自动撑开。",
      {key:'window-resize',surface:'host',when:ui=>ui.layout!=='mobile'}),
    step('map',['#lockButton','.tools7 button[title^="锁定界面"]','.tools7 button[title^="解锁界面"]'],"锁定界面／解锁界面",
      "想让窗口一直开着，就点锁定。",
      "锁定后点窗外时面板会留下来；解锁后可以点外面收起。它会记住当前选择。地图拖动、地点编辑和其他按钮仍按原方式使用。"),
    step('map',['#themeButton','.tools7 button[title^="切换明暗"]'],"切换日间／夜间",
      "想让面板亮一点或暗一点，可以直接点明暗按钮。",
      "按钮会保存你选的日间或夜间。需要随系统自动改变，到「设置 → 常用设置 → 界面主题」选「跟随系统」。内容、词条开关和已经读到的记录照旧。"),
    step('map',['[data-window-close]','.tools7 [title="关闭"]'],"× 关闭面板",
      "暂时回聊天时，点窗口右上角的 ×。",
      "关掉的是这个面板，当前资料和设置仍会按各自开关使用。有没保存的编辑时，按提示选择保存、放弃或继续。以后点达摩可以再开。"),
    step('map','[data-action="master-toggle"],.auto-scan7,#autoScanToggle',"提示注入",
      "想暂时停止自动给写作 AI 补资料时，用这个总开关。",
      "设置会记住。比如暂停以后，仍能在地图点「＋追加名称」，把选好的地名写进输入框。重新开启也会保留你原先给各类资料设的开关。"),
    step('map','[data-story-peek-toggle]',"故事小日历",
      "想看这一轮是哪天、几点、什么天气，或接下来有哪些活动，点顶栏的日历。",
      "点日期、时段或天气可以试算另一种情况。点「退回聊天实况」即可回来。点地点名可以去地图定位。"),
    step('map','[data-story-peek-action="refresh"]',"试算当前聊天",
      "想先试一句还没发出的剧情，直接写在聊天框，再点这里。",
      "试算会读输入框里的草稿。输入框空着时，就用已发送的聊天。改过文字后可以再试一次，上一轮实际记录会保留。要看具体正文，用「去诊断详查」。",
      {open:'story-peek',fallbackTarget:'[data-story-peek-toggle]',missingHint:'先打开顶栏的「故事小日历」。'}),
    step('settings','[data-settings-common="layout"]',"选择适合屏幕的布局",
      "想同时看地图和右侧内容用横版，窗窄时用竖版或手机版。",
      "横版和竖版分别记住位置和大小。手机用自动适应的小屏布局，并为聊天输入框让出空间。切换时保留地点草稿，其他有未保存文字的页面会先询问。",
      {tab:'common'}),
    step('map',["[data-mode-switch=\"author\"]","[data-mode-cycle]"],"顶栏的「用户／作者」",
      "需要看到更多编辑按钮时，可以直接从顶栏换成作者模式。",
      "横版显示两个选择，窄屏可点当前模式来回切换。这里和常用设置保存的是同一个界面选择。比如改完稿想把编辑按钮收起来，切回用户即可。",
      {key:'top-mode'}),
    step('map',"[data-story-peek-action=\"diagnostic\"]","故事小日历 → 去诊断详查",
      "想知道这轮带上了哪篇文字，或某篇为何没带上，点这里。",
      "诊断可以查看完整记录、筛选条件和提示词全文。",
      {open:'story-peek',fallbackTarget:'[data-story-peek-toggle]',missingHint:'先打开顶栏的「故事小日历」。'}),
  ],
  map:[
    step('map','[data-map-query]',"搜索地点名或分类",
      "知道地点的名字、中文别名或类型时，在地图搜索框里查。",
      "搜到的地点只是供你看、定位和设路线。要让写作 AI 使用这处资料，可以把完整地名放进聊天内容，再用诊断确认识别情况。",
      selectedMap),
    step('map','[data-map-region]',"地图地区下拉框",
      "结果太多、同名太多时，先把地区范围缩小。",
      "比如只对东京感兴趣，就把搜索范围收小。采用本地地图作品后，这里用来切换图幅。地区包还未载入时，去「设置 → 备份与说明 → 地区资料包」。",
      selectedMap),
    step('map','[data-lj-map="search-category"]',"按分类找／按名称找",
      "想找「是哪一类」而不只找「名字里有没有这个词」时，切到按分类找。",
      "比如按分类找「公园」，名称没写「公园」但登记为该类的地点也有机会找到。按名称找会回到查名称与别名；两个按钮只改变当前这次搜索。",
      {...selectedMap,missingHint:'先在地图输入一个可识别的分类名称，例如「公园」，查看搜索结果顶端。'}),
    step('map','[data-map-search-page],[data-lj-map="search-fit"]',"分页与总览本页",
      "结果一页放不下时，翻页；想看当前这一页分布，用「总览本页」。",
      "列表编号对应地图上本页的点。上一页、下一页或页码输入框只换这一页结果；总览会移动、缩放地图，把本页可定位的点放进视野。",
      {fallbackTarget:'[data-map-query]',missingHint:'先搜索一个名称或类型，分页和总览本页才会显示。可略过。'}),
    step('map','[data-lj-map="search-choose"],[data-lj-map="locate"]',"选中与只定位分开",
      "想让某地点成为当前地点，点名称；想只看它在哪，点图钉。",
      "例如你已经选了车站，想看看另一处餐厅在哪，点餐厅图钉仍能保留车站卡片。点餐厅名称才把卡片、相关地点和当前正文换成餐厅。",
      {fallbackTarget:'[data-map-query]'}),
    step('map','[data-lj-map="append"],[data-map-title]',"追加带行政归属的名称",
      "想把认得准的地名写进聊天框，点「＋追加名称」。",
      "地图也可双击地点或大标题。首都圈用「追加」时，按行政区、已登记上级、地点名的顺序放进输入框。手写剧情时，区名在同句里放前放后都可以。按酒馆发送键才会发消息。",
      {fallbackTarget:'[data-map-query]'}),
    step('map','[data-lj-map="read"]',"查看正文／＋撰写正文",
      "想先读这处地点自己的正文，点「查看正文」；有字数时也能直接看长短。",
      "按钮会显示已有正文的字数和词条数量。只有通用词条的地点也可以打开。阅读窗里可以接着往下读专属词条和通用词条；三类都空时，作者模式可以撰写。",
      {...selectedMap,key:'read-body'}),
    step('map','[data-lj-map="locate-region"]',"去地区查看／去地区管理",
      "想收藏这处地点或查它的正文、上级和专属词条，从地图去地区。",
      "两种叫法都通往当前地点的地区详情。用户模式集中看资料，作者模式还会显示编辑入口。只是切到地区页的时候不会替你收藏、隐藏或保存。",
      selectedMap),
    step('map',['[data-lj-map="details"]','#dockToggle'],"展开目录／收起目录",
      "想看当前地点更多资料就展开，想留出更多地图空间就收起。",
      "只改变地图上的地点卡片。展开可继续看相关地点、下级对象和可用操作。比如展开商场后进「下级」找店，地图不用先改成超精细。",
      selectedMap),
    step('map','[data-map-mode],[data-lj-map="zoom-in"]',"地图呈现和视野",
      "想多看一些点名，换地图层级；想看清某个街区，用加号放大。",
      "示意、地图、精细、超精细决定如何呈现地图及显示多少点。加减号只改放大程度，圆点恢复视野。普通地图把选择收起来时，先点正在用的层级展开。"),
    step('map',ui => ({ desktop:'[data-lj-map="full"]', portrait:'#brandButton', mobile:'#brandButton,#fullMapReturn' })[ui.layout],"全地图与返回",
      "暂时想把更多屏幕留给地图，可切全地图；需要完整内容栏时返回。",
      "横版可从右侧或顶栏进入，竖版点左上角「大」，手机从同处进入后用左边「返回」。放大工作区仍保留搜索、常用地点与路线；地点目录可另行展开。",
      {retainPages:['map','fullmap']}),
    step('map','[data-lj-map="origin"],[data-lj-map="destination"]',"设置起点与终点",
      "想估一段移动时间，先给路线各选一处起点、终点。",
      "搜索结果和当前地点操作区都能设端点。比如先选车站点「起点」，再选书店点「终点」。设端点只改变路线估算，你仍可以去看其他地点。",
      {fallbackTarget:'[data-map-query]'}),
    step('map','[data-lj-map="travel"],[data-lj-map="depart"]',"选择方式，再追加出发参考",
      "两端选好后，先切交通方式，再决定是否把估算写进聊天。",
      "公共交通、驾车、步行和自行车各有一份参考结果。点「出发」会把两端名称及估算追加到输入框，你可再改。显示暂无或按钮置灰时，先看两端是否已设及资料是否覆盖。"),
    step('map','[data-lj-map="swap-route"]',"⇄ 互换起点与终点",
      "返程要从刚才的终点出发时，用左右箭头交换。",
      "比如先算「车站去书店」，互换后会重新估算「书店回车站」，两次耗时可能不同。只设了一端，或当前地图作品不支持该功能时，按钮会置灰。",
      {...selectedMap,missingHint:'先在地点操作区或搜索行加好两个端点。'}),
    step('map','[data-lj-map="clear-route"]:not(.lj-side-route-clear)',"清空路线",
      "不用这一段路线了，就点「清空」。",
      "只去掉已经设置的起点和终点，正在浏览的地点以及搜索内容继续留着。比如看完车站到书店的耗时，清空后还能继续在同一张书店卡片里读正文。",
      {...selectedMap,missingHint:'设过一个路线端点后，「清空」会显示。'}),
    step('map','[data-lj-map="favorite"][data-map-favorite]',"四个常用位置",
      "想把家、车站等常用地点放进地图快捷按钮时，用四个常用位置。",
      "点有名字的槽会选中并定位。空槽遇到可存的当前地点时会询问是否存入；没有合适地点会打开设置。这里的快捷位置和影响同级介绍的星形收藏各管各的。",
      selectedMap),
    step('map',ui=>ui.layout!=='desktop'?'[data-lj-map="history-menu"]':'[data-map-history] [data-lj-map="history"]',"最近地点",
      "忘了刚才看的地点，从最近列表找回。",
      "地点在你选中时进入最近列表，新选中的排到前面，列表最多留四个。只用图钉移过去并不会选中。手机先点搜索旁的「最近」看列表。",
      {...selectedMap,missingHint:'在地图或搜索里先选一次地点。'}),
    step('map','[data-lj-map="stash-menu"]',"暂存地点",
      "在手机上连续比较多处地点时，可以手动暂存当前地点。",
      "在暂存列表点「暂存当前地点」加入，点地点名重新选中，旁边 × 只从暂存列表移走。以后常用的地点适合另放进四个地图快捷槽。",
      {...selectedMap,when:ui=>ui.layout!=='desktop'}),
    step('map','.lj-map-splitter',"拖双线柄分配地图与阅读空间",
      "竖版或手机上，要给地图或下方内容多一点空间，拖动中间双线。",
      "它调整普通地图和地点卡片的可见高度。桌面竖版与手机版分别记住比例，也可选中分隔柄后用上下键。全地图先点「返回」再找分隔柄。",
      {key:'divider',when:narrow,fallbackTarget:'#mainPlaceDetail',missingHint:'全地图先点「返回」，分隔柄在普通地图的地图和地点卡片之间。'}),
    step('map',"[data-lj-map=\"exit-search\"]","退出搜索／回卡片",
      "搜完想回到当前地点卡片时，点搜索区的退出按钮。",
      "它收起搜索结果以及本页搜索地图点，刚选中的地点继续留着。已经设好的路线也可以继续使用。",
      {...selectedMap,missingHint:'先输入地图搜索词；结果区才会显示退出。'}),
    step('map',"[data-lj-map=\"open-panel\"]","展开横版右侧栏",
      "横版只剩地图时，点右边缘的箭头把详情栏打开。",
      "右栏有当前地点、它附近同层或下面的地点和正文入口。打开栏后仍然是当前地点，能接着编辑路线或阅读。",
      {...selectedMap,when:ui=>ui.layout==='desktop',missingHint:'右栏已经展开时箭头会收起；全地图也可从顶栏返回。'}),
    step('map',["[data-related-action=\"peers\"]","[data-related-action=\"own\"]",".lj-related-toolbar"],"关联地点 · 看同级／看下属",
      "想找同一商场的别家店或当前地点里面的设施，展开地图地点卡片。",
      "同级是同一个上级下面并排的地点，例如商场里两家店；下属是当前地点包含的点，例如站里的出入口。有两种清单时可切换；多时每 24 处一页。",
      {...selectedMap,missingHint:'先选地图地点，再展开地点目录；有对应地点时才显示列表和切换键。'}),
    step('map',["[data-related-action=\"children\"]","[data-related-action=\"back\"]",".lj-related-page-list [data-related-action=\"choose\"]"],"关联地点 · 下级、返回与＋追加",
      "想深入某家设施，点该行「下级」；只想带走地名，可点「＋追加」。",
      "下级显示这家设施里面的清单，返回可接着看先前列表；点名称可选中这一处。追加把地名留在聊天输入框，确认后由你发送。",
      {...selectedMap,missingHint:'先选中地图地点并展开关联地点。只在确有下属的条目显示下级入口。'}),
    step('map',"[data-lj-map=\"edit-rail-lines\"]","路线栏 · 电车线",
      "要修改电车的站点和坐车分钟数，在作者模式的路线栏点「电车线」。",
      "这个按钮打开独立编辑窗。你可从现有电车线开始，也可自建一条。这里只修改用来估公共交通时间的线路资料；聊天原文、地点站名及步行估算各自保留。",
      {...selectedMap,authorOnly:true,key:'rail-editor',missingHint:'请在日本地图查看路线栏；采用不带交通资料的本地底图时，这个入口会隐藏。'}),
    step('map',["[data-rail-line]","[data-rail-action=\"new\"]","[data-rail-query]"],"电车线 · 选线路或增设一站",
      "已经有线路时选已有线路；虚构同人线等场合，可以新建。",
      "较长线路有分段时先选运行站段。用站名或五位地点编号查到车站，点结果会加到当前站段末尾，再用站序按钮移到需要的位置。改动先放在这个窗口。",
      {...selectedMap,open:'rail-editor',authorOnly:true,key:'rail-select',fallbackTarget:'[data-lj-map="edit-rail-lines"]',missingHint:'先在地图路线栏打开「电车线」。'}),
    step('map',["[data-rail-minutes]","[data-rail-action=\"up\"]","[data-rail-action=\"save\"]"],"电车线 · 站序、分钟数与保存",
      "要调整坐车参考，用上下箭头排站序，填写每站到下一站的分钟数。",
      "例如 A 到 B 填 3 分钟，B 到 C 填 4 分钟，列表会重算这段线路耗时。筛选时先清空条件才能调站序；退出未保存会询问。点「保存线路」后新的公共交通估算才会使用它。",
      {...selectedMap,open:'rail-editor',authorOnly:true,key:'rail-save',fallbackTarget:['[data-rail-line]','[data-lj-map="edit-rail-lines"]'],missingHint:'打开「电车线」后选线路或新建，再查看站段列表。'}),
  ],
  locations:[
    step('region','#loc10Search,#regionSearch',"浏览、搜索与只看更改",
      "要在某个地区、设施或生活片区里面找点，就在地区页搜索。",
      "这里查当前目录和它下面的地点。打开「只看更改」后，未动过的内置对象暂时不列出，适合找已改稿或自建点。想看完整清单，再取消筛选或清空搜索。"),
    step('region',regionEntry,"名称、查看与下级",
      "按你想做的事，选择地点名、查看或下级。",
      "点地点名会选中它，点「查看」进入该地点的阅读内容，点「下级」进入它直接包含的清单。比如商场正文讲整栋楼，商场的「下级」才列里面的店。"),
    step('region','#regionCrumb,#loc10ListHead,.lj-detail-path',"沿真实归属返回",
      "从商场店铺或站内设施退回上一层，可点头部路径。",
      "路径按地点的实际归属逐级展开。窄屏可能把较长的路径缩成短名，详情和提示保留全名。比如从某店回商场，再回所在片区，其他地点设置会原样保留。"),
    step('region',['[data-browse-detail] [data-action="browse-favorite"]','[data-action="browse-favorite"]'],"☆ 收藏／★ 已收藏",
      "希望这处地点方便找回，也想在符合条件的同级介绍里优先看到它，就点星。",
      "空星点后变实星，选择会立即保存，再点可取消。比如同类最多三处，已收藏两家符合条件的店，会先排这两家再补普通店。该类数量是 0 时，收藏也不会加进同级介绍。",
      {...selectedRegion,key:'stars'}),
    step('region','[data-action="browse-hidden"]',"隐藏地点／恢复显示",
      "想把某处从地图和自动提供的地点资料里暂时拿掉，点「隐藏」。",
      "隐藏会保存，日后同处可以恢复。这个地点在地区目录仍可找到，里面的下级地点不会一并隐藏。另有独立条件的附加词条仍照各自条件判断。",
      {fallbackTarget:regionEntry}),
    step('region','.lj-detail-path,'+regionEntry,"地点和行政区怎样配对",
      "普通地点需要读到地点名和所属行政区。同一句里，区名写在地点前后都可以。",
      "程序也会从设置允许回看的 AI 回复里找行政区。遇到同名区，例如不同城市都有「南区」，把城市或都道府县写清楚。"),
    step('region',editorEntry,"核对地点名称和归属",
      "单写地名没被识别时，先核对地区详情里的名字和归属。",
      "程序从后往前找有效的词。完整名称优先于零散的字词，同样符合时取靠后的。可以写地区显示名或已知中文别名。同源简繁日字与常见写法能互认，旧译名只做原名留档时不会带来额外识别。"),
    step('region','[data-action="browse-map"]',"去地图定位",
      "地区详情读到一个地点，想看它的位置，就点「去地图定位」。",
      "这会切到地图指向该点，地点资料不会改动。没登记坐标时按钮置灰；你仍可留在地区查它的归属、独立正文、专属词条和已挂资料。",
      selectedRegion),
    step('region','[data-action="browse-sync-map"]',"定位到此",
      "地图刚选了一处，地区页还停在别处时，点「定位到此」。",
      "当页面提示「地图正选中」某地点时，这个按钮替你穿过目录找到它。适合在地图选好车站后，回地区直接收藏或查正文。",
      selectedRegion),
    step('region','[data-action="browse-admin-switch"]',"本行政区地点正文与专属词条",
      "想一次暂停某行政区的地点独立正文和专属词条，用区详情里的开关。",
      "区级开关保存后，该区对应资料暂不供写作。已有正文、收藏与个人修改都还在，重新开启就可按自己的条件筛选。只想暂停一条夜间资料时，用那一条自己的开关。",
      {fallbackTarget:['#openRegionDrawer','#loc10AdminHead'],missingHint:'从「行政结构」选择需要管理的区，在该行政区详情检查此开关。'}),
    step('region','[data-action="browse-edit"]',"编辑地点",
      "想改一处已经存在的地点，选中它并点「编辑」。",
      "进入这一处的草稿，地点资料、附加词条及正文可以分开填，最后一起保存。若只是阅读或者收藏，可在详情直接做。",
      {...selectedRegion,key:'edit-place',authorOnly:true}),
    step('region','[data-action="browse-add"]',"＋新增地点",
      "目录没有你要的地点时，在作者模式点「＋新增」。",
      "新草稿会先用当前目录作直接上级。比如在某商场目录新增店铺，可沿用商场为上级。需要地图落点就手动选坐标，保存之前还没有正式新增记录。",
      {...selectedRegion,authorOnly:true}),
    step('region',['[data-action="browse-edit-prose"]','[data-browse-detail] [data-action="browse-compare-orig"]'],"编辑正文／对照原文",
      "想自己改这一处的常驻描写，用编辑；想看底稿时用对照。",
      "「对照原文」只是改变显示，回到当前稿仍能继续阅读个人版本。编辑并保存才会留下个人改稿，自动取用会按当前保存结果走。",
      {...selectedRegion,authorOnly:true}),
    step('region','[data-action="browse-new"]',"＋空位",
      "已有一段常驻正文，还想另写一版时，可用「＋空位」。",
      "空位只是给同一地点增添一个正文位置，不会再造一个地图点。新增后在同一地点的正文卡切换查看。想做只在某天出现的内容，去「专属词条」填条件。",
      {...selectedRegion,authorOnly:true,missingHint:'选中已有常驻正文且可编辑的非行政地点，查看独立正文卡。'}),
    step('region','[data-exclusive-section]',"地点专属词条",
      "想看这个地点在某个时段、日期或天气下的额外描写，就查专属词条。",
      "独立正文负责这处地点的一般描写，专属词条只在相关条件满足时额外使用。例如白天仍可使用咖啡馆的常驻正文，夜场文字要等时间条件也合上。",
      {...selectedRegion,missingHint:'在地区页选中支持专属词条的地点，在详情里向下查找。'}),
    step('region',['[data-exclusive-action="edit"]','[data-exclusive-action="create"]'],"＋新增专属词条／编辑",
      "想给这一处添加夜场、周末活动之类的特定描写，开专属词条编辑。",
      "编辑条目标题、使用条件和正文，点表单「保存」后才会应用。自带的这一条可以改成个人版本；需要回底稿时，在已改过的自带条目里选「恢复自带默认」。",
      {...exclusive}),
    step('region',["#openRegionDrawer","#loc10AdminHead"],"行政结构 · 展开目录与收起",
      "知道都道府县、城市或区时，可以直接从行政结构顺着找。",
      "横版左侧一直显示行政树，竖版和手机先点「行政结构」打开抽屉。沿树到区后右边会列区里的地点；展开和收起只整理浏览路径，不保存地点资料。",
      {key:'admin-tree',fallbackTarget:regionEntry,missingHint:'回到地区清单查找「行政结构」。已有全屏编辑页时，请先处理当前草稿。'}),
    step('region',["#loc10ModifiedOnly","#regionModifiedOnly"],"地区 · 只看更改",
      "要找自己建过或改过的地点时，勾「只看更改」。",
      "例如商场有许多店，只改过两家，这时可让清单集中列改过的记录。清单变少只是筛选效果；取消勾选便可重新看到未动过的资料。",
      {fallbackTarget:regionEntry,missingHint:'回到地区清单，搜索栏附近有「只看更改」。'}),
  ],
  edit:[
    step('region','.lj-place-editor nav',"三页共用一份地点草稿",
      "改地点资料、加词条、写正文时，可以在编辑器的三页来回切。",
      "「地点资料」「附加资料」「正文与介绍」一起保存。比如正在写一句话介绍，又发现遗漏了所在设施，可以去改上级再切回来，刚写的内容仍在。",
      editing('data')),
    step('region','[data-place-field="name"]',"名称",
      "想改地区清单里的名字，写在「名称」栏。",
      "保存后，地图和地区使用更新的显示名，首都圈识别仍可以使用已知中文别名，以及你填的额外完整名称。改之前可对照地点原名和行政归属。",
      editing('data')),
    step('region','[data-place-type]',"主要类型",
      "给点位定类别时，先选它主要是什么。",
      "例如一个商场里的便利店，主要类型选便利店，上级填商场。「主要类型」决定分类搜索、地图分类开关及同级介绍类别；可再在「附加资料」加入雨天进店等文字。",
      editing('data')),
    step('region','[data-place-field="originalName"],[data-place-field="fullNames"]',"原名留档与额外激活名",
      "想留下日文原名作参考，或另加一个写作时常用的称呼，可以分别填。",
      "原名供自己回查。额外完整名称每行一个，保存后可与显示名一起用于识别。比如自己给书店约定一个清楚的别称，写在额外完整名称。",
      editing('data')),
    step('region','#lj-place-parent-query',"选择直接上级",
      "点「选择上级」把地点放进最贴近它的目录。",
      "比如店开在百货楼里，就选百货楼作直接上级。保存后地区树会用这层关系，写作也可取符合规则的实际空间上级资料。行政区则用于核对所属区域。",
      editing('data')),
    step('region','[data-place-edit="pick"]',"自建地点到地图选位置",
      "自己的地点想在地图上显示，点选点按钮后找一处落点。",
      "先拖或放大地图，再点一下放临时标记。还可重选，回到草稿后再保存。原内置点如果坐标锁定，这个入口会停用。",
      {...editing('data'),open:'pick'}),
    step('map','[data-lj-map="pick-confirm"],[data-lj-map="pick-cancel"]',"地图选点 · 确认位置／取消选点",
      "落点看准以后，点「确认位置」带回编辑页。",
      "确认时只把位置填入草稿，地点仍要再点保存。想沿用原位置，选择「取消选点」；其他输入会保留，两种方式都会收回临时地图。",
      {retainPages:['region','map'],fallbackTarget:'[data-place-edit="pick"],'+editorEntry}),
    step('region','[data-place-field="summary"],[data-place-body]',"一句话和正文分别填写",
      "想让同一地点既有卡片简介又有完整描写，在「正文与介绍」分开填。",
      "一句话会出现在卡片，也可作为同级地点介绍。独立正文是在写这处场景时提供的详细材料。明确删空个人正文再保存时，空白也会作为你的版本保留。",
      editing('text')),
    step('region','[data-place-edit="save"],[data-place-edit="cancel"]',"保存、取消和未完成选择",
      "改完一处地点后点「保存」；还在斟酌就继续留在编辑页。",
      "保存会提交编辑页里的地点资料、正文与挂接。有改动时取消会询问；符合条件的待选词条也会随「保存并关闭」一并加入。想先检查的话选继续编辑。",
      editing('data')),
    step('region','[data-place-state],[data-place-edit="restore-all"]',"恢复内置资料",
      "想把一项或整处地点恢复为内置资料，先用对应的恢复按钮。",
      "恢复会先把底稿带回地点草稿，查看没问题再点保存。比如只恢复名称，正文个人稿仍可保留。整体恢复也会先列范围，收藏、隐藏和额外正文槽照旧。",
      editing('data')),
  ],
  bindings:[
    step('region','[data-place-edit="tab"][data-tab="bindings"],.lj-material-toolbar',"已挂清单先看归类与状态",
      "想知道哪些共用词条已经跟着这处地点，打开「附加资料」。",
      "列表显示词条名、所在分类及启用状态，顶部数目也包含暂停项。比如见到两个「雨天」，可从它们的路径分清哪条来自天气、哪条来自店铺。",
      editing('bindings')),
    step('region','[data-pm-action="more"]',"暂停与移除的区别",
      "只是暂时不用一条，选暂停；以后这处也不需要，就移除挂接。",
      "暂停保留此地点与词条的联系，日后可恢复。移除把它从此处列表拿掉，其他地点仍能用。两种改动都要在地点编辑里保存才生效。",
      {...editing('bindings'),fallbackTarget:'.lj-material-toolbar,'+editorEntry}),
    step('region','[data-pm-action="add"],.lj-material-layer-grid,[data-pm-query]',"打开添加词条",
      "想让这处地点使用一篇现成资料，在「附加资料」点「＋添加词条」。",
      "会进入选择清单并暂时收起原保存栏，草稿还在。你可以搜名称或进对应分类；选完先「完成选择」，之后回地点编辑再保存。",
      {...editing('bindings'),open:'bindings-add'}),
    step('region','.lj-material-layer-grid,.lj-material-type-entry',"四类资料与单独的类型词条",
      "知道要找哪类背景，就从对应的分类入口进去。",
      "天气与四季、街区与户外、场馆与店铺、节庆与活动是常用目录。末尾的类型词条是可复用资料，例如带一种场所通稿；想把地点改成咖啡馆，要回地点资料选主要类型。",
      {...editing('bindings'),open:'bindings-add'}),
    step('region','[data-pm-choice],[data-pm-action="children"]',"勾选词条／下级",
      "只想挂当前这一条就勾选；想看看它下面还有哪些，再点「下级」。",
      "勾上一个分类，只建立当前分类的挂接。分类下的文字另按各自适用规则判断。比如只想挑一条小雨描写时，先进去再选对应词条，别把父分类当成当前正文。",
      {authorOnly:true,fallbackTarget:'.lj-material-layer-grid',missingHint:'在地点编辑的「附加资料」点「添加词条」，进入一个分类后即可看见词条行。'}),
    step('region','[data-pm-query],[data-pm-action="pending"]',"搜索词条与本次待选",
      "换了分类仍想保留刚选的几篇，打开「待选」集中检查。",
      "搜索能查名称和分类路径。换页、换分类或改搜索词都保留这次待选，点勾选可撤掉某一条。已挂清单则是早先已经加入这个地点的资料。",
      {...editing('bindings'),open:'bindings-add'}),
    step('region','[data-pm-action="complete"]',"完成选择",
      "查好待选词条后，点「完成选择」送回地点草稿。",
      "这一步把勾选项目列入草稿，之后还要保存地点。当前地点已挂的词条不重复加入，暂停的也保持暂停。想重来，返回或取消只丢弃这次待选。",
      {authorOnly:true,fallbackTarget:'[data-pm-action="pending"],.lj-material-toolbar',missingHint:'在「添加词条」勾选至少一项，再点「完成选择」。'}),
    step('region','[data-pm-action="preview"]',"查看挂接词条正文",
      "不确定一条词条具体写了什么，点它旁边的「查看」。",
      "有多个地域或情况时可以先选版本。预览让你读实际文字，再判断是否要挂接；它不会因为当前聊天是晴天，就让你看不到小雨版本。",
      {authorOnly:true,fallbackTarget:'.lj-material-toolbar',missingHint:'先进入地点编辑的「附加资料」选一篇已挂词条，或从待选清单查看。'}),
    step('region','[data-pm-action="edit-material"]',"在词条页编辑／返回地点编辑",
      "发现挂接资料自己有错字或需要改稿时，用「在词条页编辑」。",
      "你改的是共用词条，保存后其他使用它的地点也可读到新稿。完成后点「返回地点编辑」找回原草稿、待选和浏览位置。",
      {authorOnly:true,fallbackTarget:'[data-pm-action="preview"]',open:'binding-preview',missingHint:'先在「附加资料」的词条行点「查看」，选定版本，再按「在词条页编辑」。'}),
    step('region',"[data-bulk-action=\"start\"]","地区 · 批量挂词条",
      "一条共用资料需要加到多处地点时，先在地区清单开启「批量挂词条」。",
      "挂词条就是把共用文字连到地点。作者模式、当前页有能编辑的点时才出现。比如给同一商场的三家店加入通用动线资料，不必分别打开三个地点编辑页。",
      {...selectedRegion,key:'bulk-place',authorOnly:true,missingHint:'在地区进入有可编辑点位的一页，清单工具区会显示「批量挂词条」。'}),
    step('region',["[data-bulk-action=\"review\"]","[data-bulk-action=\"point\"]"],"批量挂词条 · 先选地点",
      "勾上确实需要改的地点，再点「选词条」。",
      "可以逐个勾选、用「全选本页」，或打开「已选」核对和移除。全选本页只选这一页有资格的点。此时还没改变任何地点；进入下一层前先确认没有多选。",
      {...selectedRegion,authorOnly:true,fallbackTarget:'[data-bulk-action="start"]',missingHint:'先点清单上的「批量挂词条」，再勾至少一个地点。'}),
    step('region',["[data-bp-action=\"mode-add\"]","[data-bp-action=\"mode-remove\"]","[data-bp-action=\"confirm\"]"],"批量挂词条 · 新增、解除与最后确认",
      "选好地点以后，在弹窗决定给它们挂上哪些词条，或解除哪些已有连接。",
      "可搜索和预览词条，再点「下一步」核对每处地点的变化。最后点「确认挂接」或「确认解除」才保存。其他没勾的地点以及共用词条自己的正文继续保留。",
      {...selectedRegion,authorOnly:true,fallbackTarget:['[data-bulk-action="review"]','[data-bulk-action="start"]'],missingHint:'先在批量模式选中地点，再点「选词条」打开弹窗。'}),
  ],
  packages:[
    step('package','#pkg10Roots,#packageRoots',"四类词条目录",
      "想查一份能给多处地点使用的背景资料，从词条页进对应目录。",
      "点有下级的名字会打开下一层，点正文入口能看这一层自己的文字，最末级可直接读。例如进入「场馆与店铺」找一篇咖啡馆通用文字。"),
    step('package','[data-material-scope="branch"],#pkg10CurrentSwitch,#packageCurrentSwitch',"整支暂停与本级正文",
      "想关整个分类的资料，用整支开关；只想关这一篇，用本级正文开关。",
      "整支暂停之后，下级原本设为开启也会暂时不供写作，但原设置保留。重新开整支时仍按各篇原状态运行。只关本级，可以让该分类自己的文字停用而保留其下级。"),
    step('package','.lj-material-search input',"词条搜索与「只看更改」",
      "按名字、别名或类型找词条。想找自己的改稿，再开「只看更改」。",
      "清空搜索会回到开始搜索前的目录。筛选只影响现在这份列表，正文和用于写作的开关保持原设置。从地点页跳来时可以用返回条回到草稿。"),
    step('package','[data-material-action="multi"],[data-material-pick]',"搜索后批量控制正文",
      "有一批搜到的词条要统一开启或关闭，先多选要处理的项目。",
      "「全选匹配」选中这次搜索的匹配项，也可再逐项取消。点「开启所选」或「关闭所选」才改变实际开关。若父分类整支关着，开启子项后还要核对父级。",
      {fallbackTarget:'.lj-material-search input'}),
    step('package',['[data-reader="compare"]','[data-reader="close"]','.lj-reader-overlay'],"阅读与内置原文对照",
      "打开词条正文后，想看内置怎么写，点「对照原文」。",
      "横版通常在右侧读，竖屏打开专门的阅读页。切换对照不会删除个人改稿；切回当前稿即可继续读保存的版本。",
      {...reading,key:'reader'}),
    step('package','[data-reader="edit"]',"编辑词条正文",
      "想改这一篇词条的用字和描写，先选准确版本，再点编辑。",
      "切进修改稿以后，文字先放在编辑框，点保存才应用。比如给「小雨夜间」改一字时，先确认当前版本确实是那一篇，晴天版本不随它变化。",
      {...reading,authorOnly:true}),
    step('package','[data-reader="save"]',"保存修改稿",
      "改完当前这份词条后，点「保存修改稿」。",
      "只保存选中的正文版本。清空后保存会让此版本保持空白；想恢复底稿应点「恢复原版」。还有未保存文字时，离开会让你选择继续编辑或处理改动。",
      {authorOnly:true,fallbackTarget:'[data-reader="edit"]',missingHint:'先打开词条正文并点「编辑」，底部会出现保存按钮。'}),
    step('package','[data-reader="restore"]',"恢复原版",
      "想舍掉当前这份个人改稿并回原来的文字，点「恢复原版」。",
      "恢复只撤掉当前版本的修改。内置原文若为空，这一版也会恢复为空。先核对版本名称，别把另一个地域的正文当成要恢复的对象。",
      {...reading,authorOnly:true,missingHint:'请打开已有个人改稿的版本，在阅读或编辑工具栏中找「恢复原版」。'}),
    step('package','[data-material-action="add"]',"＋新增词条或适用情况",
      "想给共用资料多建一项或多写一种情况，先打开分类里的「＋新增」。",
      "新主题用下级词条，如在店铺分类加一个独立主题。原主题仅在另一种天气下写法不同，可加适用情况。「天气与四季」根目录还有新增适用地域。",
      {open:'material-add',authorOnly:true,fallbackTarget:'#pkg10Roots,#packageRoots',missingHint:'先打开一项词条分类，再在当前分类的工具栏查找「＋新增」。'}),
    step('package','dialog[open] [data-choice="category"],dialog[open]:has([data-dialog-title="新增分类"]) [name="name"]',"新增下级词条",
      "要给已有分类增加一个新主题，从新增菜单选「新增下级词条」。",
      "填写分类名称后保存，词条会进当前分类，之后可进入写正文。天气与四季根目录还可决定它怎样取用：由地点挂接带出，或按地域及时间判断。",
      {open:'category-form',authorOnly:true,fallbackTarget:'[data-material-action="add"]',missingHint:'打开词条分类的「＋新增」菜单。'}),
    step('package','dialog[open] [data-choice="fragment"],dialog[open]:has([data-dialog-title="添加一种适用情况"]) [name="title"]',"添加一种适用情况",
      "同一个词条要增加另一种情况，比如再写一份傍晚版，选这项。",
      "给版本起一个能认出的名字，填适用地域，再点「建立并编辑」，这一步已建立条目。具体日期、天气和时刻可到新版本的「资料信息」进一步设定。",
      {open:'fragment-form',authorOnly:true,fallbackTarget:'[data-material-action="add"]',missingHint:'打开支持多种情况的词条分类，在「＋新增」菜单中操作。'}),
    step('package','dialog[open] [data-choice="region"],dialog[open]:has([data-dialog-title="新增适用地域"]) [name="name"]',"新增适用地域",
      "想让天气与四季的资料单独适用于某区域，从根目录新增地域。",
      "这里用来增加资料版本的适用地域。比如某项四季文字要另有地区版，可以先建地域，再给该地域写适用版本。行政地点仍在地区页管理。",
      {open:'region-form',authorOnly:true,fallbackTarget:'[data-material-action="add"]',missingHint:'返回「天气与四季」的第一层，再点「＋新增」。'}),
    step('package','[data-material-action="receipts"]',"词条收稿",
      "拿到别人发布的词条作品，或想看自己接收过的版本，在作者模式打开「词条收稿」。",
      "收下文件后可查看新增、更新与待补项目，还可在收稿工具里采用本版、停用作品。只想载入地点作品时，走「设置 → 常用设置」里的本地作品入口。",
      {authorOnly:true,missingHint:'进入词条的普通分类清单。兼容收稿的安装会在工具栏显示「词条收稿」。'}),
    step('package',["[data-reader=\"toggle\"]","[data-reader=\"restore-switch\"]"],"阅读器顶栏 · 本级正文开关",
      "看到一篇正文暂时用不上时，可从阅读器顶部暂停这一篇。",
      "开关的选择会保存，正文继续留着可读。上层停着时，这篇即使设成开也暂不供写作；展开资料信息可看暂停原因。某些人为改过的地点正文开关可以恢复默认。",
      {...reading,missingHint:'先打开某一份适用正文，查看阅读器标题旁是否有开关。'}),
    step('package',"[data-reader-info] > summary","资料信息 · 来源、版本和暂停原因",
      "阅读器只看到文字，想弄清它来自哪里、什么时候能用，就展开「资料信息」。",
      "折叠区会按内容显示版本、适用条件、关联地点或暂停原因。读已暂停的词条时常能在这里看出是本篇关了，还是上层目录关了。阅读信息本身不保存改动。",
      {...reading,missingHint:'请先从词条清单打开一份正文。'}),
    step('package',["[data-reader=\"rename-material\"]","[data-reader=\"delete-material\"]"],"资料信息 · 改名或删除自建片段",
      "自己新建的词条版本要改名或确实不再需要时，在资料信息里处理。",
      "「改名片段」改的是显示名称；删除前应确认要处理的版本，其他词条和内置原稿仍按自己的设置。自建片段入口只在作者模式和符合条件的版本显示。",
      {...reading,authorOnly:true,missingHint:'打开由你自建的一种适用情况，然后展开「资料信息」。'}),
  ],
  conditions:[
    step('package','[data-material-action="keywords"],[data-reader="keywords"],dialog[open] [name="activationKeywords"]',"独立有效词",
      "希望聊天写到一个特定词就能找来这份资料，用「独立有效词」。",
      "每行填一个词。命中后会查看该词条和直接适用情况，开关与使用条件仍要符合。例如把「夜市」列为有效词，白天依然过不了夜间限定。",
      {open:'keywords',authorOnly:true,fallbackTarget:['[data-reader-info] > summary','[data-material-read]'],missingHint:'在词条目录选中支持有效词的分类，或打开相应正文后展开「资料信息」。'}),
    step('package','[data-reader-info] > summary,[data-reader="conditions"]',"从资料信息进入条件",
      "想看某个版本在何时能用，先打开它的正文，再展开「资料信息」。",
      "这里显示选中版本的条目说明，作者可打开「适用条件」进行编辑。比如只改雨天版的日期时，先确认版本再保存条件；正文修改另有保存按钮。",
      {open:'reader-info',...{fallbackTarget:'[data-material-read]'}}),
    step('package',['dialog[open] [name="applicability"]','dialog[open].lj-condition-dialog'],"通用与按条件",
      "任何时间都能写用「通用」。只有特定时候能用，选「按条件」。",
      "通用仍需要途径把这一篇带进来，比如地点挂接、独立有效词或原有自动规则。按条件时，已填的限制要一起满足；例如限定四月和小雨，只符合其中一项还不能取用。",
      condition),
    step('package','dialog[open] [name="regionId"],dialog[open] [data-choice="unrestricted"]',"不限地域／全国",
      "写的是哪里都能用的描写时，选「不限地域」。",
      "「不限地域」不需要地点先提供地域；已有的「全国」仍是地域版本。天气与四季的本级正文有时随当前地域固定，需打开另一份「不限地域」正文才能改那份文字。",
      condition),
    step('package','dialog[open] [name="months"],dialog[open] [name="monthParts"]',"月份和上中下旬",
      "想让一段文字只在某月或某旬使用，点选月份及旬。",
      "可多选月份，空着就是不限月份。上旬 1 至 10 日，中旬 11 至 20 日，下旬 21 日至月底。比如只写到「四月上旬」时，诊断会保留这一级日期信息，不会猜成 4 月 5 日。",
      condition),
    step('package','dialog[open] [name="startDate"],dialog[open] [name="endDate"]',"起止月日可跨年",
      "活动有固定举办日时，填起始和结束月日。",
      "例如 12 月 20 日至 1 月 10 日跨过年末，两端日期也算在内。已经勾选的月份或旬仍要一同满足。打开既有活动只查看保存值，不会用新默认日期改写。",
      condition),
    step('package','dialog[open] [data-weekday-picker="weekdays"]',"适用星期",
      "想限定工作日、周末或某几个星期几，点相应日子。",
      "可同时选多天，不选表示不限。比如周六营业版即使时刻合适，周三也不能取用。只写了「下旬」时，程序不会擅自补一个星期几。",
      condition),
    step('package','dialog[open] [name="timePreset"]',"三小时时段快捷填写",
      "常见时段可以用三小时下拉快速填好，再按需要改。",
      "比如选 21:00—23:59 后，起止框会填入对应时刻。把起点改为 21:30 后仍可保存；重开会显示自定，因为保存的是你实际填好的两个时间。",
      condition),
    step('package','dialog[open] [name="startTime"],dialog[open] [name="endTime"]',"自定、跨夜和不限时刻",
      "想精确到分钟、跨午夜或完全不限制时刻时，用起止时刻。",
      "例如跨夜的 22:00 至 02:00 包含夜间和凌晨两个部分。选不限会清空两个时刻，适合聊天没有给具体时间也能用的资料。填 00:00 至 23:59 时仍要有可判断的时间。",
      condition),
    step('package','dialog[open] [name="weatherTypes"]',"天气与保存条件",
      "只有小雨、下雪等天气才适用，就勾选相应天气后保存。",
      "没有勾天气表示不限；勾了天气还会继续核对日期、时段等条件。例如四月小雨版，四月的晴天仍会被排除。点保存才改变原有判断。",
      condition),
    step('region','[data-ex-weekday-box]',"地点专属词条 · 星期",
      "只在每周的某些日子出现的地点活动，可点专属词条里的星期。",
      "可选一个或多个星期几，也可用「周末」预设。夜间场次跨过午夜时，凌晨那段按开场当天的星期算。例如只选周六，周六 22 点到周日 2 点仍是周六那一场。",
      {...exclusive,key:'exclusive-weekdays'}),
    step('region',['[data-ex-start]','[data-ex-end]'],"地点专属词条 · 起止时刻",
      "夜场过午夜时，把开始填成晚上，结束填成次日凌晨。",
      "比如限定 11 月 28 日，时段 22:00 到 02:00，会覆盖 28 日 23:10 和 29 日 01:10。28 日 01:10 属于前一晚，照旧没有这场夜场。诊断记录仍会显示聊天发生的实际日子。",
      exclusive),
    step('region',['[data-ex-weather]','[data-ex-kw]'],"地点专属词条 · 天气与有效词",
      "想限定某种天气，或希望写到特定字词时才使用这段地点资料，填这两栏。",
      "填了天气便核对读到的天气；填了有效词还要在读取文字中找到其中一词。例：「小雨」与「露台」都设置后，只有写到露台而天气晴朗仍不够。",
      exclusive),
    step('region',['[data-ex-save]','[data-ex-enabled]'],"地点专属词条 · 启用与保存",
      "活动暂时不写时可关掉这条；改条件或正文后点保存。",
      "保存会一起提交启用状态、标题、正文和条件。一条被暂停后还能保留文字，以后可再开启。地点常驻正文及其他专属词条沿用各自的设置。",
      exclusive),
    step('region','[data-ex-restore]',"恢复自带默认",
      "自己改过的自带词条想重新采用原稿时，点「恢复自带默认」。",
      "恢复后这一条显示自带条件和本来那段文字，其他条目保留。比如把自带夜场的结束时间改过，恢复会将时间与原文一起还原。新建的个人条目没有自带版本。",
      {...exclusive,missingHint:'在地区详情打开已被你改过的自带专属词条，弹窗左下显示「恢复自带默认」。'}),
    step('region',["[data-ex-months]","[data-ex-start-date]","[data-ex-end-date]"],"地点专属词条 · 月份和指定日期",
      "在地点自己的专属词条里，可给季节场景选月份，或给短期活动填起止日期。",
      "给周年活动填同一天作为起止，就只在那天的指定时段取用。跨午夜的晚场算开场的日期。天气等其他条件继续按表单一起判断。",
      exclusive),
  ],
  places:[
    step('settings','[data-settings-common="interfaceMode"]',"界面模式 · 用户／作者",
      "日常看资料用用户模式，要新建、改稿或连接资料时切到作者模式。",
      "切换会马上保存界面选择，决定你看到哪些编辑入口。比如用户模式可以读正文和收藏，作者模式还可以新增地点和词条。你原有的地点、词条和个人改稿继续使用。",
      {key:'mode',tab:'common'}),
    step('settings','[data-settings-common="masterEnabled"]',"设置改完后怎样保存",
      "想确认改动有没有记住，先看它属于常用、读取还是地点设置。",
      "常用开关和地图显示会即时保存。读取文字、常用位置等编辑项出现底部「保存修改」后需要确认。数量栏可在改完离开输入框时保存，也可用底部的保存条。",
      {tab:'common'}),
    step('settings','[data-settings-common="namedPlaceBodiesEnabled"],[data-settings-common="layer:TN"]',"总开关、地点正文和背景资料",
      "想精简写作资料时，先弄清要关全部、某处的独立正文，还是一种背景资料。",
      "提示注入管自动给写作 AI 提供资料的总开关。具名地点正文管某个地点专写的那篇。天气、户外、店铺和节庆各自可停用，原来为单篇设置的开关会保留。",
      {tab:'common'}),
    step('settings','[data-settings-common="skipUserLocationInput"]',"跳过用户输入",
      "想让资料只跟着 AI 已写出来的场景走，可以打开「跳过用户输入」。",
      "打开后，地点、时间和天气等都从回看范围内的 AI 回复找。回看层数为 0 时，程序不会读取聊天内容来匹配资料。",
      {tab:'common'}),
    step('settings','[data-settings-reading="textScript"],[data-settings-reading="wrapperMode"],[data-settings-reading="historyDepth"]',"文字、包裹档位和回看层数",
      "要改简繁输出、描写要求，或让程序多找几条旧回复，在读取设置修改。",
      "描写档位改的是送给写作 AI 的使用说明。回看层数是允许读多少层过去的 AI 回复，0 就不回看。简繁只改输出风格。改完后用底部「保存修改」。",
      {tab:'reading'}),
    step('settings','[data-settings-boundary],[data-settings-channel]',"输入边界与通道标签",
      "平时直接写。想从一条用户消息里只取一段时，才用起止标签圈起来。",
      "有完整的一对才只读其中的文字，多对时取最后一对。没有完整的一对就读整条。回看的 AI 回复有对应优先标签时只读该标签内。设为排除的内容仍会跳过。改完要保存。",
      {tab:'reading'}),
    step('settings','[data-place-category-mode]',"地图显隐和同级数量分开",
      "只是嫌地图标记太多，就在地点设置打开「地图显示」。",
      "地图显示按分类决定哪些点画出来，隐藏类别后该地点仍可搜、可供写作。旁边另一块「同级地点附带介绍」改变的是写作时额外附多少附近地点。想单独隐藏一个点，再到地区详情。",
      {tab:'favorites'}),
    step('settings','[data-peer-place-quota]',"同级介绍数量 · 0 或几处",
      "觉得写一家店时额外附的邻店太多，调整「同级地点附带介绍配额」。",
      "同级指在地区树里和这个地点处于同一层、同属一个上级。某类填 0，就不附带这一类的邻店介绍；填 3 就最多 3 个。当前地点自己的正文和符合规则的空间上级资料会按原来规则使用。",
      {tab:'favorites',open:'quotas',fallbackTarget:'[data-place-category-mode="introductions"]'}),
    step('settings','[data-settings-common="peerSelectionMode"]',"同级介绍 · 固定／每轮重新抽",
      "连续写同一段场景需要熟悉的邻店时，用固定名单；想每轮换些背景，用重新抽。",
      "同一类有限额，先给符合条件的已收藏地点留位，再补普通地点。例如三处名额有两处收藏，固定名单会在当前聊天沿用补进去的普通店，重抽则会重新选择。",
      {tab:'favorites',open:'quotas',fallbackTarget:'[data-place-category-mode="introductions"]',missingHint:'打开「同级介绍」，在数量设置上方查找选取方式。'}),
    step('settings','[data-favorite-index],[data-settings-action="save-favorites"]',"保存四个常用位置",
      "想让地图四个按钮变成家、公司或常去的车站，在地点设置填写。",
      "选择真实地点，可另写八字内简称。保存后地图按钮就按该简称显示，点击能选中并定位。它改变的是四个快捷入口，地区页的星形收藏依旧各自保存。",
      {tab:'favorites'}),
    step('settings',"[data-settings-common=\"layer:TN\"]","词条通道总开关 · 四类背景资料",
      "只想少带一种背景时，先找到对应词条通道。",
      "通道就是一大类资料。天气与四季管时令、气象；街区与户外管街景和户外环境；场馆与店铺管室内及设施；节庆与活动管活动背景。关闭一类会保存，重新开启后原来选中的子项照旧。",
      {tab:'common'}),
    step('settings','[data-place-expansion="expandPeerLivingAreas"]',"顺带介绍相邻大片区",
      "写某个大片区时，想不想顺带看到附近同层大片区，可用这个开关。",
      "在「周边与上下级地点展开」里勾选「含相邻大片区」，会带上同一层其他大片区的一句话介绍。附近店铺的数量可以单独调整。",
      {tab:'favorites',open:'expansion',fallbackTarget:'[data-settings-card="expansion"] > summary'}),
    step('settings',["[data-map-point-search]","[data-map-point-all]"],"地点设置 · 地图显示的折叠分类",
      "地图上标记太密时，展开地图显示，再用分类搜索定位要整理的点。",
      "可按类别切换显隐，也可对当前分组统一操作。这个改动立即保存，只改变地图标记。比如暂时隐藏店铺类，地区清单仍能读这家店的资料。",
      {tab:'favorites',fallbackTarget:'[data-place-category-mode="map"]',missingHint:'在「地点设置」展开控制地图点位显隐的那一块。'}),
    step('settings',"[data-settings-common=\"diagnostics\"]","详细诊断",
      "遇到资料没用上、结果和预想不同，可打开详细诊断留更多缘由。",
      "开关立即保存。用诊断的实际记录或刷新预览复查现象；开关用于保留和查看检查信息，写作资料仍由当前有效的内容与适用条件决定。",
      {tab:'common'}),
  ],
  check:[
    step('diagnostic','[data-lj-diag-record="actual"]',"上一轮实际记录",
      "上一轮已经生成完，想知道当时实际带了哪些资料，就选这项。",
      "它按上一轮调用 Living Japan 时的聊天和设置记录。后来你改了词条开关，旧记录仍保留当时情况。要看修改可能带来什么变化，改选当前聊天预览。"),
    step('diagnostic','[data-lj-diag-record="preview"]',"当前聊天预览",
      "想看看草稿或修改后的设置会取什么资料，打开当前聊天预览。",
      "输入框里有草稿就一起试算，空着就看已发送的聊天。预览不会发送草稿或替换上一轮实际记录。同级介绍设成每轮重新抽时，下一轮可能选到不同的普通地点。"),
    step('diagnostic','[data-lj-diag-action="preview"]',"刷新预览",
      "输入、词条或设置刚有改动，点「刷新预览」重新算。",
      "比如新加「11 月 28 日 23:10」后，刷新可检查夜场描述对应的日期和时刻是否满足。旧的实际记录不会被刷新覆盖。",
      {key:'preview'}),
    step('diagnostic','.lj-diagnostic-reading-summary',"本次读到了什么",
      "先确认程序读懂了场景。打开诊断后查看日期、时刻、天气和地点摘要。",
      "每项会带来源，几项可以来自不同消息。比如星期来自最新输入，地点来自回看的 AI 回复。输入只写「上旬」时，显示上旬本身；程序不会补造具体日期。"),
    step('diagnostic','.lj-diagnostic-reading-place,[data-lj-diag-place-match]',"未命中地点先看行政原因",
      "名字明明写了却没识别时，从地点匹配结果看原因。",
      "缺行政区时，可以在同一句补上，前后不限。区名相同时，补上所属城市或都道府县。遇到同区的同名地点，写清完整名称。改好后点「刷新预览」核对，地图选点不会替你改聊天文字。"),
    step('diagnostic','[data-lj-diag-filter],[data-lj-diag-query]',"筛结果、搜原因、定位正文",
      "词条结果太多时，用上方筛选和搜索直接找需要排查的项目。",
      "预览选「会带出」，上一轮实际记录选「已带出」。想查哪篇没用上，可选「被关掉」「没写正文」或「条件未到」。点「全部」看回本轮所有项目，也可以输入名称或原因来找。"),
    step('diagnostic','[data-lj-diag-tab="channels"]',"读取通道看详细证据",
      "不确定是最近一句还是过去的 AI 回复被读到了，到「读取通道」追查。",
      "这里把本轮输入、回看的回复和使用的标签分开列出。比如你写了时间，地点来自旧回复，可以看这两项分别从哪一段找来。需要调整时再进入读取设置。"),
    step('diagnostic','[data-lj-diag-tab="prompt"]',"提示词全文",
      "想通读准备交给写作 AI 的整段文字，打开提示词全文。",
      "这里把上下使用说明、地点正文和本轮选中的词条按实际顺序显示。当前是预览，就看试算出的全文；选上一轮实际记录，就看当时整理出的全文。"),
    step('diagnostic','[data-lj-diag-tab="raw"]',"原始 JSON",
      "需要把详细的排查记录交给协助的人时，可从这里复制。",
      "JSON 是程序用来保存结构化记录的文本格式。里面除了正文，还有时间、地点、开关和每条为什么使用或跳过的细节。日常只读正文时，提示词全文更容易看。"),
    step('diagnostic','[data-lj-diag-action="copy-prompt"]',"复制注入提示词",
      "想把本次整理出的提示词留档或贴到别处，点复制。",
      "复制的是当前选择的记录全文，内容会进剪贴板，可自行粘贴。没有可复制文字时，先确认是在看一次已有实际记录，还是需要先刷新预览。"),
    step('diagnostic',':is(.check11-row-v4,.lj-diag-row-v4):is(.is-status-closed,.is-status-empty) .lj-diag-fix-btn',"去开启开关或补写正文",
      "发现该用的词条关着或正文为空时，可以从结果行直接跳过去。",
      "右侧按钮会带你去对应的开关、地点或词条。在那里开启开关或补好正文后，回到诊断点「刷新预览」，就能看到这次改动的效果。",
      {fallbackTarget:'[data-lj-diag-tab="results"]',missingHint:'在「词条结果」筛选「被关掉」或「没写正文」，再点条目右侧的按钮。两项都是 0 时，可以继续下一步。'}),
    step('diagnostic','[data-lj-diag-action="copy"]',"确认写作 AI 实际收到的提示词",
      "想确认酒馆真正交给写作 AI 的指令，既看诊断，也看酒馆的为本次生成准备的提示词。",
      "宏就是酒馆提示词里的一个占位写法。调用时 Living Japan 把选好的资料填进去；诊断可查填了什么，酒馆 Main Prompt 可确认它是否进了本次发送。收到文字后，写作 AI 仍可能用得多或少。"),
    step('diagnostic',"[data-lj-diag-tab=\"results\"]","词条结果 · 查看原因和正文",
      "想知道某一篇用了还是没用，先到「词条结果」找到它。",
      "每行都有来源和具体说明。点词条名称可读正文；如果这一行汇总了被关掉的整支，就点右侧按钮去看开关。",
      {key:'diag-results'}),
  ],
  save:[
    step('settings','[data-settings-action="load-local-work"]',"载入文件 · 本地地图与地点作品",
      "拿到本地地图或地点作品文件，先在「设置 → 常用设置」载入。",
      "载入把看得懂的文件放进本地作品清单。第一次载入的作品还要在「选择作品」里采用；同一已采用作品的新版确认后可能跟着更新。词条作品去词条收稿。",
      {key:'local-works',tab:'common',missingHint:'打开「设置 → 常用设置」。当前宿主支持本地作品时才显示这组按钮。'}),
    step('settings','[data-settings-action="choose-local-work"]',"选择作品 · 采用所选作品",
      "作品已载入，想正式使用时再从清单选它。",
      "点「采用所选作品」才应用选中的版本。地点作品的正文可以按当前设置由写作使用；你为这个地点已保存的个人改稿仍会优先。仅打开选择清单不会应用。",
      {tab:'common',fallbackTarget:'[data-settings-action="load-local-work"]',missingHint:'打开「设置 → 常用设置」，先通过「载入文件」添加本地作品。'}),
    step('settings','[data-settings-action="export"]',"导出备份",
      "重装、换设备或大量改稿前，用导出备份留一份已经保存的个人内容。",
      "备份包括自建地点、个人改稿、词条、挂接、收藏、隐藏和设置。内置地区资料包及本地地图作品的安装文件仍另存。编辑器里尚未保存的文字不在当前备份里。",
      {key:'backup-export',tab:'backup'}),
    step('settings','[data-settings-action="export"]',"生成备份后保存实际文件",
      "看到备份已生成后，确认实际拿到了备份文件。",
      "浏览器没自动下载时，点「保存备份文件」再取一份。把生成的 JSON 文件放在以后能找到的位置；备份页面上的成功提示方便你核对当前步骤。",
      {tab:'backup'}),
    step('settings','[data-settings-action="import"]',"导入先看预览再确认",
      "要从自己的备份找回内容时，先选文件，再读导入预览。",
      "预览说明哪些会新增、覆盖或无法对应。确认后才合并。比如备份与当前版本都改了同一处地点，预览应让你知道有覆盖；目前独有的内容继续保留。",
      {tab:'backup'}),
    step('settings','.lj-settings-live .set12-guide,.lj-settings-live .set-row:has(> ul)',"未对应旧稿",
      "导入后发现旧改稿没有出现在当前词条下，到「备份与说明」看「未对应旧稿」。",
      "当旧记录找不到对应位置时，「未对应旧稿」会列出这些记录，备份也会保留它们。比如旧版分类已不存在，仍可在这里找到旧稿，方便以后确认该放到哪里。",
      {tab:'backup',fallbackTarget:'[data-settings-action="import"]',missingHint:'在「设置 → 备份与说明」查看。没有未对应旧稿时，这块清单会收起。'}),
    step('settings','[data-settings-action="import"]',"旧稿、重复页面和未保存内容",
      "换版本或开着多个页面同时编辑时，导入和刷新前先处理手头文字。",
      "地点旧稿依当前板块的五位编号对应，旧编号可能跳过。若另一个页面保存了新内容，先保住当前未保存文字，再关闭重复页面并刷新，避免继续从旧画面编辑。",
      {tab:'backup'}),
    step('settings','[data-settings-action="check-update"],[data-settings-action="update"]',"程序更新与资料更新分开",
      "想知道软件有没有新版就查程序更新；只想更新地区资料，就查资料更新。",
      "程序检查影响操作界面，本地地区资料有自己的版本和下载入口。检查和安装分开。资料更新时，已有个人覆盖继续使用，没有个人修改的部分才随新的内置内容更新。",
      {tab:'backup'}),
    step('settings','[data-settings-action="region-packs"]',"打开地区资料包管理",
      "地图缺一块地区或需要切换到另一套背景时，进「地区资料包」。",
      "这里显示本机有没有下载、是否启用以及各板块入口。比如第一次用日本板块，需要首都圈已准备好。安装软件后也可以在这里再查资料状态。",
      {tab:'backup',open:'packs'}),
    step('settings','#living-japan-region-pack-panel [data-pack-action="switch-board"]',"切换板块",
      "想用另一套时代或地区背景，从资料包页面切换板块。",
      "不同板块分别保存地点和个人资料。换到历史板块时，不会把现代都市的个人点搬过去；切回原板块仍可使用原存档。切换需要满足目标板块的资料要求。",
      {tab:'backup',surface:'host',open:'packs',missingHint:'请打开「地区资料包」，选择已满足资料要求的板块。'}),
    step('settings','#living-japan-region-pack-panel [data-pack-action^="install:"]',"下载地区资料",
      "地区资料还没准备好，在资料卡点「下载」，或先勾选多个再下载。",
      "卡片会显示版本、进度和下载状态。下载完成还需按页面提示启用或应用。下载补的是本机的地区数据，本来已经保存的个人资料不用重做。",
      {tab:'backup',surface:'host',open:'packs',fallbackTarget:'#living-japan-region-pack-panel [data-pack-action="refresh"]',missingHint:'请打开「地区资料包」。已下载的卡片会改为其他管理按钮。'}),
    step('settings','#living-japan-region-pack-panel [data-pack-action^="enable:"]',"暂停使用／启用地区资料",
      "暂时不想使用某包时可暂停，以后回来就启用。",
      "暂停会保留下载和个人内容，只让该地区资料暂不参与当前使用。想启用时还要满足板块所需资料；某些必需包的按钮会按当前状态受限。",
      {tab:'backup',surface:'host',open:'packs',missingHint:'请打开「地区资料包」，查找一项已经下载的地区资料。'}),
    step('settings','#living-japan-region-pack-panel [data-pack-action^="remove:"]',"移除下载",
      "要腾出地区资料占的空间时，用「移除下载」并核对确认范围。",
      "移走公共下载文件，个人正文、收藏、设置仍保留。以后需要这块地图和资料时可以重新下载。只是暂时不想用，直接暂停更方便恢复。",
      {tab:'backup',surface:'host',open:'packs',missingHint:'请打开「地区资料包」，查找允许移除的已下载资料。'}),
    step('settings','[data-settings-action="workflow-all"]',"完整流程演示",
      "想从头练一遍操作，或在示例里练某一章，打开完整流程演示。",
      "可选用户或作者路线，也可从单章开始；演示在示例工作区进行。例如想练作者如何给书店加正文，可以专看那一章，再回真实工作区自己做。",
      {tab:'backup'}),
    step('settings','[data-settings-action="guide-page"]',"页面讲解 · 查按钮用途",
      "眼前有个按钮看不懂时，先选对应页面，点「讲解这一页」。",
      "讲解卡里可直接选按钮，也可展开看点了以后什么会变化。如果想从窗口、地图一路了解，点「顺读全部页面讲解」。作者专用按钮会告诉当前用户模式去哪里打开。",
      {tab:'backup'}),
  ],
};

export function guideStepsFor(ui, scope='all') {
  const chapters=scope==='all'?GUIDE_CHAPTERS:GUIDE_CHAPTERS.filter(chapter=>chapter.id===scope);
  const value=entry=>typeof entry==='function'?entry(ui):entry;
  return chapters.flatMap(chapter=>{
    const entries=(groups[chapter.id]||[]).filter(entry=>!entry.when||entry.when(ui));
    return entries.map((entry,index)=>({...entry,id:chapter.id+':'+(entry.key||index),chapterId:chapter.id,chapterLabel:chapter.label,chapterIndex:index+1,chapterCount:entries.length,target:value(entry.target),title:value(entry.title),text:value(entry.text),currentMode:interfaceMode(ui)}));
  });
}

export function guideLayerHost(doc) {
  return [...doc.querySelectorAll('dialog[open]')].filter(dialog=>dialog.open&&!dialog.hidden).at(-1)||doc.body;
}

export function guideRectInDocument(target, destination) {
  let doc=target.ownerDocument,rect=target.getBoundingClientRect();
  let box={left:rect.left,top:rect.top,right:rect.right,bottom:rect.bottom,width:rect.width,height:rect.height};
  while(doc&&doc!==destination){
    const frame=doc.defaultView?.frameElement;if(!frame)break;
    const outer=frame.getBoundingClientRect(),sx=outer.width/frame.clientWidth,sy=outer.height/frame.clientHeight;
    box={left:outer.left+box.left*sx,top:outer.top+box.top*sy,right:outer.left+box.right*sx,bottom:outer.top+box.bottom*sy,width:box.width*sx,height:box.height*sy};
    doc=frame.ownerDocument;
  }
  return box;
}

const openSelectors = {
  reader:'[data-material-action="read"],[data-material-read]',
  conditions:'[data-reader="conditions"]', keywords:'[data-material-action="keywords"],[data-reader="keywords"]',
  'material-add':'[data-material-action="add"]', 'category-form':'dialog[open] [data-choice="category"]', 'fragment-form':'dialog[open] [data-choice="fragment"]', 'region-form':'dialog[open] [data-choice="region"]',
  'bindings-add':'[data-pm-action="add"]', 'binding-preview':'[data-pm-action="preview"]',
  pick:'[data-place-edit="pick"]', quotas:'[data-place-category-mode="introductions"]',
  expansion:'[data-settings-card="expansion"] > summary',
  'story-peek':'[data-story-peek-toggle]', 'reader-info':'[data-reader-info] > summary',
  'rail-editor':'[data-lj-map="edit-rail-lines"]',
};

export async function openGuideStep(ui, entry, {document:doc=globalThis.document,find=selector=>doc?.querySelector(selector)}={}) {
  const action=entry.open;
  const note=message=>{ui.notify?.(message);return false;};
  if(entry.authorOnly&&interfaceMode(ui)==='simple')return note(modeHint);
  if(ui.state.placeEditor?.picker)return note('请先确认位置或取消选点，地点草稿仍保留。');
  const target=openSelectors[action]&&find(openSelectors[action]);
  const modal=[ui.bridge?.guideHost?.document,doc].filter(Boolean).map(owner=>owner.querySelectorAll?[...owner.querySelectorAll('dialog[open]')].filter(dialog=>!dialog.hidden).at(-1):owner.querySelector('dialog[open]')).find(dialog=>dialog&&!dialog.hidden);
  if(modal){
    if(action==='packs'&&modal.matches?.('#living-japan-region-pack-panel'))return true;
    if(!target||!modal.contains(target))return note('先用当前表单自己的取消或关闭处理，导览不会代替你放弃内容。');
  }
  if(action==='quick-menu'){ui.bridge.guideHost?.openQuickMenu?.();return Boolean(ui.bridge.guideHost?.openQuickMenu);}
  if(action==='packs'){await ui.bridge.openPackages?.();return true;}
  if(action?.startsWith('place:')){
    const tab=action.slice(6),draft=ui.state.placeEditor;
    if(draft){
      if(tab==='new')return note('已有地点草稿，请先完成或按原取消流程处理；导览不会替换它。');
      if((await ui.showPage('region'))===false)return false;
      draft.tab=tab;ui.placeEditor.render();return true;
    }
    if(tab==='new'){await ui.placeEditor.open(null,{isNew:true});return Boolean(ui.state.placeEditor);}
    const entity=ui.state.selected;
    if(!entity)return note('先在地点清单选中一个对象，或点“＋新增”查看空白表单。');
    await ui.placeEditor.open(entity,{tab});return Boolean(ui.state.placeEditor);
  }
  if(action==='reader-info'){
    const info=target?.closest('details');if(!info)return note('先打开一个词条正文。');info.open=true;return true;
  }
  if(!target||target.disabled||target.getAttribute?.('aria-disabled')==='true')return note(entry.missingHint||'请先打开讲解中所说的入口。');
  const info=target.closest('details');if(info)info.open=true;
  if(action==='expansion')return true;
  target.click();return true;
}
function disabledGuideHint(target) {
  const attribute = name => target.getAttribute?.(name);
  if (!target.disabled && attribute('aria-disabled') !== 'true') return '';
  const clean = value => (value || '').trim().replace(/\s+/g, ' ');
  const comparable = value => clean(value).replace(/[。.!！?？]+$/u, '');
  const visibleLabel = comparable(target.textContent);
  // A textual button can reuse the full help text as its accessible name.
  const label = /[\p{L}\p{N}]/u.test(visibleLabel) ? visibleLabel : comparable(attribute('aria-label'));
  const description = clean(attribute('aria-describedby')).split(' ')
    .map(id => target.ownerDocument?.getElementById(id)?.textContent).join(' ');
  return [attribute('aria-description'), description, attribute('title')]
    .map(clean).find(value => value && comparable(value) !== label) ||
    '该按钮在当前状态暂不可用。';
}

export function guideStepTarget(entry, find, mode=entry.currentMode) {
  if(entry.authorOnly&&mode==='simple'){
    for(const selector of modeEntry){
      const target=find(selector);
      if(target)return {target,missing:true,hint:modeHint};
    }
    return {target:null,missing:true,hint:modeHint};
  }
  for(const selector of Array.isArray(entry.target)?entry.target:[entry.target]) {
    const target=find(selector);
    if(target)return {target,missing:false,hint:disabledGuideHint(target)};
  }
  // LJ-GUIDE-READER-ENTRY-20261102: ordered fallback entries keep a search result's read button clear before using the earlier search field.
  let fallback=null;
  for(const selector of Array.isArray(entry.fallbackTarget)?entry.fallbackTarget:[entry.fallbackTarget]) {
    if(selector&&(fallback=find(selector)))break;
  }
  return {target:fallback,missing:true,hint:entry.missingHint||'当前入口尚未显示，请先打开本篇对应页面或选中一个地点；也可略过本项。'};
}
export function guideCoveringEditor(target,layers) {
  const rect=target.getBoundingClientRect(),x=(rect.left+rect.right)/2,y=(rect.top+rect.bottom)/2;
  return layers.find(layer=>{if(layer===target||layer.contains(target))return false;const box=layer.getBoundingClientRect();return x>=box.left&&x<=box.right&&y>=box.top&&y<=box.bottom;})||null;
}

// LJ-LIVE-GUIDE-01: live controls only; navigation uses the existing unsaved-change gates.
export function createGuideSession(ui, { settings, currentSettingsTab, canNavigate = () => true, onStep = () => {}, onClose = () => {} } = {}) {
  let steps = [], index = -1, scope = 'all', busy = false, epoch = 0, shownTab = '';
  async function move(nextIndex, nextSteps = steps, nextScope = scope) {
    if (busy || nextIndex < 0 || nextIndex >= nextSteps.length) return false;
    busy = true; const ticket = epoch;
    try {
      const next = nextSteps[nextIndex];
      const picker=Boolean(ui.state.placeEditor?.picker),samePage=(next.retainPages||[next.page]).includes(ui.state.page),changeTab=next.tab&&next.tab!==(currentSettingsTab?.()||shownTab);
      if(!canNavigate(next,{samePage,changeTab}))return false;
      if (!picker && next.page === 'settings' && ui.state.page === 'settings' && changeTab && settings?.requestLeave && !(await settings.requestLeave())) return false;
      if (!picker && !samePage && ((await ui.showPage(next.page)) === false || ui.state.page !== next.page)) return false;
      if (ticket !== epoch) return false;
      if (!picker && changeTab && ui.state.page==='settings') {await settings?.openTab?.(next.tab);shownTab=next.tab;}
      if (ticket !== epoch) return false;
      steps = nextSteps; index = nextIndex; scope = nextScope;
      await onStep(next, index, steps.length, steps); return true;
    } finally { busy = false; }
  }
  function close() { epoch++; steps = []; index = -1; shownTab=''; onClose(); }
  async function start(value = 'all') {
    const nextSteps = guideStepsFor(ui,value);
    if (!nextSteps.length) return false;
    ui.state.guideOffered = true;
    return move(0, nextSteps, value);
  }
  async function next() {
    if (busy || index < 0) return false;
    if (index < steps.length - 1) return move(index + 1);
    if (scope === 'all') await ui.bridge.store.update(data => { data.extensionUi ||= {}; data.extensionUi.guide = { ...data.extensionUi.guide, completed: true }; });
    const download=scope === 'all' && ui.bridge.packages?.required;
    close(); if(download) await ui.bridge.openPackages({focusId:'metro',required:true}); return true;
  }
  async function offer() {
    const prefs = ui.bridge.store.read().extensionUi?.guide || {};
    if(ui.bridge.packages?.required && !ui.state.guideOffered) { ui.state.guideOffered=true; return prefs.completed ? ui.bridge.openPackages({focusId:'metro',required:true}) : start('all'); }
    if (prefs.autoPrompt === false || prefs.completed || ui.state.guideOffered) return false;
    ui.state.guideOffered = true;
    const choice = await ui.ask({ title: '页面讲解 · 查按钮用途', message: '可沿着各页顺读，也可在讲解卡中用「查找按钮」直接跳到要看的项目。之后可从「设置 → 备份与说明」再打开。', choices: [{ id: 'start', label: '查看页面讲解', primary: true }, { id: 'later', label: '稍后再看' }, { id: 'never', label: '不再自动提示' }] });
    if (choice === 'never') await ui.bridge.store.update(data => { data.extensionUi ||= {}; data.extensionUi.guide = { ...data.extensionUi.guide, autoPrompt: false }; });
    return choice === 'start' ? start('all') : false;
  }
  return { start, next, previous: () => move(index - 1), jump:id=>move(steps.findIndex(step=>step.id===id)), close, offer };
}

export function placeGuideCard(target, card, viewport) {
  const clamp = (value, max) => Math.max(8, Math.min(value, Math.max(8, max)));
  const left = clamp(target.left, viewport.width - card.width - 8), top = clamp(target.top, viewport.height - card.height - 8);
  const choices = [{ left, top: target.bottom + 10 }, { left, top: target.top - card.height - 10 }, { left: target.right + 10, top }, { left: target.left - card.width - 10, top }];
  const fits = box => box.left >= 8 && box.top >= 8 && box.left + card.width <= viewport.width - 8 && box.top + card.height <= viewport.height - 8;
  const fit = choices.find(fits); if (fit) return fit;
  const overlap = box => Math.max(0, Math.min(box.left + card.width, target.right) - Math.max(box.left, target.left)) * Math.max(0, Math.min(box.top + card.height, target.bottom) - Math.max(box.top, target.top));
  return choices.map(box => ({ left: clamp(box.left, viewport.width - card.width - 8), top: clamp(box.top, viewport.height - card.height - 8) })).sort((a, b) => overlap(a) - overlap(b))[0];
}

export function revealGuideMechanism(mechanism) {
  const copy = mechanism.parentElement;
  const area = copy.getBoundingClientRect();
  const heading = mechanism.querySelector('summary').getBoundingClientRect();
  const explanation = mechanism.querySelector('p').getBoundingClientRect();
  if (heading.top < area.top || Math.min(explanation.bottom, explanation.top + 36) > area.bottom) {
    copy.scrollTop += Math.round(heading.top - area.top - 4);
  }
}

export function mountGuide(ui, options = {}) {
  const doc=document,hostDoc=ui.bridge.guideHost?.document||doc,view=hostDoc.defaultView;
  const documents=[...new Set([doc,hostDoc])];
  for(const owner of documents)if(!owner.getElementById('ljGuideStyle')){
    const link=owner.createElement('link');link.id='ljGuideStyle';link.rel='stylesheet';link.href=new URL('./guide.css',import.meta.url).href;owner.head.append(link);
  }
  let layer,card,ring,activeStep,priorFocus,frame,lastTarget,blockedBy,mechanismToReveal,actionBusy=false,navigationHint='';
  const visible=node=>{
    if(!node||node.closest('[hidden],[inert]'))return false;
    const visibility=node.ownerDocument.defaultView.getComputedStyle(node).visibility;
    if(visibility==='hidden'||visibility==='collapse')return false;
    for(let details=node.parentElement?.closest('details:not([open])');details;details=details.parentElement?.closest('details:not([open])'))if(!details.querySelector(':scope > summary')?.contains(node))return false;
    const rect=node.getBoundingClientRect();return Boolean(node.getClientRects().length&&rect.width&&rect.height);
  };
  const modalIn=owner=>[...owner.querySelectorAll('dialog[open]')].filter(visible).at(-1);
  function findVisible(selector){
    if(!selector)return null;
    const owner=activeStep?.surface==='host'?hostDoc:doc,modal=modalIn(owner);
    const hostModal=owner!==hostDoc&&modalIn(hostDoc);
    if(hostModal){blockedBy=hostModal;return null;}
    const editors=[...owner.querySelectorAll('.lj-reader-overlay,.lj-place-editor')].filter(visible);
    return [...owner.querySelectorAll(selector)].find(node=>{
      if(!visible(node))return false;
      if(modal){if(modal.contains(node))return true;blockedBy=modal;return false;}
      const cover=guideCoveringEditor(node,editors);if(cover){blockedBy ||= cover;return false;}return true;
    })||null;
  }
  function targetFor(entry){
    blockedBy=null;
    const resolved=guideStepTarget(entry,findVisible,interfaceMode(ui));
    const cover=blockedBy||(!resolved.target&&modalIn(entry.surface==='host'?hostDoc:doc));
    if(resolved.missing&&cover){
      if(cover.matches('dialog')){
        resolved.target=cover.querySelector('[data-dialog-title],h3,h2')||cover;
        resolved.hint='当前表单仍打开。可以继续阅读本表单的步骤；要看其他界面，请先用表单自己的取消或关闭处理。导览不会替你保存或放弃。';
      }else{
        const reader=cover.classList.contains('lj-reader-overlay');
        resolved.target=cover.querySelector(reader?'[data-reader="close"]':'[data-place-edit="cancel"]')||cover;
        resolved.hint=reader?'阅读器覆盖了这个入口。请用返回回清单；未保存内容按原提示处理，也可略过。':'地点编辑页覆盖了入口。原草稿保持不动；可继续编辑，或用取消按提示处理后再看本项。';
      }
    }
    if(resolved.missing&&ui.state.placeEditor?.picker&&!cover){resolved.target=findVisible('[data-lj-map="pick-confirm"],[data-lj-map="pick-cancel"]')||resolved.target;resolved.hint='地图仍在选点。先确认位置或取消选点，再继续。';}
    return resolved;
  }
  function theme(){
    const source=doc.defaultView.getComputedStyle(doc.body);
    layer.dataset.theme=doc.body.dataset.theme||'day';
    for(const name of ['--accent','--on-accent','--panel','--ink','--muted','--soft','--line','--control-line']){const value=source.getPropertyValue(name).trim();if(value)layer.style.setProperty(name,value);}
  }
  function position(){
    frame=null;if(!layer||!activeStep)return;
    const parent=guideLayerHost(hostDoc);if(layer.parentNode!==parent)parent.append(layer);
    theme();
    const {target,missing,hint}=targetFor(activeStep),viewport={width:view.innerWidth,height:view.innerHeight};
    const note=card.querySelector('[data-guide-hint]');
    const status=navigationHint||hint;
    note.hidden=!status;
    if(note.textContent!==status)note.textContent=status;
    const open=card.querySelector('[data-guide="open"]');
    if(open){
      const action=activeStep.open,selector=openSelectors[action];
      const authorLocked=activeStep.authorOnly&&interfaceMode(ui)==='simple';
      open.hidden=!missing||authorLocked||Boolean(ui.state.placeEditor?.picker)||Boolean(selector&&!findVisible(selector));
      if(!selector&&documents.some(modalIn))open.hidden=true;
    }
    const next=card.querySelector('[data-guide="next"]');next.textContent=next.dataset.last==='true'?'完成讲解':'下一项';
    const maxHeight=Math.min(440,viewport.height-16,Math.max(190,viewport.height*.64));
    ring.hidden=!target;
    if(!target){
      card.style.maxHeight=`${maxHeight}px`;
      card.style.left=`${Math.max(8,(viewport.width-card.getBoundingClientRect().width)/2)}px`;
      card.style.top='12px';lastTarget=null;return;
    }
    if(lastTarget!==target){
      lastTarget=target;
      if(!mechanismToReveal)target.scrollIntoView({block:'nearest',inline:'nearest'});
    }
    const rect=guideRectInDocument(target,hostDoc);
    Object.assign(ring.style,{left:`${Math.max(0,rect.left-3)}px`,top:`${Math.max(0,rect.top-3)}px`,width:`${Math.min(viewport.width,rect.width+6)}px`,height:`${Math.min(viewport.height,rect.height+6)}px`});
    const width=card.getBoundingClientRect().width;
    const sideSpace=Math.max(rect.left,viewport.width-rect.right)-18;
    const verticalSpace=Math.floor(Math.max(rect.top,viewport.height-rect.bottom)-18);
    const mechanism=card.querySelector('[data-guide-mechanism]');
    const readableHeight=mechanism?.open?320:0;
    const height=width>sideSpace&&verticalSpace>0?Math.min(maxHeight,Math.max(readableHeight,verticalSpace)):maxHeight;
    card.style.maxHeight=`${height}px`;
    const avoidance=target.closest('dialog[open]')||target;
    const size=card.getBoundingClientRect();
    let box=placeGuideCard(guideRectInDocument(avoidance,hostDoc),size,viewport);
    const x=(rect.left+rect.right)/2,y=(rect.top+rect.bottom)/2;
    if(avoidance!==target&&x>=box.left&&x<=box.left+size.width&&y>=box.top&&y<=box.top+size.height){
      box=placeGuideCard(rect,size,viewport);
    }
    Object.assign(card.style,{left:`${box.left}px`,top:`${box.top}px`});
  }
  const schedule=()=>{
    if(layer&&frame==null)frame=view.requestAnimationFrame(()=>{
      position();
      if(mechanismToReveal?.open)revealGuideMechanism(mechanismToReveal);
      mechanismToReveal=null;
    });
  };
  function hide(){
    if(frame!=null)view.cancelAnimationFrame(frame);frame=null;layer?.remove();layer=card=ring=activeStep=lastTarget=mechanismToReveal=null;
    if(priorFocus?.isConnected)priorFocus.focus({preventScroll:true});priorFocus=null;
  }
  const run=operation=>Promise.resolve().then(operation).catch(error=>ui.notify(error.message||String(error),'error'));
  const session=createGuideSession(ui,{...options,
    currentSettingsTab:()=>doc.querySelector('[data-lj-settings-tab][aria-pressed="true"]')?.dataset.ljSettingsTab,
    canNavigate(next,{samePage,changeTab}){
      if((!samePage||changeTab)&&documents.some(modalIn)){navigationHint='当前表单尚未关闭。请先按它自己的取消或关闭流程处理，再继续下一篇；导览不会放弃内容。';schedule();return false;}
      return true;
    },onClose:hide,onStep(step,index,count,steps){
      const fromDirectory=hostDoc.activeElement?.getAttribute('data-guide-directory')!=null;
      activeStep=step;navigationHint='';
      if(!layer){
        priorFocus=doc.activeElement;layer=hostDoc.createElement('div');layer.className='lj-guide-layer';layer.dataset.ljGuide='true';
        ring=hostDoc.createElement('div');ring.className='lj-guide-ring';ring.setAttribute('aria-hidden','true');
        card=hostDoc.createElement('aside');card.className='lj-guide-card';card.setAttribute('role','dialog');card.setAttribute('aria-modal','false');card.setAttribute('aria-label','页面讲解');
        layer.append(ring,card);guideLayerHost(hostDoc).append(layer);
        card.addEventListener('toggle',event=>{
          if(event.target.getAttribute('data-guide-mechanism')==null)return;
          mechanismToReveal=event.target.open?event.target:null;
          schedule();
        },true);
        card.addEventListener('change',event=>{
          const directory=event.target.closest('[data-guide-directory]');if(!directory)return;
          const id=directory.value;
          directory.value=activeStep.id;
          run(()=>session.jump(id));
        });
        card.addEventListener('click',event=>{
          const button=event.target.closest('[data-guide]');if(!button)return;event.stopPropagation();
          const action=button.dataset.guide;
          if(action==='close'){session.close();return;}
          if(action==='open'){
            if(actionBusy)return;actionBusy=true;button.disabled=true;
            run(async()=>{try{await openGuideStep(ui,activeStep,{document:doc,find:findVisible});}finally{actionBusy=false;if(button.isConnected)button.disabled=false;schedule();}});return;
          }
          run(()=>action==='previous'?session.previous():session.next());
        });
      }
      const directory=GUIDE_CHAPTERS.map(chapter=>{
        const topics=steps.filter(topic=>topic.chapterId===chapter.id);
        if(!topics.length)return '';
        const options=topics.map(topic=>`<option value="${ui.esc(topic.id)}" ${topic.id===step.id?'selected':''}>${ui.esc(topic.title)}</option>`).join('');
        return `<optgroup label="${ui.esc(chapter.label)}">${options}</optgroup>`;
      }).join('');
      card.innerHTML=`<header><div><span class="lj-guide-chapter">${ui.esc(step.chapterLabel)}</span><strong>${ui.esc(step.title)}</strong></div><span>${index+1}/${count}</span></header><label class="lj-guide-directory"><span>查找按钮</span><select data-guide-directory>${directory}</select></label><div class="lj-guide-copy"><p>${ui.esc(step.summary)}</p><p class="lj-guide-hint" data-guide-hint role="status" hidden></p>${step.open?'<button type="button" class="lj-button lj-guide-open" data-guide="open" hidden>打开所在界面</button>':''}<details class="lj-guide-mechanism" data-guide-mechanism><summary>它是怎么起作用的</summary><p>${ui.esc(step.text)}</p></details></div><footer><button type="button" class="lj-button" data-guide="close">结束讲解</button><button type="button" class="lj-button" data-guide="previous" ${index?'':'disabled'}>上一项</button><button type="button" class="lj-button primary" data-guide="next" data-last="${index===count-1}">下一项</button></footer>`;
      lastTarget=mechanismToReveal=null;position();card.querySelector(fromDirectory?'[data-guide-directory]':'[data-guide="next"]').focus({preventScroll:true});
    }});
  const escape=event=>{if(documents.some(modalIn))return;if(layer&&event.key==='Escape'){event.preventDefault();event.stopPropagation();session.close();}};
  const observers=[];
  for(const owner of documents){
    owner.addEventListener('keydown',escape);owner.addEventListener('scroll',schedule,true);owner.defaultView?.addEventListener('resize',schedule);
    // LJ-R1-GUIDE-OBSERVE: the iframe may temporarily have no body during a layout change.
    const observeRoot = owner.body || owner.documentElement;
    if (observeRoot && owner.defaultView?.MutationObserver) {
      const observer=new owner.defaultView.MutationObserver(records=>{if(layer&&records.some(record=>!layer.contains(record.target)))schedule();});
      observer.observe(observeRoot,{childList:true,subtree:true,attributes:true,attributeFilter:['hidden','open','class','aria-pressed','style','disabled','title','aria-disabled','aria-label','aria-description','aria-describedby']});observers.push(observer);
    }
  }
  return {...session,destroy(){session.close();observers.forEach(observer=>observer.disconnect());for(const owner of documents){owner.removeEventListener('keydown',escape);owner.removeEventListener('scroll',schedule,true);owner.defaultView?.removeEventListener('resize',schedule);}}};
}
