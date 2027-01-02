# TideTrace-Web 协作约定

## 开工与交接

- 先读 [README](README.md)、[开发指南](docs/DEVELOPMENT.md)、[阶段看板](docs/PROGRESS.md)、[决策记录](docs/adr/0001-baseline.md)和[验收计划](https://github.com/KnowAndShare-Dev/TideTrace/blob/main/docs/06-delivery.md)。规划、已实现、已验证、已发布分别标记，不根据文档推断功能已存在。
- 本仓负责Astro 官网、公开内容与 Vue 福利雷达。优先关联 W01、W02、W04、D03–D06、L01。先确认可观察行为与失败场景，再改契约、实现与验证。
- 多人或多 Agent 并行时，先约定互斥的文件范围、依赖版本和验收目标。执行者只改约定文件；由集成人统一处理共享入口、进度、变更记录、提交和推送。不要重置、暂存或覆盖别人的改动。
- 可逆的技术细节在任务内验证；涉及新增费用、正式身份、对外发布、数据授权或首发范围变化，先说明影响并获维护者确认。

## 边界与验证

- 公开页面只消费通过审核的公开资料或合成样刊。保持原生浏览器导航与无脚本可读性；分享与浏览不泄露个人配置。不可用渠道不展示虚假下载按钮。
- 不得向本公开仓库引入内部部署、私有运营资料、真实用户数据或凭据。公开安装包只由 GitHub Actions 根据提交生成，本机不打包。
- 跨仓接口按[协作协议](https://github.com/KnowAndShare-Dev/TideTrace/blob/main/docs/COLLABORATION.md)提交。不得通过私有仓库路径、全局环境变量或浮动依赖让正常测试失去独立性。
- 不批量删除文件或目录，不重写远端历史。图片检查交独立代理，只保留文字结论。依据实际需求评估 issue 和 PR。
- 根目录执行 `python tools/check_repo.py`。工程验证：前端类型检查、组件与产物验证、响应式及键盘走查。安装包仅由 GitHub Actions 提供。按实际进展在看板记录命令与结果，不能执行时说明缺口。

## 提交

- 每次提交前更新 [CHANGELOG](CHANGELOG.md)，阶段性变更同步看板。涉及跨仓契约、架构或权限的长期决策新增编号 ADR；禁止静默改写旧决策。
- 查看 `git diff --cached --stat` 和 `git diff --cached --check`，单次提交聚焦同一目标，格式为 `<type>(<scope>): 中文描述`。不在未授权时推送或操作生产。
