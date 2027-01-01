/**
 * 语音备忘录存储层：设置读写、数据目录解析与迁移、磁盘扫描、front-matter 解析与原子写入。
 * 数据目录下只有真实文件夹与 Markdown 文件，不使用索引文件。
 */
import type { PluginContext } from '@fiffel/sdk/main'
import { extname, joinPath } from '@fiffel/sdk/paths'
import { DATA_DIR_SUBDIR, FOLDER_META_FILE, MAX_RECORD_SECONDS, WARN_RECORD_SECONDS } from './types'
import type { FolderNode, MemoNode, StateSnapshot, UnparsedFile } from './types'

export interface PluginSettings {
  dataDir: string | null
  exportDir: string | null
  apiKeyCipher?: string
}

const SETTINGS_KEY = 'settings'
const DEFAULT_SETTINGS: PluginSettings = { dataDir: null, exportDir: null }
const MAX_WALK_DEPTH = 32
const RESERVED_NAME = /^(con|prn|aux|nul|com[1-9]|lpt[1-9])$/i

export function errorText(err: unknown): string {
  return err instanceof Error ? err.message : String(err)
}

/* ---------- 设置 ---------- */

export async function readSettings(ctx: PluginContext): Promise<PluginSettings> {
  const raw = await ctx.storage.get<Partial<PluginSettings>>(SETTINGS_KEY, DEFAULT_SETTINGS)
  const settings: PluginSettings = {
    dataDir: typeof raw?.dataDir === 'string' && raw.dataDir.trim() ? raw.dataDir.trim() : null,
    exportDir: typeof raw?.exportDir === 'string' && raw.exportDir.trim() ? raw.exportDir.trim() : null
  }
  if (typeof raw?.apiKeyCipher === 'string' && raw.apiKeyCipher) settings.apiKeyCipher = raw.apiKeyCipher
  return settings
}

export async function writeSettings(ctx: PluginContext, settings: PluginSettings): Promise<void> {
  await ctx.storage.set(SETTINGS_KEY, settings)
}

/* ---------- 路径与名称 ---------- */

export function samePath(a: string, b: string): boolean {
  const left = a.replace(/[\\/]+$/, '')
  const right = b.replace(/[\\/]+$/, '')
  return process.platform === 'win32'
    ? left.toLowerCase() === right.toLowerCase()
    : left === right
}

export function isAbsolutePathLike(value: string): boolean {
  return /^[a-zA-Z]:[\\/]/.test(value) || /^\\\\/.test(value) || value.startsWith('/')
}

/** 把以 / 分隔的相对路径拼到绝对路径下 */
export function toAbs(baseDir: string, rel: string): string {
  if (!rel) return baseDir
  return joinPath(baseDir, ...rel.split('/'))
}

export function sanitizeName(raw: string): string {
  let name = raw
    .replace(/[\\/:*?"<>|]/g, '')
    .replace(/[\u0000-\u001f\u007f]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/^[.\s]+|[.\s]+$/g, '')
  if (name.length > 80) name = name.slice(0, 80).replace(/^[.\s]+|[.\s]+$/g, '')
  if (!name) return '未命名'
  // Windows 保留名带扩展名同样不可用（如 CON.md）
  if (RESERVED_NAME.test(name) || RESERVED_NAME.test(name.split('.')[0].trim())) return '未命名'
  return name
}

export async function pathExists(ctx: PluginContext, absPath: string): Promise<boolean> {
  try {
    await ctx.fs.statAt(absPath)
    return true
  } catch {
    return false
  }
}

export async function dirState(
  ctx: PluginContext,
  absPath: string
): Promise<'none' | 'dir' | 'other'> {
  try {
    const stat = await ctx.fs.statAt(absPath)
    return stat.isDirectory ? 'dir' : 'other'
  } catch {
    return 'none'
  }
}

/** 目标已存在时在扩展名前追加「 (2)」「 (3)」……；excludePath 用于改名时排除自身 */
export async function uniquePath(
  ctx: PluginContext,
  containerDir: string,
  base: string,
  ext: string,
  excludePath?: string
): Promise<string> {
  for (let index = 1; index <= 1000; index += 1) {
    const name = index === 1 ? `${base}${ext}` : `${base} (${index})${ext}`
    const full = joinPath(containerDir, name)
    if (excludePath && samePath(full, excludePath)) return full
    if (!(await pathExists(ctx, full))) return full
  }
  return joinPath(containerDir, `${base} (${Date.now()})${ext}`)
}

/** 写临时文件后 rename 原子替换；rename 失败时退回直写并清理临时文件 */
export async function writeTextAtomic(
  ctx: PluginContext,
  absPath: string,
  text: string
): Promise<void> {
  const tmp = `${absPath}.tmp-${ctx.randomId(4)}`
  await ctx.fs.writeTextAt(tmp, text)
  try {
    await ctx.fs.renameAt(tmp, absPath)
  } catch {
    try {
      await ctx.fs.writeTextAt(absPath, text)
    } finally {
      try {
        await ctx.fs.removeAt(tmp)
      } catch {
        /* 清理临时文件失败不影响已写入结果 */
      }
    }
  }
}

/* ---------- front-matter ---------- */

export interface MemoFileData {
  title: string | null
  order: number
  createdAt: string | null
  updatedAt: string | null
  content: string
}

export interface MemoFileInput {
  title: string
  order: number
  createdAt: string
  updatedAt: string
  content: string
}

function parseScalar(raw: string): string {
  const value = raw.trim()
  if (value.length >= 2 && value.startsWith('"') && value.endsWith('"')) {
    return value.slice(1, -1).replace(/\\(.)/g, (_all, ch: string) => {
      if (ch === 'n') return '\n'
      if (ch === 'r') return '\r'
      if (ch === 't') return '\t'
      return ch
    })
  }
  if (value.length >= 2 && value.startsWith("'") && value.endsWith("'")) {
    return value.slice(1, -1).replace(/''/g, "'")
  }
  return value
}

function formatScalar(value: string): string {
  const needQuote =
    value === '' ||
    /^\s|\s$/.test(value) ||
    /[\n\r:#"'\\]/.test(value) ||
    /^[-?&*!|>%@`{}[\],]/.test(value)
  if (!needQuote) return value
  const escaped = value
    .replace(/\\/g, '\\\\')
    .replace(/"/g, '\\"')
    .replace(/\n/g, '\\n')
    .replace(/\r/g, '\\r')
  return `"${escaped}"`
}

export function parseMemoText(text: string): MemoFileData {
  const normalized = (text.startsWith('\uFEFF') ? text.slice(1) : text).replace(/\r\n?/g, '\n')
  const lines = normalized.split('\n')
  const plain: MemoFileData = {
    title: null,
    order: 0,
    createdAt: null,
    updatedAt: null,
    content: normalized
  }
  if ((lines[0] ?? '').trim() !== '---') return plain
  let closeIndex = -1
  for (let index = 1; index < lines.length; index += 1) {
    if (lines[index].trim() === '---') {
      closeIndex = index
      break
    }
  }
  // 以 --- 开头但找不到闭合线：整份内容按正文保留，绝不丢数据
  if (closeIndex < 0) return plain
  const data: MemoFileData = {
    title: null,
    order: 0,
    createdAt: null,
    updatedAt: null,
    content: lines.slice(closeIndex + 1).join('\n')
  }
  for (const line of lines.slice(1, closeIndex)) {
    const colon = line.indexOf(':')
    if (colon <= 0) continue
    const key = line.slice(0, colon).trim()
    const value = parseScalar(line.slice(colon + 1))
    if (key === 'title') {
      data.title = value || null
    } else if (key === 'order') {
      const parsed = Number(value)
      data.order = value !== '' && Number.isInteger(parsed) ? parsed : 0
    } else if (key === 'createdAt') {
      data.createdAt = value || null
    } else if (key === 'updatedAt') {
      data.updatedAt = value || null
    }
  }
  return data
}

export function serializeMemoText(data: MemoFileInput): string {
  return [
    '---',
    `title: ${formatScalar(data.title)}`,
    `order: ${Number.isFinite(data.order) ? Math.trunc(data.order) : 0}`,
    `createdAt: ${data.createdAt}`,
    `updatedAt: ${data.updatedAt}`,
    '---',
    data.content
  ].join('\n')
}

/* ---------- 文件夹排序元数据 ---------- */

export interface FolderMeta {
  order: number
  createdAt: string
  updatedAt: string
}

export async function readFolderMeta(ctx: PluginContext, dirAbs: string): Promise<FolderMeta | null> {
  let raw: string
  try {
    raw = (await ctx.fs.readTextAt(joinPath(dirAbs, FOLDER_META_FILE))).replace(/^\uFEFF/, '')
  } catch {
    return null
  }
  try {
    const parsed = JSON.parse(raw) as unknown
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return null
    const record = parsed as Record<string, unknown>
    return {
      order:
        typeof record.order === 'number' && Number.isFinite(record.order) ? record.order : 0,
      createdAt: typeof record.createdAt === 'string' ? record.createdAt : '',
      updatedAt: typeof record.updatedAt === 'string' ? record.updatedAt : ''
    }
  } catch {
    return null
  }
}

export async function writeFolderMeta(
  ctx: PluginContext,
  dirAbs: string,
  meta: FolderMeta
): Promise<void> {
  const text = JSON.stringify(
    {
      order: Number.isFinite(meta.order) ? Math.trunc(meta.order) : 0,
      createdAt: meta.createdAt,
      updatedAt: meta.updatedAt
    },
    null,
    2
  )
  await writeTextAtomic(ctx, joinPath(dirAbs, FOLDER_META_FILE), text)
}

/* ---------- 磁盘扫描 ---------- */

export interface ScanResult {
  folders: FolderNode[]
  memos: MemoNode[]
  unparsed: UnparsedFile[]
  memoContents: Map<string, string>
  folderMetas: Map<string, FolderMeta>
}

export async function scanDataDir(ctx: PluginContext, rootDir: string): Promise<ScanResult> {
  const result: ScanResult = {
    folders: [],
    memos: [],
    unparsed: [],
    memoContents: new Map(),
    folderMetas: new Map()
  }

  const walk = async (absDir: string, relDir: string, depth: number): Promise<void> => {
    if (depth > MAX_WALK_DEPTH) {
      result.unparsed.push({ path: relDir || '.', reason: '目录层级过深，已跳过' })
      return
    }
    let names: string[]
    try {
      names = await ctx.fs.listAt(absDir)
    } catch (err) {
      result.unparsed.push({ path: relDir || '.', reason: `无法读取目录：${errorText(err)}` })
      return
    }
    for (const name of names) {
      if (name === FOLDER_META_FILE) continue
      const full = joinPath(absDir, name)
      const rel = relDir ? `${relDir}/${name}` : name
      let isDirectory: boolean
      let mtimeMs: number
      try {
        const stat = await ctx.fs.statAt(full)
        isDirectory = stat.isDirectory
        mtimeMs = stat.mtimeMs
      } catch (err) {
        result.unparsed.push({ path: rel, reason: `无法读取文件信息：${errorText(err)}` })
        continue
      }
      if (isDirectory) {
        const meta = await readFolderMeta(ctx, full)
        const fallbackTime = new Date(mtimeMs).toISOString()
        const node: FolderNode = {
          kind: 'folder',
          id: rel,
          name,
          parentId: relDir || null,
          order: meta?.order ?? 0,
          createdAt: meta?.createdAt || fallbackTime,
          updatedAt: meta?.updatedAt || fallbackTime
        }
        result.folders.push(node)
        if (meta) result.folderMetas.set(rel, meta)
        await walk(full, rel, depth + 1)
        continue
      }
      if (extname(name).toLowerCase() !== '.md') continue
      let text: string
      try {
        text = await ctx.fs.readTextAt(full)
      } catch (err) {
        result.unparsed.push({ path: rel, reason: `无法读取文件：${errorText(err)}` })
        continue
      }
      const file = parseMemoText(text)
      const fallbackTitle = name.slice(0, -extname(name).length) || name
      const title = file.title && file.title.trim() ? file.title.trim() : fallbackTitle
      const mtimeIso = new Date(mtimeMs).toISOString()
      const createdAt = file.createdAt || mtimeIso
      const updatedAt = file.updatedAt || createdAt
      const node: MemoNode = {
        kind: 'memo',
        id: rel,
        title,
        folderId: relDir || null,
        order: file.order,
        createdAt,
        updatedAt,
        mtimeMs
      }
      result.memos.push(node)
      result.memoContents.set(rel, file.content)
    }
  }

  await walk(rootDir, '', 0)
  result.folders.sort(
    (a, b) => a.order - b.order || a.name.localeCompare(b.name) || a.id.localeCompare(b.id)
  )
  result.memos.sort(
    (a, b) => a.order - b.order || a.title.localeCompare(b.title) || a.id.localeCompare(b.id)
  )
  return result
}

/* ---------- 数据目录解析 ---------- */

export interface ResolvedDataDir {
  dir: string
  custom: boolean
  fallbackFrom: string | null
}

/** 已探测过可写的自定义目录，避免每次扫盘都写一次探测文件 */
const verifiedWritable = new Set<string>()

/** 写一个空探测文件再删掉，用来确认目录真的可写（覆盖只读、无权限等 statAt 查不出来的情况） */
async function probeWritable(ctx: PluginContext, dir: string): Promise<boolean> {
  const probe = joinPath(dir, `.voice-memo-probe-${ctx.randomId(4)}`)
  try {
    await ctx.fs.writeTextAt(probe, '')
    await ctx.fs.removeAt(probe)
    return true
  } catch {
    return false
  }
}

export async function resolveDataDir(
  ctx: PluginContext,
  settings: PluginSettings
): Promise<ResolvedDataDir> {
  const defaultDir = joinPath(ctx.dataPath, 'memos')
  if (!settings.dataDir) {
    await ctx.fs.mkdirAt(defaultDir)
    return { dir: defaultDir, custom: false, fallbackFrom: null }
  }
  const customDir = joinPath(settings.dataDir, DATA_DIR_SUBDIR)
  // 自定义目录必须已存在且可写：被删、被改名、换盘符或无权限都算不可用，回退默认目录并提示。
  // 不自动补建空目录，补建会让用户以为数据还在。
  let usable = false
  try {
    const stat = await ctx.fs.statAt(customDir)
    if (stat.isDirectory) {
      usable = verifiedWritable.has(customDir) || (await probeWritable(ctx, customDir))
      if (usable) verifiedWritable.add(customDir)
    }
  } catch {
    usable = false
  }
  if (usable) return { dir: customDir, custom: true, fallbackFrom: null }
  // 自定义位置不可用：回退默认目录，不覆盖 settings.dataDir
  await ctx.fs.mkdirAt(defaultDir)
  return { dir: defaultDir, custom: true, fallbackFrom: customDir }
}

export interface Workspace {
  settings: PluginSettings
  resolved: ResolvedDataDir
  scan: ScanResult
}

export async function loadWorkspace(ctx: PluginContext): Promise<Workspace> {
  const settings = await readSettings(ctx)
  const resolved = await resolveDataDir(ctx, settings)
  const scan = await scanDataDir(ctx, resolved.dir)
  return { settings, resolved, scan }
}

export function buildSnapshot(
  ctx: PluginContext,
  settings: PluginSettings,
  resolved: ResolvedDataDir,
  scan: ScanResult
): StateSnapshot {
  return {
    dataDir: resolved.dir,
    dataDirCustom: resolved.custom,
    dataDirFallbackFrom: resolved.fallbackFrom,
    folders: scan.folders,
    memos: scan.memos,
    unparsed: scan.unparsed,
    exportDir: settings.exportDir,
    keyConfigured: Boolean(settings.apiKeyCipher),
    encryptionAvailable: ctx.secrets.available(),
    maxRecordSeconds: MAX_RECORD_SECONDS,
    warnRecordSeconds: WARN_RECORD_SECONDS
  }
}

export async function freshSnapshot(
  ctx: PluginContext,
  settings?: PluginSettings
): Promise<StateSnapshot> {
  const current = settings ?? (await readSettings(ctx))
  const resolved = await resolveDataDir(ctx, current)
  const scan = await scanDataDir(ctx, resolved.dir)
  return buildSnapshot(ctx, current, resolved, scan)
}

/* ---------- 目录迁移 ---------- */

interface TreeListing {
  dirs: string[]
  files: Array<{ rel: string; size: number }>
}

async function listTree(ctx: PluginContext, rootDir: string): Promise<TreeListing> {
  const dirs: string[] = []
  const files: Array<{ rel: string; size: number }> = []
  const walk = async (absDir: string, relDir: string, depth: number): Promise<void> => {
    if (depth > MAX_WALK_DEPTH) throw new Error('目录层级过深，无法完成迁移')
    const names = await ctx.fs.listAt(absDir)
    for (const name of names) {
      const full = joinPath(absDir, name)
      const rel = relDir ? `${relDir}/${name}` : name
      const stat = await ctx.fs.statAt(full)
      if (stat.isDirectory) {
        dirs.push(rel)
        await walk(full, rel, depth + 1)
      } else {
        files.push({ rel, size: stat.size })
      }
    }
  }
  await walk(rootDir, '', 0)
  return { dirs, files }
}

async function copyTree(ctx: PluginContext, fromDir: string, toDir: string): Promise<void> {
  const source = await listTree(ctx, fromDir)
  await ctx.fs.mkdirAt(toDir)
  for (const rel of source.dirs) {
    await ctx.fs.mkdirAt(toAbs(toDir, rel))
  }
  for (const file of source.files) {
    // 按字节复制，保证非 Markdown 文件与 BOM 原样保留
    const bytes = await ctx.fs.readBytesAt(toAbs(fromDir, file.rel))
    await ctx.fs.writeBytesAt(toAbs(toDir, file.rel), bytes)
  }
  const copied = await listTree(ctx, toDir)
  if (copied.files.length !== source.files.length) throw new Error('迁移后文件数量不一致')
  const expected = new Map(source.files.map((file) => [file.rel, file.size]))
  for (const file of copied.files) {
    if (expected.get(file.rel) !== file.size) {
      throw new Error(`迁移后文件大小不一致：${file.rel}`)
    }
  }
  if (copied.dirs.length !== source.dirs.length) throw new Error('迁移后目录数量不一致')
}

/**
 * 把当前数据目录迁移到目标目录并切换设置；任一步失败都不切换、不删旧目录。
 * 目标目录需由调用方预先确认为不存在或空目录。
 */
export async function switchDataDir(
  ctx: PluginContext,
  settings: PluginSettings,
  oldDir: string,
  targetDir: string,
  nextDataDir: string | null
): Promise<void> {
  const same = samePath(oldDir, targetDir)
  try {
    await ctx.fs.mkdirAt(targetDir)
    if (!same) await copyTree(ctx, oldDir, targetDir)
  } catch (err) {
    if (!same) {
      try {
        await ctx.fs.removeAt(targetDir)
      } catch {
        /* 清理失败保留原目录 */
      }
    }
    throw new Error(`迁移数据失败：${errorText(err)}`)
  }
  const nextSettings: PluginSettings = { ...settings, dataDir: nextDataDir }
  try {
    await writeSettings(ctx, nextSettings)
  } catch (err) {
    if (!same) {
      try {
        await ctx.fs.removeAt(targetDir)
      } catch {
        /* 清理失败保留原目录 */
      }
    }
    throw new Error(`保存数据目录设置失败：${errorText(err)}`)
  }
  if (!same) {
    try {
      await ctx.fs.removeAt(oldDir)
    } catch (err) {
      try {
        await writeSettings(ctx, settings)
      } catch {
        /* 回滚设置失败时保留新设置 */
      }
      try {
        await ctx.fs.removeAt(targetDir)
      } catch {
        /* 清理失败保留目标目录 */
      }
      throw new Error(`删除旧数据目录失败，已回退到原设置：${errorText(err)}`)
    }
  }
}
