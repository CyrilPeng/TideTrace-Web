# 潮迹 · TideTrace Web

[潮迹主仓库](https://github.com/KnowAndShare-Dev/TideTrace)的官网与福利雷达。这里维护面向浏览器的公开站点，与 Flutter 客户端共享品牌设计语言，布局和交互针对浏览器独立设计。

当前已有可构建的 Astro + Vue 合成候选站点，包含官网、文章、事件、作者、下载指引和可独立使用的福利雷达。默认构建只使用离线样刊，不包含真实内容库，也尚未部署到正式域名。

[开发指南](docs/DEVELOPMENT.md) · [当前进度](docs/PROGRESS.md) · [ADR 0004](docs/adr/0004-optional-benefits.md)

## 本地原型

```sh
npm ci
npm run dev
```

静态候选验证使用 `npm test`、`npm run check`、`npm run build`、`npm run test:site` 和 `npm run test:browser`。`npm run preview` 可预览已构建站点。生产发布必须从审核通过的公开输入构建，不能将 `demo` 样刊当作真实权益或新闻。

## 生产候选与更新检查

- Native 审核制品通过 `npm run import:native` 生成完整 publication 输入；生成器复核 manifest、CI 运行、包与源码摘要、设备验收和签名状态，不把原型包自动转为公开版本。
- `/v1/releases.json` 是客户端只读更新目录，只公开 `public` 版本的必要字段。演示构建返回空列表，生产 revision 独立递增，客户端不得据此自动安装。
- 生产构建从环境读取 Android 签名指纹和 Apple Team ID，输出两个平台深链描述文件；缺失或演示身份残留会失败。
- `Production release candidate` 只能手动确认运行，构建并上传可审计候选，不响应 `main` 推送，也不执行真实部署。

操作与输入字段见[生产候选与客户端更新目录](docs/release-candidate.md)，长期边界见 [ADR 0002](docs/adr/0002-release-catalog.md)。

## 14.1 · 与 App 联合首发

首个公开版本为 v1.0 完整生态版。福利雷达 Web 可先在受控环境开发、联调和试用，等 App 和完整生态就绪后一起开放推广，不以单独上线 Web 提前获客。联合首发不改变 Web 的独立使用价值。

按主仓库[联合验收 L01](https://github.com/KnowAndShare-Dev/TideTrace/blob/main/docs/06-delivery.md)用同一项 AI 额度变化走查两条路径：

- 不装 App：通过分享页核实适用地区、限制、核实时间和历史变化，直接前往提供方。过期、暂停或撤回时旧链接不再引导领取。
- 需要提醒：通过官网安装后，从原链接回到同一资源，核对相同修订、关注并查看关联事件。识别平台或唤起失败时仍保留网页原任务。

页面先完成不代表可以先发布。正式安装不可用、两端权益不一致或关键路径未通过时，修复并复验后再参与联合推广。

## 14.2 · 分阶段并行

按主仓库的 [M0–M5 计划](https://github.com/KnowAndShare-Dev/TideTrace/blob/main/docs/06-delivery.md)独立验证公开读取契约，生产后台和正式域名不作为开工前提。

| 阶段 | 本仓任务与核验结果 |
| --- | --- |
| M0 技术验证 | 记录契约和样例版本，在离线环境核对正常、过期、损坏和撤回样例，与客户端对照资源 ID 和修订 |
| M1 基础架构 | 建立 Astro 工程、共享品牌组件、浏览器导航和可访问的静态样页 |
| M2 核心业务 | 打通官网、文章、作者归档、RSS 和福利雷达，验证不安装 App 也能完成核实与领取 |
| M3 完整阅读体验 | 联调事件时间线、历史更正、分享后返回及 App 关注与提醒入口 |
| M4 完整扩展生态 | 核对开发者文档、SDK 与市场入口，不在官网分发第三方源或绕过审核安装插件 |
| M5 联合验收 | 用候选制品复验 W01、W02、W04、F06、L01；核对各端状态、下载与失效路径，等候 v1.0 联合发布确认 |

## 设计范围

- 官网使用 Astro + TypeScript，提供品牌与下载入口、原创文章、事件时间线、作者归档、站点地图和 RSS。
- 福利雷达使用 Astro + Vue 3 + TypeScript。静态 HTML 提供可直接阅读的条件与出处，Vue 负责搜索、筛选和比较。访客无需注册或安装客户端。
- 保留浏览器的前进后退、复制链接、键盘操作与新标签浏览。网页与客户端使用同一公开内容标识和修订。管理界面、草稿和个人资料不进入公开产物。

## 官网主分发

第 13.6 项确认采用独立产品型。官网是面向读者的主要窗口，负责介绍、试读、下载和安装帮助。GitHub 侧重源码、协议、开发协作与第三方源编写。应用商店按平台逐步接入，不以商店同步上架作为官网开放条件。

- 首页和福利详情可进入同一下载区，推荐当前平台并支持手动切换。无法识别设备或禁用脚本时仍能选择。下载不阻断网页阅读和领取。
- 仅展示通过[分发核验](https://github.com/KnowAndShare-Dev/TideTrace/blob/main/docs/14-platforms.md)的正式入口。官网直装包与对应源码无需访问 GitHub 即可获得。提供版本、系统要求、校验值、安装说明、更新日志和历史版本。仅供测试或尚未开放时准确标注，不显示无效下载按钮。
- 开发者入口指向文档、[第三方源开发说明](https://github.com/KnowAndShare-Dev/TideTrace/blob/main/docs/07-plugin-ecosystem.md)和 GitHub 协作仓库。官方不提供第三方源目录或推荐仓库。

开放下载前按主仓库的[验收场景 F06、W04](https://github.com/KnowAndShare-Dev/TideTrace/blob/main/docs/06-delivery.md)走查平台选择、安装限制、制品与源码一致性，以及 GitHub 不可达时的下载路径。

## 公开地址

主域名将单独购买，`tidetrace.example` 仅为示例。官网与下载入口位于根路径，福利雷达、文章、事件与作者归档分别使用 `/deals/`、`/article/`、`/event/`、`/author/`，公开订阅使用 `/rss.xml`。分享链接和站点地图使用主域名，图片与静态文件使用 `static` 子域名。正式地址以主仓库的[公开地址表](https://github.com/KnowAndShare-Dev/TideTrace/blob/main/docs/15-distribution.md)为准。

## 协作入口

以主仓库的[网页交互](https://github.com/KnowAndShare-Dev/TideTrace/blob/main/docs/16-web.md)、[福利雷达](https://github.com/KnowAndShare-Dev/TideTrace/blob/main/docs/10-benefits.md)、[公开协议](https://github.com/KnowAndShare-Dev/TideTrace/blob/main/docs/04-protocol.md)和[验收场景](https://github.com/KnowAndShare-Dev/TideTrace/blob/main/docs/06-delivery.md)为准。讨论和测试只需合成样刊。

[开发进度](docs/PROGRESS.md) · [协作约定](AGENTS.md) · [架构决策](docs/adr/0001-baseline.md) · [变更记录](CHANGELOG.md)
