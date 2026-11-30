# Living Japan

Living Japan 为 SillyTavern 小说写作提供地点、天气、四季和节庆资料。它从剧情中挑选合适的背景，写作模型可以自行决定是否采用。

## 在酒馆里安装

① 打开酒馆的「扩展 → 安装扩展」，把下面的仓库地址填进去，分支留空。本版重新建立了发布历史。旧版若提示分支历史不同或更新失败，可先在 Living Japan 里导出个人备份，再用酒馆的扩展管理卸载旧扩展、用同一地址重新安装。安装后刷新网页。

```text
https://github.com/Girlsbandcry-lab/Living-Japan
```

② 打开 Living Japan，按页面提示下载首都圈的必装资料。看到「开始使用」后进入日本地图。其他地区按需下载。

③ 打开「词条 → 节庆与活动」可以阅读正式收稿。比如在江东区有明写「五月的一个周六」，打开「诊断 → 提示词全文」，可查看东京文学跳蚤书展的会期参考。要将选中的背景交给模型，把 `{{livingjapan}}` 放进所用提示词。

## 这一版有什么

- 扩展 v13.1 / v20261130.10。地图搜索清空后，切换横竖版也会收起编号。窄版顶栏的日历和提示注入各有独立按钮。诊断只列本轮相关内容，能看出哪些会带出、哪些被开关拦下，以及该去哪里调整；长篇原始记录可复制或按需展开。小日历的试算全文可在整张卡片内阅读、复制。首都圈资料版本为 SDQ20261130.1。
- 首都圈洁净底座 SDQ20261126.3，包含 536,034 个点位，并已修正 251 个行政区的目录。日本地区资料包共用 939 个下载块。
- 首都圈地点作品 v2 在对应地点装入 425 篇独立正文、617 条地点专属条件词条，并为这批地点标出收藏星。
- 日本板块收录首都圈天气与四季 102 篇、节庆与活动 1,005 篇及场馆与店铺 6 篇。节庆可按活动名取用，也可在相符地点提前提供写作资料。

## 下载与工程资料

常规安装使用上面的仓库地址。需要单独保存时，可以下载[扩展本体 ZIP](https://github.com/Girlsbandcry-lab/Living-Japan/archive/refs/heads/main.zip)、[日本地区资料 ZIP](https://github.com/Girlsbandcry-lab/Living-Japan/archive/refs/heads/region-data.zip)或[正式作品与导入工具 ZIP](https://github.com/Girlsbandcry-lab/Living-Japan/raw/refs/heads/source/downloads/Living-Japan-works-v13.1.zip)。ZIP 解压后再查看内容。作品已随正常安装提供，可选包供单独保存或导入。

工程源码、开发测试、路线图及施工验收表在 [source 分支](https://github.com/Girlsbandcry-lab/Living-Japan/tree/source)。[数据来源与许可](https://github.com/Girlsbandcry-lab/Living-Japan/tree/region-data/licenses)和[板块地图署名](data/boards/来源与读图.md)随对应资料保存。

## 工程文档

[当前功能与后续演进路线图](docs/拓展当前功能与后续演进总路线图.md) · [后续演进设计与施工验收表](<docs/Living Japan 后续演进实现设计总单与 Codex 施工验收填表_20261129.md>) · [开发与复核](docs/开发与复核.md)。路线图包含后续设计，验收表中的空项留待相应功能完成后填写。
