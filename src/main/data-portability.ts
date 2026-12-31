import { app, dialog } from 'electron'
import { promises as fs } from 'node:fs'
import path from 'node:path'
import { callPluginHandler, listManifests } from './plugin-host'
import { t } from './i18n'
import type {
  DataExportOptions,
  DataExportResult,
  DataImportPreview,
  DataImportResult,
  FileFilter,
  PluginManifest,
  PortablePluginInfo
} from '../shared/types'

const BUNDLE_APP = 'fiffel'
const BUNDLE_KIND = 'fiffel-data'
const SUPPORTED_SCHEMA_VERSION = 1
const BACKUP_DIR = 'portable-backups'

/** 文件对话框过滤器：每次调用时按当前语言取名 */
function bundleFilters(): FileFilter[] {
  return [{ name: t('data.bundleFilterName'), extensions: ['json'] }]
}
const BACKUP_KEEP = 5

/** 导出包里的单个插件条目 */
interface BundlePlugin {
  pluginId: string
  name: string
  version?: string
  data: unknown
}

/** 校验后的导出包 */
interface Bundle {
  exportedAt: string
  schemaVersion: number
  plugins: BundlePlugin[]
}

/** 导入前需要备份的项，relative 为相对 userData 的路径 */
interface BackupItem {
  from: string
  relative: string
  directory: boolean
}

/** 导入计划：method 为 null 时表示该插件不执行，原因写在 reason */
interface ImportPlan {
  pluginId: string
  name: string
  method: string | null
  reason?: string
  data?: unknown
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function errorMessage(err: unknown): string {
  return err instanceof Error ? err.message : String(err)
}

function pad2(value: number): string {
  return String(value).padStart(2, '0')
}

/** 导出包默认文件名：fiffel-data-YYYYMMDD-HHMM.json */
function defaultBundleName(now: Date): string {
  const date = `${now.getFullYear()}${pad2(now.getMonth() + 1)}${pad2(now.getDate())}`
  const time = `${pad2(now.getHours())}${pad2(now.getMinutes())}`
  return `fiffel-data-${date}-${time}.json`
}

/** 已加载插件清单，按 id 索引 */
function loadedManifests(): Map<string, PluginManifest> {
  return new Map(listManifests().map((manifest) => [manifest.id, manifest]))
}

/** 清洗插件 id 列表：必须是字符串数组，元素非空并去重 */
function uniquePluginIds(pluginIds: string[]): string[] {
  if (!Array.isArray(pluginIds)) throw new Error(t('error.pluginIdListNotArray'))
  const seen = new Set<string>()
  const list: string[] = []
  for (const pluginId of pluginIds) {
    if (typeof pluginId !== 'string' || !pluginId) throw new Error(t('error.pluginIdEmpty'))
    if (seen.has(pluginId)) continue
    seen.add(pluginId)
    list.push(pluginId)
  }
  return list
}

function exportMethodOf(manifest: PluginManifest | undefined): string | null {
  const method = manifest?.portability?.export
  return typeof method === 'string' && method ? method : null
}

function importMethodOf(manifest: PluginManifest | undefined): string | null {
  const method = manifest?.portability?.import
  return typeof method === 'string' && method ? method : null
}

/** 读取并校验导出包：任何不合法都抛错，不写盘 */
async function readBundle(filePath: string): Promise<Bundle> {
  let raw: string
  try {
    raw = await fs.readFile(filePath, 'utf-8')
  } catch (err) {
    throw new Error(t('error.readBundleFailed', { reason: errorMessage(err) }))
  }

  let parsed: unknown
  try {
    parsed = JSON.parse(raw)
  } catch (err) {
    throw new Error(t('error.bundleInvalidJson', { reason: errorMessage(err) }))
  }
  if (!isRecord(parsed)) throw new Error(t('error.bundleNotObject'))
  if (parsed.app !== BUNDLE_APP) throw new Error(t('error.bundleInvalidApp'))
  if (parsed.kind !== BUNDLE_KIND) throw new Error(t('error.bundleInvalidKind'))

  const schemaVersion = parsed.schemaVersion
  if (typeof schemaVersion !== 'number' || !Number.isInteger(schemaVersion)) {
    throw new Error(t('error.bundleMissingVersion'))
  }
  if (schemaVersion !== SUPPORTED_SCHEMA_VERSION) {
    throw new Error(
      t('error.bundleUnsupportedVersion', {
        version: schemaVersion,
        supported: SUPPORTED_SCHEMA_VERSION
      })
    )
  }

  if (!Array.isArray(parsed.plugins)) throw new Error(t('error.bundleMissingPlugins'))
  const plugins: BundlePlugin[] = []
  parsed.plugins.forEach((item, index) => {
    if (!isRecord(item)) throw new Error(t('error.bundleEntryInvalid', { index: index + 1 }))
    const pluginId = item.pluginId
    if (typeof pluginId !== 'string' || !pluginId) {
      throw new Error(t('error.bundleEntryMissingId', { index: index + 1 }))
    }
    plugins.push({
      pluginId,
      name: typeof item.name === 'string' && item.name ? item.name : pluginId,
      version: typeof item.version === 'string' ? item.version : undefined,
      data: item.data
    })
  })

  return {
    exportedAt: typeof parsed.exportedAt === 'string' ? parsed.exportedAt : '',
    schemaVersion,
    plugins
  }
}

/** 列出声明了可移植数据能力的已加载插件，供设置页展示 */
export function listPortablePlugins(): PortablePluginInfo[] {
  const list: PortablePluginInfo[] = []
  for (const manifest of listManifests()) {
    const portability = manifest.portability
    if (!portability) continue
    list.push({
      pluginId: manifest.id,
      name: manifest.name,
      description: portability.description ?? '',
      canImport: Boolean(portability.import)
    })
  }
  return list
}

/** 导出所选插件的可移植数据；用户取消返回 null */
export async function exportDataBundle(
  pluginIds: string[],
  options?: DataExportOptions
): Promise<DataExportResult | null> {
  const ids = uniquePluginIds(pluginIds)
  const now = new Date()
  const picked = await dialog.showSaveDialog({
    defaultPath: path.join(app.getPath('documents'), defaultBundleName(now)),
    filters: bundleFilters()
  })
  if (picked.canceled || !picked.filePath) return null
  const filePath = picked.filePath

  const manifests = loadedManifests()
  const entries: BundlePlugin[] = []
  const exported: DataExportResult['plugins'] = []
  const skipped: DataExportResult['skipped'] = []

  for (const pluginId of ids) {
    const manifest = manifests.get(pluginId)
    const name = manifest ? manifest.name || pluginId : pluginId
    if (!manifest) {
      skipped.push({ pluginId, name, reason: t('data.reasonPluginNotLoaded') })
      continue
    }
    const method = exportMethodOf(manifest)
    if (!method) {
      skipped.push({ pluginId, name, reason: t('data.reasonNoExport') })
      continue
    }
    let payload: unknown
    try {
      payload = await callPluginHandler(
        pluginId,
        method,
        options?.includeSecrets ? { includeSecrets: true } : undefined
      )
    } catch (err) {
      // 任一插件导出失败都放弃整次导出，不写半截文件
      throw new Error(t('error.exportPluginFailed', { name, reason: errorMessage(err) }))
    }
    if (payload === null || payload === undefined) {
      skipped.push({ pluginId, name, reason: t('data.reasonNoExportData') })
      continue
    }
    entries.push({ pluginId, name, version: manifest.version, data: payload })
    exported.push({ pluginId, name })
  }

  if (!entries.length) throw new Error(t('error.nothingToExport'))

  const exportedAt = now.toISOString()
  const bundle = {
    app: BUNDLE_APP,
    kind: BUNDLE_KIND,
    schemaVersion: SUPPORTED_SCHEMA_VERSION,
    exportedAt,
    plugins: entries
  }

  const tmp = `${filePath}.tmp`
  try {
    await fs.writeFile(tmp, JSON.stringify(bundle, null, 2), 'utf-8')
    await fs.rename(tmp, filePath)
  } catch (err) {
    try {
      await fs.rm(tmp, { force: true })
    } catch {
      /* 临时文件清理失败忽略 */
    }
    throw new Error(t('error.writeBundleFailed', { reason: errorMessage(err) }))
  }

  return { filePath, exportedAt, plugins: exported, skipped }
}

/** 打开导出包并解析出每个插件能否导入；只读不写盘 */
export async function previewDataImport(): Promise<DataImportPreview | null> {
  const picked = await dialog.showOpenDialog({
    properties: ['openFile'],
    filters: bundleFilters()
  })
  if (picked.canceled || !picked.filePaths.length) return null
  const filePath = picked.filePaths[0]
  const bundle = await readBundle(filePath)
  const manifests = loadedManifests()

  const plugins: DataImportPreview['plugins'] = bundle.plugins.map((item) => {
    const manifest = manifests.get(item.pluginId)
    const name = manifest ? manifest.name || item.name : item.name
    if (importMethodOf(manifest)) return { pluginId: item.pluginId, name, importable: true }
    return {
      pluginId: item.pluginId,
      name,
      importable: false,
      reason: manifest ? t('data.reasonNoImport') : t('data.reasonPluginNotLoaded')
    }
  })

  return { filePath, exportedAt: bundle.exportedAt, schemaVersion: bundle.schemaVersion, plugins }
}

/** 收集需要备份的项：本次涉及插件的 plugin-data/<id>/ 整个目录 */
async function collectBackupItems(pluginIds: string[]): Promise<BackupItem[]> {
  const root = app.getPath('userData')
  const items: BackupItem[] = []

  for (const pluginId of pluginIds) {
    const relative = path.join('plugin-data', pluginId)
    const from = path.join(root, relative)
    try {
      const stat = await fs.lstat(from)
      if (!stat.isDirectory()) continue
    } catch {
      continue
    }
    items.push({ from, relative, directory: true })
  }

  return items
}

/** 写盘前把受影响插件的用户数据复制到 portable-backups/import-<时间戳>/；没有可备份内容返回 null */
async function backupBeforeImport(pluginIds: string[]): Promise<string | null> {
  const items = await collectBackupItems(pluginIds)
  if (!items.length) return null

  const root = app.getPath('userData')
  const stamp = new Date().toISOString().replace(/[:.]/g, '-')
  const backupDir = path.join(root, BACKUP_DIR, `import-${stamp}`)

  try {
    await fs.mkdir(backupDir, { recursive: true })
    for (const item of items) {
      const target = path.join(backupDir, item.relative)
      if (item.directory) {
        await fs.cp(item.from, target, { recursive: true, force: false, errorOnExist: false })
      } else {
        await fs.mkdir(path.dirname(target), { recursive: true })
        await fs.copyFile(item.from, target)
      }
    }
  } catch (err) {
    try {
      await fs.rm(backupDir, { recursive: true, force: true })
    } catch {
      /* 清理半成品备份失败忽略 */
    }
    throw new Error(t('error.backupBeforeImportFailed', { reason: errorMessage(err) }))
  }

  return backupDir
}

/** 只保留最近 5 份导入前备份，清理失败只记日志 */
async function pruneBackups(): Promise<void> {
  const dir = path.join(app.getPath('userData'), BACKUP_DIR)
  let names: string[]
  try {
    names = await fs.readdir(dir)
  } catch {
    return
  }
  const stale = names
    .filter((name) => name.startsWith('import-'))
    .sort()
    .reverse()
    .slice(BACKUP_KEEP)
  for (const name of stale) {
    try {
      await fs.rm(path.join(dir, name), { recursive: true, force: true })
    } catch (err) {
      console.error(`清理旧导入备份失败: ${name}`, err)
    }
  }
}

/** 重新校验导出包并把所选插件的可移植数据写入当前存储；写盘前自动备份 */
export async function applyDataImport(
  filePath: string,
  pluginIds: string[]
): Promise<DataImportResult> {
  if (typeof filePath !== 'string' || !filePath) throw new Error(t('error.invalidBundlePath'))
  const ids = uniquePluginIds(pluginIds)
  const bundle = await readBundle(filePath)
  const manifests = loadedManifests()

  const plans: ImportPlan[] = ids.map((pluginId) => {
    const item = bundle.plugins.find((entry) => entry.pluginId === pluginId)
    const manifest = manifests.get(pluginId)
    const name = manifest?.name || item?.name || pluginId
    if (!manifest) return { pluginId, name, method: null, reason: t('data.reasonPluginNotLoaded') }
    if (!item) {
      return { pluginId, name, method: null, reason: t('data.reasonNoPluginData') }
    }
    const method = importMethodOf(manifest)
    if (!method) return { pluginId, name, method: null, reason: t('data.reasonNoImport') }
    return { pluginId, name, method, data: item.data }
  })

  const runnable = plans.filter((plan) => plan.method !== null)
  let backupDir: string | null = null
  if (runnable.length) {
    backupDir = await backupBeforeImport(runnable.map((plan) => plan.pluginId))
  }

  const results: DataImportResult['results'] = []
  for (const plan of plans) {
    if (!plan.method) {
      results.push({ pluginId: plan.pluginId, name: plan.name, ok: false, message: plan.reason })
      continue
    }
    try {
      await callPluginHandler(plan.pluginId, plan.method, plan.data)
      results.push({ pluginId: plan.pluginId, name: plan.name, ok: true })
    } catch (err) {
      // 单个插件失败不影响其余插件
      results.push({
        pluginId: plan.pluginId,
        name: plan.name,
        ok: false,
        message: errorMessage(err)
      })
    }
  }

  if (backupDir) await pruneBackups()

  return { filePath, backupDir, results }
}
