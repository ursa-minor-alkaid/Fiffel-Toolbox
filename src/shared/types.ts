/** 插件声明的可移植数据能力；未声明的插件不出现在设置的数据导入导出列表里 */
export interface PluginDataPortability {
  /** 导出处理器名：返回可跨机器迁移的纯数据 */
  export: string
  /** 导入处理器名：接收导出处理器产出的同一份数据；缺省表示只能导出 */
  import?: string
  /** 列表中展示的一句话说明 */
  description?: string
}

export interface PluginManifest {
  id: string
  name: string
  /** 侧边栏图标名，取值见 renderer/src/icons.ts 的 PLUGIN_ICONS */
  icon?: string
  description?: string
  version?: string
  /** 需要在 app ready 之前以特权方式注册的自定义协议 */
  protocols?: PluginProtocol[]
  /** 可选；声明参与全局数据导入导出的处理器，未声明的插件不出现在列表里 */
  portability?: PluginDataPortability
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

/** 插件在主进程侧可用的能力白名单 */
export interface PluginContext {
  storage: {
    get<T>(key: string, fallback: T): Promise<T>
    set(key: string, value: unknown): Promise<void>
  }
  secrets: {
    available(): boolean
    encrypt(plain: string): string
    decrypt(cipher: string): string
  }
  exec(file: string, args: string[], timeoutMs?: number): Promise<ExecResult>
  openPath(target: string): Promise<string>
  saveFile(
    defaultName: string,
    content: string,
    filters?: { name: string; extensions: string[] }[]
  ): Promise<string | null>
  pickFile(filters?: { name: string; extensions: string[] }[]): Promise<string | null>
  pickDirectory(): Promise<string | null>
  userDataPath: string
  /** 应用根目录，用于定位随程序分发的外部工具 */
  appPath: string
}

export type PluginHandler = (args: any, ctx: PluginContext) => Promise<unknown> | unknown

/** 自定义协议处理函数，返回 Web Response */
export type ProtocolHandler = (request: Request, ctx: PluginContext) => Promise<Response>

/** 每个插件模块的约定导出：manifest + handlers */
export interface PluginMainModule {
  manifest: PluginManifest
  handlers: Record<string, PluginHandler>
  /** scheme 需同时出现在 manifest.protocols 中 */
  protocolHandlers?: Record<string, ProtocolHandler>
}

/** 点关闭按钮时的行为：收进托盘或直接退出 */
export type CloseAction = 'tray' | 'quit'

/** 应用级设置，由主进程持久化：关闭窗口等行为要在渲染层参与之前就生效 */
export interface AppSettings {
  closeAction: CloseAction
}

export interface LoginItemState {
  openAtLogin: boolean
}

/** 存储占用按一个文件或一个子目录汇总 */
export interface StorageEntry {
  /** 相对用户数据目录的展示名，如 data/ledger.ledger.txns.json */
  name: string
  bytes: number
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

/** 设置页数据导入导出列表中的插件条目 */
export interface PortablePluginInfo {
  pluginId: string
  name: string
  description: string
  canImport: boolean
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
