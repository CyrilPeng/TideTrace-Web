# 潮迹 · TideTrace Web

[潮迹主仓库](https://github.com/CyrilPeng/TideTrace)的官网与福利雷达。这里维护面向浏览器的公开站点，与 Flutter 客户端共享品牌设计语言，布局和交互针对浏览器独立设计。

当前处于规划阶段。本站尚未实现，不包含可部署程序或真实内容库。

## 设计范围

- 官网使用 Astro + TypeScript，提供品牌与下载入口、原创文章、事件时间线、作者归档、站点地图和 RSS。
- 福利雷达使用 Astro + Vue 3 + TypeScript。静态 HTML 提供可直接阅读的条件与出处，Vue 负责搜索、筛选和比较。访客无需注册或安装客户端。
- 保留浏览器的前进后退、复制链接、键盘操作与新标签浏览。网页与客户端使用同一公开内容标识和修订。管理界面、草稿和个人资料不进入公开产物。

## 官网主分发

第 13.6 项确认采用独立产品型。官网是面向读者的主要窗口，负责介绍、试读、下载和安装帮助。GitHub 侧重源码、协议、开发协作与第三方源编写。应用商店按平台逐步接入，不以商店同步上架作为官网开放条件。

- 首页和福利详情可进入同一下载区，推荐当前平台并支持手动切换。无法识别设备或禁用脚本时仍能选择。下载不阻断网页阅读和领取。
- 仅展示通过[分发核验](https://github.com/CyrilPeng/TideTrace/blob/main/docs/14-platforms.md)的正式入口。官网直装包与对应源码无需访问 GitHub 即可获得。提供版本、系统要求、校验值、安装说明、更新日志和历史版本。仅供测试或尚未开放时准确标注，不显示无效下载按钮。
- 开发者入口指向文档、[第三方源开发说明](https://github.com/CyrilPeng/TideTrace/blob/main/docs/07-plugin-ecosystem.md)和 GitHub 协作仓库。官方不提供第三方源目录或推荐仓库。

开放下载前按主仓库的[验收场景 F06、W04](https://github.com/CyrilPeng/TideTrace/blob/main/docs/06-delivery.md)走查平台选择、安装限制、制品与源码一致性，以及 GitHub 不可达时的下载路径。

## 公开地址

主域名将单独购买，`tidetrace.example` 仅为示例。官网与下载入口位于根路径，福利雷达、文章、事件与作者归档分别使用 `/deals/`、`/article/`、`/event/`、`/author/`，公开订阅使用 `/rss.xml`。分享链接和站点地图使用主域名，图片与静态文件使用 `static` 子域名。正式地址以主仓库的[公开地址表](https://github.com/CyrilPeng/TideTrace/blob/main/docs/15-distribution.md)为准。

## 协作入口

以主仓库的[网页交互](https://github.com/CyrilPeng/TideTrace/blob/main/docs/16-web.md)、[福利雷达](https://github.com/CyrilPeng/TideTrace/blob/main/docs/10-benefits.md)、[公开协议](https://github.com/CyrilPeng/TideTrace/blob/main/docs/04-protocol.md)和[验收场景](https://github.com/CyrilPeng/TideTrace/blob/main/docs/06-delivery.md)为准。讨论和测试只需合成样刊。

[变更记录](CHANGELOG.md)
