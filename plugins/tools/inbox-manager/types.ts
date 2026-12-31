export interface InboxRow {
  path: string
  drive: string
  name: string
  modified: number
  fileCount: number | null
  totalSize: number | null
  note: string
  pinned: boolean
}

export interface InboxSettings {
  esPath: string
  exactMatch: boolean
  extraRoots: string[]
  exportDir: string
  excludeEnabled: boolean
  treeExportDir: string
  treeExcludeEnabled: boolean
}

/** 命中内置排除规则的目录，reason 为中文原因 */
export interface ExcludedRow {
  path: string
  drive: string
  name: string
  reason: string
}

export interface ExportResult {
  ok: boolean
  path: string | null
  count: number
  message: string
}

export interface DiagnoseResult {
  ok: boolean
  esPath: string
  version: string
  message: string
  code?: number
  kind?: 'ipc' | 'other' | 'timeout'
  canStartEverything?: boolean
}

export interface SearchResult {
  rows: InboxRow[]
  source: 'everything' | 'fallback'
  message: string
  esPath: string
  esError?: 'ipc' | 'missing' | 'other' | 'timeout'
  esCode?: number
  canStartEverything?: boolean
  excluded?: ExcludedRow[]
  excludeEnabled?: boolean
}

export interface StartEverythingResult {
  ok: boolean
  path?: string
  message: string
}

export type TreeOverrideMode = 'include' | 'exclude'

export interface DriveItem {
  letter: string
  root: string
}

export interface DrivesResult {
  drives: DriveItem[]
}

export interface TreeDirItem {
  name: string
  path: string
  /** 内置排除规则的原始命中原因，不受开关与手动覆盖影响；未命中为 null */
  ruleReason: string | null
  /** 该路径的手动覆盖，null 表示无覆盖 */
  override: TreeOverrideMode | null
  /** 综合规则、开关与覆盖后的最终结论：被排除时为中文原因，否则为 null */
  excluded: string | null
}

export interface TreeDirsResult {
  items: TreeDirItem[]
  /** 目录内文件夹数超过返回上限时为 true */
  truncated: boolean
  /** 扫描到的文件夹总数 */
  total: number
}

export interface TreeOverridesResult {
  overrides: Record<string, TreeOverrideMode>
}

export interface TreeMarkdownResult {
  ok: boolean
  markdown: string
  /** 写入 markdown 的文件夹数量，不含根自身 */
  count: number
  /** 达到节点总量上限被截断时为 true */
  truncated: boolean
  message: string
}

export interface TreeWriteResult {
  ok: boolean
  path: string | null
  message: string
}
