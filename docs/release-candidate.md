# 生产候选与客户端更新目录

本仓只生成静态候选站点。`main` 推送只运行质量检查，不触发部署。真实域名、输入包地址、Android 指纹和 Apple Team ID 均通过运行参数、环境或 Actions 变量提供，不写入公开仓库。

## Native 审核输入

每个 Native 制品目录包含原有 `manifest.json`、安装包和 `SHA256SUMS`，另由审核流程提供 `release.review.json`。审核文件必须包含：

| 字段 | 用途 |
| --- | --- |
| `manifestSha256` / `run` | 绑定当前 manifest 与对应 CI 运行，二者必须完全一致 |
| `approved: true` / `deviceVerified: true` | 明确人工发布批准与设备验收；Native manifest 也须为 `device_verified: true` |
| `releasedAt` | 不晚于更新目录 `generatedAt` 的 ISO UTC 时间 |
| `requirements` / `notes` / `notesUrl` | 下载页系统要求、说明与主站更新说明地址 |
| `install` / `upgrade` | 安装与同渠道升级说明 |
| `signing` / `signature` | 前者与 manifest 一致，后者是面向读者的签名验收说明 |
| `packageUrl` | 独立静态域名下、路径包含完整版本的 HTTPS 安装包地址 |
| `source` | `file`、版本化公开 `url` 和 `sha256`，文件相对审核文件所在目录解析 |
| `supportsDealLinks` | 该版本是否支持福利深链 |

审核文件不包含在公开更新端点中。调试、未签名、ad-hoc、`not-requested` 或未完成设备验收的制品会被拒绝；同一批次必须绑定同一提交和版本。生成器不会覆盖已有版本或已有输出文件。

```sh
npm run import:native -- \
  --base /path/to/publication.json \
  --review /path/to/windows/release.review.json \
  --review /path/to/android/release.review.json \
  --output /path/to/generated/publication.json \
  --revision 2 \
  --generated-at 2027-01-02T00:00:00Z
```

`--base` 是符合当前发布 Schema 的完整 JSON，包含内容摘要、主站、允许商店域名、历史版本、撤回状态及 `updates.revision/generatedAt`。输出保留这些字段，并把安装包和源码改写为相对输出文件的路径。之后仍以输出文件为 `TIDETRACE_PUBLICATION` 运行生产构建，不能用生成成功替代构建校验。

生成器按原清单目录核验历史制品，按各审核目录核验新增包和源码。公开版本所需文件复制到输出目录的 `artifacts/<sha256>`，复用已有文件前核对摘要和大小。制作输入 ZIP 时将此目录与 `publication.json`、`edition.json` 一起置于根目录。生产读取仅接受根目录内的相对路径和常规文件，拒绝绝对路径、父目录跳转、符号链接及目录联接。

## 更新端点

`/v1/releases.json` 顶层只有 `schemaVersion=1`、正整数 `revision`、ISO UTC `generatedAt` 和 `releases`。每项只有：

`platform / arch / version / channel / releasedAt / commit / url / sha256 / size / notesUrl / supportsDealLinks`

仅投影内部 `state=public` 的记录，公开项本身不重复输出 `state`。直装记录的 `url` 必须为版本化 HTTPS 地址，并提供 64 位小写 SHA-256 与正整数 `size`；商店记录必须省略这两个字段，不能使用 `null`。`url` 与 `notesUrl` 均禁止 query 和 fragment。不输出审核说明、CI 运行地址、本地文件、对应源码位置或私有地址。Schema 与合成样例位于 `contracts/v1/releases.schema.json`、`contracts/v1/fixtures/releases.json`。

演示构建返回合法空数组，revision 使用当前样刊序号。生产目录 revision 独立递增，不与内容批次混用。解析器拒绝修订或时间回退，以及同 revision 内容变化。客户端据此提示用户前往原渠道，不自动安装。

## 深链描述

生产构建必须设置：

- `TIDETRACE_ANDROID_PACKAGE` 与 `TIDETRACE_ANDROID_SHA256`：应用 ID 及一个或多个冒号分隔的 SHA-256 签名指纹，多个指纹可用逗号或空白分隔。
- `TIDETRACE_IOS_TEAM_ID` 与 `TIDETRACE_IOS_BUNDLE_ID`：10 位 Team ID 与 Bundle ID。

构建输出 `/.well-known/assetlinks.json` 和 `/apple-app-site-association`。演示构建固定使用 `com.example.tidetrace`、合成指纹和 `DEMOTEAM00`，不能误认为正式身份。生产缺失参数或残留演示身份会失败。Apple 文件名没有扩展名，静态托管必须返回 `application/json`，且不要把该路径重写为目录或 404 页面。

## 手动候选工作流

`Production release candidate` 只支持 `workflow_dispatch`，并要求输入 `build-release-candidate`。可为 `release-candidate` Environment 配置人工审批。输入是一个审核 ZIP 的 HTTPS 地址和 SHA-256；需要鉴权时可配置 `TIDETRACE_RELEASE_BUNDLE_TOKEN`，不要把凭据写进 URL。

配置 `TIDETRACE_RELEASE_BUNDLE_TOKEN` 时，需在 `release-candidate` 环境设置变量 `TIDETRACE_RELEASE_BUNDLE_ORIGIN`，值为可接收令牌的 HTTPS 源地址（协议与主机，可含端口）。输入地址必须与此来源相同并直接返回文件。匿名输入最多允许三次 HTTPS 重定向。

`npm run test:production` 用临时虚构材料独立演练生产构建、深链描述、站点审计，再恢复演示站点。常规 CI 在浏览器验收前运行此命令。工作流上传范围包含 `dist/.well-known/assetlinks.json`，正式候选还包含 `.release-checks/` 中的来源记录和文件摘要。

ZIP 根目录必须有 `edition.json` 与 `publication.json`，以及 publication 相对引用的包和源码。工作流核对摘要、拒绝路径穿越和符号链接，完成测试、生产构建、静态站点验收后上传 `dist`、全文件摘要与来源记录。输入 ZIP 和审核文件不作为公开制品上传。

工作流没有部署凭证、部署权限或部署步骤，末尾明确记录跳过真实部署。审核候选制品后，如需部署必须走单独批准的流程，并核验静态资源域名、两个深链文件、缓存策略和 `/v1/releases.json` 的实际响应。
