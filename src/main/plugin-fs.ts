import { app } from 'electron'
import { promises as fs } from 'node:fs'
import path from 'node:path'
import { StoreCorruptError } from './store'
import { t } from './i18n'
import type { FileStat, PluginContext, PluginPermission } from '../shared/types'

/** 插件数据目录固定为 userData/plugin-data/<id>/，由框架创建与拥有 */
export function pluginDataDir(pluginId: string): string {
  return path.join(app.getPath('userData'), 'plugin-data', pluginId)
}

/** 存储键不能带路径分隔符，否则会越出 plugin-data/<id>/store/ */
function assertStoreKey(key: string): void {
  if (typeof key !== 'string' || !key || key.includes('/') || key.includes('\\') || key.includes('\0')) {
    throw new Error(t('error.invalidStorageKey', { key: String(key) }))
  }
}

/**
 * 插件 JSON 存储：键映射到 plugin-data/<id>/store/<key>.json。
 * 语义与框架的 JsonStore 一致：内存缓存、写入串行化、原子替换、损坏时抛错并保留原文件。
 */
export class PluginStore {
  private cache = new Map<string, unknown>()
  private chains = new Map<string, Promise<unknown>>()
  private readonly pluginId: string

  constructor(pluginId: string) {
    this.pluginId = pluginId
  }

  private dir(): string {
    return path.join(pluginDataDir(this.pluginId), 'store')
  }

  private file(key: string): string {
    assertStoreKey(key)
    return path.join(this.dir(), `${key}.json`)
  }

  /**
   * 读取键对应的数据。只有文件不存在才回退 fallback。
   * 读取失败或内容损坏时抛错，绝不返回兜底值：调用方见到兜底值会判定为「首次运行」
   * 并立刻回写，从而用空数据覆盖仍然可恢复的原始文件。
   */
  async get<T>(key: string, fallback: T): Promise<T> {
    assertStoreKey(key)
    if (this.cache.has(key)) return this.cache.get(key) as T

    let raw: string
    try {
      raw = await fs.readFile(this.file(key), 'utf-8')
    } catch (err) {
      const code = (err as NodeJS.ErrnoException).code
      if (code === 'ENOENT') {
        // 真正的首次运行：文件还没生成，回退合法
        this.cache.set(key, fallback)
        return fallback
      }
      // 被占用、权限不足等瞬时错误同样不能回退，否则一次抖动就会清空数据
      throw new Error(
        t('error.pluginStoreReadFailed', {
          id: this.pluginId,
          key,
          code: code ?? t('error.unknownCode')
        })
      )
    }

    try {
      const parsed = JSON.parse(raw) as T
      this.cache.set(key, parsed)
      return parsed
    } catch (err) {
      const backupPath = `${this.file(key)}.corrupt-${Date.now()}`
      let saved: string | null = null
      try {
        await fs.copyFile(this.file(key), backupPath)
        saved = backupPath
      } catch {
        /* 备份失败也要继续报错，损坏文件必须原样保留 */
      }
      throw new StoreCorruptError(
        `${this.pluginId}/${key}`,
        saved,
        err instanceof Error ? err.message : t('error.jsonParseFailed')
      )
    }
  }

  /** 落盘成功后才更新缓存，避免磁盘写失败时内存与磁盘分叉 */
  private async persist<T>(key: string, value: T): Promise<void> {
    await fs.mkdir(this.dir(), { recursive: true })
    const tmp = `${this.file(key)}.tmp`
    await fs.writeFile(tmp, JSON.stringify(value, null, 2), 'utf-8')
    await fs.rename(tmp, this.file(key))
    this.cache.set(key, value)
  }

  set<T>(key: string, value: T): Promise<void> {
    assertStoreKey(key)
    const prev = this.chains.get(key) ?? Promise.resolve()
    const next = prev.then(() => this.persist(key, value))
    this.chains.set(key, next.catch(() => undefined))
    return next
  }

  /** 用 mutator 修改键下的对象，避免并发覆盖 */
  update<T extends Record<string, unknown>>(key: string, mutator: (current: T) => T): Promise<T> {
    assertStoreKey(key)
    const prev = this.chains.get(key) ?? Promise.resolve()
    // 必须在本链内直接落盘：若复用 set()，它会排到「包含本次 update 的链」之后，
    // 两个重叠的 update 会互相等待对方完成而永久死锁
    const next = prev.then(async () => {
      const current = await this.get<T>(key, {} as T)
      const updated = mutator(structuredClone(current))
      await this.persist(key, updated)
      return updated
    })
    this.chains.set(key, next.catch(() => undefined))
    return next
  }
}

function isWithin(base: string, target: string): boolean {
  const offset = path.relative(base, target)
  return offset === '' || (offset !== '..' && !offset.startsWith(`..${path.sep}`) && !path.isAbsolute(offset))
}

/** 将相对路径解析到限定目录内；解析后越界（..、绝对路径、跨盘符）直接抛错 */
function resolveInside(base: string, rel: string, label: string): string {
  if (typeof rel !== 'string') throw new Error(t('fs.mustBeString', { label }))
  if (path.isAbsolute(rel)) throw new Error(t('fs.mustBeRelative', { label, path: rel }))
  const resolved = path.resolve(base, rel)
  if (!isWithin(base, resolved)) {
    throw new Error(t('fs.outsideAllowedDir', { label, path: rel }))
  }
  return resolved
}

function resolveAbsolute(target: string, label: string): string {
  if (typeof target !== 'string' || !path.isAbsolute(target)) {
    throw new Error(t('fs.mustBeAbsolute', { label, path: String(target) }))
  }
  return target
}

async function pathExists(target: string): Promise<boolean> {
  try {
    await fs.access(target)
    return true
  } catch {
    return false
  }
}

async function toFileStat(target: string): Promise<FileStat> {
  const info = await fs.stat(target)
  return { size: info.size, mtimeMs: info.mtimeMs, isDirectory: info.isDirectory() }
}

function isMissing(err: unknown): boolean {
  return (err as NodeJS.ErrnoException | null)?.code === 'ENOENT'
}

const MIGRATED_MARKER = '.legacy-migrated'

export type PermissionCheck = (permission: PluginPermission, capability: string) => void

/**
 * 构造插件的文件系统能力：
 * - 相对路径方法限定在 plugin-data/<id>/ 内；
 * - *At 方法面向绝对路径（fs:any）；
 * - legacy 方法只读访问 userData 下的历史数据，复制只写入插件数据目录且不覆盖已有文件。
 */
export function createPluginFs(pluginId: string, assertPermission: PermissionCheck): PluginContext['fs'] {
  const dataRoot = pluginDataDir(pluginId)
  const userRoot = app.getPath('userData')
  // 标签在每次调用时按当前语言生成，语言切换后报错文案随之更新
  const relLabel = (): string => t('fs.labelRelative', { id: pluginId })
  const absLabel = (): string => t('fs.labelAbsolute', { id: pluginId })
  const legacyLabel = (): string => t('fs.labelLegacy', { id: pluginId })

  const dataPath = (rel: string): string => resolveInside(dataRoot, rel, relLabel())
  const legacyPath = (rel: string): string => resolveInside(userRoot, rel, legacyLabel())

  return {
    readText: async (rel) => {
      assertPermission('fs:own', 'fs.readText')
      return fs.readFile(dataPath(rel), 'utf-8')
    },

    writeText: async (rel, text) => {
      assertPermission('fs:own', 'fs.writeText')
      await fs.writeFile(dataPath(rel), text, 'utf-8')
    },

    readJson: async <T>(rel: string): Promise<T> => {
      assertPermission('fs:own', 'fs.readJson')
      const raw = await fs.readFile(dataPath(rel), 'utf-8')
      try {
        return JSON.parse(raw) as T
      } catch (err) {
        throw new Error(
          t('error.pluginJsonParseFailed', {
            id: pluginId,
            path: rel,
            reason: err instanceof Error ? err.message : t('error.formatError')
          })
        )
      }
    },

    writeJson: async (rel, value) => {
      assertPermission('fs:own', 'fs.writeJson')
      await fs.writeFile(dataPath(rel), JSON.stringify(value, null, 2), 'utf-8')
    },

    exists: async (rel) => {
      assertPermission('fs:own', 'fs.exists')
      return pathExists(dataPath(rel))
    },

    list: async (rel) => {
      assertPermission('fs:own', 'fs.list')
      return fs.readdir(dataPath(rel))
    },

    mkdir: async (rel) => {
      assertPermission('fs:own', 'fs.mkdir')
      await fs.mkdir(dataPath(rel), { recursive: true })
    },

    remove: async (rel) => {
      assertPermission('fs:own', 'fs.remove')
      const target = dataPath(rel)
      if (target === dataRoot) throw new Error(t('error.cannotRemoveDataRoot', { id: pluginId }))
      await fs.rm(target, { recursive: true, force: true })
    },

    rename: async (from, to) => {
      assertPermission('fs:own', 'fs.rename')
      const source = dataPath(from)
      const target = dataPath(to)
      if (source === dataRoot || target === dataRoot) {
        throw new Error(t('error.cannotRenameDataRoot', { id: pluginId }))
      }
      await fs.rename(source, target)
    },

    copy: async (from, to) => {
      assertPermission('fs:own', 'fs.copy')
      await fs.copyFile(dataPath(from), dataPath(to))
    },

    stat: async (rel) => {
      assertPermission('fs:own', 'fs.stat')
      return toFileStat(dataPath(rel))
    },

    readBytes: async (rel) => {
      assertPermission('fs:own', 'fs.readBytes')
      const buffer = await fs.readFile(dataPath(rel))
      // 复制到独立 ArrayBuffer，保证返回类型是 Uint8Array<ArrayBuffer>，可直接作为 Response body
      const bytes = new Uint8Array(buffer.byteLength)
      bytes.set(buffer)
      return bytes
    },

    writeBytes: async (rel, bytes) => {
      assertPermission('fs:own', 'fs.writeBytes')
      await fs.writeFile(dataPath(rel), bytes)
    },

    readTextAt: async (abs) => {
      assertPermission('fs:any', 'fs.readTextAt')
      return fs.readFile(resolveAbsolute(abs, absLabel()), 'utf-8')
    },

    writeTextAt: async (abs, text) => {
      assertPermission('fs:any', 'fs.writeTextAt')
      await fs.writeFile(resolveAbsolute(abs, absLabel()), text, 'utf-8')
    },

    readBytesAt: async (abs) => {
      assertPermission('fs:any', 'fs.readBytesAt')
      const buffer = await fs.readFile(resolveAbsolute(abs, absLabel()))
      const bytes = new Uint8Array(buffer.byteLength)
      bytes.set(buffer)
      return bytes
    },

    writeBytesAt: async (abs, bytes) => {
      assertPermission('fs:any', 'fs.writeBytesAt')
      await fs.writeFile(resolveAbsolute(abs, absLabel()), bytes)
    },

    listAt: async (abs) => {
      assertPermission('fs:any', 'fs.listAt')
      return fs.readdir(resolveAbsolute(abs, absLabel()))
    },

    statAt: async (abs) => {
      assertPermission('fs:any', 'fs.statAt')
      return toFileStat(resolveAbsolute(abs, absLabel()))
    },

    mkdirAt: async (abs) => {
      assertPermission('fs:any', 'fs.mkdirAt')
      await fs.mkdir(resolveAbsolute(abs, absLabel()), { recursive: true })
    },

    removeAt: async (abs) => {
      assertPermission('fs:any', 'fs.removeAt')
      await fs.rm(resolveAbsolute(abs, absLabel()), { recursive: true, force: true })
    },

    renameAt: async (from, to) => {
      assertPermission('fs:any', 'fs.renameAt')
      await fs.rename(resolveAbsolute(from, absLabel()), resolveAbsolute(to, absLabel()))
    },

    copyAt: async (from, to) => {
      assertPermission('fs:any', 'fs.copyAt')
      await fs.copyFile(resolveAbsolute(from, absLabel()), resolveAbsolute(to, absLabel()))
    },

    readLegacy: async (relToUserData) => {
      assertPermission('fs:own', 'fs.readLegacy')
      try {
        return await fs.readFile(legacyPath(relToUserData), 'utf-8')
      } catch (err) {
        if (isMissing(err)) return null
        throw err
      }
    },

    listLegacy: async (relToUserData) => {
      assertPermission('fs:own', 'fs.listLegacy')
      try {
        return await fs.readdir(legacyPath(relToUserData))
      } catch (err) {
        if (isMissing(err)) return []
        throw err
      }
    },

    copyLegacyFile: async (relToUserData, relTarget) => {
      assertPermission('fs:own', 'fs.copyLegacyFile')
      const source = legacyPath(relToUserData)
      const target = dataPath(relTarget)
      try {
        const info = await fs.stat(source)
        if (!info.isFile()) return false
      } catch (err) {
        if (isMissing(err)) return false
        throw err
      }
      if (await pathExists(target)) return true
      await fs.mkdir(path.dirname(target), { recursive: true })
      await fs.copyFile(source, target)
      return true
    },

    copyLegacyDir: async (relToUserData, relTarget) => {
      assertPermission('fs:own', 'fs.copyLegacyDir')
      const source = legacyPath(relToUserData)
      const target = dataPath(relTarget)
      try {
        const info = await fs.stat(source)
        if (!info.isDirectory()) return false
      } catch (err) {
        if (isMissing(err)) return false
        throw err
      }
      await fs.mkdir(target, { recursive: true })
      // force: false 保留目标已有文件，重复迁移不会覆盖用户数据
      await fs.cp(source, target, { recursive: true, force: false, errorOnExist: false })
      return true
    },

    legacyMigrated: async () => {
      assertPermission('fs:own', 'fs.legacyMigrated')
      return pathExists(path.join(dataRoot, MIGRATED_MARKER))
    },

    markLegacyMigrated: async () => {
      assertPermission('fs:own', 'fs.markLegacyMigrated')
      await fs.mkdir(dataRoot, { recursive: true })
      await fs.writeFile(path.join(dataRoot, MIGRATED_MARKER), 'migrated', 'utf-8')
    }
  }
}
