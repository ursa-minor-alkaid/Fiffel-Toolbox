/**
 * 语音备忘录插件内部类型：主进程（main.ts / store.ts）与视图（view.tsx）共用。
 * 约定：所有 id 都是相对数据目录的 POSIX 路径（用 / 分隔），不含首尾斜杠。
 */

export type NodeKind = 'memo' | 'folder'

export interface FolderNode {
  kind: 'folder'
  /** 文件夹 id：相对数据目录的路径，如 "工作" 或 "工作/2027" */
  id: string
  name: string
  /** 父文件夹 id；null 表示直接位于数据目录根部 */
  parentId: string | null
  /** 同一父容器内的排序权重，越小越靠前 */
  order: number
  createdAt: string
  updatedAt: string
}

export interface MemoNode {
  kind: 'memo'
  /** 备忘录 id：相对数据目录的路径，含 .md 扩展名，如 "工作/周会.md" */
  id: string
  title: string
  /** 所在文件夹 id；null 表示直接位于数据目录根部 */
  folderId: string | null
  /** 同一父容器内的排序权重，越小越靠前 */
  order: number
  createdAt: string
  updatedAt: string
  /** 上次读取或写入时的文件 mtimeMs，用于外部修改保护 */
  mtimeMs: number
}

export interface UnparsedFile {
  /** 相对数据目录的 POSIX 路径 */
  path: string
  /** 无法解析的原因，用于界面提示 */
  reason: string
}

export interface StateSnapshot {
  /** 当前生效的数据目录绝对路径 */
  dataDir: string
  /** true 表示使用自定义数据目录，false 表示框架默认目录 */
  dataDirCustom: boolean
  /** 自定义位置不可用而回退时，原自定义目录的绝对路径；位置可用时为 null */
  dataDirFallbackFrom: string | null
  folders: FolderNode[]
  memos: MemoNode[]
  /** front-matter 或结构无法解析、保留未动的文件 */
  unparsed: UnparsedFile[]
  /** 导出目录；未设置时为 null */
  exportDir: string | null
  keyConfigured: boolean
  encryptionAvailable: boolean
  /** 单次录音上限（秒） */
  maxRecordSeconds: number
  /** 临近上限时开始提示的秒数 */
  warnRecordSeconds: number
}

export interface MemoDetail {
  id: string
  title: string
  content: string
  mtimeMs: number
  createdAt: string
  updatedAt: string
}

/** 结构类操作（新建、改名、删除、移动、排序）的统一返回 */
export interface MutationResult {
  snapshot: StateSnapshot
  /** 新建或被移动、改名后的条目 id；删除类操作不返回 */
  id?: string
}

export interface UpdateMemoResult {
  /** true 表示磁盘上的文件已被外部修改，本次未写入 */
  conflict: boolean
  /** 写入成功时为写入后的 mtimeMs；冲突时为磁盘当前 mtimeMs */
  mtimeMs: number
  updatedAt: string
  /** conflict 为 true 时给出磁盘上的当前标题与正文 */
  diskTitle?: string
  diskContent?: string
}

export interface DeleteFolderPreview {
  memos: number
  folders: number
}

export interface ExportItem {
  kind: NodeKind
  id: string
}

export interface ExportResult {
  kind: 'markdown' | 'zip'
  /** 实际写入的绝对路径 */
  paths: string[]
  memoCount: number
  folderCount: number
}

export interface TranscribeResult {
  text: string
  durationMs: number
}

export interface KeyStatus {
  keyConfigured: boolean
  encryptionAvailable: boolean
}

export interface KeyCheckResult {
  ok: boolean
  message: string
}

/** 参与宿主全局数据导入导出的载荷：纯数据，不含任何本机绝对路径 */
export interface PortablePayload {
  version: 1
  folders: Array<{
    path: string
    order: number
    createdAt: string
    updatedAt: string
  }>
  memos: Array<{
    path: string
    title: string
    order: number
    createdAt: string
    updatedAt: string
    content: string
  }>
  /** 仅在宿主明确要求含密钥时出现 */
  apiKey?: string
}

/** 单次录音上限与提示阈值（秒），主进程与视图共用 */
export const MAX_RECORD_SECONDS = 120
export const WARN_RECORD_SECONDS = 110

/** 自定义数据目录下固定套的专用子目录名 */
export const DATA_DIR_SUBDIR = 'voice-memo'

/** 文件夹排序元数据文件名（仅在需要自定义顺序时创建，导出时跳过） */
export const FOLDER_META_FILE = '.folder.json'
