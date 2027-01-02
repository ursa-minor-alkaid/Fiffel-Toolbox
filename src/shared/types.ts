/** 插件声明的可移植数据能力；未声明的插件不出现在设置的数据导入导出列表里 */
export interface PluginDataPortability {
  /** 导出处理器名：返回可跨机器迁移的纯数据 */
  export: string
  /** 导入处理器名：接收导出处理器产出的同一份数据；缺省表示只能导出 */
  import?: string
  /** 列表中展示的一句话说明 */
  description?: string
}

/** 插件可声明的能力权限；manifest.permissions 必填，未声明的能力一律拒绝 */
export type PluginPermission =
  | 'storage'
  | 'fs:own'
  | 'fs:any'
  | 'exec'
  | 'dialog'
  | 'secrets'
  | 'protocol'

export type PluginKind = 'tool' | 'skin'

/** 插件自带图标：lucide 名、SVG 源码或 data URI */
export type PluginIcon =
  | { type: 'lucide'; name: string }
  | { type: 'svg'; svg: string }
  | { type: 'dataUri'; uri: string }

/** 插件产物文件名，缺省为 main.cjs / view.js / style.css */
export interface PluginEntry {
  main: string
  view: string
  style?: string
}

/** 插件贡献的设置面板，export 为 view.js 中的具名导出名 */
export interface PluginSettingsContribution {
  title: string
  export: string
}

export type PluginSource = 'builtin' | 'user'

/** 界面语言：默认简体中文，可切繁体中文、英语、法语 */
export type Locale = 'zh-CN' | 'zh-TW' | 'en' | 'fr'

/** 宿主认可的语言列表，顺序即设置项展示顺序 */
export const LOCALES: readonly Locale[] = ['zh-CN', 'zh-TW', 'en', 'fr']

/** 清单里某一语言的译文；缺省字段回落到清单的 name / description */
export interface ManifestTranslation {
  name?: string
  description?: string
  /** 对应 portability.description 的译文 */
  portabilityDescription?: string
}

/** 清单多语言译文，键为 Locale；name 与 description 仍是必填的中文基准 */
export type ManifestTranslations = Partial<Record<Locale, ManifestTranslation>>

export interface PluginManifest {
  id: string
  name: string
  /** 侧边栏图标：字符串为框架内置图标名，对象为插件自带图标 */
  icon?: string | PluginIcon
  description?: string
  version?: string
  /** 插件类型，缺省为 tool */
  kind?: PluginKind
  /** 皮肤窗口底色（#rrggbb），缺省时渲染层回退到计算样式 */
  windowBg?: string
  /** 皮肤预览色块：底色、主描边、强调色 */
  swatch?: string[]
  /** 产物入口文件名，缺省见 PluginEntry */
  entry?: PluginEntry
  /** 插件贡献的设置面板 */
  settings?: PluginSettingsContribution
  /** 名称与描述的多语言译文，仅宿主界面使用，插件内部文案不参与 */
  i18n?: ManifestTranslations
  /** 需要在 app ready 之前以特权方式注册的自定义协议 */
  protocols?: PluginProtocol[]
  /** 可选；声明参与全局数据导入导出的处理器，未声明的插件不出现在列表里 */
  portability?: PluginDataPortability
  /** 插件需要的权限；必填，只放行已声明的能力，未声明的能力调用直接拒绝 */
  permissions?: PluginPermission[]
  /** 单次 handler 调用超时（毫秒），缺省 30000；含对话框或长探测的插件需要放宽 */
  timeoutMs?: number
}

/** 插件列表条目：清单字段 + 运行时状态，向后兼容既有 PluginManifest 字段 */
export interface PluginListEntry extends PluginManifest {
  kind: PluginKind
  entry: PluginEntry
  enabled: boolean
  source: PluginSource
  /** 运行期状态：子进程启动或调用失败时为 failed，仅内存态，不写入 disabledPlugins */
  status: 'ok' | 'failed'
  /** status 为 failed 时的错误摘要 */
  error?: string
}

export interface PluginProtocol {
  scheme: string
  standard?: boolean
  secure?: boolean
  supportFetchAPI?: boolean
  corsEnabled?: boolean
  stream?: boolean
  bypassCSP?: boolean
}

export interface ExecResult {
  stdout: string
  stderr: string
  code: number
}

export interface FileFilter {
  name: string
  extensions: string[]
}

export interface FileStat {
  size: number
  mtimeMs: number
  isDirectory: boolean
}

/** 插件在主进程侧可用的能力白名单 */
export interface PluginContext {
  storage: {
    get<T>(key: string, fallback: T): Promise<T>
    set(key: string, value: unknown): Promise<void>
    update<T extends Record<string, unknown>>(key: string, mutator: (current: T) => T): Promise<T>
  }
  fs: {
    /** 以下方法路径相对 plugin-data/<id>/；越界（..、绝对路径）抛错 */
    readText(rel: string): Promise<string>
    writeText(rel: string, text: string): Promise<void>
    readJson<T>(rel: string): Promise<T>
    writeJson(rel: string, value: unknown): Promise<void>
    exists(rel: string): Promise<boolean>
    list(rel: string): Promise<string[]>
    mkdir(rel: string): Promise<void>
    remove(rel: string): Promise<void>
    rename(from: string, to: string): Promise<void>
    copy(from: string, to: string): Promise<void>
    stat(rel: string): Promise<FileStat>
    readBytes(rel: string): Promise<Uint8Array<ArrayBuffer>>
    writeBytes(rel: string, bytes: Uint8Array): Promise<void>
    /** 以下方法需要 fs:any，参数为绝对路径 */
    readTextAt(abs: string): Promise<string>
    writeTextAt(abs: string, text: string): Promise<void>
    readBytesAt(abs: string): Promise<Uint8Array<ArrayBuffer>>
    writeBytesAt(abs: string, bytes: Uint8Array): Promise<void>
    listAt(abs: string): Promise<string[]>
    statAt(abs: string): Promise<FileStat>
    mkdirAt(abs: string): Promise<void>
    removeAt(abs: string): Promise<void>
    renameAt(from: string, to: string): Promise<void>
    copyAt(from: string, to: string): Promise<void>
    /** 历史数据只读访问，路径相对 userData（如 data/vault.vault.json、webapp-data）；新代码不得使用 */
    readLegacy(relToUserData: string): Promise<string | null>
    listLegacy(relToUserData: string): Promise<string[]>
    copyLegacyFile(relToUserData: string, relTarget: string): Promise<boolean>
    copyLegacyDir(relToUserData: string, relTarget: string): Promise<boolean>
    legacyMigrated(): Promise<boolean>
    markLegacyMigrated(): Promise<void>
  }
  secrets: {
    /** 是否可用：子进程启动时由宿主下发快照 */
    available(): boolean
    encrypt(plain: string): Promise<string>
    decrypt(cipher: string): Promise<string>
  }
  exec(file: string, args: string[], timeoutMs?: number): Promise<ExecResult>
  /** 需要 exec：启动外部程序且不等待结果；宿主侧执行，启动失败时抛错 */
  spawn(file: string, args: string[]): Promise<void>
  openPath(target: string): Promise<string>
  saveFile(defaultName: string, content: string, filters?: FileFilter[]): Promise<string | null>
  pickFile(filters?: FileFilter[]): Promise<string | null>
  pickDirectory(): Promise<string | null>
  /** 随机标识，替代 node:crypto 的 randomBytes */
  randomId(bytes?: number): string
  /** 插件数据目录绝对路径 */
  dataPath: string
  /** 应用根目录，用于定位随程序分发的外部工具 */
  appPath: string
}

export type PluginHandler = (args: unknown, ctx: PluginContext) => Promise<unknown> | unknown

/** 自定义协议处理函数，返回 Web Response */
export type ProtocolHandler = (request: Request, ctx: PluginContext) => Promise<Response>

/** 每个插件模块的约定导出：manifest + handlers */
export interface PluginMainModule {
  manifest: PluginManifest
  handlers: Record<string, PluginHandler>
  /** scheme 需同时出现在 manifest.protocols 中 */
  protocolHandlers?: Record<string, ProtocolHandler>
  lifecycle?: {
    onActivate?(ctx: PluginContext): void | Promise<void>
    onDeactivate?(ctx: PluginContext): void | Promise<void>
    onWindowClose?(ctx: PluginContext): void | Promise<void>
  }
}

/** 点关闭按钮时的行为：收进托盘或直接退出 */
export type CloseAction = 'tray' | 'quit'

/** 自动更新使用的网络模式：跟随系统代理、手动代理或直连 */
export type UpdateProxyMode = 'system' | 'manual' | 'direct'

/** 应用级设置，由主进程持久化：关闭窗口等行为要在渲染层参与之前就生效 */
export interface AppSettings {
  closeAction: CloseAction
  /** 被禁用的插件 id；禁用后不加载、不注册协议 */
  disabledPlugins: string[]
  /** 界面语言，默认 zh-CN；托盘与原生对话框在渲染层参与前就要用到 */
  locale: Locale
  /** 更新下载使用的代理模式，默认跟随系统代理 */
  updateProxyMode: UpdateProxyMode
  /** 手动代理地址，例如 http://127.0.0.1:7890；仅 manual 模式使用 */
  updateProxyUrl: string
  /** 主窗口是否始终置顶，默认 false */
  alwaysOnTop: boolean
  /** 是否启用硬件加速，默认 true；关闭后重启生效 */
  hardwareAcceleration: boolean
  /** 启动时是否自动检查更新，默认 true */
  updateAutoCheck: boolean
}

export interface LoginItemState {
  openAtLogin: boolean
}

/** 存储占用按一个文件或一个子目录汇总 */
export interface StorageEntry {
  /** 相对用户数据目录的展示名，如 data/example.json */
  name: string
  bytes: number
}

/** 存储空间总览：宿主与全部插件数据合计，以及数据所在磁盘容量 */
export interface StorageSummary {
  /** 用户数据目录整体占用（宿主文件与 plugin-data 下全部插件数据） */
  appBytes: number
  /** 宿主占用：用户数据目录中除 plugin-data 外的文件（含浏览器缓存） */
  hostBytes: number
  /** 全部插件数据占用：plugin-data 下所有子项合计 */
  pluginBytes: number
  /** 数据所在磁盘总容量；读取失败为 0 */
  diskTotal: number
  /** 数据所在磁盘可用容量；读取失败为 0 */
  diskFree: number
}

export interface AppInfo {
  name: string
  version: string
  electron: string
  chrome: string
  node: string
  platform: string
  dataPath: string
  /** 应用根目录 LICENSE 全文，读取失败为空字符串 */
  license: string
}

/** 自动更新流程阶段 */
export type UpdatePhase =
  | 'idle'
  | 'unsupported'
  | 'checking'
  | 'up-to-date'
  | 'available'
  | 'downloading'
  | 'downloaded'
  | 'installing'
  | 'error'

/** 主进程持有的更新状态，通过 IPC 同步给关于页 */
export interface UpdateState {
  phase: UpdatePhase
  /** 检测到的新版本号，未检测到或尚未检查时为 null */
  version: string | null
  /** 失败原因，仅 error 与 unsupported 阶段非空 */
  error: string | null
  /** 失败发生的步骤，决定界面提供重新检查还是重试下载 */
  failedAt: 'check' | 'download' | 'install' | null
  /** 下载进度百分比，0 到 100 */
  percent: number
  /** 已下载字节数 */
  transferred: number
  /** 安装包总字节数，未知时为 0 */
  total: number
  /** 本次检查是否由启动时的自动检查触发，默认 false */
  auto: boolean
}

/** 设置页数据导入导出列表中的插件条目 */
export interface PortablePluginInfo {
  pluginId: string
  name: string
  description: string
  canImport: boolean
}

/** 全局数据导出选项 */
export interface DataExportOptions {
  /** API 配置导出时是否包含明文密钥，默认 false */
  includeSecrets?: boolean
}

export interface DataExportResult {
  filePath: string
  exportedAt: string
  /** 实际写入文件的插件 */
  plugins: { pluginId: string; name: string }[]
  /** 本次未写入的插件及原因（如导出处理器返回空） */
  skipped: { pluginId: string; name: string; reason: string }[]
}

export interface DataImportPreview {
  filePath: string
  exportedAt: string
  schemaVersion: number
  plugins: {
    pluginId: string
    name: string
    /** 当前版本是否声明了导入能力 */
    importable: boolean
    reason?: string
  }[]
}

export interface DataImportResult {
  filePath: string
  /** 导入前自动备份目录，取消或无内容时为 null */
  backupDir: string | null
  results: { pluginId: string; name: string; ok: boolean; message?: string }[]
}

/** 资源占用里的进程归类 */
export type ResourceProcessType = 'main' | 'gpu' | 'renderer' | 'utility' | 'other'

export interface ResourceProcessEntry {
  type: ResourceProcessType
  /** 该类的进程数 */
  count: number
  /** 已归一化到整机的 CPU 占比（0 到 100） */
  cpuPercent: number
  memoryBytes: number
}

export interface ResourceUsage {
  sampledAt: number
  /** 整机口径的 CPU 占比（0 到 100），即各进程合计除以逻辑核数 */
  cpuPercent: number
  /** 应用全部进程工作集合计（字节） */
  memoryBytes: number
  /** 占系统总内存的百分比（0 到 100） */
  memoryPercent: number
  /** 逻辑核数 */
  cores: number
  /** 系统总内存（字节） */
  systemMemoryBytes: number
  processes: ResourceProcessEntry[]
}
