import {
  defineHandler,
  defineManifest,
  definePlugin,
  expectArray,
  expectBoolean,
  expectNumber,
  expectObject,
  expectString
} from '@fiffel/sdk/main'
import type { PluginContext, PluginHandler } from '@fiffel/sdk/main'
import manifestJson from './plugin.json'
import type {
  InboxRow,
  InboxSettings,
  DiagnoseResult,
  SearchResult,
  StartEverythingResult,
  ExcludedRow,
  ExportResult
} from './types'
import { basename, dirname, isAbsolute, joinPath } from '@fiffel/sdk/paths'

const manifest = defineManifest(manifestJson)

const ES_CANDIDATES = [
  'C:\\Program Files\\Everything\\es.exe',
  'C:\\Program Files (x86)\\Everything\\es.exe',
  'C:\\Program Files\\Everything\\cli\\es.exe'
]

const DEFAULT_SETTINGS: InboxSettings = {
  esPath: '',
  exactMatch: true,
  extraRoots: [],
  exportDir: '',
  excludeEnabled: true
}

type MetaMap = Record<string, { note: string; pinned: boolean }>

const normalizeKey = (p: string): string => p.replace(/[\\/]+$/, '').toLowerCase()

/** 内置排除规则按小写段名匹配，值用于生成界面展示的原因文案 */
const SYSTEM_SEGMENTS: Record<string, string> = {
  windows: 'Windows',
  'program files': 'Program Files',
  'program files (x86)': 'Program Files (x86)',
  programdata: 'ProgramData',
  appdata: 'AppData',
  'application data': 'Application Data',
  'local settings': 'Local Settings',
  '$recycle.bin': '$Recycle.Bin',
  'system volume information': 'System Volume Information',
  recovery: 'Recovery',
  perflogs: 'PerfLogs'
}

const CACHE_SEGMENTS: Record<string, string> = {
  node_modules: 'node_modules',
  '.git': '.git',
  '.svn': '.svn',
  '.hg': '.hg',
  '.cache': '.cache',
  '.npm': '.npm',
  '.pnpm-store': '.pnpm-store',
  '.yarn': '.yarn',
  '.gradle': '.gradle',
  '.m2': '.m2',
  '.nuget': '.nuget',
  'site-packages': 'site-packages',
  __pycache__: '__pycache__'
}

const TEMP_SEGMENTS: Record<string, string> = {
  temp: 'Temp',
  tmp: 'Tmp'
}

const GUID_PATTERN = /{?[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}}?/
const HASH_PATTERN = /[0-9a-f]{8,}/
const VERSION_PATTERN = /\d+\.\d+(?:\.\d+)*/
const BACKUP_SUFFIX_PATTERN = /\.(bak|tmp|old|cache|dat|log)$/

/** 内置排除规则：按路径段与目录名特征保守判定，命中返回中文原因，未命中返回 null */
export function matchExcludeRule(absPath: string): string | null {
  if (typeof absPath !== 'string' || !absPath.trim()) return null
  const segments = absPath.split(/[\\/]+/).filter(Boolean)
  if (!segments.length) return null
  for (const segment of segments) {
    const lower = segment.toLowerCase()
    const system = SYSTEM_SEGMENTS[lower]
    if (system) return `系统目录（${system}）`
    const cache = CACHE_SEGMENTS[lower]
    if (cache) return `依赖或缓存目录（${cache}）`
    const temp = TEMP_SEGMENTS[lower]
    if (temp) return `临时目录（${temp}）`
  }
  const name = segments[segments.length - 1].toLowerCase()
  if (name.startsWith('.')) return '隐藏目录'
  if (GUID_PATTERN.test(name)) return '软件生成名称（GUID）'
  if (HASH_PATTERN.test(name)) return '软件生成名称（哈希串）'
  if (VERSION_PATTERN.test(name)) return '软件生成名称（版本号）'
  if (BACKUP_SUFFIX_PATTERN.test(name)) return '软件生成名称（备份或临时后缀）'
  return null
}

/** 设置里的 esPath 只接受真实存在的 es.exe，非法时跳过并回退自动探测 */
async function isTrustedEsPath(ctx: PluginContext, candidate: unknown): Promise<boolean> {
  if (typeof candidate !== 'string' || !candidate) return false
  if (!isAbsolute(candidate)) return false
  if (basename(candidate).toLowerCase() !== 'es.exe') return false
  try {
    const stat = await ctx.fs.statAt(candidate)
    return !stat.isDirectory
  } catch {
    return false
  }
}

async function resolveEs(ctx: PluginContext): Promise<string | null> {
  const settings = await ctx.storage.get<InboxSettings>('settings', DEFAULT_SETTINGS)
  const bundled = [
    joinPath(ctx.appPath, 'bin', 'es.exe'),
    joinPath(dirname(process.execPath), 'bin', 'es.exe')
  ]
  const candidates: string[] = []
  if (await isTrustedEsPath(ctx, settings.esPath)) candidates.push(settings.esPath)
  candidates.push('es.exe', ...ES_CANDIDATES, ...bundled)
  for (const candidate of candidates) {
    const probe = await ctx.exec(candidate, ['-version'], 5000)
    if (probe.code === 0) return candidate
  }
  return null
}

type EsFailureKind = 'ipc' | 'missing' | 'other' | 'timeout'

interface EsFailure {
  kind: EsFailureKind
  detail: string
}

const firstLine = (text: string): string => {
  const line = text.split(/\r?\n/).map((s) => s.trim()).find(Boolean) ?? ''
  return line.slice(0, 120)
}

/** 判定 es 查询失败原因：退出码 8 或 stderr/stdout 出现 IPC not found 视为 Everything 客户端未运行；耗时接近超时阈值视为查询超时 */
function classifyEsFailure(
  esPath: string | null,
  code: number,
  stderr: string,
  stdout: string,
  elapsedMs?: number,
  timeoutMs?: number
): EsFailure {
  if (!esPath) return { kind: 'missing', detail: '' }
  const combined = `${stderr}\n${stdout}`
  const detail = firstLine(stderr) || firstLine(stdout)
  if (code === 8 || /Error 8|IPC not found/i.test(combined)) {
    return { kind: 'ipc', detail: detail || 'Error 8' }
  }
  if (
    code !== 0 &&
    elapsedMs !== undefined &&
    timeoutMs !== undefined &&
    elapsedMs >= timeoutMs - 200
  ) {
    return { kind: 'timeout', detail }
  }
  return { kind: 'other', detail }
}

/** 按常见安装位置定位 Everything 客户端可执行文件，找不到返回 null */
async function findEverythingExe(ctx: PluginContext, esPath: string | null): Promise<string | null> {
  const candidates: string[] = []
  const programFiles = process.env['ProgramFiles']
  const programFilesX86 = process.env['ProgramFiles(x86)']
  const localAppData = process.env['LOCALAPPDATA']
  if (programFiles) candidates.push(joinPath(programFiles, 'Everything', 'Everything.exe'))
  if (programFilesX86) {
    candidates.push(joinPath(programFilesX86, 'Everything', 'Everything.exe'))
  }
  if (localAppData) candidates.push(joinPath(localAppData, 'Everything', 'Everything.exe'))
  if (esPath && isAbsolute(esPath)) {
    candidates.push(joinPath(dirname(esPath), 'Everything.exe'))
  }
  for (const candidate of candidates) {
    try {
      await ctx.fs.statAt(candidate)
      return candidate
    } catch {
      /* 该候选不存在，继续 */
    }
  }
  return null
}

function toRow(absolute: string, meta: MetaMap): InboxRow {
  const trimmed = absolute.replace(/[\\/]+$/, '')
  const m = meta[normalizeKey(trimmed)]
  return {
    path: trimmed,
    drive: trimmed.slice(0, 2).toUpperCase(),
    name: trimmed.split(/[\\/]/).pop() ?? trimmed,
    modified: 0,
    fileCount: null,
    totalSize: null,
    note: m?.note ?? '',
    pinned: m?.pinned ?? false
  }
}

/** 降级扫描：递归找指定名字的目录，跳过符号链接避免成环 */
async function deepScan(
  ctx: PluginContext,
  root: string,
  targetName: string,
  maxDepth = 12
): Promise<string[]> {
  const found: string[] = []
  const stack: { dir: string; depth: number }[] = [{ dir: root, depth: 0 }]

  while (stack.length) {
    const { dir, depth } = stack.pop()!
    let names: string[]
    try {
      names = await ctx.fs.listAt(dir)
    } catch {
      continue
    }
    for (const name of names) {
      const full = `${dir}\\${name}`
      let isDirectory = false
      try {
        isDirectory = (await ctx.fs.statAt(full)).isDirectory
      } catch {
        continue
      }
      if (!isDirectory) continue
      if (name.toLowerCase() === targetName) {
        found.push(full)
        continue
      }
      if (depth < maxDepth) stack.push({ dir: full, depth: depth + 1 })
    }
  }
  return found
}

/** 统计文件数与总字节，单条权限错误只跳过该文件 */
async function folderStats(
  ctx: PluginContext,
  target: string,
  maxEntries = 200_000
): Promise<{ count: number; size: number }> {
  let count = 0
  let size = 0
  const stack = [target]

  while (stack.length) {
    const dir = stack.pop()!
    let names: string[]
    try {
      names = await ctx.fs.listAt(dir)
    } catch {
      continue
    }
    for (const name of names) {
      if (count >= maxEntries) return { count, size }
      const full = `${dir}\\${name}`
      try {
        const info = await ctx.fs.statAt(full)
        if (info.isDirectory) {
          stack.push(full)
        } else {
          count += 1
          size += info.size
        }
      } catch {
        /* 无权访问，跳过该条目 */
      }
    }
  }
  return { count, size }
}

/** 导出文件只包含无序列表，每行一个绝对路径，忽略空项 */
export function buildExportMarkdown(paths: string[]): string {
  const items = (Array.isArray(paths) ? paths : [])
    .filter((item): item is string => typeof item === 'string')
    .map((item) => item.trim())
    .filter(Boolean)
  if (!items.length) return ''
  return `${items.map((item) => `- ${item}`).join('\n')}\n`
}

/** 本机时间戳 YYYYMMDD-HHMMSS，用于导出文件名 */
function exportStamp(now = new Date()): string {
  const pad = (n: number): string => String(n).padStart(2, '0')
  const date = `${now.getFullYear()}${pad(now.getMonth() + 1)}${pad(now.getDate())}`
  const time = `${pad(now.getHours())}${pad(now.getMinutes())}${pad(now.getSeconds())}`
  return `${date}-${time}`
}

/** 同名已存在时依次追加 -2、-3，保留 -100 之后的毫秒回退 */
async function uniqueExportTarget(ctx: PluginContext, directory: string): Promise<string> {
  const base = `inbox-list-${exportStamp()}`
  for (let index = 1; index <= 100; index += 1) {
    const name = index === 1 ? `${base}.md` : `${base}-${index}.md`
    const target = joinPath(directory, name)
    try {
      await ctx.fs.statAt(target)
    } catch {
      return target
    }
  }
  return joinPath(directory, `${base}-${Date.now()}.md`)
}

/** 校验允许空字符串的文本字段 */
function expectText(value: unknown, label: string): string {
  if (typeof value !== 'string') throw new Error(`${label} 必须是字符串`)
  return value
}

function parsePathOnly(raw: unknown, method: string): { path: string } {
  const label = `inbox-manager.${method} 入参`
  const input = expectObject(raw, label)
  return { path: expectString(input.path, `${label}.path`) }
}

interface SetSettingsInput {
  esPath?: string
  exactMatch?: boolean
  extraRoots?: string[]
  exportDir?: string
  excludeEnabled?: boolean
}

function parseSetSettingsInput(raw: unknown): SetSettingsInput {
  const label = 'inbox-manager.setSettings 入参'
  const input: Record<string, unknown> =
    raw === undefined || raw === null ? {} : expectObject(raw, label)
  const result: SetSettingsInput = {}
  if (input.esPath !== undefined && input.esPath !== null) {
    result.esPath = expectText(input.esPath, `${label}.esPath`)
  }
  if (input.exactMatch !== undefined && input.exactMatch !== null) {
    result.exactMatch = expectBoolean(input.exactMatch, `${label}.exactMatch`)
  }
  if (input.extraRoots !== undefined && input.extraRoots !== null) {
    result.extraRoots = expectArray(input.extraRoots, `${label}.extraRoots`).map(
      (item, index) => expectText(item, `${label}.extraRoots[${index}]`)
    )
  }
  if (input.exportDir !== undefined && input.exportDir !== null) {
    result.exportDir = expectText(input.exportDir, `${label}.exportDir`)
  }
  if (input.excludeEnabled !== undefined && input.excludeEnabled !== null) {
    result.excludeEnabled = expectBoolean(input.excludeEnabled, `${label}.excludeEnabled`)
  }
  return result
}

function parseSearchInput(raw: unknown): { exact: boolean } {
  const label = 'inbox-manager.search 入参'
  const input: Record<string, unknown> =
    raw === undefined || raw === null ? {} : expectObject(raw, label)
  return {
    exact: input.exact === undefined ? true : expectBoolean(input.exact, `${label}.exact`)
  }
}

function parseExportMarkdownInput(raw: unknown): { paths: string[] } {
  const label = 'inbox-manager.exportMarkdown 入参'
  if (raw === undefined || raw === null) return { paths: [] }
  const input = expectObject(raw, label)
  if (input.paths === undefined || input.paths === null) return { paths: [] }
  const list = expectArray(input.paths, `${label}.paths`)
  return {
    paths: list.map((item, index) => expectText(item, `${label}.paths[${index}]`))
  }
}

function parseListEntriesInput(raw: unknown): { path: string; limit: number } {
  const label = 'inbox-manager.listEntries 入参'
  const input = expectObject(raw, label)
  const limit = input.limit === undefined ? 50 : expectNumber(input.limit, `${label}.limit`)
  return { path: expectString(input.path, `${label}.path`), limit }
}

function parseSetNoteInput(raw: unknown): { path: string; note: string } {
  const label = 'inbox-manager.setNote 入参'
  const input = expectObject(raw, label)
  return {
    path: expectString(input.path, `${label}.path`),
    note: expectText(input.note, `${label}.note`)
  }
}

function parseSetPinnedInput(raw: unknown): { path: string; pinned: boolean } {
  const label = 'inbox-manager.setPinned 入参'
  const input = expectObject(raw, label)
  return {
    path: expectString(input.path, `${label}.path`),
    pinned: expectBoolean(input.pinned, `${label}.pinned`)
  }
}

const handlers: Record<string, PluginHandler> = {
    async diagnose(_args, ctx): Promise<DiagnoseResult> {
      const esPath = await resolveEs(ctx)
      if (!esPath) {
        return {
          ok: false,
          esPath: '',
          version: '',
          message:
            '未找到 es.exe。Everything 已安装但命令行工具需单独下载，下载后放入 PATH 或在下方指定完整路径。'
        }
      }
      const probe = await ctx.exec(esPath, ['-version'], 5000)
      const version = probe.code === 0 ? probe.stdout.trim() : ''
      const queryTimeoutMs = 10000
      const queryStartedAt = Date.now()
      const query = await ctx.exec(esPath, ['-n', '1', 'folder:', 'inbox'], queryTimeoutMs)
      const queryElapsedMs = Date.now() - queryStartedAt
      if (query.code === 0) {
        return { ok: true, esPath, version, message: 'Everything 可用（IPC 连通）' }
      }
      const failure = classifyEsFailure(
        esPath,
        query.code,
        query.stderr ?? '',
        query.stdout ?? '',
        queryElapsedMs,
        queryTimeoutMs
      )
      const canStartEverything = Boolean(await findEverythingExe(ctx, esPath))
      const seconds = Math.round(queryTimeoutMs / 1000)
      const message =
        failure.kind === 'ipc'
          ? 'es.exe 可执行，但当前会话里没有运行 Everything 客户端，IPC 不可用。'
          : failure.kind === 'timeout'
            ? `Everything 查询超时（${seconds} 秒内没有返回），客户端可能正在建立索引。`
            : `Everything 查询失败（退出码 ${query.code}${failure.detail ? `：${failure.detail}` : ''}）。`
      return {
        ok: false,
        esPath,
        version,
        code: query.code,
        kind:
          failure.kind === 'ipc' ? 'ipc' : failure.kind === 'timeout' ? 'timeout' : 'other',
        canStartEverything,
        message
      }
    },

    async getSettings(_args, ctx): Promise<InboxSettings> {
      return ctx.storage.get<InboxSettings>('settings', DEFAULT_SETTINGS)
    },

    setSettings: defineHandler({
      input: parseSetSettingsInput,
      run: async (input, ctx): Promise<InboxSettings> => {
        const current = await ctx.storage.get<InboxSettings>('settings', DEFAULT_SETTINGS)
        const rawExportDir = input.exportDir ? input.exportDir.trim() : ''
        const exportDir = rawExportDir && isAbsolute(rawExportDir) ? rawExportDir : ''
        const excludeEnabled =
          input.excludeEnabled !== undefined
            ? input.excludeEnabled
            : typeof current?.excludeEnabled === 'boolean'
              ? current.excludeEnabled
              : DEFAULT_SETTINGS.excludeEnabled
        const merged: InboxSettings = {
          esPath: input.esPath ?? DEFAULT_SETTINGS.esPath,
          exactMatch: input.exactMatch ?? DEFAULT_SETTINGS.exactMatch,
          extraRoots: input.extraRoots ?? DEFAULT_SETTINGS.extraRoots,
          exportDir,
          excludeEnabled
        }
        await ctx.storage.set('settings', merged)
        return merged
      }
    }),

    search: defineHandler({
      input: parseSearchInput,
      run: async ({ exact }, ctx): Promise<SearchResult> => {
        const meta = await ctx.storage.get<MetaMap>('meta', {})
        const settings = await ctx.storage.get<InboxSettings>('settings', DEFAULT_SETTINGS)
        const excludeEnabled = settings.excludeEnabled !== false
        const seen = new Set<string>()
        const rows: InboxRow[] = []
        const excluded: ExcludedRow[] = []

        const push = (absolute: string): void => {
          const key = normalizeKey(absolute)
          if (seen.has(key)) return
          seen.add(key)
          if (excludeEnabled) {
            const reason = matchExcludeRule(absolute)
            if (reason) {
              const row = toRow(absolute, meta)
              excluded.push({ path: row.path, drive: row.drive, name: row.name, reason })
              return
            }
          }
          rows.push(toRow(absolute, meta))
        }

        let source: 'everything' | 'fallback' = 'everything'
        let message = ''
        let esError: 'ipc' | 'missing' | 'other' | 'timeout' | undefined
        let esCode: number | undefined
        const esPath = await resolveEs(ctx)

        if (esPath) {
          const query = exact ? ['folder:', 'wfn:inbox'] : ['folder:', 'inbox']
          const queryTimeoutMs = 30000
          const queryStartedAt = Date.now()
          const result = await ctx.exec(esPath, query, queryTimeoutMs)
          const queryElapsedMs = Date.now() - queryStartedAt
          if (result.code === 0) {
            for (const line of result.stdout.split(/\r?\n/)) {
              if (line.trim()) push(line.trim())
            }
          } else {
            source = 'fallback'
            esCode = result.code
            const failure = classifyEsFailure(
              esPath,
              result.code,
              result.stderr ?? '',
              result.stdout ?? '',
              queryElapsedMs,
              queryTimeoutMs
            )
            esError = failure.kind
            const seconds = Math.round(queryTimeoutMs / 1000)
            if (failure.kind === 'ipc') {
              message =
                'Everything 搜索失败：当前用户会话里没有运行 Everything 客户端（es.exe 报 Error 8，IPC 不可用）。已改用目录遍历。'
            } else if (failure.kind === 'timeout') {
              message = `Everything 查询超时（${seconds} 秒内没有返回），客户端可能正在建立索引。已改用目录遍历，稍后可点「刷新」重试。`
            } else {
              message = `Everything 搜索失败（退出码 ${result.code}${failure.detail ? `：${failure.detail}` : ''}）。已改用目录遍历。`
            }
          }
        } else {
          source = 'fallback'
          esError = 'missing'
          message = '未找到 es.exe，已改用目录遍历。'
        }

        if (source === 'fallback') {
          if (!settings.extraRoots.length) {
            message += ' 未配置扫描根目录，请在设置中填写。'
          }
          for (const root of settings.extraRoots) {
            for (const hit of await deepScan(ctx, root, 'inbox')) push(hit)
          }
        }

        await Promise.all(
          rows.map(async (row) => {
            try {
              row.modified = (await ctx.fs.statAt(row.path)).mtimeMs
            } catch {
              row.modified = 0
            }
          })
        )

        rows.sort((a, b) => Number(b.pinned) - Number(a.pinned) || b.modified - a.modified)
        excluded.sort((a, b) => (a.path < b.path ? -1 : a.path > b.path ? 1 : 0))
        if (esError) {
          const canStartEverything = Boolean(await findEverythingExe(ctx, esPath))
          return {
            rows,
            source,
            message,
            esPath: esPath ?? '',
            esError,
            ...(esCode !== undefined ? { esCode } : {}),
            canStartEverything,
            excluded,
            excludeEnabled
          }
        }
        return { rows, source, message, esPath: esPath ?? '', excluded, excludeEnabled }
      }
    }),

    async startEverything(_args, ctx): Promise<StartEverythingResult> {
      const esPath = await resolveEs(ctx)
      const exePath = await findEverythingExe(ctx, esPath)
      if (!exePath) {
        return { ok: false, message: '未找到 Everything.exe，请手动启动 Everything 客户端。' }
      }
      try {
        await ctx.spawn(exePath, ['-startup'])
      } catch (err) {
        const detail = err instanceof Error ? err.message : String(err)
        return { ok: false, message: `启动失败：${detail}` }
      }
      return { ok: true, path: exePath, message: '已启动 Everything 客户端，等待索引就绪。' }
    },

    /** 把当前列表写成 Markdown 文件，写入目录只取设置里的 exportDir */
    exportMarkdown: defineHandler({
      input: parseExportMarkdownInput,
      run: async ({ paths: rawPaths }, ctx): Promise<ExportResult> => {
        const settings = await ctx.storage.get<InboxSettings>('settings', DEFAULT_SETTINGS)
        const dir = typeof settings.exportDir === 'string' ? settings.exportDir.trim() : ''
        if (!dir || !isAbsolute(dir)) {
          return { ok: false, path: null, count: 0, message: '请先在设置中指定导出目录' }
        }
        const paths = rawPaths.map((item) => item.trim()).filter(Boolean)
        if (!paths.length) {
          return { ok: false, path: null, count: 0, message: '当前列表为空，没有可导出的内容' }
        }
        try {
          await ctx.fs.mkdirAt(dir)
          const target = await uniqueExportTarget(ctx, dir)
          await ctx.fs.writeTextAt(target, buildExportMarkdown(paths))
          return { ok: true, path: target, count: paths.length, message: '' }
        } catch (err) {
          const detail = err instanceof Error ? err.message : String(err)
          return { ok: false, path: null, count: 0, message: `导出失败：${detail}` }
        }
      }
    }),

    async pickExportDir(_args, ctx) {
      return ctx.pickDirectory()
    },

    statFolder: defineHandler({
      input: (raw: unknown) => parsePathOnly(raw, 'statFolder'),
      run: async ({ path: target }, ctx) => {
        return folderStats(ctx, target)
      }
    }),

    listEntries: defineHandler({
      input: parseListEntriesInput,
      run: async ({ path: target, limit }, ctx) => {
        const names = await ctx.fs.listAt(target)
        const picked = names.slice(0, limit)
        const items = await Promise.all(
          picked.map(async (name) => {
            const full = `${target}\\${name}`
            try {
              const st = await ctx.fs.statAt(full)
              return {
                name,
                isDir: st.isDirectory,
                size: st.isDirectory ? 0 : st.size,
                modified: st.mtimeMs
              }
            } catch {
              return { name, isDir: false, size: 0, modified: 0 }
            }
          })
        )
        return { items, total: names.length }
      }
    }),

    openFolder: defineHandler({
      input: (raw: unknown) => parsePathOnly(raw, 'openFolder'),
      run: async ({ path: target }, ctx) => {
        const error = await ctx.openPath(target)
        if (error) throw new Error(error)
        return true
      }
    }),

    setNote: defineHandler({
      input: parseSetNoteInput,
      run: async ({ path: target, note }, ctx) => {
        const meta = await ctx.storage.get<MetaMap>('meta', {})
        const key = normalizeKey(target)
        meta[key] = { note, pinned: meta[key]?.pinned ?? false }
        await ctx.storage.set('meta', meta)
        return true
      }
    }),

    setPinned: defineHandler({
      input: parseSetPinnedInput,
      run: async ({ path: target, pinned }, ctx) => {
        const meta = await ctx.storage.get<MetaMap>('meta', {})
        const key = normalizeKey(target)
        meta[key] = { note: meta[key]?.note ?? '', pinned }
        await ctx.storage.set('meta', meta)
        return true
      }
    })
}

/** 历史存储数据在 data/<插件id>.<键>.json，启动时复制到 plugin-data/<插件id>/store/<键>.json */
async function migrateLegacy(ctx: PluginContext): Promise<void> {
  try {
    if (await ctx.fs.legacyMigrated()) return
    const prefix = `${manifest.id}.`
    const names = await ctx.fs.listLegacy('data')
    for (const name of names) {
      if (!name.startsWith(prefix) || !name.endsWith('.json')) continue
      const key = name.slice(prefix.length, -'.json'.length)
      if (!key) continue
      await ctx.fs.copyLegacyFile(`data/${name}`, `store/${key}.json`)
    }
    await ctx.fs.markLegacyMigrated()
  } catch (err) {
    console.error('inbox-manager 迁移历史数据失败', err)
  }
}

const lifecycle = { onActivate: migrateLegacy }

export default definePlugin({ manifest, handlers, lifecycle })
