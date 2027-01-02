# ADR 0003 · 潮迹归属知享造物局

2027-01-02 已采纳

## 决策

[知享造物局](https://github.com/KnowAndShare-Dev) 统一维护潮迹，本仓的规范地址为 [TideTrace-Web](https://github.com/KnowAndShare-Dev/TideTrace-Web)。遵循主仓的[组织迁移决议](https://github.com/KnowAndShare-Dev/TideTrace/blob/main/docs/adr/0003-organization.md)。开发者页指向新的客户端、官网和功能插件仓库。发布校验使用新组织地址的合成证据，历史签名和已发布内容保持原样。

## 验证

迁移前后核对仓库 ID、默认分支提交和可见性。工作副本直接使用组织远端，文档与开发入口直接指向新地址。历史链接由 GitHub 重定向，不在原命名空间重复建仓。
