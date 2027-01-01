## 快照数据基线 1.0.0

[Schema](edition.schema.json) 描述离线交换总包，线上仍分文件读取，不出现第二个 API。总包由 manifest、home、withdrawals 和按稳定 ID 索引的 details 组成。[合成样刊](fixtures/edition.json) 只用于本地体验、开发与测试，不指向可领取的真实服务。所有时间以 ISO 8601 含时区给出。

1. 先检查清单版本、序号、同源及索引路径，再独立应用撤回。即使当批其他部分损坏，已知撤回不能复活。
2. 内容 ID、作者 ID 与修订在相应空间内有效，不同空间不合并。简讯提供引用；事件详情中的 timeline 按发生时间展示，revision 归属于当前事件修订。
3. 只有 status 为 verified、已到 verified_at、未到 valid_until 且活动尚未截止且有有效 HTTPS 入口的福利可以操作。两个截止取较早者。演示网址不可宣称实际可领。过期不影响查看历史。
4. 消息是首页的可选扩展；无论客户端是否允许横幅，静态内容都无权授予推送权限。
5. 样例时间固定，测试用 2027-01-01T12:00:00Z 作为观察时间。演示 UI 应明确标注合成内容；真实运行必须使用设备实际时钟。不得将测试时钟用于生产。

兼容：主版本 1 可新增可选字段，未知样式块不得变成可执行内容。字段语义改变需新主版本。SHA256SUMS 仅用于跨仓样例一致性，不是对网络来源的身份认证。

## 客户端更新目录 1

[更新目录 Schema](releases.schema.json) 与[合成样例](fixtures/releases.json)描述独立的 `/v1/releases.json`。该目录不复用内容快照字段，也不包含撤回详情、审核备注、本地文件或 CI 地址。客户端只检查和提示，不自动下载或安装。

顶层 revision 正整数单调递增，generatedAt 使用 ISO UTC。公开项不重复输出内部 state，字段固定；直装包必须有版本化 HTTPS 地址、SHA-256 和正整数字节数，商店项必须省略摘要和大小。url 与 notesUrl 均禁止 query 和 fragment。解析时同时拒绝私有地址、额外字段、重复记录、时间回退与同 revision 不同内容。

[失败场景](fixtures/cases.json) 每次从干净样刊开始，将 JSON Pointer 路径替换为给定值。reject 表示拒绝受损输入，suppress 表示撤回优先，skip 表示跳过未知类型，disable 表示保留说明并停用领取。包内引用、单调性、时效与权限仍需消费端独立验证，不能只依赖 Schema。
