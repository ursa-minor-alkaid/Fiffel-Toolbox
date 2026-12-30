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
