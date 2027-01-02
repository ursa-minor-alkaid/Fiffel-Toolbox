# Changelog

## [0.3.15] - 2027-01-02

### Added

- 新增工具插件「电脑状态」（`sys-monitor`，版本 0.1.0，源码目录 `plugins/tools/sys-monitor/`，权限仅 `exec`，`timeoutMs: 30000`，无 `storage` 与 `portability`，不落盘、不参与全局导入导出，清单带 `zh-TW` / `en` / `fr` 译文）：任务管理器「性能」与「进程」的上位视图，左栏为 CPU、内存、每块磁盘、活动网卡与每张显卡的资源卡片（含迷你曲线），右栏为选中资源的 60 秒大曲线、统计网格与占用最高的应用列表。主进程提供三个无参处理器：`getStatic` 返回静态硬件信息并缓存 60 秒；`getFast` 采样 CPU 总占用与每核占用、频率、内存、每块磁盘的忙碌度与读写速率、网卡收发速率、显卡利用率 / 显存 / 温度、进程数与线程数，以及 CPU / 内存 / 磁盘三类应用排行，缓存 600 毫秒；`getSlow` 采样内存细项（已提交、已缓存、分页与非分页缓冲池、为硬件保留）、句柄数、Wi-Fi 连接信息与显卡应用排行，缓存 3000 毫秒。数据来源为 `systeminformation`（新增运行时依赖 `^6.8.1`，构建期内联进插件 `main.cjs`，约 1 MB，`node_modules` 不进安装包）；显卡优先经 `ctx.exec` 调用 `nvidia-smi`，不可用时回退到 `si.graphics()`；慢档用一条 `-EncodedCommand` PowerShell 脚本一次取齐（`Win32_PerfFormattedData_PerfOS_Memory`、GPU Engine / GPU Process Memory 性能类、`Get-Process`、`netsh wlan show interfaces`）。应用按去掉 `.exe` 的进程名大小写不敏感归并，占用低于该资源 1% 的应用合并为 `other`（界面显示「其他（N 个进程）」）；不提供每应用网络占用（Windows 需 ETW，未实现）。渲染层 `getStatic` 取一次，`getFast` 每 1000 毫秒、`getSlow` 每 3000 毫秒轮询，并保留最近 60 个快档样本作图；样式只用契约变量与本插件 `--plugin-sys-monitor-*` 私有变量。三份 README 的插件表与目录树、`docs/接口配置.md`、`docs/ROADMAP.md` 与中英文总览 SVG 的插件计数同步更新。资源卡片支持部件异常态：主进程三个处理器返回的 `issues` 记录各部件采集失败原因（覆盖静态、快档、慢档与兜底失败），渲染层据此推导各卡片异常（含无数据、超过 10 秒未更新、磁盘或显卡缺少采样、Wi-Fi 连接信息缺失），异常卡片叠一层偏红底色、边框取 `--red` 并在标题行右侧显示异常原因，右侧详情同步显示提示条。

### Changed

- 诊断分区的「内存占用」（原「资源占用」）只保留内存占比条并在右侧显示百分比：移除 CPU 与 GPU 进程两张折线面积图、应用内存与占系统内存的数字、内存图例与五类进程图例，移除渲染层的历史采样、`settings.css` 中对应的样式与四份语言字典中不再使用的文案键；主进程 `src/main/resource-usage.ts` 与无参数通道 `fiffel:resource-usage` 保持不变。

## [0.3.14] - 2027-01-02

### Added

- 设置页新增第六个分区「诊断」：硬件加速开关（改动后标记需重启）与日志目录入口。`AppSettings` 新增 `alwaysOnTop`（布尔，默认 `false`）、`hardwareAcceleration`（布尔，默认 `true`）与 `updateAutoCheck`（布尔，默认 `true`），沿用 `userData/data/app.settings.json` 与既有设置通道，`updateAppSettings` 白名单校验非法值；`alwaysOnTop` 由标题栏图钉按钮切换并在设置更新后立即应用到主窗口。硬件加速开关在 `app.whenReady()` 之前生效：同步读取 `userData/data/app.settings.json`，值为 `false` 时调用 `app.disableHardwareAcceleration()`，读不到按开启处理。新增 `src/main/logger.ts`，包装 `console` 的 `log` / `info` / `warn` / `error`，保留终端输出并写入 `userData/logs/main.log`，单文件超过 2 MB 轮转为 `main.1.log`，最多保留 3 份历史，在 `scanPlugins()` 之前初始化；新增无参数通道 `fiffel:open-logs` 打开日志目录。
- 诊断分区新增「资源占用」显示块：主进程新增 `src/main/resource-usage.ts`，`measureResourceUsage()` 用 `app.getAppMetrics()` 将进程归到 `main` / `gpu` / `renderer` / `utility` / `other` 五类，CPU 按逻辑核数归一化到整机口径，内存由 `workingSetSize` 换算字节，失败返回全 0；新增无参数通道 `fiffel:resource-usage` 与类型 `ResourceProcessType`、`ResourceProcessEntry`、`ResourceUsage`，预加载暴露 `resourceUsage()`。渲染层新增 `src/renderer/src/settings/ResourceUsage.tsx`，挂载后立即采样并每 2 秒刷新，保留最近 30 个样本（约 60 秒），展示应用总内存与占系统内存百分比、内存占比条、CPU 与 GPU 进程两张并排折线面积图（分别用 `--pink` 与 `--violet`，峰值动态缩放）与五类进程图例；搜索索引新增 `diagnostics-resource-usage`，搜索「资源」可定位到该块。
- 外壳新增启动恢复上次工具（`fiffel:last-tool`，默认生效，不可用时回落到第一个可用工具）、侧栏右键菜单（隐藏此工具、在设置中管理、置顶到顶部或取消置顶，菜单遮罩不压暗页面）、侧栏宽度拖拽（`fiffel:sidebar-width`，范围 180 到 360，默认 232，双击拖拽条复位，折叠态固定 56px）与标题栏新版本角标（有可用更新时显示，点击跳到设置页关于分区，不提供快速打开入口）。置顶列表存 `fiffel:pinned-plugins`，置顶项恒在非置顶项之前。隐藏与禁用分离，隐藏只影响侧栏显示。
- 设置页新增设置搜索与跨页定位：导航顶部的搜索框静态索引各分区设置行，选中后切换分区、滚动、高亮 1.5 秒并聚焦控件；新增设置页顶部需重启横幅（可一键重启）、行内标记与从常规页抽出的共用重启确认弹窗。标题栏窗口控制区最左侧（最小化左边）新增置顶按钮（点击切换，`aria-pressed` 表示状态，提示文字在「置顶窗口 / 取消置顶」间切换，状态存 `AppSettings.alwaysOnTop`，选中态使用 `--cyan` 与 `--titlebar-hover`，十套皮肤均已验证），关于分区新增「自动检查更新」，插件页工具行新增「在侧边栏显示」开关。`UpdateState` 新增 `auto`；`fiffel:check-update` 由拒绝任何参数改为接受 0 或 1 个布尔参数，`true` 表示启动自动检查，`updateAutoCheck` 为 `true` 时启动约 5 秒后自动检查一次，自动检查失败仅在行内显示，手动检查失败弹窗提示。十套皮肤未改动，未新增主题变量，新界面复用现有契约变量与框架类。

### Changed

- 设置「数据」页新增存储空间总览：统计宿主与全部插件数据（整个用户数据目录）的总占用，显示占用大小、占所在磁盘的百分比与分段占用条，并附「已用空间 / 磁盘已用空间 / 磁盘可用空间」图例。主进程新增 `measureStorageSummary` 与 `fiffel:storage-summary` 通道读取目录占用与磁盘容量，四种界面语言同步补充文案。存储占用表新增「宿主（含缓存）」行，使表格合计与总览一致；占用条按实际字节数计算宽度，图例补充各自容量，极小占比显示为 `<0.01%`；存储空间区域新增「重新扫描」按钮。
- 设置「关于」页调整：版本行右侧直接放置检查更新按钮，原独立的检查更新行移除，更新状态与下载进度改为显示在版本号下方；在许可证上方新增 GitHub 项目链接行，点击按钮在浏览器中打开仓库。四种界面语言同步补充对应文案。
- 设置页分类由五类改为六类，新增诊断分区；同步更新 `docs/接口配置.md`、`docs/开发指南.md`、`docs/项目思想.md`、`docs/ROADMAP.md`、`docs/决策记录.md` 与三份 README。

## [0.3.13] - 2027-01-01

### Changed

- 统一各工具插件的内部标题与正文按钮样式，以 HTML Hub 使用的框架基线为准。记账：页签字号与内边距对齐整合管理（13px、12px 18px 10px），导出 CSV / Markdown / XLSX 与账户页导出按钮、保存按钮恢复框架默认按钮尺寸，`ledger-mini` 小按钮改用 `small` 类并随皮肤生效，展开币种改用 `ghost small`，设置页分节标题由 9.5px 大写小字改为 13px 标题，导入确认标题同步为 13px，分段按钮字号随界面正文。语音备忘录：设置面板分节标题与警告块标题统一为 13px，左栏备忘录与文件夹名称统一为 13px。整合管理：底部导出条不再把容器字号传给输入框与主按钮，输入框与主按钮恢复框架默认字号，说明文字保留小号字；树节点名称统一为 13px。共享列表头的按钮改为不收缩、不换行，修复提示词插件「新建」按钮竖排折行的问题。字号与控件要求同步写入 `docs/工具插件开发规范.md` 第 3.2 节与验收清单。

### Fixed

- 修复开屏字标在大号字号下与副标重叠的问题：开屏内的 `.brand-word`、`.brand-rule`、`.brand-meta` 取消侧栏折叠过渡用的 `max-height: 64px` 限制（改为 `max-height: none`），放大后的字标不再被截到 64px 后文字下溢压住副标，十套皮肤在宽窗口下均不再重叠。

## [0.3.12] - 2027-01-01

### Added

- 新增工具插件「语音备忘录」（`voice-memo`，版本 0.1.0，源码目录 `plugins/tools/voice-memo/`，权限 `storage`、`secrets`、`dialog`、`fs:any`，`timeoutMs: 120000`，清单贡献设置面板 `VoiceMemoSettingsPanel` 并声明 `portableExport` / `portableImport`）：应用内麦克风录音，单次上限 2 分钟，临近上限（最后 10 秒）提示、到点强制停止；仅在打开备忘录时可录音，录音交给 DeepSeek 官方语音识别接口 `POST https://api.deepseek.com/v1/tools/asr`（`multipart/form-data`，字段 `file`，Bearer 鉴权，仅收 16-bit PCM WAV 或 Ogg Opus，单次不超过 8 MiB 与 120 秒，非流式、无时间戳），识别文字以纯文本插入当前备忘录的光标位置；不保存原始音频、不可回放。支持备忘录与文件夹的新建、删除、重命名与移动到指定文件夹（右键菜单）、拖拽排序、拖入文件夹归入文件夹与移动文件夹顺序，识别内容可手动编辑，保存时检测到磁盘文件被外部修改则提示「重新载入」或「仍然覆盖」。
- 语音备忘录数据以纯文件树落盘，无索引文件：文件夹即真实目录，备忘录即 `.md` 文件，元数据写入 YAML front-matter（`title` / `order` / `createdAt` / `updatedAt`），文件夹排序元数据存于该目录的 `.folder.json`。默认数据目录为 `<userData>/plugin-data/voice-memo/memos/`，可自选目录并实际使用 `<所选目录>/voice-memo/` 专用子目录，切换时迁移数据并删除旧的数据存储文件夹，自定义位置不可用时提示并回退默认位置；在插件外修改文件后重新打开插件即读盘生效。单个备忘录导出剥离 front-matter 的 Markdown（`# 标题` + 空行 + 正文），单个文件夹或多选导出保留目录层级、跳过 `.folder.json` 的 zip，导出目录可选并记住。DeepSeek API key 在插件内「设置」浮层填写，经 `ctx.secrets` 加密后只存插件设置，不随导出带出；参与宿主「数据」页全局导入导出（备忘录与文件夹结构，不含本机绝对路径）。
- 三份 README 的插件表与目录树、`docs/接口配置.md`（新增第 10 节及数据文件与外部接口条目）、`docs/ROADMAP.md` 与中英文总览 SVG 同步语音备忘录。

### Fixed

- 语音备忘录的按钮字号与其他插件对齐：左栏的新建备忘录与新建文件夹、录音条的开始录音、停止并识别与重试识别、编辑区的保存，以及横幅里的重试与重新选择目录，都去掉 `small` 类，沿用框架默认按钮字号（随皮肤为 12 至 14px）。在文件或文件夹上右键时不再压暗页面其余部分：右键菜单的点击关闭层改为插件自有的 `.voice-memo-menu-backdrop`，不再复用会被 `anti-human`、`cyanotype` 皮肤叠 scrim 的 `.menu-backdrop`。设置面板的分节标题（存储位置、导出目录、DeepSeek API key）改用皮肤变量：字体族取 `--font-heading`，字号与字距走 `--skin-caption-size` 与 `--skin-label-spacing` 槽位，颜色取主文字色 `--cream`，去掉在浅色皮肤里呈橙色的 `--amber`。插件 `version` 升至 0.1.1，`docs/接口配置.md` 跟随。
- 修复语音备忘录建出第一个文件夹后就无法再在根目录新建的问题：新建位置跟随当前选中的行，而此前没有取消选中的途径。现在点击列表的空白处即取消选中，随后新建的备忘录与文件夹落在根目录；左栏按钮下方的「新建位置」提示行删除，录音或识别进行中的锁定提示保留，新建对话框内仍标注本次的落点。

## [0.3.11] - 2027-01-01

### Added

- 新增开屏动画：启动时在界面加载期间播放一次，复用左上角品牌字标的结构与样式（`.brand-row`、`.brand-rule`、`.brand-meta`），十套皮肤各自定义专属单次动效。退场时间取“动画完整播放一遍”与“界面完全加载好”二者的较大值，无限循环动画不参与等待，减少动效开启时全局停用动画，另有等待与兜底超时保护。

### Fixed

- 修复开屏动画在窗口仍隐藏时提前播放的问题：`.splash` 及其子元素默认暂停动画，主进程在窗口显示后通过 `fiffel:window-shown` 通知渲染层，预加载暴露 `onWindowShown`，渲染层等该通知与 `document.fonts.ready` 就绪后再从 0 起播。
- 修复开屏动画逐帧卡顿的问题：开屏关键帧只使用 `transform` 与 `opacity` 两个可合成属性，去掉触发布局或重绘的动画属性，并为关键元素添加 `will-change` 建层。
- 修复开屏动画一闪而过的问题：窗口隐藏期间兜底计时器可能在窗口显示前就起播；现在计时器到点后先通过 `windowState()` 确认窗口已显示，`fiffel:window-state` 返回值新增 `visible`，`docs/接口配置.md` 跟随。
- 修复开屏动画播放中途冻结数帧的问题：掉帧来自底下首屏的首次绘制占满 GPU 主线程。现在模块执行时给 `<html>` 加 `data-splash='1'`，开屏期间首屏不进入绘制与栅格化，播完且出帧平稳后再淡出。
- 第二轮降低开屏动画的开销：`.splash-figure` 只做位移，淡入交给各自建层的子元素，停掉开屏内的无限循环动画，退场淡出显式建层，整体时长缩短到 1.0 至 1.1 秒。相关约定同步写入 `docs/皮肤插件开发指南.md`、`docs/开发指南.md` 与 `docs/ROADMAP.md`。

### Changed

- `applySkin` 改为返回 `Promise<void>`，在样式表加载并提交皮肤后 resolve，供开屏判断皮肤样式就绪；`PluginView` 新增 `onReady` 回调，在视图加载结束后通知外壳。
- `scripts/check-plugins.mjs` 新增规则 16“皮肤开屏动画”：每套皮肤必须在自身 `data-skin` 作用域内定义 `.splash` 规则并包含一组 `splash-<id>-` 命名的 `@keyframes`，缺失判 error。
- `docs/皮肤插件开发指南.md` 与 `docs/开发指南.md` 写入开屏动画的硬性规则、加载退场机制、校验规则 16 与验证方式。

## [0.3.10] - 2026-12-31

### Added

- 新增浅色皮肤「Windows 11」（`windows-11`）：色值与控件状态按 Microsoft Learn 的 Windows 11 应用设计规范与 WinUI 3 主题资源浅色字典取值，分层与材质按「设置」「资源管理器」的 NavigationView 布局。窗口底为云母：环境层 `--ambient` 用天蓝、长春花蓝、水青三团冷色径向渐变叠在浅蓝灰底上，模拟取色自壁纸的云母，比视口各边多出 10%，以 72 秒周期缓慢平移与缩放，「减少动效」开启时停掉；`#f3f3f3`（`SolidBackgroundFillColorBase`）只作窗口底色的回退与全屏遮罩，`windowBg` 取云母平均色 `#e6ebf4`。标题栏与导航窗格透明透出云母；主区为内容层 `LayerFillColorDefault`（50% 白），顶部两角 8px 圆角，与导航窗格之间留 6px 云母缝，右侧与底部直达窗口边，顶边与左边各 1px `CardStrokeColorDefault`；卡片与标准按钮取 70% 白（`CardBackgroundFillColorDefault` / `ControlFillColorDefault`），次级面 `#eeeeee`，层间以淡描边与 Elevation 8 / 32 / 128 三档阴影分隔。强调填充取 `SystemAccentColorDark1`（默认强调色下为 `#0067c0`），链接与强调文字取 `Dark2` `#005a9e`，同时用于导航指示胶囊、选中项图标、复选框、单选钮、滑块、光标与设置卡片的工具图标盒；导航图标格按插件 `data-tone` 取蓝、青、紫、赭橙四色，底为同色 12% 淡色，选中项切换为强调色。控件 4px、浮层与对话框 8px 圆角；标准按钮与输入框 32px 高，按钮描边为 `ControlElevationBorderBrush` 上淡下深，悬停与按下取 `ControlFillColorSecondary` / `Tertiary`（底色变得更透明，按下文字降为次级色），主按钮悬停与按下取 `AccentFillColorSecondary` / `Tertiary`；文本框静止底边为 `ControlStrongStrokeColorDefault`，聚焦时底边变 2px 强调色且盒尺寸不变；提示条按 InfoBar 取 `SystemFillColorCautionBackground` / `AttentionBackground` 底、`CardStrokeColorDefault` 描边与左侧状态图标，不画左侧状态条；对话框取 `SolidBackgroundFillColorBase` 灰底、`SurfaceStrokeColorDefault` 描边与 24px 内边距，标题下不画分隔线；右键菜单与换肤菜单取 Acrylic 回退色加 `backdrop-filter`；开关关闭态为透明底加灰描边与灰滑块；导航选中态用 3 × 16px 强调胶囊加 Semibold 标签，设置入口与设置页分类同款，列表与表格选中态与悬停同底加左侧 3px 强调条；字体取 Segoe UI Variable（Text 正文 / Display 标题），正文 14px 行高 20px，页首标题 28px Semibold，设置行标题 Semibold，最小字号 12px；动效取 Fast Out Slow In 曲线与 83 / 167 / 250ms 三档时长。135 个必填变量与 60 个语义槽位全部定义，云母上的次级文字对比不低于 4.5:1。清单带 `zh-TW` / `en` / `fr` 译文，描述为「云母蓝雾 · 流畅设计 · 系统强调色」，`swatch` 与配色一致，位于 `plugins/skins/light/windows-11/`，外观页归入浅色分类末尾；`skin-categories.ts` 登记浅色分类与排序，三份 README、`docs/接口配置.md`、`docs/项目思想.md`、`docs/ROADMAP.md`、`docs/皮肤插件开发指南.md` 与中英文总览 SVG 同步。

### Changed

- 重做浅色皮肤「澄璃」（`liquid-glass`），按 Apple 人机界面指南 Materials / Color 两页、WWDC25「Meet Liquid Glass」(219) 与「Get to know the new design system」(356) 的分层规则以及 apple.com 全局导航的生产样式重写：玻璃只保留在导航层与浮层（侧栏、主区底板、右键菜单、弹窗），配方取 apple.com 浅色导航的 `rgba(250, 250, 252, .8)` 加 `saturate(180%) blur(20px)`，侧栏填充降到 62%、主区底板降到 78% 以透出壁纸色彩，发丝线取黑 8%～16%；内容卡片（列表、编辑区、表格、预览、设置分组）保持不透明白底，去掉此前逐控件叠加的白色描边、灰紫外圈与多层投影，卡片上的按钮、输入框与分段控件只用填充与透明度区分，不再叠玻璃，也不再逐项开启 `backdrop-filter`；壁纸改为近白底上的五团小面积粉彩（天蓝、蜜桃、薰衣紫、粉、薄荷），分成两层：底色与左上、右上、右下三团挂在 `body::before`，中右与左下两团挂在 `.shell::before`，两层底板都比视口各边多出 20%，分别以 16 秒与 12 秒周期反向平移与缩放，单程位移约为视口宽度的 9%，两层色团之间有相对流动，「减少动效」开启时停掉，彩色只放在壁纸层，控件层保持单色；强调色由灰紫改为低饱和的暖色雾玫瑰（色相 349°、饱和度约四成，对齐 macOS 强调色里的粉色：填充 `#9e4757` 白字 6.0:1，链接与强调文字 `#863745` 白底 8.0:1），与 Windows 11 皮肤的系统强调蓝区分开，侧栏选中项为 7% 黑的圆角填充配墨色 Semibold 标题与雾玫瑰图标，列表与表格选中态为 16% 雾玫瑰淡底，设置页分类选中态为雾玫瑰胶囊白字，右键菜单悬停项为雾玫瑰底白字；嵌套圆角取同心关系（主区 18px、卡片 12px、控件 7px，导航条目 10px 为面板圆角减内边距），开关、分段控件与标签为胶囊；排版取 macOS 字阶 Body 13 / Callout 12 / Subheadline 11 / Title 1 22 Bold，字重限 Regular / Medium / Semibold / Bold，无 SF Pro 时回退 Segoe UI Variable 与微软雅黑；主区玻璃画在 `.main::before` 伪元素上，避免 `backdrop-filter` 成为 fixed 定位的包含块而把挂在 `.main` 内部的模态遮罩与右键菜单收进主区；布局改为通高圆角侧栏玻璃加四周留 10px 的主区玻璃底板，标题栏透明落在壁纸上并与主区内容左缘对齐；清单描述改为「macOS 毛玻璃 · 雾玫瑰」（含 `zh-TW` / `en` / `fr` 译文），`windowBg` 改为 `#fbfcfe`，`swatch` 与新配色一致；三份 README 的皮肤表与 `docs/项目思想.md` 同步。

## [0.3.9] - 2026-12-31

### Added

- 整合管理新增「工作区域文件树」子板块：扫描系统盘之外的所有盘，只读访问（`ctx.fs.listAt` / `ctx.fs.statAt`），不写入用户磁盘；以可折叠树展示目录及其下三级子文件夹，懒加载，点开文件夹才读取下一级；内置排除规则复用 Inbox 管理的系统目录、依赖与缓存、临时目录、GUID、哈希串、版本号、备份或临时后缀与隐藏目录规则，可在界面关闭，被排除目录以弱化样式加原因标签显示，支持逐项强制纳入或排除并持久化覆盖表；勾选目录后导出为 Markdown 嵌套无序列表（每层缩进 2 空格，各根为 `## <绝对路径>` 段），写入用户指定导出目录，文件名 `workspace-tree-YYYYMMDD-HHMMSS.md`；单目录返回上限 400 个文件夹，单根导出上限 6000 个，超出时截断并在界面与导出文件提示；不依赖 Everything。
- 整合管理主进程新增 `listDrives`、`listTreeDirs`、`getTreeOverrides`、`setTreeOverride`、`buildTreeMarkdown`、`writeTreeMarkdown` 六个 handler。
- 整合管理设置新增 `treeExportDir`（工作树导出目录绝对路径，空串为未设置）与 `treeExcludeEnabled`（是否启用工作树排除规则，默认开启），新增存储键 `tree-overrides`，落盘为 `<userData>/plugin-data/inbox-manager/store/tree-overrides.json`。
- 新增 `plugins/tools/inbox-manager/inbox-manager.css`，类名全部以 `inbox-manager-` 开头，配色只用框架契约变量与带回退值的皮肤槽位，九套皮肤无需改样式文件即可覆盖。

### Changed

- 插件显示名由「Inbox 管理」改为「整合管理」（插件 id 与目录名 `inbox-manager` 不变），简中与繁中为「整合管理」、英文为 `Integration Manager`、法文为 `Gestion d'intégration`；图标由 `inbox` 改为 `layers`；插件 `version` 升至 0.3.0，清单新增 `timeoutMs: 90000`，权限保持 `storage`、`fs:any`、`exec`、`dialog` 不变。
- 整合管理视图拆为「工作区域文件树」与「Inbox 管理」两个始终挂载、可点击切换的子板块，切换不重新搜索；Inbox 管理子板块的功能与代码原样平移，仍优先调用 Everything 的 `es.exe`，失败时降级为目录扫描。
- `docs/皮肤插件开发指南.md` 第 7.3 节补充临时文件收尾要求：一次性脚本、截图与测试用户数据在任务结束前删除，`.tmp/` 仅保留本地验证配置与两个长期验证脚本。

## [0.3.8] - 2026-12-31

### Added

- 设置页「数据」的 API 配置一栏在开关左侧新增密钥下拉菜单，可选择「不包含密钥」或「包含密钥（明文）」，关闭 API 配置的导入导出开关时菜单不可用；包含密钥时 API 配置导出附带明文密钥，导入时在本机重新加密保存。`fiffel:data-export` 新增可选参数 `options`（`DataExportOptions`，`includeSecrets`），主进程据此向插件导出处理器传递选项；API 配置插件的清单描述与 `docs/接口配置.md`、`docs/开发指南.md` 同步更新。

### Fixed

- 调整反人类皮肤侧边栏顶部的字标间距：侧栏顶部增加 4px 留白，字标与右侧折叠钮整体下移；字标左内边距由 6px 增至 12px，`FIFFEL / LOCAL` 左边距同步右移，使字标与下方标识保持对齐并与左上角留出更舒适的边距，折叠态不受影响。
- 修复源码模式下托盘或设置页「重启应用」未实装主进程、预加载与渲染层改动的问题：`scripts/rebuild-source.mjs` 此前以 `configFile: false` 调用 `electron-vite` 的 `build()`，该入口未加载配置文件，导致主进程、预加载与渲染层构建被静默跳过；现改为与 `start.cmd` 一致地调用 `electron-vite` CLI，并复用或生成 `.tmp/electron.vite.verify.config.ts`。
- 修复设置页插件与皮肤开关的视觉与顺序问题：切换开关时先按目标状态更新该行开关，不再禁用整列控件出现整列变灰或开关回弹；`Plugins` 改为通过宿主回调刷新插件清单，并沿用侧边栏排序返回，修复切换后「工具插件」列表顺序乱跳的问题。
- 全局插件清单在启用或禁用后即时刷新：工具插件关闭后从侧边栏移除，重新打开后按原排序位置恢复；当前插件被关闭时自动切换到可见插件，皮肤插件关闭后同步更新可用皮肤列表。
- 修复反人类皮肤设置页立绘双击误触发的问题：仅当双击落在设置页空白区域（`.settings`、`.settings-body`、`.settings-section`）且位于立绘范围内时才切换显隐，按钮、下拉菜单、输入框与卡片内容不再误触发。
- 调整记账插件在反人类皮肤下的面板样式与间距：`.ledger-composer`、`.ledger-summary`、`.ledger-list` 的阴影与毛玻璃改用面板槽位 `--panel-shadow` 与 `--skin-pane-blur`，与提示词、API 配置、HTML Hub 等插件面板一致，去掉大范围浮层阴影；分段按钮合并为一组并只保留外圈圆角，选中项描边不再被相邻按钮覆盖，按钮内边距与币种、期间文字间距同步放宽；`期间` 筛选栏与导出按钮按卡片内容内边距对齐，移除空的汇率换算提示占位，汇总卡片上下内边距与录入卡片统一。`docs/皮肤插件开发指南.md` 附录 C 的槽位消费位置同步更新。

## [0.3.7] - 2026-12-31

### Added

- 新增风格皮肤「反人类」（`anti-human`）：暖砂纸底、陶土橙强调、衬线标题与发丝线圆角卡片，参考 Anthropic 与 Claude 官网及桌面端的视觉语言；清单带 `zh-TW` / `en` / `fr` 译文，位于 `plugins/skins/style/anti-human/`，外观页归入风格分类。同步三份 README、`docs/接口配置.md`、`docs/项目思想.md`、`docs/ROADMAP.md` 与中英文总览 SVG。
- 反人类皮肤在设置的五个分类页加入立绘彩蛋：立绘贴右下角并与窗口底边齐平，放大为原尺寸的 1.6 倍，可衬在设置文字与卡片下方；双击隐藏、再次双击同一区域恢复，插件页面不显示。
- 设置页「关于」新增「更新代理」下拉菜单：跟随系统代理（默认）、手动代理、直连，选择手动代理时显示代理地址输入框，支持 `http://`、`https://`、`socks4://`、`socks5://`，失焦或按回车保存。`AppSettings` 新增 `updateProxyMode` 与 `updateProxyUrl`，复用 `fiffel:get-app-settings` / `fiffel:update-app-settings` 通道；主进程在检查更新与开始下载前对 `electron-updater` 使用的 `electron-updater` 会话调用 `setProxy` 并关闭旧连接，手动模式未填地址时返回错误提示。三份 README、`docs/开发指南.md` 与 `docs/接口配置.md` 同步补充该设置。

### Changed

- 设置页左侧分类顺序调整：常规移到外观之前，默认打开常规；常规中的语言由分段选择器改为下拉菜单（`.set-select`），沿用各皮肤既有的 `select` 规则与主题令牌，箭头与选项面板同样读取皮肤变量。

### Fixed

- 修复设置页「关于」许可证行样式与其他行不一致的问题：由原生 `details` / `summary` 改为与其他项相同的 `.set-row` 结构，标题、字号与对齐方式保持一致，右侧使用 `ghost` 按钮切换展开与收起。
- 修复记账账户页底部导出按钮吸底条出现明显横条的问题：`.ledger-account-export` 去掉整行不透明底色并改为按按钮内容宽度右对齐，保留滚动时吸底可见，不再与页面背景形成色差横条。

## [0.3.6] - 2026-12-30

### Added

- 设置页「关于」在许可证下方新增使用限制说明：禁止 Claude 与 Anthropic 相关所有模型自动处理本软件。
- 设置页外观新增「字号」三档（小 / 中 / 大，默认中）：实现为 `html` 上的 CSS `zoom`（小 0.9、中不缩放、大 1.15），偏好键 `fiffel:font-scale`（值 `small` / `medium` / `large`），由 `src/renderer/src/prefs.ts` 的 `readFontScale` / `setFontScale` 读写并同步 `html[data-font-scale]`，首屏由 `scripts/build-skin-boot.mjs` 生成的 `src/renderer/index.html` 内联块同步该属性。
- 设置页常规新增「语言」四档（简体中文（默认）/ 繁體中文 / English / Français）：`Locale` 类型与 `LOCALES` 导出于 `src/shared/types.ts`，权威值为主进程 `AppSettings.locale`，复用既有 `fiffel:get-app-settings` / `fiffel:update-app-settings` 通道，没有新增 IPC；主进程文案走 `src/main/i18n.ts` 的 `t(key, params?)`，渲染层文案走 `src/renderer/src/i18n/` 的四份字典与 `useI18n()` / `translate()`，`localStorage` 的 `fiffel:locale` 仅作首屏同步读取的只读镜像；语言切换即时生效，托盘菜单在语言变化后由 `refreshTray()` 立即重建。
- 插件清单新增可选 `i18n` 字段（`Partial<Record<Locale, { name?, description?, portabilityDescription? }>>`，只放 `zh-TW` / `en` / `fr` 译文，清单 `name`、`description` 与 `portability.description` 仍为必填的简体中文基准）：`src/sdk/main.ts` 的 `defineManifest` 在加载期校验，未知语言键或非法字段抛错；渲染层经 `src/renderer/src/i18n/manifest.ts` 的 `localizeManifest(entry, locale)` 取展示文案，缺译文回落中文基准。插件内部界面文案与 prompt-vault 内置提示词种子不参与语言切换，保持简体中文。三份 README、`docs/开发指南.md`、`docs/接口配置.md`、`docs/工具插件开发规范.md` 与 `docs/皮肤插件开发指南.md` 同步补充字号、语言与清单 `i18n` 的说明。
- 新增 `docs/工具插件开发规范.md`：工具插件的目录与清单、权限与 `ctx` 能力、视图与样式契约、进程与协议、构建产物与验收清单。

### Changed

- 优化「深空」皮肤（`cosmos`）的背景装饰：星野改为细碎暗星与带光晕亮星的双层铺陈，星云层补入斜向尘带，轨道图重绘为带刻度环、测距圈与行星节点的细线图并叠加缓慢旋转的雷达扫掠，整体向内收进以避开右上边缘，主区星芒改为十字星与柔光核，页首底纹改为细线罗盘星，侧栏星环内侧补刻度圈，底色叠加细颗粒纹理；配色、字体、布局与其余控件样式不变。

### Fixed

- 修复「提示词」插件正文放大弹层被侧栏遮挡的问题：弹层由内联渲染改为 `createPortal(..., pluginPortalRoot('prompt-vault'))` 挂到 body 级容器，`position: fixed` 与 `z-index: 30` 不再受插件页容器层叠上下文限制；外观字号大档下弹层左缘不再被侧栏覆盖，弹层尺寸、插件样式作用域与遮罩关闭、按钮关闭、正文编辑、字数统计行为保持不变。
- 修复正式发布版关于页缺少许可证的问题：`package.json` 的 `build.files` 补入 `LICENSE`，打包后 `app.getAppPath()/LICENSE` 可被读取，源码模式与安装包均可展示许可证全文。

## [0.3.5] - 2026-12-30

### Added

- 设置页「关于」新增自动更新：始终显示「检查更新」按钮，点击后检查 GitHub Release 中的新版本；发现更新时弹出使用全局 `.modal` 样式的确认弹窗，展示最新版本与当前版本并提供「需要」「不需要」按钮，选择「需要」后自动下载完整安装包、显示下载进度、静默安装并重启应用；主进程由 `src/main/updater.ts` 基于 `electron-updater` 管理状态机，新增 `fiffel:update-state`、`fiffel:check-update`、`fiffel:start-update` 通道与状态推送事件 `fiffel:update-state-changed`，预加载与 `src/shared/types.ts` 同步补充 `UpdateState` 类型。
- 源码模式通过项目根目录的 `dev-app-update.yml` 使用与安装版一致的更新检查与安装流程，Windows 下同样可点击检查更新；更新弹窗的版本信息区使用皮肤主题令牌，可随皮肤样式变化。
- 检查更新与更新下载、安装失败改为可关闭的全局 `.modal` 弹窗，支持关闭按钮、点击遮罩与 Esc 关闭，并可由皮肤样式覆盖；主进程对网络与发布元数据错误做摘要整理，`latest.yml` 缺失等 404 错误转为可读中文提示，不再把长篇请求头和堆栈直接展示在页面上。
- 更新采用完整安装包下载，显式设置 `disableDifferentialDownload` 关闭 blockmap 差分；`package.json` 的 `build.publish` 固定 GitHub 仓库来源，发布工作流补充上传 `dist/latest.yml` 供客户端检查版本。

### Fixed

- 修复应用刚打开绘制阶段全屏显示框架默认深紫配色的问题：`scripts/build-skin-boot.mjs` 生成的首屏预置在写入 `data-skin` 后立即按 `fiffel-plugin://<id>/<entry.style>` 插入当前皮肤的样式表链接，使皮肤变量在首屏绘制前生效；`styles.css` 中三处框架默认变量块的选择器由 `:root` 改为 `:where(:root)`，皮肤 `[data-skin]` 规则在样式表注入顺序不同时仍优先于默认值，皮肤清单就绪后的 `applySkin` 仍按原逻辑接管换肤与错误处理。

## [0.3.4] - 2026-12-30

### Changed

- 插件源码目录改为两层分类结构：工具插件迁入 `plugins/tools/<id>/`，皮肤插件迁入 `plugins/skins/<id>/`，插件模板归入 `plugins/tools/_template/`；构建产物 `out/plugins/<id>/` 与用户插件目录 `userData/plugins/<id>/` 保持一层扁平，并同步三份 README、开发指南、接口配置、皮肤插件开发指南、项目思想、ROADMAP、决策记录、总览 SVG 与设计存档索引中的源码路径。
- 皮肤插件目录按设置页外观的浅色 / 深色 / 风格三类细分为 `plugins/skins/{light,dark,style}/<id>/`，扫描与构建改为按 `plugin.json` 递归发现而不写死分类目录名，构建产物 `out/plugins/<id>/` 与用户插件目录 `userData/plugins/<id>/` 仍为一层扁平，并同步三份 README、开发指南、皮肤插件开发指南、接口配置、项目思想、ROADMAP、决策记录与总览 SVG 中的皮肤源码路径。
- 中英文总览图 `docs/assets/fiffel-overview.svg` 与 `docs/assets/fiffel-overview-en.svg` 改用默认配色 token 重绘，皮肤一栏按浅色、深色、风格三组分类展示。
- 纸本皮肤（`paper`）主区底纹改为竖向帘纹的宣纸肌理 `paper.jpg`（`src/renderer/src/assets/`，构建时复制到 `out/plugins/paper/assets/`）：以 ambientCG Paper001（CC0）的纸纤维高频细节为底，去掉原贴图的大尺度斑驳，叠加细密连续的竖向帘纹与轻微纤维颗粒，整体亮度与对比度保持原强度；正片叠底压进略提亮的暖纸底，不干扰正文。
- 设置页外观的皮肤分类顺序调整：深色分类中「GitHub 深色」移到首位，顺序为 `github-dark`、`terminal`、`cosmos`。

### Fixed

- 修复外观页皮肤卡片的提示文字在带 `white-space: nowrap` 的皮肤按钮下溢出卡片边框的问题：`.skin-card-hint` 明确 `white-space: normal`，长提示按卡片宽度正常换行。
- 修复「蓝晒信使」皮肤外观页皮肤卡片文字紧贴外框的问题：卡片补上 8px 内边距，名称与提示文字与描边保持留白。

## [0.3.3] - 2026-12-30

### Added

- 新增浅色皮肤「澄璃」（`liquid-glass`）：以纯白 `#ffffff` 为底，叠加低浓度粉紫、薰衣草紫、蓝紫柔光与斜向雾带，使柔雾从侧栏与主面板下方经过，14 秒慢速流动且白色仍占主导；仅标题栏、侧栏、面板、表头、状态栏与弹窗菜单启用 `backdrop-filter`（`blur(28px) saturate(1.7)`），降低白色填充到 0.32–0.42 并补齐外圈灰紫细边、内圈白色高光与底缘内阴影，使毛玻璃在浅色底上可见；按钮、输入框、导航项与分段控件不再逐项开模糊，改用多层半透明渐变、亮边与投影呈现玻璃材质并降低 GPU 负载；主题色统一为低饱和灰紫/藕紫（`#75558b` / `#6b4c80`），清理未使用变量与残留蓝紫边框，归入外观页与皮肤插件管理的「浅色」分类。
- 新增深色皮肤「GitHub 深色」（`github-dark`）：参照 Primer Dark Default 设计令牌还原 `#0d1117` 画布、`#161b22` 面板、`#30363d` 描边、`#58a6ff` 蓝色强调、`#238636` 绿色主按钮与 `#f78166` 选中指示条，补齐全部 135 个必填变量与 60 个语义槽位，覆盖标题栏、侧栏导航、设置控件、表格表单与浮层交互状态，归入外观页「深色」分类。
- 新增风格皮肤「蓝晒信使」（`cyanotype`）：融合 Hermes Agent 的深蓝舞台、低饱和群青激活态（`#2b5a88`）、Oswald 窄体展示字体与 Mona Sans 正文字体、飞翼标识，以及 Anna Atkins 蓝晒图鉴的柔和普鲁士蓝底（`#1b314b`）与有机白色植物感光剪影背景（柔和径向色雾与疏密错落、旋转叠放的蕨叶海藻图版，无规整网格）；装饰色统一收敛在蓝色系内，仅保留记账收支与状态提示的固有语义色，移除光谱彩虹与装饰细线，完整定义全部 135 个必填变量与 60 个语义槽位，归入外观页与皮肤插件管理的「风格」分类。

### Removed

- 移除浅色皮肤「旋白」（`whirl`）插件目录、字符苹果动效组件与相关样式、挂载引用及文档登记；其原浅色分类位置由「澄璃」接替，内置皮肤总数调整为 8 套。
- 移除风格皮肤「冰霜」（`frost`）插件目录、风格分类顺序项与首屏预置引用，并同步三份 README、`docs/接口配置.md`、`docs/项目思想.md`、总览 SVG 与 `docs/皮肤插件开发指南.md` 中的登记；内置皮肤总数保持 8 套。

### Fixed

- 补齐四套内置皮肤在插件视图提示面板与表单区域的风格样式：`paper` 的 `.banner`/`.banner.info` 改为暖纸底、墨线发丝边与 2px 书签线，`pasture` 改为圆角纸卡、左侧色条与暖色硬投影，`terminal` 改为磷光暗槽与左缘亮色指示条，`cosmos` 改为仪器面板暗底与左侧刻度条；四套皮肤同时补上 `.field label` 聚焦态与面板内输入框、下拉框、文本域的底色、描边、悬停与聚焦样式。此前这些区域只在设置页内覆写或仅靠变量兜底，Inbox 管理的设置面板与导出目录条等插件视图区域会呈现框架默认外观。`plain`、`liquid-glass`、`github-dark`、`cyanotype` 已有完整的插件视图提示面板与表单样式，本次复核保持不变。

## [0.3.2] - 2026-12-29

### Added

- 新增 `docs/皮肤插件开发指南.md`：皮肤插件的构成与硬性规则、四组变量契约、外壳与插件视图的空间覆盖清单、质量标准、常见缺陷与规避、校验与验收步骤，附完整变量表、可填写的 `style.css` 骨架与覆盖自检脚本。
- 皮肤变量契约新增独立导出 `SKIN_REQUIRED_VARS`（81 个框架扩展变量）：皮肤样式必须定义 `THEME_VARS`（54 个）与 `SKIN_REQUIRED_VARS`（81 个）共 135 个变量，且全部位于皮肤根块 `[data-skin='<id>']` 或 `html[data-skin='<id>']` 内。新增 `scripts/theme-contract.mjs` 统一解析主题契约并审计皮肤变量，`check-plugins.mjs` 与 `build-plugins.mjs` 共用同一口径；规则 12 将缺失与位置不符判为 error，禁定义变量（`--density-*-delta`、`--drag-y`、`--plugin-prompt-vault-drag-bg`、`--plugin-webapp-rail-count-tracking`）给 warn；`--nav-tone` 移出禁定义清单，允许在元素级规则覆写。
- `fiffel-plugin:` 协议改为按清单 `entry.style` 放行插件根目录的单层 `.css` 样式文件（缺省 `style.css`），仍拒绝路径分隔符、`..`、绝对路径、盘符、百分号编码与非 `.css` 名称。

### Changed

- 设置页「工具管理」并入「插件」：内分「工具插件」（启用、重载、卸载与插件设置面板）与「皮肤插件」（按浅色、深色、风格分类）两个板块，工具列表不再重复显示。

### Fixed

- 皮肤切换改为原子换肤：新样式表 `load` 成功后才写入 `html[data-skin]`、移除旧样式表、持久化并同步窗口底色；`error` 或 8 秒超时则移除新样式表、保持当前皮肤并记录错误。皮肤清单未就绪时不调用 `applySkin`、不写 `data-skin`；没有可用皮肤时保持当前状态并记录错误，不再回退到 `plain`。旧皮肤键映射统一为 `light → paper`、`dark → terminal`、其他 → `plain`，首屏预置脚本 `scripts/build-skin-boot.mjs` 与运行时一致。
- 移除 `styles.css` 中按 7 个皮肤 id 硬编码的 `--nav-drag-bg` 块，`:root` 改为 `--nav-drag-bg: var(--panel-2)`，并新增 `--list-active-bar` 默认值 `inset 3px 0 0 var(--nav-accent, var(--pink))`；两者仍是皮肤必填项。
- 7 套内置皮肤在根块补齐全部 135 个必填变量：`--nav-drag-bg` 取原硬编码值，`--step-1`、`--titlebar-h`、`--nav-radius`、`--titlebar-glyph-weight`、`--titlebar-glyph-radius`、`--switch-radius`、`--tile-radius` 取当前生效值，其中 9 处从嵌套块提升到根块，外观零变化。
- 托盘右键菜单与设置页的「重启应用」在从源码构建目录运行时改为先静默执行 `scripts/rebuild-source.mjs` 重新构建 `out` 再重开新实例，避免只重开 Electron 而继续加载旧构建产物；构建失败时弹窗提示并保留当前应用。

## [0.3.1] - 2026-12-29

### Added

- 启动源探测脚本 `scripts/detect-launch.mjs`：读取源码版本与 `dist` 打包产物的版本、修改时间，输出版本匹配与产物新鲜度信息。
- GitHub Actions 发布工作流 `.github/workflows/release.yml`：推送 `v*` 标签或手动触发时校验标签与 `package.json` 版本一致，在 `windows-latest` 上构建并通过 electron-builder 生成 NSIS 安装包，计算 SHA256 后创建或更新 GitHub Release。
- `package.json` 新增 `build` 字段（electron-builder 配置）：产出 `Fiffel-<version>-win-x64-setup.exe`，附带 `bin/es.exe`。

### Changed

- Windows 启动脚本 `start.cmd` 每次运行都重新构建最新 `out` 产物，并在启动前退出残留的旧版 Fiffel 进程；不再自动选择 `dist` 打包版或回落到旧产物，构建失败时暂停报错。
- 设置外观页的皮肤选择改为「浅色、深色、风格」三个分段选项卡，并显示当前生效的皮肤名称。
- 三份 README 的打包产物路径改为占位写法，不再写死版本号。

## [0.3.0] - 2026-12-29

### Added

- Inbox 管理插件新增一键导出当前列表：在列表下方指定固定导出目录后，点击工具栏「导出列表」直接写入 `inbox-list-YYYYMMDD-HHMMSS.md`，内容为无序列表，每行一个 inbox 文件夹绝对路径，不含标题与统计，不弹窗。
- Inbox 管理插件新增内置排除规则：默认隐藏位于系统目录、依赖与缓存目录、临时目录下，以及目录名带 GUID、哈希串、版本号、备份或临时后缀与隐藏目录的 inbox 文件夹；可在列表下方关闭，界面可切换查看被排除项及其命中原因，被排除项不参与统计与导出。
- Inbox 管理插件设置新增 `exportDir`（导出目录绝对路径，空串为未设置）与 `excludeEnabled`（是否启用排除规则，默认开启），仍持久化于 `inbox-manager.settings.json`。
- 插件开发模板 `plugins/_template/`：包含最小 `plugin.json`、`main.ts` 与 `view.tsx`；以下划线开头的目录不参与构建、校验与加载。
- 校验脚本接入 `npm run`：新增 `npm run check:plugins`（`node scripts/check-plugins.mjs`）与 `npm run check`（先 `npm run typecheck` 再 `check:plugins`）。

### Changed

- 插件与框架解耦（阶段 0 至 6）：插件只通过公开 SDK `@fiffel/sdk/main`、`renderer`、`theme`、`paths` 与宿主交互，`plugin.json` 为插件唯一声明源，注册入口统一为 `defineManifest`、`definePlugin` 与 `defineHandler`，处理器入参类型由 `any` 收紧为 `unknown`。
- 样式解耦：原先写在 `styles.css` 与皮肤文件中的插件选择器迁回各插件目录；构建期为插件样式统一加上 `[data-plugin='<id>']` 作用域；皮肤按钮由排除名单改为显式基类；插件样式不得出现 `[data-skin]` 与 `!important`，只能引用 `src/sdk/theme.ts` 定义的契约变量。
- 能力与数据边界：`PluginContext` 暴露完整能力面，插件源码不得直接引入 `node:*` 与 `electron`；插件数据统一存放到 `userData/plugin-data/<id>/`，旧位置数据只复制不删除；密钥按插件命名空间隔离，格式为 `enc:v1:<id>:`；备份、占用统计与 `tbx://` 等自定义协议改为按插件声明遍历。
- 插件独立构建与运行时装卸：插件产物输出到 `out/plugins/<id>/`，共享模块输出到 `out/sdk/` 并通过 import map 共用同一实例；渲染层资源经 `fiffel-plugin:` 协议读取；用户目录插件存放于 `userData/plugins`，设置页新增「插件」分类，支持启用、禁用、重载与卸载。
- 插件进程隔离：插件主进程代码迁入 `utilityProcess`，`PluginContext` 改为 RPC 代理，消息契约见 `src/shared/plugin-rpc.ts`；权限校验与密钥仍由宿主执行，跨进程错误保留 `name` 与 `code`；默认单次调用超时 30 秒，可由 `manifest.timeoutMs` 覆盖，对话框类能力等待期间不计时，失败状态只保存在内存中。
- 皮肤成为插件的一种类型：七套内置皮肤迁入 `plugins/<id>/`，以 `kind: 'skin'` 声明；首屏皮肤预置由 `scripts/build-skin-boot.mjs` 生成，框架包不再包含皮肤样式。
- `xlsx` 由 `dependencies` 移至 `devDependencies`，随插件产物内联。
- 插件一致性检查脚本 `scripts/check-plugins.mjs` 在存在 error 级问题时以退出码 1 结束，仅有 warn 级问题时退出码 0。

## [0.2.0] - 2026-12-28

### Added

- 建立 `docs/` 文档体系：根目录 `README.md`（英文）、`docs/README.zh-CN.md`（简体中文）与 `docs/README.fr.md`（法文）三份说明及配图 `docs/assets/fiffel-overview*.svg`；新增 `docs/CHANGELOG.md`、`docs/ROADMAP.md`、`docs/项目思想.md`、`docs/开发指南.md`、`docs/接口配置.md`、`docs/决策记录.md`；历史设计文档归档到 `docs/设计/`。
- 扩展根目录 `AGENTS.md`，加入 Git 提交与推送约束、改动后的同步清单、禁止事项与写作约束。
- 设置页「数据」新增全局数据导入导出：可按插件开关选择导出范围，只导出插件数据、不导出只存在于本机的文件，导入前自动备份再整库覆盖。
- 开发指南补充插件 `portability` 声明与导入导出处理器规范。

### Changed

- 设置页拆分为外观、常规、工具管理、数据、关于五类，数据目录与存储占用归入「数据」，版本、运行环境与许可证归入「关于」。
- 设置页「数据」分类描述更新为涵盖数据目录、存储占用与导入导出。
- 外观新增紧凑程度三档（紧凑、普通、宽松），通过 `fiffel:density` 调整设置页行间距与侧边栏插件按钮间距，默认普通保持原有间距。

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
