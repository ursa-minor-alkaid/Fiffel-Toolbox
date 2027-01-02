<h1 align="center">Fiffel</h1>

<p align="center">
  <img alt="Electron 33" src="https://img.shields.io/badge/Electron-33-47848f">
  <img alt="version 0.3.15" src="https://img.shields.io/badge/version-0.3.15-3fb950">
  <img alt="7 plugins" src="https://img.shields.io/badge/plugins-7-8957e5">
  <img alt="10 skins" src="https://img.shields.io/badge/skins-10-f59e0b">
  <a href="../LICENSE"><img alt="License: MITNC-1.0" src="https://img.shields.io/badge/License-MITNC--1.0-red.svg"></a>
</p>

<p align="center"><a href="../README.md">English</a> | 简体中文 | <a href="README.fr.md">Français</a></p>

本地优先的个人桌面工具箱，基于 Electron、React 与 TypeScript 构建。应用外壳提供窗口与托盘、设置外壳、皮肤引擎、插件宿主、存储与密钥以及数据导入导出能力。工具与皮肤都是 `plugins/tools/<id>/` 与 `plugins/skins/<分类>/<id>/` 下的自包含插件目录，由 `plugin.json` 唯一声明。仓库内置记账、提示词、API 配置、整合管理、HTML Hub、语音备忘录与电脑状态七个工具插件，以及素白、终端绿、深空、GitHub 深色、蓝晒信使、纸本、澄璃、牧场、反人类、Windows 11 十套皮肤插件；全部数据保存在本机，不依赖云服务。

<p align="center"><img src="assets/fiffel-overview.svg" alt="Fiffel 总览：应用外壳、七个插件与十套皮肤" width="960"></p>

项目主旨与维护说明：[项目思想](项目思想.md) · [开发指南](开发指南.md) · [工具插件开发规范](工具插件开发规范.md) · [皮肤插件开发指南](皮肤插件开发指南.md) · [接口配置](接口配置.md) · [决策记录](决策记录.md) · [更新日志](CHANGELOG.md) · [路线图](ROADMAP.md)

## 组件

### 插件

| 插件 | 用途 | 入口 |
|---|---|---|
| 记账 (`ledger`) | 四币种（CNY / EUR / USD / GBP）单式记账：账户余额、两级分类、标签、按月 / ISO 周 / 自定义区间汇总、历史汇率快照、大额支出独立账本、整库备份恢复与 CSV / Markdown / XLSX 导出 | `plugins/tools/ledger/main.ts` |
| 提示词 (`prompt-vault`) | 集中保存提示词的仓库：标题、Emoji、标签、更新日期、版本与正文，搜索、拖拽排序、一键复制、Markdown / JSON 导出，内置 Cherry Studio 种子提示词并兼容旧版迁移 | `plugins/tools/prompt-vault/main.ts` |
| API 配置 (`api-vault`) | 保存 API 名称、服务商、Base URL、模型列表与备注，API Key 经系统 `safeStorage` 按插件命名空间加密，支持显示 / 复制 / 掩码与 Markdown / JSON 导出 | `plugins/tools/api-vault/main.ts` |
| 整合管理 (`inbox-manager`) | 两个可点击切换、始终挂载的子板块，切换不重新搜索：工作区域文件树扫描系统盘之外的所有盘，排除软件与系统生成的目录，以可折叠树展示目录及其下三级子文件夹，勾选后导出 Markdown；Inbox 管理搜索本机所有名为 inbox 的文件夹，优先调用 Everything 的 `es.exe`，缺失时降级为目录扫描，支持过滤、文件数与占用统计、预览、打开、置顶与备注，支持一键导出当前列表到固定目录（Markdown），内置排除规则默认隐藏系统、依赖、缓存与临时路径，可在列表下方关闭并查看被排除项及命中原因 | `plugins/tools/inbox-manager/main.ts` |
| HTML Hub (`webapp`) | 登记本地 HTML 文件或目录，通过 `tbx://` 自定义协议运行并注入 `localStorage` 持久化 shim；支持分组、拖拽排序、沉浸预览、源文件变动自动刷新、控制台日志与存储管理 | `plugins/tools/webapp/main.ts` |
| 语音备忘录 (`voice-memo`) | 应用内麦克风录音（单次上限 2 分钟，临近上限提示、到点强制停止），交由 DeepSeek 语音识别接口 `POST https://api.deepseek.com/v1/tools/asr`（`multipart/form-data`，字段 `file`，Bearer 鉴权，仅接受 16-bit PCM WAV 或 Ogg Opus，单次不超过 8 MiB 与 120 秒，非流式、无时间戳）转为文字并插入当前打开备忘录的光标位置；支持备忘录与文件夹的新建、删除、重命名、拖拽排序与移动，手动编辑与外部修改冲突提示，存储位置可选并迁移，单个导出 Markdown、文件夹或多选导出 zip，API key 在插件设置中填写 | `plugins/tools/voice-memo/main.ts` |
| 电脑状态 (`sys-monitor`) | 任务管理器「性能」与「进程」的上位视图：左栏资源卡片（CPU、内存、每块磁盘、活动网卡、每张显卡，含迷你曲线），右栏选中资源的 60 秒大曲线、统计网格与占用最高的应用列表；主进程三档采样（静态硬件、快档与慢档）分别缓存 60 秒、600 毫秒与 3000 毫秒，应用按去掉 `.exe` 的进程名大小写不敏感归并，占用低于该资源 1% 的应用合并为「其他（N 个进程）」；不提供每应用网络占用 | `plugins/tools/sys-monitor/main.ts` |

每个工具插件都是自包含目录：`plugin.json` 为唯一清单来源，`main.ts` 提供主进程处理器，`view.tsx` 提供界面。主进程代码运行在独立的 Electron `utilityProcess` 中，能力调用经 RPC 发起，由宿主对照 `plugin.json` 声明的权限逐项校验。

### 皮肤

| 皮肤 | id | 风格 |
|---|---|---|
| 素白（默认） | `plain` | 中性灰、细线分隔、系统字体 |
| 终端绿 | `terminal` | CRT 终端、磷光单色、无阴影 |
| 深空 | `cosmos` | 复古未来、宇宙朋克、轨道索引 |
| GitHub 深色 | `github-dark` | Primer 令牌、深色画布、蓝色强调与绿色主按钮 |
| 蓝晒信使 | `cyanotype` | 低饱和群青与 Oswald 窄体字、柔和普鲁士蓝晒与植物感光剪影 |
| 纸本 | `paper` | 印刷读物、衬线字、墨线分隔、全平纸面 |
| 澄璃 | `liquid-glass` | macOS 毛玻璃：近白底上小面积流动粉彩的壁纸、半透明侧栏与主区、白色内容卡片、雾玫瑰强调 |
| 牧场 | `pasture` | 像素牧场、草甸青、暮色粉、插画背景 |
| 反人类 | `anti-human` | 暖砂纸底、陶土橙强调、衬线标题、发丝线圆角卡片 |
| Windows 11 | `windows-11` | WinUI 3 浅色主题资源：取色自壁纸的云母蓝雾、半透明内容层、按插件着色的图标格、Segoe UI Variable、系统强调蓝、Fluent 悬停与按下态 |

皮肤同样是插件，`plugin.json` 中 `kind` 为 `skin`。每个皮肤位于 `plugins/skins/<分类>/<id>/`，分类为 `light`、`dark` 与 `style`，与设置页外观的浅色 / 深色 / 风格分组一致；目录内包含带 `windowBg` 与 `swatch` 预览字段的清单以及定义完整主题变量契约的 `style.css`。增删皮肤目录并重新构建即可更新皮肤列表与首屏底色。

## 工作方式

- **应用外壳**：无边框窗口、自绘标题栏、单实例运行、托盘（显示、重启、退出）、开机自启、关闭行为可配置（默认收进托盘）、启动时恢复上次打开的工具、侧栏右键菜单（隐藏此工具、在设置中管理、置顶到顶部或取消置顶，菜单遮罩不压暗页面）、侧栏宽度可拖（180 到 360 像素，双击拖拽条复位，折叠态固定 56px）、标题栏窗口控制区最左侧的置顶图钉按钮（切换始终置顶）、标题栏新版本角标（有可用更新时显示，点击跳到关于分区），并从旧版 `toolbox` 用户数据目录自动迁移一次。主进程控制台输出同时写入 `userData/logs/main.log`，单文件超过 2 MB 轮转为 `main.1.log`，最多保留 3 份历史。
- **插件宿主**：主进程先读取内置 `out/plugins` 与用户目录 `userData/plugins` 中的 `plugin.json`（用户目录优先），再为每个启用的工具插件启动独立子进程。设置页支持启用、禁用、重载，以及卸载用户目录插件；插件失败状态只记录在内存中，不影响已保存的启用设置。
- **插件 SDK 与隔离**：插件只能从 `@fiffel/sdk/main`、`@fiffel/sdk/renderer`、`@fiffel/sdk/theme` 与 `@fiffel/sdk/paths` 导入。渲染层通过 import map 把这些模块与 React 映射到 `fiffel-plugin://__sdk__/*`，外壳与全部插件共用同一份 React 与 SDK 实例。插件样式在构建期作用域化为 `[data-plugin='<id>']`，只能使用共享主题变量与共享类。
- **皮肤引擎**：皮肤插件声明 `kind: "skin"`，选择器保持 `[data-skin='<id>']`，必须在皮肤根块（`[data-skin='<id>']` 或 `html[data-skin='<id>']`）内定义 `THEME_VARS` 与 `SKIN_REQUIRED_VARS` 中的全部变量。首屏预置由 `scripts/build-skin-boot.mjs` 根据插件清单生成。
- **本地存储**：插件数据位于 `userData/plugin-data/<id>/`；键值存储采用串行写入与原子替换，损坏文件先备份再停止读写。旧版数据在 `lifecycle.onActivate` 中只复制不删除地迁移，并写入 `.legacy-migrated` 标记。密钥按插件命名空间隔离，密文前缀为 `enc:v1:<id>:`，使用系统 `safeStorage` 加密。
- **设置页**：页面式设置替换主区，包含常规（开机自启、关闭行为、语言下拉菜单简体中文 / 繁體中文 / English / Français、重启应用）、外观（皮肤、减少动效、侧栏启动状态、紧凑程度、字号小中大三档）、插件（工具插件的启用禁用、重载、卸载用户插件、在侧边栏显示开关与插件自带设置面板，以及按浅色、深色、风格分类的皮肤插件管理）、数据（数据目录、存储占用，以及按插件开关选择的全局数据导入导出，导入前自动备份）、诊断（内存占用显示（占比条与百分比）；硬件加速开关并标记需重启；日志入口）与关于（版本、运行时、更新代理模式与代理地址、自动检查更新、检查更新与下载安装更新、许可证）。设置导航顶部提供搜索框，静态索引各分区设置行，选中后切换分区、滚动、高亮 1.5 秒并聚焦控件；需要重启的设置项在顶部显示横幅（可一键重启）与行内标记，共用重启确认弹窗。语言切换即时生效并重建托盘菜单；清单提供 `i18n` 译文时插件与皮肤的名称、描述随宿主语言显示，插件内部文案保持简体中文。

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
│   └── es.exe                # 整合管理（Inbox 管理子板块）随附的 Everything 命令行工具
├── examples/
│   └── local-storage-demo.html
├── plugins/
│   ├── tools/                # 工具插件
│   │   ├── _template/        # 最小插件模板，不参与构建、校验与加载
│   │   ├── api-vault/        # API 配置
│   │   ├── inbox-manager/    # 整合管理
│   │   ├── ledger/           # 记账
│   │   ├── prompt-vault/     # 提示词
│   │   ├── sys-monitor/      # 电脑状态
│   │   ├── voice-memo/       # 语音备忘录
│   │   └── webapp/           # HTML Hub
│   └── skins/                # 皮肤插件
│       ├── light/            # 浅色皮肤
│       │   ├── liquid-glass/ # 皮肤插件
│       │   ├── plain/        # 默认皮肤插件
│       │   └── windows-11/   # 皮肤插件
│       ├── dark/             # 深色皮肤
│       │   ├── cosmos/       # 皮肤插件
│       │   ├── github-dark/  # 皮肤插件
│       │   └── terminal/     # 皮肤插件
│       └── style/            # 风格皮肤
│           ├── anti-human/   # 皮肤插件
│           ├── cyanotype/    # 皮肤插件
│           ├── paper/        # 皮肤插件
│           └── pasture/      # 皮肤插件
├── scripts/
│   ├── build-plugins.mjs     # 逐插件构建到 out/plugins
│   ├── build-sdk-modules.mjs # 共享 React 与 SDK 模块构建到 out/sdk
│   ├── build-skin-boot.mjs   # 皮肤首屏预置生成
│   ├── check-plugins.mjs     # 插件一致性校验（规则 1-15）
│   ├── postcss-plugin-scope.mjs
│   ├── vite-plugin-csp.mjs
│   └── vite-plugin-forbid-node.mjs
├── src/
│   ├── main/                 # 主进程、插件宿主、子进程与协议、应用设置、密钥与存储
│   ├── preload/              # contextBridge 暴露 window.fiffel
│   ├── renderer/             # 外壳、皮肤、设置页
│   │   └── src/settings/     # 页面式设置
│   ├── sdk/                  # @fiffel/sdk/main|renderer|theme|paths
│   ├── shared/               # 共享类型与插件 RPC 契约
│   └── plugin-bootstrap.ts   # 插件子进程引导脚本
├── docs/                     # 文档：翻译版说明、更新日志、路线图、指南、配图
│   ├── README.zh-CN.md
│   ├── README.fr.md
│   ├── CHANGELOG.md
│   ├── ROADMAP.md
│   ├── 项目思想.md
│   ├── 开发指南.md
│   ├── 接口配置.md
│   ├── 决策记录.md
│   ├── 工具插件开发规范.md
│   ├── 皮肤插件开发指南.md
│   ├── 设计/                 # 记账与整合管理的历史设计文档
│   └── assets/               # README 配图
├── README.md
└── .gitignore
```

`out/`（构建产物）、`dist/`、`node_modules/`、`local/`、`.tmp/` 与 `scripts/build-exe.mjs` 均被 Git 忽略。

## 使用

- 环境：Windows 10 及以上，Node.js 18+ 与 npm。
- 安装依赖：`npm install`
- 开发模式：`npm run dev`，先构建插件、SDK 模块与皮肤首屏预置，再启动应用。
- 构建：`npm run build`，产物在 `out/`（插件与皮肤在 `out/plugins/<id>/`，共享模块在 `out/sdk/`）。
- 插件一致性校验：`node scripts/check-plugins.mjs`，加 `--strict` 时存在错误返回退出码 1。
- 类型检查：`npm run typecheck`
- 插件模板：把 `plugins/tools/_template/` 复制为 `plugins/tools/<新 id>/`，修改 `plugin.json` 与 `view.tsx` 中的插件 id；各分类目录下以 `_` 开头的目录不构建、不校验、不加载。
- Windows 快速启动：双击 `launch-fiffel.vbs`，脚本会先执行构建再以无控制台窗口方式启动。
- 打包 exe：使用本地脚本 `node scripts/build-exe.mjs`（脚本与产物不随仓库分发），生成 `dist/Fiffel-<version>/Fiffel.exe` 与 `dist/Fiffel-<version>-win-x64.zip`。
- 用户数据目录：`%APPDATA%/Fiffel`，插件数据位于 `plugin-data/<id>/`，用户插件放在 `plugins/<id>/`，可在设置页「数据」中查看占用并打开。

## 依赖

- 运行时：Electron 33.3.1、electron-vite 2.3.0、Vite 5.4.11、React 18.3.1、TypeScript 5.7.2
- 界面：lucide-react 1.66.0、react-dom 18.3.1
- 导出：xlsx 0.18.5（devDependencies，构建期内联进插件产物）
- 记账：汇率来自 `frankfurter.app`（可选，离线时可手动填写汇率）
- 整合管理：Inbox 管理子板块可选 Everything 的 `es.exe`（优先使用随附 `bin/es.exe`，其次 PATH 与常见安装路径；缺失时降级为目录扫描），工作区域文件树直接读取目录，不依赖 Everything
- API 配置：依赖 Electron `safeStorage`（Windows 上为 DPAPI）
- HTML Hub：无额外依赖，使用 Electron 自定义协议
- 语音备忘录：语音识别使用 DeepSeek 语音识别接口 `https://api.deepseek.com/v1/tools/asr`，API key 依赖 Electron `safeStorage` 加密
- 电脑状态：硬件与进程采样使用 `systeminformation` npm 包（`^6.8.1`，运行时依赖，构建期内联进插件的 `main.cjs`，约 1 MB，`node_modules` 不随包分发）；显卡数据优先经 `nvidia-smi` 采集，不可用时回退到 `systeminformation`；慢档运行一条 PowerShell 脚本，Wi-Fi 连接信息来自 `netsh wlan show interfaces`

## 许可证

本仓库采用 [MIT + NO CLAUDE License (MITNC-1.0)](https://github.com/the-shop/mitnc/blob/main/LICENSE)。该协议基于 MIT，向除 Anthropic, PBC 及 `LICENSE` 中定义的排除方之外的所有人授予 MIT 式许可，完整文本见 [LICENSE](../LICENSE)。
