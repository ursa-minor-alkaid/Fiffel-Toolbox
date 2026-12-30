# 设计文档存档

本目录保存功能开发早期的需求、调研与设计原文，供追溯口径与历史取舍使用。文件内容按原样归档，其中部分细节已被后续实现扩展或替代，当前行为以代码、三份 README、[接口配置.md](../接口配置.md) 与 [CHANGELOG.md](../CHANGELOG.md) 为准。

| 文件 | 原位置 | 说明 |
|---|---|---|
| [记账插件设计.md](记账插件设计.md) | `local/记账插件/DESIGN.md` | 记账插件初版需求与设计基线；后续新增的大额账本、本位币切换、整库备份导入、账户余额导出等以代码与 CHANGELOG 为准 |
| [记账插件调研.md](记账插件调研.md) | `local/记账插件/PLAN.md` | 记账插件早期调研稿：开源工具横向对比、降低录入负担的手法与反模式；部分方案（模板、规则、自然语言）未实现或已推迟 |
| [Inbox管理方案.md](Inbox管理方案.md) | `local/Inbox_management/PLAN.md` | Inbox 管理的早期 Python GUI 方案；现行实现为 Electron 插件 `plugins/tools/inbox-manager`，功能与配置以 [接口配置.md](../接口配置.md) 为准 |

`local/` 下的同名原文保留为本地草稿，不随仓库分发；演示页与运行资料（如 `demo.html`、`未来.html`、`es.exe`）继续留在 `local/`。
