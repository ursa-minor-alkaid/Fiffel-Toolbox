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
import type { PluginContext } from '@fiffel/sdk/main'
import { basename, extname, joinPath } from '@fiffel/sdk/paths'
import manifestJson from './plugin.json'
import { buildZip, encodeUtf8 } from './zip'
import type { ZipEntry } from './zip'
import { DATA_DIR_SUBDIR, FOLDER_META_FILE } from './types'
import type {
  DeleteFolderPreview,
  ExportItem,
  ExportResult,
  FolderNode,
  KeyCheckResult,
  KeyStatus,
  MemoDetail,
  MemoNode,
  MutationResult,
  PortablePayload,
  StateSnapshot,
  TranscribeResult,
  UpdateMemoResult
} from './types'
import {
  dirState,
  errorText,
  freshSnapshot,
  isAbsolutePathLike,
  loadWorkspace,
  parseMemoText,
  readSettings,
  resolveDataDir,
  samePath,
  sanitizeName,
  scanDataDir,
  serializeMemoText,
  switchDataDir,
  toAbs,
  uniquePath,
  writeFolderMeta,
  writeSettings,
  writeTextAtomic
} from './store'
import type { FolderMeta, MemoFileData, PluginSettings } from './store'

const manifest = defineManifest(manifestJson)

const DEEPSEEK_API_BASE = 'https://api.deepseek.com'
const ASR_TIMEOUT_MS = 110000

function argsLabel(method: string): string {
  return `${manifest.id}.${method} 入参`
}

function expectText(value: unknown, label: string): string {
  if (typeof value !== 'string') throw new Error(`${label} 必须是字符串`)
  return value
}

function nullableString(value: unknown, label: string): string | null {
  if (value === undefined || value === null || value === '') return null
  return expectString(value, label)
}

function optionalBoolean(value: unknown, label: string): boolean | undefined {
  if (value === undefined || value === null) return undefined
  return expectBoolean(value, label)
}

function optionalIndex(value: unknown, label: string): number | undefined {
  if (value === undefined || value === null) return undefined
  const num = expectNumber(value, label)
  if (!Number.isInteger(num) || num < 0) throw new Error(`${label} 必须是非负整数`)
  return num
}

function requiredIndex(value: unknown, label: string): number {
  const index = optionalIndex(value, label)
  if (index === undefined) throw new Error(`${label} 必须是非负整数`)
  return index
}

function optionalDirValue(value: unknown, label: string): string | undefined {
  if (value === undefined || value === null) return undefined
  const dir = expectString(value, label).trim()
  return dir || undefined
}

/** 校验以 / 分隔的相对条目 id，禁止越界与非法字符 */
function splitId(id: string, label: string): string[] {
  if (!id || id.startsWith('/') || id.endsWith('/') || id.includes('\\')) {
    throw new Error(`${label} 不是合法的条目 id`)
  }
  const parts = id.split('/')
  for (const part of parts) {
    if (!part || part === '.' || part === '..' || part.includes(':') || /[\u0000-\u001f]/.test(part)) {
      throw new Error(`${label} 不是合法的条目 id`)
    }
  }
  return parts
}

function assertMemoId(id: string, label: string): void {
  splitId(id, label)
  if (extname(id).toLowerCase() !== '.md') throw new Error(`${label} 必须指向 .md 备忘录`)
}

function assertFolderId(id: string, label: string): void {
  splitId(id, label)
}

async function statFile(ctx: PluginContext, fullPath: string): Promise<{ mtimeMs: number } | null> {
  try {
    const stat = await ctx.fs.statAt(fullPath)
    return stat.isDirectory ? null : { mtimeMs: stat.mtimeMs }
  } catch {
    return null
  }
}

interface MemoOrderEntry {
  node: MemoNode
  content: string
}

/** 把容器内备忘录的 order 写成连续整数，落盘为 front-matter；order 未变的文件不重写 */
async function persistMemoOrders(
  ctx: PluginContext,
  dataDir: string,
  entries: MemoOrderEntry[]
): Promise<void> {
  for (let index = 0; index < entries.length; index += 1) {
    const entry = entries[index]
    if (entry.node.order === index) continue
    const text = serializeMemoText({
      title: entry.node.title,
      order: index,
      createdAt: entry.node.createdAt,
      updatedAt: entry.node.updatedAt,
      content: entry.content
    })
    await writeTextAtomic(ctx, toAbs(dataDir, entry.node.id), text)
  }
}

/** 把容器内文件夹的 order 写成连续整数，落盘为该目录的 .folder.json */
async function persistFolderOrders(
  ctx: PluginContext,
  dataDir: string,
  folders: FolderNode[],
  existingMetas: Map<string, FolderMeta>
): Promise<void> {
  for (let index = 0; index < folders.length; index += 1) {
    const folder = folders[index]
    const existing = existingMetas.get(folder.id)
    if (existing && existing.order === index) continue
    // 没有元数据且保持默认顺序 0 时不必创建 .folder.json
    if (!existing && index === 0 && folder.order === 0) continue
    await writeFolderMeta(ctx, toAbs(dataDir, folder.id), {
      order: index,
      createdAt: folder.createdAt,
      updatedAt: folder.updatedAt
    })
  }
}

function memoMarkdown(title: string, content: string): string {
  return `# ${title}\n\n${content}`
}

function exportStamp(date = new Date()): string {
  const pad = (value: number): string => String(value).padStart(2, '0')
  return `${date.getFullYear()}${pad(date.getMonth() + 1)}${pad(date.getDate())}-${pad(date.getHours())}${pad(date.getMinutes())}${pad(date.getSeconds())}`
}

async function openExportDir(ctx: PluginContext, dir: string): Promise<void> {
  try {
    await ctx.openPath(dir)
  } catch {
    /* 打开导出目录失败不影响导出结果 */
  }
}

async function decryptStoredKey(ctx: PluginContext, settings: PluginSettings): Promise<string> {
  if (!settings.apiKeyCipher) throw new Error('尚未填写 DeepSeek API key')
  try {
    return await ctx.secrets.decrypt(settings.apiKeyCipher)
  } catch {
    throw new Error('API key 无法解密，请重新填写')
  }
}

function decodeAudioBase64(raw: string): Uint8Array<ArrayBuffer> {
  const cleaned = raw.replace(/^data:[^,]*,/, '').replace(/\s+/g, '')
  if (!cleaned) throw new Error('缺少录音数据')
  const buffer = Buffer.from(cleaned, 'base64')
  const bytes = new Uint8Array(buffer.byteLength)
  bytes.set(buffer)
  return bytes
}

interface MultipartBody {
  body: FormData | Uint8Array<ArrayBuffer>
  contentType: string | null
}

/** 构造 multipart/form-data 请求体，字段名固定为 file；FormData/Blob 不可用时手工拼装 */
function buildMultipartBody(
  ctx: PluginContext,
  audio: Uint8Array<ArrayBuffer>,
  fileName: string
): MultipartBody {
  if (typeof FormData !== 'undefined' && typeof Blob !== 'undefined') {
    try {
      const form = new FormData()
      form.append('file', new Blob([audio], { type: 'audio/wav' }), fileName)
      return { body: form, contentType: null }
    } catch {
      /* 运行环境不支持时回退手工拼装 */
    }
  }
  const boundary = `----fiffelvoicememo${ctx.randomId(8)}`
  const head = encodeUtf8(
    `--${boundary}\r\nContent-Disposition: form-data; name="file"; filename="${fileName}"\r\nContent-Type: audio/wav\r\n\r\n`
  )
  const tail = encodeUtf8(`\r\n--${boundary}--\r\n`)
  const body = new Uint8Array(head.length + audio.length + tail.length)
  body.set(head, 0)
  body.set(audio, head.length)
  body.set(tail, head.length + audio.length)
  return { body, contentType: `multipart/form-data; boundary=${boundary}` }
}

/** 清空本插件内容：递归删除所有 .md 与 .folder.json，再删除变空的目录，其他文件保持不动 */
async function clearPluginContent(ctx: PluginContext, rootDir: string): Promise<void> {
  const walk = async (absDir: string): Promise<void> => {
    let names: string[]
    try {
      names = await ctx.fs.listAt(absDir)
    } catch (err) {
      throw new Error(`读取数据目录失败：${errorText(err)}`)
    }
    for (const name of names) {
      const full = joinPath(absDir, name)
      let isDirectory = false
      try {
        isDirectory = (await ctx.fs.statAt(full)).isDirectory
      } catch (err) {
        throw new Error(`读取条目失败（${name}）：${errorText(err)}`)
      }
      if (isDirectory) {
        await walk(full)
        try {
          const rest = await ctx.fs.listAt(full)
          if (rest.length === 0) await ctx.fs.removeAt(full)
        } catch {
          /* 目录非空或删除失败时保留目录与其他文件 */
        }
      } else if (name === FOLDER_META_FILE || extname(name).toLowerCase() === '.md') {
        try {
          await ctx.fs.removeAt(full)
        } catch (err) {
          throw new Error(`删除旧文件失败（${name}）：${errorText(err)}`)
        }
      }
    }
  }
  await walk(rootDir)
}

interface PortableFolderEntry {
  path: string
  order: number
  createdAt: string
  updatedAt: string
}

interface PortableMemoEntry {
  path: string
  title: string
  order: number
  createdAt: string
  updatedAt: string
  content: string
}

interface PortableInput {
  version: 1
  folders: PortableFolderEntry[]
  memos: PortableMemoEntry[]
  apiKey?: string
}

function safePortablePath(value: unknown, label: string): string {
  if (typeof value !== 'string' || !value) throw new Error(`${label} 必须是非空字符串`)
  if (value.startsWith('/') || value.includes('\\') || value.includes('\0')) {
    throw new Error(`${label} 不是合法的相对路径`)
  }
  for (const part of value.split('/')) {
    if (!part || part === '.' || part === '..' || part.includes(':') || /[\u0000-\u001f]/.test(part)) {
      throw new Error(`${label} 不是合法的相对路径`)
    }
  }
  return value
}

function parsePortablePayload(raw: unknown): PortableInput {
  const label = argsLabel('portableImport')
  const payload = expectObject(raw, label)
  if (payload.version !== 1) throw new Error(`${label}：导入数据版本不支持`)
  const folderRaw =
    payload.folders === undefined ? [] : expectArray(payload.folders, `${label}.folders`)
  const memoRaw = payload.memos === undefined ? [] : expectArray(payload.memos, `${label}.memos`)
  const seen = new Set<string>()
  const folders: PortableFolderEntry[] = folderRaw.map((item, index) => {
    const entryLabel = `${label}.folders[${index}]`
    const record = expectObject(item, entryLabel)
    const path = safePortablePath(record.path, `${entryLabel}.path`)
    if (seen.has(path)) throw new Error(`${label}：导入数据存在重复路径（${path}）`)
    seen.add(path)
    return {
      path,
      order: expectNumber(record.order, `${entryLabel}.order`),
      createdAt: expectText(record.createdAt, `${entryLabel}.createdAt`),
      updatedAt: expectText(record.updatedAt, `${entryLabel}.updatedAt`)
    }
  })
  const memos: PortableMemoEntry[] = memoRaw.map((item, index) => {
    const entryLabel = `${label}.memos[${index}]`
    const record = expectObject(item, entryLabel)
    const path = safePortablePath(record.path, `${entryLabel}.path`)
    if (extname(path).toLowerCase() !== '.md') {
      throw new Error(`${entryLabel}.path 必须是 .md 文件路径`)
    }
    if (seen.has(path)) throw new Error(`${label}：导入数据存在重复路径（${path}）`)
    seen.add(path)
    return {
      path,
      title: expectText(record.title, `${entryLabel}.title`),
      order: expectNumber(record.order, `${entryLabel}.order`),
      createdAt: expectText(record.createdAt, `${entryLabel}.createdAt`),
      updatedAt: expectText(record.updatedAt, `${entryLabel}.updatedAt`),
      content: expectText(record.content, `${entryLabel}.content`)
    }
  })
  let apiKey: string | undefined
  if (payload.apiKey !== undefined && payload.apiKey !== null && payload.apiKey !== '') {
    apiKey = expectString(payload.apiKey, `${label}.apiKey`)
  }
  return { version: 1, folders, memos, ...(apiKey ? { apiKey } : {}) }
}

const handlers = {
  getState: defineHandler({
    run: async (_args: unknown, ctx): Promise<StateSnapshot> => freshSnapshot(ctx)
  }),

  readMemo: defineHandler({
    input: (raw): { id: string } => {
      const label = argsLabel('readMemo')
      const args = expectObject(raw, label)
      const id = expectString(args.id, `${label}.id`)
      assertMemoId(id, `${label}.id`)
      return { id }
    },
    run: async ({ id }, ctx): Promise<MemoDetail> => {
      const ws = await loadWorkspace(ctx)
      const node = ws.scan.memos.find((memo) => memo.id === id)
      if (!node) {
        const broken = ws.scan.unparsed.find((file) => file.path === id)
        if (broken) throw new Error(`无法读取备忘录：${broken.reason}`)
        throw new Error('备忘录不存在')
      }
      return {
        id: node.id,
        title: node.title,
        content: ws.scan.memoContents.get(node.id) ?? '',
        mtimeMs: node.mtimeMs,
        createdAt: node.createdAt,
        updatedAt: node.updatedAt
      }
    }
  }),

  createMemo: defineHandler({
    input: (raw): { folderId: string | null; title: string; content: string } => {
      const label = argsLabel('createMemo')
      const args = expectObject(raw, label)
      const folderId = nullableString(args.folderId, `${label}.folderId`)
      if (folderId !== null) assertFolderId(folderId, `${label}.folderId`)
      const title = expectString(args.title, `${label}.title`)
      const content =
        args.content === undefined || args.content === null
          ? ''
          : expectText(args.content, `${label}.content`)
      return { folderId, title, content }
    },
    run: async ({ folderId, title, content }, ctx): Promise<MutationResult> => {
      const ws = await loadWorkspace(ctx)
      const dataDir = ws.resolved.dir
      if (folderId !== null && !ws.scan.folders.some((folder) => folder.id === folderId)) {
        throw new Error('目标文件夹不存在')
      }
      const containerDir = folderId ? toAbs(dataDir, folderId) : dataDir
      const siblings = ws.scan.memos.filter((memo) => memo.folderId === folderId)
      const maxOrder = siblings.reduce((max, memo) => Math.max(max, memo.order), -1)
      const order = siblings.length ? maxOrder + 1 : 0
      const nowIso = new Date().toISOString()
      const baseName = sanitizeName(title)
      const target = await uniquePath(ctx, containerDir, baseName, '.md')
      const storedTitle = title.trim() || baseName
      try {
        await writeTextAtomic(
          ctx,
          target,
          serializeMemoText({
            title: storedTitle,
            order,
            createdAt: nowIso,
            updatedAt: nowIso,
            content
          })
        )
      } catch (err) {
        throw new Error(`创建备忘录失败：${errorText(err)}`)
      }
      const newId = folderId ? `${folderId}/${basename(target)}` : basename(target)
      return { snapshot: await freshSnapshot(ctx, ws.settings), id: newId }
    }
  }),

  updateMemo: defineHandler({
    input: (raw): {
      id: string
      title: string
      content: string
      baseMtimeMs: number
      force: boolean
    } => {
      const label = argsLabel('updateMemo')
      const args = expectObject(raw, label)
      const id = expectString(args.id, `${label}.id`)
      assertMemoId(id, `${label}.id`)
      const title = expectString(args.title, `${label}.title`)
      const content = expectText(args.content, `${label}.content`)
      const baseMtimeMs = expectNumber(args.baseMtimeMs, `${label}.baseMtimeMs`)
      const force = optionalBoolean(args.force, `${label}.force`)
      return { id, title, content, baseMtimeMs, force: force === true }
    },
    run: async ({ id, title, content, baseMtimeMs, force }, ctx): Promise<UpdateMemoResult> => {
      const ws = await loadWorkspace(ctx)
      const full = toAbs(ws.resolved.dir, id)
      const current = await statFile(ctx, full)
      if (!current) throw new Error('备忘录不存在')
      if (current.mtimeMs !== baseMtimeMs && !force) {
        let disk: MemoFileData
        try {
          disk = parseMemoText(await ctx.fs.readTextAt(full))
        } catch (err) {
          throw new Error(`读取磁盘上的备忘录失败：${errorText(err)}`)
        }
        const diskTitle =
          disk.title && disk.title.trim()
            ? disk.title.trim()
            : basename(id, extname(id)) || '未命名'
        return {
          conflict: true,
          mtimeMs: current.mtimeMs,
          updatedAt: '',
          diskTitle,
          diskContent: disk.content
        }
      }
      let file: MemoFileData
      try {
        file = parseMemoText(await ctx.fs.readTextAt(full))
      } catch (err) {
        throw new Error(`读取备忘录失败：${errorText(err)}`)
      }
      const createdAt = file.createdAt || new Date(current.mtimeMs).toISOString()
      const updatedAt = new Date().toISOString()
      const nextTitle = title.trim() || basename(id, extname(id)) || '未命名'
      try {
        await writeTextAtomic(
          ctx,
          full,
          serializeMemoText({
            title: nextTitle,
            order: file.order,
            createdAt,
            updatedAt,
            content
          })
        )
      } catch (err) {
        throw new Error(`保存备忘录失败：${errorText(err)}`)
      }
      const after = await statFile(ctx, full)
      return { conflict: false, mtimeMs: after?.mtimeMs ?? Date.now(), updatedAt }
    }
  }),

  renameMemo: defineHandler({
    input: (raw): { id: string; title: string } => {
      const label = argsLabel('renameMemo')
      const args = expectObject(raw, label)
      const id = expectString(args.id, `${label}.id`)
      assertMemoId(id, `${label}.id`)
      return { id, title: expectString(args.title, `${label}.title`) }
    },
    run: async ({ id, title }, ctx): Promise<MutationResult> => {
      const ws = await loadWorkspace(ctx)
      const dataDir = ws.resolved.dir
      const node = ws.scan.memos.find((memo) => memo.id === id)
      if (!node) throw new Error('备忘录不存在')
      const containerDir = node.folderId ? toAbs(dataDir, node.folderId) : dataDir
      const oldFull = toAbs(dataDir, id)
      const nextTitle = title.trim() || '未命名'
      const base = sanitizeName(nextTitle)
      const candidate = await uniquePath(ctx, containerDir, base, '.md', oldFull)
      const finalFull = samePath(candidate, oldFull) ? oldFull : candidate
      const nowIso = new Date().toISOString()
      const content = ws.scan.memoContents.get(id) ?? ''
      const text = serializeMemoText({
        title: nextTitle,
        order: node.order,
        createdAt: node.createdAt,
        updatedAt: nowIso,
        content
      })
      try {
        await writeTextAtomic(ctx, finalFull, text)
        if (!samePath(finalFull, oldFull)) {
          await ctx.fs.removeAt(oldFull)
        }
      } catch (err) {
        if (!samePath(finalFull, oldFull)) {
          try {
            await ctx.fs.removeAt(finalFull)
          } catch {
            /* 保留新文件，交由用户处理 */
          }
        }
        throw new Error(`重命名备忘录失败：${errorText(err)}`)
      }
      const newId = node.folderId
        ? `${node.folderId}/${basename(finalFull)}`
        : basename(finalFull)
      return { snapshot: await freshSnapshot(ctx, ws.settings), id: newId }
    }
  }),

  deleteMemo: defineHandler({
    input: (raw): { id: string } => {
      const label = argsLabel('deleteMemo')
      const args = expectObject(raw, label)
      const id = expectString(args.id, `${label}.id`)
      assertMemoId(id, `${label}.id`)
      return { id }
    },
    run: async ({ id }, ctx): Promise<MutationResult> => {
      const ws = await loadWorkspace(ctx)
      const known =
        ws.scan.memos.some((memo) => memo.id === id) ||
        ws.scan.unparsed.some((file) => file.path === id)
      if (!known) throw new Error('备忘录不存在')
      try {
        await ctx.fs.removeAt(toAbs(ws.resolved.dir, id))
      } catch (err) {
        throw new Error(`删除备忘录失败：${errorText(err)}`)
      }
      return { snapshot: await freshSnapshot(ctx, ws.settings) }
    }
  }),

  moveMemo: defineHandler({
    input: (raw): { id: string; folderId: string | null; index?: number } => {
      const label = argsLabel('moveMemo')
      const args = expectObject(raw, label)
      const id = expectString(args.id, `${label}.id`)
      assertMemoId(id, `${label}.id`)
      const folderId = nullableString(args.folderId, `${label}.folderId`)
      if (folderId !== null) assertFolderId(folderId, `${label}.folderId`)
      const index = optionalIndex(args.index, `${label}.index`)
      return index === undefined ? { id, folderId } : { id, folderId, index }
    },
    run: async ({ id, folderId, index }, ctx): Promise<MutationResult> => {
      const ws = await loadWorkspace(ctx)
      const dataDir = ws.resolved.dir
      const node = ws.scan.memos.find((memo) => memo.id === id)
      if (!node) throw new Error('备忘录不存在')
      if (folderId !== null && !ws.scan.folders.some((folder) => folder.id === folderId)) {
        throw new Error('目标文件夹不存在')
      }
      const oldFull = toAbs(dataDir, id)
      const fileName = basename(oldFull)
      const ext = extname(fileName)
      const base = fileName.slice(0, fileName.length - ext.length) || fileName
      const targetContainerDir = folderId ? toAbs(dataDir, folderId) : dataDir
      const candidate = await uniquePath(ctx, targetContainerDir, base, ext, oldFull)
      const finalFull = samePath(candidate, oldFull) ? oldFull : candidate
      if (!samePath(finalFull, oldFull)) {
        try {
          await ctx.fs.mkdirAt(targetContainerDir)
          await ctx.fs.renameAt(oldFull, finalFull)
        } catch (err) {
          throw new Error(`移动备忘录失败：${errorText(err)}`)
        }
      }
      const newId = folderId ? `${folderId}/${basename(finalFull)}` : basename(finalFull)
      const afterScan = await scanDataDir(ctx, dataDir)
      const siblings = afterScan.memos.filter((memo) => memo.folderId === folderId)
      const moved = siblings.find((memo) => memo.id === newId)
      if (moved) {
        const entries: MemoOrderEntry[] = siblings
          .filter((memo) => memo.id !== newId)
          .map((memo) => ({ node: memo, content: afterScan.memoContents.get(memo.id) ?? '' }))
        const at = index === undefined ? entries.length : Math.max(0, Math.min(index, entries.length))
        entries.splice(at, 0, { node: moved, content: afterScan.memoContents.get(newId) ?? '' })
        await persistMemoOrders(ctx, dataDir, entries)
      }
      return { snapshot: await freshSnapshot(ctx, ws.settings), id: newId }
    }
  }),

  reorderMemo: defineHandler({
    input: (raw): { id: string; index: number } => {
      const label = argsLabel('reorderMemo')
      const args = expectObject(raw, label)
      const id = expectString(args.id, `${label}.id`)
      assertMemoId(id, `${label}.id`)
      return { id, index: requiredIndex(args.index, `${label}.index`) }
    },
    run: async ({ id, index }, ctx): Promise<MutationResult> => {
      const ws = await loadWorkspace(ctx)
      const dataDir = ws.resolved.dir
      const node = ws.scan.memos.find((memo) => memo.id === id)
      if (!node) throw new Error('备忘录不存在')
      const siblings = ws.scan.memos.filter((memo) => memo.folderId === node.folderId)
      const entries: MemoOrderEntry[] = siblings
        .filter((memo) => memo.id !== id)
        .map((memo) => ({ node: memo, content: ws.scan.memoContents.get(memo.id) ?? '' }))
      const at = Math.max(0, Math.min(index, entries.length))
      entries.splice(at, 0, { node, content: ws.scan.memoContents.get(id) ?? '' })
      await persistMemoOrders(ctx, dataDir, entries)
      return { snapshot: await freshSnapshot(ctx, ws.settings), id }
    }
  }),

  createFolder: defineHandler({
    input: (raw): { parentId: string | null; name: string } => {
      const label = argsLabel('createFolder')
      const args = expectObject(raw, label)
      const parentId = nullableString(args.parentId, `${label}.parentId`)
      if (parentId !== null) assertFolderId(parentId, `${label}.parentId`)
      return { parentId, name: expectString(args.name, `${label}.name`) }
    },
    run: async ({ parentId, name }, ctx): Promise<MutationResult> => {
      const ws = await loadWorkspace(ctx)
      const dataDir = ws.resolved.dir
      if (parentId !== null && !ws.scan.folders.some((folder) => folder.id === parentId)) {
        throw new Error('上级文件夹不存在')
      }
      const containerDir = parentId ? toAbs(dataDir, parentId) : dataDir
      const target = await uniquePath(ctx, containerDir, sanitizeName(name), '')
      try {
        await ctx.fs.mkdirAt(target)
      } catch (err) {
        throw new Error(`创建文件夹失败：${errorText(err)}`)
      }
      const folderName = basename(target)
      const newId = parentId ? `${parentId}/${folderName}` : folderName
      const siblings = ws.scan.folders.filter((folder) => folder.parentId === parentId)
      if (siblings.length > 0) {
        const maxOrder = siblings.reduce((max, folder) => Math.max(max, folder.order), -1)
        const order = maxOrder + 1
        if (order !== 0) {
          const nowIso = new Date().toISOString()
          await writeFolderMeta(ctx, target, { order, createdAt: nowIso, updatedAt: nowIso })
        }
      }
      return { snapshot: await freshSnapshot(ctx, ws.settings), id: newId }
    }
  }),

  renameFolder: defineHandler({
    input: (raw): { id: string; name: string } => {
      const label = argsLabel('renameFolder')
      const args = expectObject(raw, label)
      const id = expectString(args.id, `${label}.id`)
      assertFolderId(id, `${label}.id`)
      return { id, name: expectString(args.name, `${label}.name`) }
    },
    run: async ({ id, name }, ctx): Promise<MutationResult> => {
      const ws = await loadWorkspace(ctx)
      const dataDir = ws.resolved.dir
      const folder = ws.scan.folders.find((item) => item.id === id)
      if (!folder) throw new Error('文件夹不存在')
      const containerDir = folder.parentId ? toAbs(dataDir, folder.parentId) : dataDir
      const oldFull = toAbs(dataDir, id)
      const candidate = await uniquePath(ctx, containerDir, sanitizeName(name), '', oldFull)
      const finalFull = samePath(candidate, oldFull) ? oldFull : candidate
      if (!samePath(finalFull, oldFull)) {
        try {
          await ctx.fs.renameAt(oldFull, finalFull)
        } catch (err) {
          throw new Error(`重命名文件夹失败：${errorText(err)}`)
        }
      }
      const meta = ws.scan.folderMetas.get(id)
      if (meta) {
        await writeFolderMeta(ctx, finalFull, {
          order: meta.order,
          createdAt: meta.createdAt || folder.createdAt,
          updatedAt: new Date().toISOString()
        })
      }
      const newName = basename(finalFull)
      const newId = folder.parentId ? `${folder.parentId}/${newName}` : newName
      return { snapshot: await freshSnapshot(ctx, ws.settings), id: newId }
    }
  }),

  previewDeleteFolder: defineHandler({
    input: (raw): { id: string } => {
      const label = argsLabel('previewDeleteFolder')
      const args = expectObject(raw, label)
      const id = expectString(args.id, `${label}.id`)
      assertFolderId(id, `${label}.id`)
      return { id }
    },
    run: async ({ id }, ctx): Promise<DeleteFolderPreview> => {
      const ws = await loadWorkspace(ctx)
      if (!ws.scan.folders.some((folder) => folder.id === id)) throw new Error('文件夹不存在')
      const prefix = `${id}/`
      const memos = ws.scan.memos.filter((memo) => memo.id.startsWith(prefix)).length
      const folders = ws.scan.folders.filter((folder) => folder.id.startsWith(prefix)).length
      return { memos, folders }
    }
  }),

  deleteFolder: defineHandler({
    input: (raw): { id: string } => {
      const label = argsLabel('deleteFolder')
      const args = expectObject(raw, label)
      const id = expectString(args.id, `${label}.id`)
      assertFolderId(id, `${label}.id`)
      return { id }
    },
    run: async ({ id }, ctx): Promise<MutationResult> => {
      const ws = await loadWorkspace(ctx)
      if (!ws.scan.folders.some((folder) => folder.id === id)) throw new Error('文件夹不存在')
      try {
        await ctx.fs.removeAt(toAbs(ws.resolved.dir, id))
      } catch (err) {
        throw new Error(`删除文件夹失败：${errorText(err)}`)
      }
      return { snapshot: await freshSnapshot(ctx, ws.settings) }
    }
  }),

  moveFolder: defineHandler({
    input: (raw): { id: string; parentId: string | null; index?: number } => {
      const label = argsLabel('moveFolder')
      const args = expectObject(raw, label)
      const id = expectString(args.id, `${label}.id`)
      assertFolderId(id, `${label}.id`)
      const parentId = nullableString(args.parentId, `${label}.parentId`)
      if (parentId !== null) assertFolderId(parentId, `${label}.parentId`)
      const index = optionalIndex(args.index, `${label}.index`)
      return index === undefined ? { id, parentId } : { id, parentId, index }
    },
    run: async ({ id, parentId, index }, ctx): Promise<MutationResult> => {
      const ws = await loadWorkspace(ctx)
      const dataDir = ws.resolved.dir
      const folder = ws.scan.folders.find((item) => item.id === id)
      if (!folder) throw new Error('文件夹不存在')
      if (parentId !== null) {
        if (parentId === id || parentId.startsWith(`${id}/`)) {
          throw new Error('不能把文件夹移动到它自己或子文件夹中')
        }
        if (!ws.scan.folders.some((item) => item.id === parentId)) {
          throw new Error('目标文件夹不存在')
        }
      }
      const oldFull = toAbs(dataDir, id)
      const targetContainerDir = parentId ? toAbs(dataDir, parentId) : dataDir
      const candidate = await uniquePath(ctx, targetContainerDir, folder.name, '', oldFull)
      const finalFull = samePath(candidate, oldFull) ? oldFull : candidate
      if (!samePath(finalFull, oldFull)) {
        try {
          await ctx.fs.renameAt(oldFull, finalFull)
        } catch (err) {
          throw new Error(`移动文件夹失败：${errorText(err)}`)
        }
      }
      const newName = basename(finalFull)
      const newId = parentId ? `${parentId}/${newName}` : newName
      const afterScan = await scanDataDir(ctx, dataDir)
      const siblings = afterScan.folders.filter((item) => item.parentId === parentId)
      const moved = siblings.find((item) => item.id === newId)
      if (moved) {
        const ordered: FolderNode[] = siblings.filter((item) => item.id !== newId)
        const at = index === undefined ? ordered.length : Math.max(0, Math.min(index, ordered.length))
        ordered.splice(at, 0, moved)
        await persistFolderOrders(ctx, dataDir, ordered, afterScan.folderMetas)
      }
      return { snapshot: await freshSnapshot(ctx, ws.settings), id: newId }
    }
  }),

  reorderFolder: defineHandler({
    input: (raw): { id: string; index: number } => {
      const label = argsLabel('reorderFolder')
      const args = expectObject(raw, label)
      const id = expectString(args.id, `${label}.id`)
      assertFolderId(id, `${label}.id`)
      return { id, index: requiredIndex(args.index, `${label}.index`) }
    },
    run: async ({ id, index }, ctx): Promise<MutationResult> => {
      const ws = await loadWorkspace(ctx)
      const dataDir = ws.resolved.dir
      const folder = ws.scan.folders.find((item) => item.id === id)
      if (!folder) throw new Error('文件夹不存在')
      const siblings = ws.scan.folders.filter((item) => item.parentId === folder.parentId)
      const ordered: FolderNode[] = siblings.filter((item) => item.id !== id)
      const at = Math.max(0, Math.min(index, ordered.length))
      ordered.splice(at, 0, folder)
      await persistFolderOrders(ctx, dataDir, ordered, ws.scan.folderMetas)
      return { snapshot: await freshSnapshot(ctx, ws.settings), id }
    }
  }),

  pickDataDir: defineHandler({
    run: async (_args: unknown, ctx): Promise<string | null> => ctx.pickDirectory()
  }),

  setDataDir: defineHandler({
    input: (raw): { dir: string } => {
      const label = argsLabel('setDataDir')
      const args = expectObject(raw, label)
      const dir = expectString(args.dir, `${label}.dir`).trim()
      if (!dir) throw new Error(`${label}.dir 必须是非空字符串`)
      if (!isAbsolutePathLike(dir)) throw new Error('数据目录必须是绝对路径')
      return { dir }
    },
    run: async ({ dir }, ctx): Promise<MutationResult> => {
      const settings = await readSettings(ctx)
      const resolved = await resolveDataDir(ctx, settings)
      const targetDir = joinPath(dir, DATA_DIR_SUBDIR)
      const same = samePath(targetDir, resolved.dir)
      if (!same) {
        const state = await dirState(ctx, targetDir)
        if (state === 'other') throw new Error('目标路径已存在同名文件，请换一个目录')
        if (state === 'dir') {
          let names: string[]
          try {
            names = await ctx.fs.listAt(targetDir)
          } catch (err) {
            throw new Error(`无法读取目标目录：${errorText(err)}`)
          }
          if (names.length > 0) {
            throw new Error('目标目录已存在 voice-memo 文件夹且非空，请换一个目录或先清空')
          }
        }
      }
      if (same && settings.dataDir === dir) {
        return { snapshot: await freshSnapshot(ctx, settings) }
      }
      await switchDataDir(ctx, settings, resolved.dir, targetDir, dir)
      const nextSettings: PluginSettings = { ...settings, dataDir: dir }
      return { snapshot: await freshSnapshot(ctx, nextSettings) }
    }
  }),

  resetDataDir: defineHandler({
    run: async (_args: unknown, ctx): Promise<MutationResult> => {
      const settings = await readSettings(ctx)
      const resolved = await resolveDataDir(ctx, settings)
      const defaultDir = joinPath(ctx.dataPath, 'memos')
      const same = samePath(resolved.dir, defaultDir)
      if (!same) {
        const state = await dirState(ctx, defaultDir)
        if (state === 'other') throw new Error('默认数据目录的位置被同名文件占用，无法迁回')
        if (state === 'dir') {
          let names: string[]
          try {
            names = await ctx.fs.listAt(defaultDir)
          } catch (err) {
            throw new Error(`无法读取默认数据目录：${errorText(err)}`)
          }
          if (names.length > 0) {
            throw new Error('默认数据目录中已有内容，无法自动迁回，请先清空该目录')
          }
        }
      }
      if (same && settings.dataDir === null) {
        return { snapshot: await freshSnapshot(ctx, settings) }
      }
      await switchDataDir(ctx, settings, resolved.dir, defaultDir, null)
      const nextSettings: PluginSettings = { ...settings, dataDir: null }
      return { snapshot: await freshSnapshot(ctx, nextSettings) }
    }
  }),

  retryDataDir: defineHandler({
    run: async (_args: unknown, ctx): Promise<MutationResult> => {
      return { snapshot: await freshSnapshot(ctx) }
    }
  }),

  pickExportDir: defineHandler({
    run: async (_args: unknown, ctx): Promise<string | null> => ctx.pickDirectory()
  }),

  setExportDir: defineHandler({
    input: (raw): { dir: string | null } => {
      const label = argsLabel('setExportDir')
      const args = expectObject(raw, label)
      if (args.dir === undefined || args.dir === null || args.dir === '') return { dir: null }
      const dir = expectString(args.dir, `${label}.dir`).trim()
      if (!dir) return { dir: null }
      if (!isAbsolutePathLike(dir)) throw new Error('导出目录必须是绝对路径')
      return { dir }
    },
    run: async ({ dir }, ctx): Promise<{ exportDir: string | null }> => {
      const settings = await readSettings(ctx)
      const next: PluginSettings = { ...settings, exportDir: dir }
      await writeSettings(ctx, next)
      return { exportDir: next.exportDir }
    }
  }),

  exportItems: defineHandler({
    input: (raw): { items: ExportItem[]; dir?: string } => {
      const label = argsLabel('exportItems')
      const args = expectObject(raw, label)
      const list = expectArray(args.items, `${label}.items`)
      const items: ExportItem[] = list.map((item, index) => {
        const entryLabel = `${label}.items[${index}]`
        const record = expectObject(item, entryLabel)
        const kind = expectString(record.kind, `${entryLabel}.kind`)
        if (kind !== 'memo' && kind !== 'folder') {
          throw new Error(`${entryLabel}.kind 只能是 memo 或 folder`)
        }
        const id = expectString(record.id, `${entryLabel}.id`)
        if (kind === 'memo') assertMemoId(id, `${entryLabel}.id`)
        else assertFolderId(id, `${entryLabel}.id`)
        return { kind, id }
      })
      const dir = optionalDirValue(args.dir, `${label}.dir`)
      return dir === undefined ? { items } : { items, dir }
    },
    run: async ({ items, dir }, ctx): Promise<ExportResult> => {
      if (!items.length) throw new Error('没有可导出的内容')
      const settings = await readSettings(ctx)
      const exportDir = dir || settings.exportDir
      if (!exportDir) throw new Error('请先选择导出目录')
      if (!isAbsolutePathLike(exportDir)) throw new Error('导出目录必须是绝对路径')
      const resolved = await resolveDataDir(ctx, settings)
      const scan = await scanDataDir(ctx, resolved.dir)
      const folderNodes = new Map(scan.folders.map((folder) => [folder.id, folder]))
      const memoNodes = new Map(scan.memos.map((memo) => [memo.id, memo]))
      const selectedFolders = new Set<string>()
      const selectedMemos = new Set<string>()
      for (const item of items) {
        if (item.kind === 'folder') {
          if (!folderNodes.has(item.id)) throw new Error(`导出的文件夹不存在：${item.id}`)
          const prefix = `${item.id}/`
          for (const folder of scan.folders) {
            if (folder.id === item.id || folder.id.startsWith(prefix)) selectedFolders.add(folder.id)
          }
          for (const memo of scan.memos) {
            if (memo.id.startsWith(prefix)) selectedMemos.add(memo.id)
          }
        } else {
          if (!memoNodes.has(item.id)) throw new Error(`导出的备忘录不存在：${item.id}`)
          selectedMemos.add(item.id)
        }
      }
      try {
        await ctx.fs.mkdirAt(exportDir)
      } catch (err) {
        throw new Error(`无法创建导出目录：${errorText(err)}`)
      }

      const single = items.length === 1 && items[0].kind === 'memo'
      if (single) {
        const memoId = items[0].id
        const node = memoNodes.get(memoId) as MemoNode
        const content = scan.memoContents.get(memoId) ?? ''
        const target = await uniquePath(ctx, exportDir, sanitizeName(node.title), '.md')
        try {
          await writeTextAtomic(ctx, target, memoMarkdown(node.title, content))
        } catch (err) {
          throw new Error(`导出失败：${errorText(err)}`)
        }
        await openExportDir(ctx, exportDir)
        return { kind: 'markdown', paths: [target], memoCount: 1, folderCount: 0 }
      }

      const folderIds = [...selectedFolders].sort((a, b) => a.localeCompare(b))
      const memoIds = [...selectedMemos].sort((a, b) => a.localeCompare(b))
      const entries: ZipEntry[] = []
      for (const id of folderIds) entries.push({ path: `${id}/`, data: new Uint8Array(0) })
      for (const id of memoIds) {
        const node = memoNodes.get(id) as MemoNode
        const content = scan.memoContents.get(id) ?? ''
        entries.push({ path: id, data: encodeUtf8(memoMarkdown(node.title, content)) })
      }
      const target = await uniquePath(ctx, exportDir, `voice-memo-${exportStamp()}`, '.zip')
      try {
        await ctx.fs.writeBytesAt(target, buildZip(entries))
      } catch (err) {
        throw new Error(`导出失败：${errorText(err)}`)
      }
      await openExportDir(ctx, exportDir)
      return { kind: 'zip', paths: [target], memoCount: memoIds.length, folderCount: folderIds.length }
    }
  }),

  setApiKey: defineHandler({
    input: (raw): { plainKey: string } => {
      const label = argsLabel('setApiKey')
      const args = expectObject(raw, label)
      const plainKey = expectString(args.plainKey, `${label}.plainKey`).trim()
      if (!plainKey) throw new Error('请输入 API key')
      return { plainKey }
    },
    run: async ({ plainKey }, ctx): Promise<KeyStatus> => {
      if (!ctx.secrets.available()) throw new Error('系统加密不可用，无法保存 API key')
      const settings = await readSettings(ctx)
      let cipher: string
      try {
        cipher = await ctx.secrets.encrypt(plainKey)
      } catch (err) {
        throw new Error(`保存 API key 失败：${errorText(err)}`)
      }
      await writeSettings(ctx, { ...settings, apiKeyCipher: cipher })
      return { keyConfigured: true, encryptionAvailable: ctx.secrets.available() }
    }
  }),

  clearApiKey: defineHandler({
    run: async (_args: unknown, ctx): Promise<KeyStatus> => {
      const settings = await readSettings(ctx)
      await writeSettings(ctx, { dataDir: settings.dataDir, exportDir: settings.exportDir })
      return { keyConfigured: false, encryptionAvailable: ctx.secrets.available() }
    }
  }),

  checkApiKey: defineHandler({
    run: async (_args: unknown, ctx): Promise<KeyCheckResult> => {
      const settings = await readSettings(ctx)
      if (!settings.apiKeyCipher) return { ok: false, message: '尚未填写 API key' }
      let apiKey: string
      try {
        apiKey = await ctx.secrets.decrypt(settings.apiKeyCipher)
      } catch {
        return { ok: false, message: '无法校验，请直接录一段语音试一次' }
      }
      if (!apiKey) return { ok: false, message: '尚未填写 API key' }
      const controller = new AbortController()
      const timer = setTimeout(() => controller.abort(), 15000)
      try {
        const response = await fetch(`${DEEPSEEK_API_BASE}/user/balance`, {
          headers: { Authorization: `Bearer ${apiKey}` },
          signal: controller.signal
        })
        if (response.status === 200) return { ok: true, message: '连接正常' }
        if (response.status === 401) return { ok: false, message: 'API key 无效或已过期' }
        return { ok: false, message: '无法校验，请直接录一段语音试一次' }
      } catch {
        return { ok: false, message: '无法校验，请直接录一段语音试一次' }
      } finally {
        clearTimeout(timer)
      }
    }
  }),

  transcribe: defineHandler({
    input: (raw): { audioBase64: string; fileName: string } => {
      const label = argsLabel('transcribe')
      const args = expectObject(raw, label)
      return {
        audioBase64: expectString(args.audioBase64, `${label}.audioBase64`),
        fileName: expectString(args.fileName, `${label}.fileName`)
      }
    },
    run: async ({ audioBase64, fileName }, ctx): Promise<TranscribeResult> => {
      const settings = await readSettings(ctx)
      const apiKey = await decryptStoredKey(ctx, settings)
      const audio = decodeAudioBase64(audioBase64)
      const safeName = basename(fileName).replace(/[\r\n"]/g, '_') || 'audio.wav'
      const multipart = buildMultipartBody(ctx, audio, safeName)
      const headers: Record<string, string> = { Authorization: `Bearer ${apiKey}` }
      if (multipart.contentType) headers['Content-Type'] = multipart.contentType
      const controller = new AbortController()
      const timer = setTimeout(() => controller.abort(), ASR_TIMEOUT_MS)
      let response: Response
      try {
        response = await fetch(`${DEEPSEEK_API_BASE}/v1/tools/asr`, {
          method: 'POST',
          headers,
          body: multipart.body,
          signal: controller.signal
        })
      } catch {
        throw new Error('无法连接识别服务')
      } finally {
        clearTimeout(timer)
      }
      if (response.status === 401) throw new Error('API key 无效或已过期')
      if (response.status === 413) throw new Error('音频超出接口大小上限')
      if (response.status === 429) throw new Error('请求过于频繁，请稍后重试')
      if (!response.ok) throw new Error(`识别服务异常（HTTP ${response.status}）`)
      let payload: unknown
      try {
        payload = await response.json()
      } catch {
        throw new Error('识别结果解析失败')
      }
      if (!payload || typeof payload !== 'object' || Array.isArray(payload)) {
        throw new Error('识别结果解析失败')
      }
      const record = payload as Record<string, unknown>
      if (typeof record.text !== 'string') throw new Error('识别结果解析失败')
      const durationMs =
        typeof record.duration_ms === 'number' && Number.isFinite(record.duration_ms)
          ? record.duration_ms
          : 0
      return { text: record.text, durationMs }
    }
  }),

  portableExport: defineHandler({
    input: (raw): { includeSecrets: boolean } => {
      const label = argsLabel('portableExport')
      const args: Record<string, unknown> =
        raw === undefined || raw === null ? {} : expectObject(raw, label)
      const includeSecrets = optionalBoolean(args.includeSecrets, `${label}.includeSecrets`)
      return { includeSecrets: includeSecrets === true }
    },
    run: async ({ includeSecrets }, ctx): Promise<PortablePayload> => {
      const settings = await readSettings(ctx)
      const resolved = await resolveDataDir(ctx, settings)
      const scan = await scanDataDir(ctx, resolved.dir)
      const folders = [...scan.folders]
        .sort((a, b) => a.id.localeCompare(b.id))
        .map((folder) => ({
          path: folder.id,
          order: folder.order,
          createdAt: folder.createdAt,
          updatedAt: folder.updatedAt
        }))
      const memos = [...scan.memos]
        .sort((a, b) => a.id.localeCompare(b.id))
        .map((memo) => ({
          path: memo.id,
          title: memo.title,
          order: memo.order,
          createdAt: memo.createdAt,
          updatedAt: memo.updatedAt,
          content: scan.memoContents.get(memo.id) ?? ''
        }))
      const payload: PortablePayload = { version: 1, folders, memos }
      if (includeSecrets && settings.apiKeyCipher) {
        try {
          const key = await ctx.secrets.decrypt(settings.apiKeyCipher)
          if (key) payload.apiKey = key
        } catch {
          /* 解密失败时不导出密钥 */
        }
      }
      return payload
    }
  }),

  portableImport: defineHandler({
    input: (raw): PortableInput => parsePortablePayload(raw),
    run: async (payload, ctx): Promise<MutationResult> => {
      const settings = await readSettings(ctx)
      const resolved = await resolveDataDir(ctx, settings)
      const dataDir = resolved.dir
      await clearPluginContent(ctx, dataDir)

      const folderPaths = new Set<string>()
      for (const folder of payload.folders) {
        const segments = folder.path.split('/')
        for (let index = 1; index <= segments.length; index += 1) {
          folderPaths.add(segments.slice(0, index).join('/'))
        }
      }
      const orderedFolders = [...folderPaths].sort(
        (a, b) => a.split('/').length - b.split('/').length || a.localeCompare(b)
      )
      for (const path of orderedFolders) {
        try {
          await ctx.fs.mkdirAt(toAbs(dataDir, path))
        } catch (err) {
          throw new Error(`重建文件夹失败（${path}）：${errorText(err)}`)
        }
      }
      for (const folder of payload.folders) {
        try {
          await writeFolderMeta(ctx, toAbs(dataDir, folder.path), {
            order: folder.order,
            createdAt: folder.createdAt,
            updatedAt: folder.updatedAt
          })
        } catch (err) {
          throw new Error(`写入文件夹元数据失败（${folder.path}）：${errorText(err)}`)
        }
      }
      for (const memo of payload.memos) {
        const segments = memo.path.split('/')
        const parentRel = segments.slice(0, -1).join('/')
        try {
          if (parentRel) await ctx.fs.mkdirAt(toAbs(dataDir, parentRel))
          await writeTextAtomic(
            ctx,
            toAbs(dataDir, memo.path),
            serializeMemoText({
              title: memo.title,
              order: memo.order,
              createdAt: memo.createdAt,
              updatedAt: memo.updatedAt,
              content: memo.content
            })
          )
        } catch (err) {
          throw new Error(`导入备忘录失败（${memo.path}）：${errorText(err)}`)
        }
      }

      let nextSettings = settings
      if (payload.apiKey) {
        if (!ctx.secrets.available()) throw new Error('系统加密不可用，无法导入 API key')
        try {
          const cipher = await ctx.secrets.encrypt(payload.apiKey)
          nextSettings = { ...settings, apiKeyCipher: cipher }
          await writeSettings(ctx, nextSettings)
        } catch (err) {
          throw new Error(`导入 API key 失败：${errorText(err)}`)
        }
      }
      return { snapshot: await freshSnapshot(ctx, nextSettings) }
    }
  })
}

export default definePlugin({ manifest, handlers })
