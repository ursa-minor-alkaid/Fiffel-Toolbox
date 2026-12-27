# Changelog

## [Unreleased]

### Added

- 建立 `docs/` 文档体系：根目录 `README.md`（英文）、`docs/README.zh-CN.md`（简体中文）与 `docs/README.fr.md`（法文）三份说明及配图 `docs/assets/fiffel-overview*.svg`；新增 `docs/CHANGELOG.md`、`docs/ROADMAP.md`、`docs/项目思想.md`、`docs/开发指南.md`、`docs/接口配置.md`、`docs/决策记录.md`；历史设计文档归档到 `docs/设计/`。
- 扩展根目录 `AGENTS.md`，加入 Git 提交与推送约束、改动后的同步清单、禁止事项与写作约束。

## [0.1.0] - 2026-12-27

### Added

- Electron 外壳：无边框窗口与自绘标题栏、单实例锁、托盘菜单（显示、重启、退出）、开机自启、关闭行为设置，以及从旧 `toolbox` 用户数据目录的一次性迁移。
- 插件宿主与安全边界：按目录自动发现插件，`PluginContext` 提供命名空间 JSON 存储、`safeStorage` 密钥加密、外部命令、文件对话框与打开路径；渲染层 ErrorBoundary 隔离插件异常；IPC 来源校验、参数白名单与受限外链。
- 七套皮肤：素白（`plain`，默认）、终端绿（`terminal`）、深空（`cosmos`）、冰霜（`frost`）、纸本（`paper`）、旋白（`whirl`）、牧场（`pasture`），并提供减少动效与侧栏启动状态偏好。
- 页面式设置：外观、常规、工具管理、数据与关于四类；侧边栏通顶、上边栏只覆盖主区的外壳改版。
- 记账插件（`ledger`）：CNY / EUR / USD / GBP 四币种单式记账；现金、银行卡、电子钱包、信用四类账户与多币种余额；收入、支出、转账与双币种转账；两级分类、独立标签集合、搜索筛选与批量删除；按月 / ISO 周 / 自定义区间汇总；ECB 汇率拉取与手填、交易汇率快照；大额支出独立账本；整库备份、导入前完整性检查与覆盖导入；CSV（防公式注入）、Markdown、XLSX 及账户余额导出；写入前备份、每日快照与损坏恢复。
- 提示词插件（`prompt-vault`）：标题、Emoji、标签、更新日期、版本与正文；搜索、拖拽排序、一键复制、Markdown / JSON 导出；内置 Cherry Studio 种子提示词并兼容旧 `vault` 数据迁移。
- API 配置插件（`api-vault`）：服务商、Base URL、模型列表与备注；API Key 经系统 `safeStorage` 加密，支持显示 / 隐藏 / 复制 / 掩码与 Markdown / JSON 导出；兼容旧 `vault` 数据迁移。
- Inbox 管理插件（`inbox-manager`）：优先调用 Everything 的 `es.exe`（精确与模糊匹配），缺失或失败时降级为目录扫描；路径过滤、文件数与占用统计、内容预览、打开、复制路径、置顶、备注与右键菜单。
- HTML Hub 插件（`webapp`）：登记本地 HTML 文件或目录并通过 `tbx://` 协议运行；注入 `localStorage` 持久化 shim 与控制台探针；分组、折叠、拖拽排序与跨组归类、右键菜单、沉浸预览、源文件变动自动刷新、缺失文件标记与存储管理导出。

### Changed

- 纸本皮肤改为暖墨细线的全平纸面质感，去除黑色描边、阴影与圆角，层次仅依靠纸色深浅、线条、留白与排版。
- 旋白皮肤保持刻意的无边框设计（`--bd: 0px`），并加入字符苹果动效。
- 外壳改为侧边栏通顶、上边栏只在主区上方，侧栏条目改为紧凑单行，底部皮肤入口缩为色块快捷按钮。
- 设置页替换主区并保留侧栏；全部偏好默认值保持既有行为。

### Fixed

- 修复金额校验、账户持久化与记账提示溢出问题。
- 修复各皮肤悬停态错乱、对比度不足与浮层透底，清理 `styles.css` 文件头多余 BOM，避免开发态与打包态表现不一致。
- 加固 IPC 与导航：校验 `senderFrame` URL、拒绝 UNC 形式文件 URL；存储文件损坏时先备份并停止写入；密钥加密不可用拒绝保存、解密失败保留密文；记账导入增加完整性检查。
- 修复侧栏与提示词列表拖拽时的文字选中、重影与周边按钮误触问题。

## 许可证

本仓库自 2026-12-21 起采用 [MIT + NO CLAUDE License (MITNC-1.0)](https://github.com/the-shop/mitnc/blob/main/LICENSE)，完整文本见 [LICENSE](../LICENSE)。
