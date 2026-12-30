/**
 * 插件运行期发现与装卸：
 * 扫描安装目录与用户目录里的 plugin.json（不执行代码），在 app ready 之后按启用状态加载 main.cjs，
 * 提供启用/禁用、卸载（仅用户目录）、重载能力。
 */
import { app, ipcMain } from 'electron'
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs'
import type { Dirent } from 'node:fs'
import { promises as fsp } from 'node:fs'
import path from 'node:path'
import { defineManifest } from '../sdk/main'
import { getAppSettings, updateAppSettings } from './app-settings'
import { t } from './i18n'
import {
  activatePlugin,
  attachProtocols,
  deactivatePlugin,
  isPluginRegistered,
  isTrustedRendererEvent,
  pluginRuntimeStatus,
  registerSchemePrivilegesFor,
  setPluginEntryProvider,
  startPlugin,
  unregisterPlugin
} from './plugin-host'
import type { PluginListEntry, PluginManifest, PluginSource } from '../shared/types'

export interface ScannedPlugin {
  id: string
  dir: string
  manifest: PluginManifest
  source: PluginSource
}

let scanned: ScannedPlugin[] = []

/**
 * 安装目录候选：打包后 resources/plugins，开发态 out/plugins；这两者是产物布局，
 * 由单层的 collectRoot 扫描。两者都不存在时回退到源码布局的 plugins（变深度目录，由 collectSourceRoot 递归发现）
 */
function builtinPluginsRoots(): string[] {
  const candidates: string[] = []
  if (typeof process.resourcesPath === 'string' && process.resourcesPath) {
    candidates.push(path.join(process.resourcesPath, 'plugins'))
  }
  const appPath = app.getAppPath()
  candidates.push(path.join(appPath, 'out', 'plugins'))
  for (const dir of candidates) {
    try {
      if (statSync(dir).isDirectory()) return [dir]
    } catch {
      /* 候选不存在，继续下一个 */
    }
  }
  return [path.join(appPath, 'plugins')]
}

function readManifest(dir: string): PluginManifest {
  const raw = JSON.parse(readFileSync(path.join(dir, 'plugin.json'), 'utf-8')) as unknown
  const manifest = defineManifest(raw)
  // SDK 的 defineManifest 尚未收窄 timeoutMs、windowBg 与 swatch，这里按原始清单补充；
  // 非法值忽略，timeoutMs 回落默认超时，windowBg 回落渲染层计算样式，swatch 回落渲染层兜底色块
  if (raw && typeof raw === 'object' && !Array.isArray(raw)) {
    const timeoutMs = (raw as Record<string, unknown>).timeoutMs
    if (typeof timeoutMs === 'number' && Number.isFinite(timeoutMs) && timeoutMs > 0) {
      manifest.timeoutMs = timeoutMs
    }
    const windowBg = (raw as Record<string, unknown>).windowBg
    if (typeof windowBg === 'string' && /^#[0-9a-f]{6}$/i.test(windowBg)) {
      manifest.windowBg = windowBg
    }
    const swatch = (raw as Record<string, unknown>).swatch
    if (Array.isArray(swatch) && swatch.every((item) => typeof item === 'string' && item.trim())) {
      manifest.swatch = swatch as string[]
    }
  }
  return manifest
}

function collectRoot(root: string, source: PluginSource, out: Map<string, ScannedPlugin>): void {
  let children: Dirent[]
  try {
    children = readdirSync(root, { withFileTypes: true })
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code !== 'ENOENT') {
      console.error(`读取插件目录失败: ${root}`, err)
    }
    return
  }
  for (const child of children) {
    if (!child.isDirectory()) continue
    // 下划线开头的目录是脚手架（如 plugins/tools/_template），不作为插件加载
    if (child.name.startsWith('_')) continue
    const dir = path.join(root, child.name)
    if (!existsSync(path.join(dir, 'plugin.json'))) continue
    try {
      const manifest = readManifest(dir)
      if (manifest.id !== child.name) {
        throw new Error(t('error.pluginIdDirMismatch', { dir: child.name, id: manifest.id }))
      }
      // 同名 id 按调用顺序覆盖：后扫描的用户目录优先
      out.set(manifest.id, { id: manifest.id, dir, manifest, source })
    } catch (err) {
      console.error(`插件清单解析失败，已跳过: ${dir}`, err)
    }
  }
}

/** 插件目录相对根目录的最大深度，防止误扫深层目录 */
const MAX_PLUGIN_DEPTH = 5

/**
 * 递归扫描源码布局（plugins/ 下变深度目录）：任何含 plugin.json 的目录就是一个插件目录，
 * 插件 id 为目录名，且不再往该目录内部递归；每层跳过 _ 与 . 开头目录，带深度上限。
 */
function collectSourceRoot(
  root: string,
  source: PluginSource,
  out: Map<string, ScannedPlugin>,
  depth = 0
): void {
  let children: Dirent[]
  try {
    children = readdirSync(root, { withFileTypes: true })
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code !== 'ENOENT') {
      console.error(`读取插件目录失败: ${root}`, err)
    }
    return
  }
  for (const child of children) {
    if (!child.isDirectory()) continue
    // 下划线开头的目录是脚手架（如 plugins/tools/_template），点号开头的是隐藏目录
    if (child.name.startsWith('_') || child.name.startsWith('.')) continue
    const dir = path.join(root, child.name)
    if (!existsSync(path.join(dir, 'plugin.json'))) {
      if (depth + 1 < MAX_PLUGIN_DEPTH) collectSourceRoot(dir, source, out, depth + 1)
      continue
    }
    try {
      const manifest = readManifest(dir)
      if (manifest.id !== child.name) {
        throw new Error(t('error.pluginIdDirMismatch', { dir: child.name, id: manifest.id }))
      }
      // 同名 id 按调用顺序覆盖：后扫描的用户目录优先
      out.set(manifest.id, { id: manifest.id, dir, manifest, source })
    } catch (err) {
      console.error(`插件清单解析失败，已跳过: ${dir}`, err)
    }
  }
}

/** 只读 plugin.json，不执行任何插件代码；必须在 app ready 之前调用 */
export function scanPlugins(): ScannedPlugin[] {
  const found = new Map<string, ScannedPlugin>()
  const sourceRoot = path.join(app.getAppPath(), 'plugins')
  for (const root of builtinPluginsRoots()) {
    // 回退根是变深度的源码布局，其余候选是单层产物布局
    if (root === sourceRoot) collectSourceRoot(root, 'builtin', found)
    else collectRoot(root, 'builtin', found)
  }
  collectRoot(path.join(app.getPath('userData'), 'plugins'), 'user', found)
  scanned = [...found.values()].sort((a, b) => a.id.localeCompare(b.id))
  return scanned
}

/** 必须在 app ready 之前调用；皮肤不注册自定义协议 */
export function registerSchemePrivilegesFromScan(): void {
  registerSchemePrivilegesFor(
    scanned.filter((entry) => entry.manifest.kind !== 'skin').map((entry) => entry.manifest)
  )
}

/** 启动插件子进程并等待握手；皮肤只登记不启进程；不 require 插件模块 */
async function loadOne(entry: ScannedPlugin): Promise<void> {
  await startPlugin(entry)
  const label = entry.manifest.kind === 'skin' ? '皮肤' : '插件'
  console.log(`已加载${label} ${entry.id}（${entry.source}: ${entry.dir}）`)
}

/** app ready 之后调用：加载所有已启用插件，逐个 try/catch，不中断启动 */
export async function loadPlugins(): Promise<void> {
  const disabled = new Set(getAppSettings().disabledPlugins)
  for (const entry of scanned) {
    if (disabled.has(entry.id)) continue
    try {
      await loadOne(entry)
    } catch (err) {
      console.error(`加载插件失败: ${entry.id}`, err)
    }
  }
}

export async function setPluginEnabled(id: string, enabled: boolean): Promise<void> {
  const entry = scanned.find((item) => item.id === id)
  if (!entry) throw new Error(t('error.pluginNotFound', { id }))
  const current = getAppSettings().disabledPlugins
  const next = enabled ? current.filter((item) => item !== id) : [...new Set([...current, id])]
  await updateAppSettings({ disabledPlugins: next })
  if (enabled) {
    if (!isPluginRegistered(id)) await loadOne(entry)
    attachProtocols()
    await activatePlugin(id)
  } else {
    await deactivatePlugin(id)
    await unregisterPlugin(id)
  }
}

/** 卸载仅限用户目录插件：注销后删除其目录 */
export async function uninstallPlugin(id: string): Promise<void> {
  const index = scanned.findIndex((item) => item.id === id)
  if (index < 0) throw new Error(t('error.pluginNotFound', { id }))
  const entry = scanned[index]
  if (entry.source !== 'user') throw new Error(t('error.builtinPluginNotUninstallable', { id }))
  await deactivatePlugin(id)
  await unregisterPlugin(id)
  scanned.splice(index, 1)
  await fsp.rm(entry.dir, { recursive: true, force: true })
  const disabled = getAppSettings().disabledPlugins
  if (disabled.includes(id)) {
    await updateAppSettings({ disabledPlugins: disabled.filter((item) => item !== id) })
  }
}

/** 先注销再重新读取清单与入口；禁用状态只刷新清单，不加载代码 */
export async function reloadPlugin(id: string): Promise<void> {
  const index = scanned.findIndex((item) => item.id === id)
  if (index < 0) throw new Error(t('error.pluginNotFound', { id }))
  const prev = scanned[index]
  const manifest = readManifest(prev.dir)
  const fresh: ScannedPlugin = { id, dir: prev.dir, manifest, source: prev.source }
  await deactivatePlugin(id)
  await unregisterPlugin(id)
  scanned[index] = fresh
  if (getAppSettings().disabledPlugins.includes(id)) return
  await loadOne(fresh)
  attachProtocols()
  await activatePlugin(id)
}

export function listPluginEntries(): PluginListEntry[] {
  const disabled = new Set(getAppSettings().disabledPlugins)
  return scanned.map((entry) => {
    const runtime = pluginRuntimeStatus(entry.id)
    return {
      ...entry.manifest,
      kind: entry.manifest.kind ?? 'tool',
      entry: {
        main: entry.manifest.entry?.main ?? 'main.cjs',
        view: entry.manifest.entry?.view ?? 'view.js',
        style: entry.manifest.entry?.style ?? 'style.css'
      },
      enabled: !disabled.has(entry.id),
      source: entry.source,
      status: runtime.status,
      ...(runtime.error !== undefined ? { error: runtime.error } : {})
    }
  })
}

/** 只读访问器：按 id 返回已扫描插件的产物目录，供 fiffel-plugin: 协议读取视图产物 */
export function pluginDirOf(id: string): string | null {
  return scanned.find((item) => item.id === id)?.dir ?? null
}

/** 插件管理通道：启用/禁用、卸载、重载 */
export function attachPluginManagementIpc(): void {
  ipcMain.handle('fiffel:set-plugin-enabled', async (event, id: unknown, enabled: unknown) => {
    if (!isTrustedRendererEvent(event)) throw new Error(t('error.untrustedRenderer'))
    if (typeof id !== 'string' || !id) throw new Error(t('error.invalidPluginId'))
    if (typeof enabled !== 'boolean') throw new Error(t('error.invalidPluginEnabled'))
    await setPluginEnabled(id, enabled)
  })

  ipcMain.handle('fiffel:uninstall-plugin', async (event, id: unknown) => {
    if (!isTrustedRendererEvent(event)) throw new Error(t('error.untrustedRenderer'))
    if (typeof id !== 'string' || !id) throw new Error(t('error.invalidPluginId'))
    await uninstallPlugin(id)
  })

  ipcMain.handle('fiffel:reload-plugin', async (event, id: unknown) => {
    if (!isTrustedRendererEvent(event)) throw new Error(t('error.untrustedRenderer'))
    if (typeof id !== 'string' || !id) throw new Error(t('error.invalidPluginId'))
    await reloadPlugin(id)
  })
}

setPluginEntryProvider(listPluginEntries)
