import { app } from 'electron'
import { promises as fs } from 'node:fs'
import type { Dirent, Stats } from 'node:fs'
import type { FileHandle } from 'node:fs/promises'
import path from 'node:path'
import { JsonStore } from './store'
import { setLocale, t } from './i18n'
import { LOCALES } from '../shared/types'
import type {
  AppInfo,
  AppSettings,
  CloseAction,
  Locale,
  LoginItemState,
  StorageEntry,
  StorageSummary,
  UpdateProxyMode
} from '../shared/types'

/** 默认设置必须与历史行为一致：关闭按钮收进托盘，界面语言为简体中文 */
export const DEFAULT_APP_SETTINGS: AppSettings = {
  closeAction: 'tray',
  disabledPlugins: [],
  locale: 'zh-CN',
  updateProxyMode: 'system',
  updateProxyUrl: '',
  alwaysOnTop: false,
  hardwareAcceleration: true,
  updateAutoCheck: true
}

const NS = 'app.settings'
const LICENSE_MAX_BYTES = 64 * 1024

const store = new JsonStore()

/** 模块级缓存：窗口关闭处理等主进程逻辑可以同步读取 */
let cached: AppSettings = { ...DEFAULT_APP_SETTINGS }

/** 加载失败记录：非空表示设置文件不可读或损坏，禁止写入，也不向渲染层返回默认值 */
let loadError: string | null = null

/** 只接受非数组的纯对象，避免数组 / null / 类实例混入 */
function isRecord(value: unknown): value is Record<string, unknown> {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return false
  const proto = Object.getPrototypeOf(value)
  return proto === Object.prototype || proto === null
}

function isCloseAction(value: unknown): value is CloseAction {
  return value === 'tray' || value === 'quit'
}

function isLocale(value: unknown): value is Locale {
  return typeof value === 'string' && (LOCALES as readonly string[]).includes(value)
}

function isPluginIdList(value: unknown): value is string[] {
  return (
    Array.isArray(value) &&
    value.every((item) => typeof item === 'string' && item.length > 0)
  )
}

function isUpdateProxyMode(value: unknown): value is UpdateProxyMode {
  return value === 'system' || value === 'manual' || value === 'direct'
}

/** 代理地址允许留空，非空时必须带支持的协议前缀且不含空白字符 */
function isUpdateProxyUrl(value: string): boolean {
  if (!value) return true
  return /^(https?|socks[45]?):\/\/\S+$/i.test(value)
}

function cloneSettings(settings: AppSettings): AppSettings {
  return {
    ...settings,
    disabledPlugins: [...settings.disabledPlugins],
    locale: settings.locale,
    updateProxyMode: settings.updateProxyMode,
    updateProxyUrl: settings.updateProxyUrl,
    alwaysOnTop: settings.alwaysOnTop,
    hardwareAcceleration: settings.hardwareAcceleration,
    updateAutoCheck: settings.updateAutoCheck
  }
}

/** 清洗落盘内容：非对象整体回退默认，非法取值回退默认，未知字段丢弃 */
function normalizeSettings(value: unknown): AppSettings {
  if (!isRecord(value)) return cloneSettings(DEFAULT_APP_SETTINGS)
  const disabledPlugins = isPluginIdList(value.disabledPlugins)
    ? [...new Set(value.disabledPlugins)]
    : []
  const rawProxyUrl = typeof value.updateProxyUrl === 'string' ? value.updateProxyUrl.trim() : ''
  return {
    closeAction: isCloseAction(value.closeAction)
      ? value.closeAction
      : DEFAULT_APP_SETTINGS.closeAction,
    disabledPlugins,
    locale: isLocale(value.locale) ? value.locale : DEFAULT_APP_SETTINGS.locale,
    updateProxyMode: isUpdateProxyMode(value.updateProxyMode)
      ? value.updateProxyMode
      : DEFAULT_APP_SETTINGS.updateProxyMode,
    updateProxyUrl: isUpdateProxyUrl(rawProxyUrl) ? rawProxyUrl : DEFAULT_APP_SETTINGS.updateProxyUrl,
    alwaysOnTop:
      typeof value.alwaysOnTop === 'boolean'
        ? value.alwaysOnTop
        : DEFAULT_APP_SETTINGS.alwaysOnTop,
    hardwareAcceleration:
      typeof value.hardwareAcceleration === 'boolean'
        ? value.hardwareAcceleration
        : DEFAULT_APP_SETTINGS.hardwareAcceleration,
    updateAutoCheck:
      typeof value.updateAutoCheck === 'boolean'
        ? value.updateAutoCheck
        : DEFAULT_APP_SETTINGS.updateAutoCheck
  }
}

/**
 * 读取应用设置并写入缓存。
 * 读取失败或内容损坏时原样向上抛错，绝不回退写回，避免覆盖仍可恢复的文件。
 */
export async function loadAppSettings(): Promise<AppSettings> {
  try {
    const raw = await store.read<unknown>(NS, cloneSettings(DEFAULT_APP_SETTINGS))
    cached = normalizeSettings(raw)
    setLocale(cached.locale)
    loadError = null
    return cloneSettings(cached)
  } catch (err) {
    loadError = err instanceof Error ? err.message : String(err)
    throw err
  }
}

export function getAppSettings(): AppSettings {
  return cloneSettings(cached)
}

/** 渲染层读取设置前调用：加载失败时抛错给页面，不能把默认值当成真实设置 */
export function requireAppSettings(): AppSettings {
  if (loadError !== null) {
    throw new Error(t('error.settingsUnreadable', { reason: loadError }))
  }
  return cloneSettings(cached)
}

/** 只接受白名单键，非法取值直接报错；写入成功后更新缓存 */
export async function updateAppSettings(patch: unknown): Promise<AppSettings> {
  if (loadError !== null) {
    throw new Error(t('error.settingsWriteStopped'))
  }
  if (!isRecord(patch)) throw new Error(t('error.settingsPatchNotObject'))
  const next: AppSettings = cloneSettings(cached)
  if (Object.hasOwn(patch, 'closeAction')) {
    if (!isCloseAction(patch.closeAction)) throw new Error(t('error.invalidCloseAction'))
    next.closeAction = patch.closeAction
  }
  if (Object.hasOwn(patch, 'disabledPlugins')) {
    if (!isPluginIdList(patch.disabledPlugins)) {
      throw new Error(t('error.invalidDisabledPlugins'))
    }
    next.disabledPlugins = [...new Set(patch.disabledPlugins)]
  }
  if (Object.hasOwn(patch, 'locale')) {
    if (!isLocale(patch.locale)) throw new Error(t('error.invalidLocale'))
    next.locale = patch.locale
  }
  if (Object.hasOwn(patch, 'updateProxyMode')) {
    if (!isUpdateProxyMode(patch.updateProxyMode)) {
      throw new Error(t('error.invalidUpdateProxyMode'))
    }
    next.updateProxyMode = patch.updateProxyMode
  }
  if (Object.hasOwn(patch, 'updateProxyUrl')) {
    if (typeof patch.updateProxyUrl !== 'string') {
      throw new Error(t('error.invalidUpdateProxyUrl'))
    }
    const url = patch.updateProxyUrl.trim()
    if (!isUpdateProxyUrl(url)) throw new Error(t('error.invalidUpdateProxyUrl'))
    next.updateProxyUrl = url
  }
  if (Object.hasOwn(patch, 'alwaysOnTop')) {
    if (typeof patch.alwaysOnTop !== 'boolean') throw new Error(t('error.invalidAlwaysOnTop'))
    next.alwaysOnTop = patch.alwaysOnTop
  }
  if (Object.hasOwn(patch, 'hardwareAcceleration')) {
    if (typeof patch.hardwareAcceleration !== 'boolean') {
      throw new Error(t('error.invalidHardwareAcceleration'))
    }
    next.hardwareAcceleration = patch.hardwareAcceleration
  }
  if (Object.hasOwn(patch, 'updateAutoCheck')) {
    if (typeof patch.updateAutoCheck !== 'boolean') {
      throw new Error(t('error.invalidUpdateAutoCheck'))
    }
    next.updateAutoCheck = patch.updateAutoCheck
  }
  await store.write(NS, next)
  cached = next
  setLocale(cached.locale)
  return cloneSettings(cached)
}

export function readLoginItem(): LoginItemState {
  return { openAtLogin: app.getLoginItemSettings().openAtLogin }
}

export function writeLoginItem(openAtLogin: boolean): LoginItemState {
  app.setLoginItemSettings({ openAtLogin })
  return readLoginItem()
}

/** 递归统计文件或目录占用；读取失败返回 null 由调用方跳过 */
async function pathSize(target: string): Promise<number | null> {
  let stat: Stats
  try {
    stat = await fs.lstat(target)
  } catch {
    return null
  }
  if (stat.isFile()) return stat.size
  if (!stat.isDirectory()) return null

  let names: string[]
  try {
    names = await fs.readdir(target)
  } catch {
    return null
  }
  let total = 0
  for (const name of names) {
    const size = await pathSize(path.join(target, name))
    if (size !== null) total += size
  }
  return total
}

/** 只读统计 plugin-data 下每个插件目录的占用，按字节数降序 */
export async function measureStorageUsage(): Promise<StorageEntry[]> {
  const root = app.getPath('userData')
  const pluginsDir = path.join(root, 'plugin-data')
  let children: Dirent[]
  try {
    children = await fs.readdir(pluginsDir, { withFileTypes: true })
  } catch {
    // 目录不存在或无法读取，没有插件数据需要统计
    return []
  }

  const entries: StorageEntry[] = []
  for (const child of children) {
    const bytes = await pathSize(path.join(pluginsDir, child.name))
    if (bytes === null) continue
    entries.push({ name: `plugin-data/${child.name}`, bytes })
  }

  entries.sort((a, b) => b.bytes - a.bytes)
  return entries
}

/** 统计宿主与全部插件数据的总占用，并读取数据所在磁盘的容量 */
export async function measureStorageSummary(): Promise<StorageSummary> {
  const root = app.getPath('userData')
  let hostBytes = 0
  let children: Dirent[] = []
  try {
    children = await fs.readdir(root, { withFileTypes: true })
  } catch {
    /* 用户数据目录无法读取时按 0 计 */
  }
  for (const child of children) {
    if (child.name === 'plugin-data') continue
    const size = await pathSize(path.join(root, child.name))
    if (size !== null) hostBytes += size
  }
  const entries = await measureStorageUsage()
  const pluginBytes = entries.reduce((sum, entry) => sum + entry.bytes, 0)
  let diskTotal = 0
  let diskFree = 0
  try {
    const stats = await fs.statfs(root)
    diskTotal = stats.blocks * stats.bsize
    diskFree = stats.bavail * stats.bsize
  } catch {
    /* 磁盘容量读取失败时仅显示应用占用 */
  }
  return {
    appBytes: hostBytes + pluginBytes,
    hostBytes,
    pluginBytes,
    diskTotal,
    diskFree
  }
}

/** 读取应用根目录 LICENSE，上限 64KB，失败返回空字符串 */
async function readLicense(): Promise<string> {
  const file = path.join(app.getAppPath(), 'LICENSE')
  let handle: FileHandle | null = null
  try {
    handle = await fs.open(file, 'r')
    const buffer = Buffer.alloc(LICENSE_MAX_BYTES)
    const { bytesRead } = await handle.read(buffer, 0, LICENSE_MAX_BYTES, 0)
    return buffer.subarray(0, bytesRead).toString('utf-8')
  } catch {
    return ''
  } finally {
    if (handle) {
      try {
        await handle.close()
      } catch {
        /* 关闭失败忽略 */
      }
    }
  }
}

export async function readAppInfo(): Promise<AppInfo> {
  return {
    name: app.getName(),
    version: app.getVersion(),
    electron: process.versions.electron,
    chrome: process.versions.chrome,
    node: process.versions.node,
    platform: process.platform,
    dataPath: app.getPath('userData'),
    license: await readLicense()
  }
}
