<h1 align="center">Fiffel</h1>

<p align="center">
  <img alt="Electron 33" src="https://img.shields.io/badge/Electron-33-47848f">
  <img alt="version 0.2.0" src="https://img.shields.io/badge/version-0.2.0-3fb950">
  <img alt="5 plugins" src="https://img.shields.io/badge/plugins-5-8957e5">
  <img alt="7 skins" src="https://img.shields.io/badge/skins-7-f59e0b">
  <a href="../LICENSE"><img alt="License: MITNC-1.0" src="https://img.shields.io/badge/License-MITNC--1.0-red.svg"></a>
</p>

<p align="center"><a href="../README.md">English</a> | 简体中文 | <a href="README.fr.md">Français</a></p>

本地优先的个人桌面工具箱，基于 Electron、React 与 TypeScript 构建。应用外壳提供七套皮肤、页面式设置、托盘与开机自启等桌面能力，内置记账、提示词、API 配置、Inbox 管理与 HTML Hub 五个插件；全部数据保存在本机，不依赖云服务。

<p align="center"><img src="assets/fiffel-overview.svg" alt="Fiffel 总览：应用外壳、五个插件与七套皮肤" width="960"></p>

项目主旨与维护说明：[项目思想](项目思想.md) · [开发指南](开发指南.md) · [接口配置](接口配置.md) · [决策记录](决策记录.md) · [更新日志](CHANGELOG.md) · [路线图](ROADMAP.md)

## 组件

### 插件

| 插件 | 用途 | 入口 |
|---|---|---|
| 记账 (`ledger`) | 四币种（CNY / EUR / USD / GBP）单式记账：账户余额、两级分类、标签、按月 / ISO 周 / 自定义区间汇总、历史汇率快照、大额支出独立账本、整库备份恢复与 CSV / Markdown / XLSX 导出 | `plugins/ledger/main.ts` |
| 提示词 (`prompt-vault`) | 集中保存提示词的仓库：标题、Emoji、标签、更新日期、版本与正文，搜索、拖拽排序、一键复制、Markdown / JSON 导出，内置 Cherry Studio 种子提示词并兼容旧版迁移 | `plugins/prompt-vault/main.ts` |
| API 配置 (`api-vault`) | 保存 API 名称、服务商、Base URL、模型列表与备注，API Key 经系统 `safeStorage` 加密，支持显示 / 复制 / 掩码与 Markdown / JSON 导出 | `plugins/api-vault/main.ts` |
| Inbox 管理 (`inbox-manager`) | 搜索本机所有名为 inbox 的文件夹，优先调用 Everything 的 `es.exe`，缺失时降级为目录扫描；支持过滤、文件数与占用统计、预览、打开、置顶与备注；支持一键导出当前列表到固定目录（Markdown），内置排除规则默认隐藏系统、依赖、缓存与临时路径，可在列表下方关闭并查看被排除项及命中原因 | `plugins/inbox-manager/main.ts` |
| HTML Hub (`webapp`) | 登记本地 HTML 文件或目录，通过 `tbx://` 自定义协议运行并注入 `localStorage` 持久化 shim；支持分组、拖拽排序、沉浸预览、源文件变动自动刷新、控制台日志与存储管理 | `plugins/webapp/main.ts` |

### 皮肤

| 皮肤 | id | 风格 |
|---|---|---|
| 素白（默认） | `plain` | 中性灰、细线分隔、系统字体 |
| 终端绿 | `terminal` | CRT 终端、磷光单色、无阴影 |
| 深空 | `cosmos` | 复古未来、宇宙朋克、轨道索引 |
| 冰霜 | `frost` | 钴蓝冷光、细线网格、角标准星 |
| 纸本 | `paper` | 印刷读物、衬线字、墨线分隔、全平纸面 |
| 旋白 | `whirl` | 灰白实验、字符动效、毛玻璃 |
| 牧场 | `pasture` | 像素牧场、草甸青、暮色粉、插画背景 |

## 工作方式

- **应用外壳**：无边框窗口、自绘标题栏、单实例运行、托盘（显示、重启、退出）、开机自启、关闭行为可配置（默认收进托盘），并从旧版 `toolbox` 用户数据目录自动迁移一次。
- **插件宿主**：主进程自动发现 `plugins/*/main.ts`，渲染层按 `plugins/*/view.tsx` 加载界面；插件通过 `PluginContext` 使用命名空间 JSON 存储、系统加密、外部命令、文件对话框与打开路径；插件界面由 ErrorBoundary 隔离。
- **本地存储**：插件数据位于用户数据目录的 `data/*.json`，写入串行化并原子替换；损坏文件先备份再停止读写；API Key 使用系统 `safeStorage` 加密，不可用时拒绝保存。
- **设置页**：页面式设置替换主区，包含外观（皮肤、紧凑程度、减少动效、侧栏启动状态）、常规（开机自启、关闭行为、重启应用）、工具管理（插件显示开关与默认排序）、数据（数据目录、存储占用，以及按插件开关选择的全局数据导入导出，导入前自动备份）、关于（版本、运行时、许可证）。

## 目录

```text
Fiffel/
├── package.json
├── electron.vite.config.ts
├── tsconfig.json
├── AGENTS.md                 # 协作约束
├── LICENSE
├── launch-fiffel.vbs         # Windows 快速启动脚本
├── bin/
│   └── es.exe                # Inbox 管理随附的 Everything 命令行工具
├── examples/
│   └── local-storage-demo.html
├── plugins/
│   ├── api-vault/            # API 配置
│   ├── inbox-manager/        # Inbox 管理
│   ├── ledger/               # 记账
│   ├── prompt-vault/         # 提示词
│   └── webapp/               # HTML Hub
├── src/
│   ├── main/                 # 主进程、插件宿主、应用设置、密钥与存储
│   ├── preload/              # contextBridge 暴露 window.fiffel
│   ├── renderer/             # 外壳、皮肤、设置页
│   │   ├── src/skins/        # 七套皮肤样式与动效组件
│   │   └── src/settings/     # 页面式设置
│   └── shared/               # 主进程与插件共享类型
├── docs/                     # 文档：翻译版说明、更新日志、路线图、指南、配图
│   ├── README.zh-CN.md
│   ├── README.fr.md
│   ├── CHANGELOG.md
│   ├── ROADMAP.md
│   ├── 项目思想.md
│   ├── 开发指南.md
│   ├── 接口配置.md
│   ├── 决策记录.md
│   ├── 设计/                 # 记账与 Inbox 管理的历史设计文档
│   └── assets/               # README 配图
├── README.md
└── .gitignore
```

## 使用

- 环境：Windows 10 及以上，Node.js 18+ 与 npm。
- 安装依赖：`npm install`
- 开发模式：`npm run dev`
- 构建：`npm run build`，产物在 `out/`
- 类型检查：`npm run typecheck`
- Windows 快速启动：双击 `launch-fiffel.vbs`，脚本会先执行构建再以无控制台窗口方式启动。
- 打包 exe：使用本地脚本 `node scripts/build-exe.mjs`（脚本与产物不随仓库分发），生成 `dist/Fiffel/Fiffel.exe` 与 `dist/Fiffel-0.2.0-win-x64.zip`。
- 用户数据目录：`%APPDATA%/Fiffel`，可在设置页「数据」中查看占用并打开。

## 依赖

- 运行时：Electron 33.3.1、electron-vite 2.3.0、Vite 5.4.11、React 18.3.1、TypeScript 5.7.2
- 界面与导出：lucide-react 1.66.0、xlsx 0.18.5
- 记账：汇率来自 `frankfurter.app`（可选，离线时可手动填写汇率）
- Inbox 管理：可选 Everything 的 `es.exe`（优先使用随附 `bin/es.exe`，其次 PATH 与常见安装路径；缺失时降级为目录扫描）
- API 配置：依赖 Electron `safeStorage`（Windows 上为 DPAPI）
- HTML Hub：无额外依赖，使用 Electron 自定义协议

## 许可证

本仓库采用 [MIT + NO CLAUDE License (MITNC-1.0)](https://github.com/the-shop/mitnc/blob/main/LICENSE)。该协议基于 MIT，向除 Anthropic, PBC 及 `LICENSE` 中定义的排除方之外的所有人授予 MIT 式许可，完整文本见 [LICENSE](../LICENSE)。
