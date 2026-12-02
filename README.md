# Living Japan

Living Japan 为 SillyTavern 小说写作提供地点、天气、四季和节庆资料。它从剧情中挑选合适的背景，写作模型可以自行决定是否采用。

## 在酒馆里安装

① 打开酒馆的「扩展 → 安装扩展」，把下面的仓库地址填进去，分支留空。本版重新建立了发布历史。旧版若提示分支历史不同或更新失败，可先在 Living Japan 里导出个人备份，再用酒馆的扩展管理卸载旧扩展、用同一地址重新安装。安装后刷新网页。

```text
https://github.com/Girlsbandcry-lab/Living-Japan
```

② 打开 Living Japan，按页面提示下载首都圈的必装资料。看到「开始使用」后进入日本地图。其他地区按需下载。

③ 打开「词条 → 节庆与活动」可以阅读正式收稿。比如在江东区有明写「五月的周六去文学跳蚤书展」，打开「诊断 → 提示词全文」，可查看东京文学跳蚤书展的会期参考。要将选中的背景交给模型，把 `{{livingjapan}}` 放进所用提示词。

## 这一版有什么

- 扩展 v20261202.5 更新首都圈地图。先看动线，再切舞台、选材和排摸，主要车站、地标和特色店能随档保留。街区以用途分色，近看银座、浅草等地可沿真实街巷找店。滚轮缩放保持在有地图参照的范围内，已有首都圈资料可以继续使用。

- 扩展 v20261202.4 修正空词条误报和活动日期标题。首都圈地图现在可以缩到一都三县全境，放大到楼内可点店名；地点详情优先列出真实车站、场馆和商店。首都圈资料沿用 SDQ20261130.1。
- 扩展 v20261202.3 更新地点识别与四栏提示词、词条编辑与关闭项定位。首都圈地图提供四种创作视图、十二级缩放和楼内店铺点选，继续使用 SDQ20261130.1。
- 扩展 v20261202.2 调整了故事小日历、周边地点四层展开、默认类型词条和地图有稿筛选；首都圈继续使用 SDQ20261130.1。
- 扩展 v20261202.1 完成第一阶段（Phase 1）收尾注入与第二十轮小尾巴收口。补充地点与修整车站全数合流，场馆与店铺、街区与户外两套通用词条全量入库并接通五级分类自动兜底，车站星标清退与地图缩放权重分离同步落地。首都圈沿用 SDQ20261130.1。
- 首都圈洁净底座 SDQ20261126.3，包含 536,034 个点位，并已修正 251 个行政区的目录。日本地区资料包共用 939 个下载块。
- 首都圈地点作品 v4 在对应地点装入 605 篇独立正文、871 条地点专属条件词条，并为 580 处非车站地点标出默认收藏星（铁路车站保留有稿书本标、不设默认收藏星）。
- 日本板块收录首都圈天气与四季 102 篇、节庆与活动 1,005 篇、场馆与店铺 464 篇（764 段）及街区与户外 107 篇（234 段，含 15 篇跨场所街景拼图标签）。

## 下载与工程资料

常规安装使用上面的仓库地址。需要单独保存时，可以下载[扩展本体 ZIP](https://github.com/Girlsbandcry-lab/Living-Japan/archive/refs/heads/main.zip)、[日本地区资料 ZIP](https://github.com/Girlsbandcry-lab/Living-Japan/archive/refs/heads/region-data.zip)或[正式作品与导入工具 ZIP](https://github.com/Girlsbandcry-lab/Living-Japan/raw/refs/heads/source/downloads/Living-Japan-works-v13.1.zip)。ZIP 解压后再查看内容。作品已随正常安装提供，可选包供单独保存或导入。

工程源码、开发测试、路线图及施工验收表在 [source 分支](https://github.com/Girlsbandcry-lab/Living-Japan/tree/source)。[数据来源与许可](https://github.com/Girlsbandcry-lab/Living-Japan/tree/region-data/licenses)和[板块地图署名](data/boards/来源与读图.md)随对应资料保存。

首都圈近景支路使用 Overture Maps Foundation 2026-10-21.0 交通数据。© OpenStreetMap contributors、Overture Maps Foundation，含 TomTom 数据，按 ODbL 1.0 提供。[支路数据署名与许可](data/capital-local-streets/index.json)
