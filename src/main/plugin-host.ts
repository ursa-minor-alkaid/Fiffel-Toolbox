import { ipcMain, shell, dialog, app, protocol, safeStorage } from 'electron'
import { execFile, spawn as spawnProcess } from 'node:child_process'
import { promises as fs } from 'node:fs'
import path from 'node:path'
import { pathToFileURL } from 'node:url'
import { createPluginFs, pluginDataDir, PluginStore } from './plugin-fs'
import { createSecrets } from './secrets'
import { decodeOutput } from './text-decode'
import { PluginProcess } from './plugin-process'
import type { ProtocolRequestPayload } from './plugin-process'
import { attachPluginProtocolScheme, detachPluginProtocolScheme } from './plugin-protocol-bridge'
import { t } from './i18n'
import type {
  Capability,
  FsCapability,
  LifecycleHook,
  PluginReadyPayload,
  RpcError,
  StorageUpdateBeginResult,
  StorageUpdateCommitResult
} from '../shared/plugin-rpc'
import type {
  FileFilter,
  PluginEntry,
  PluginIcon,
  PluginKind,
  PluginListEntry,
  PluginManifest,
  PluginPermission
} from '../shared/types'

interface RegisteredPlugin {
  manifest: PluginManifest
  /** 皮肤不启动子进程，process 为 null */
  process: PluginProcess | null
  handlerNames: Set<string>
  protocolSchemes: Set<string>
  lifecycleHooks: Set<LifecycleHook>
}

interface CapabilityRuntime {
  run(capability: Capability, args: unknown[]): Promise<unknown>
}

interface RuntimeStatus {
  status: 'ok' | 'failed'
  error?: string
}

const registry = new Map<string, RegisteredPlugin>()
const capabilityRuntimes = new Map<string, CapabilityRuntime>()
const runtimeStatus = new Map<string, RuntimeStatus>()
const pendingStarts = new Set<PluginProcess>()

const KNOWN_PERMISSIONS: readonly PluginPermission[] = [
  'storage',
  'fs:own',
  'fs:any',
  'exec',
  'dialog',
  'secrets',
  'protocol'
]

const LIFECYCLE_HOOKS: readonly LifecycleHook[] = ['onActivate', 'onDeactivate', 'onWindowClose']

const FS_CAPABILITIES: readonly FsCapability[] = [
  'readText',
  'writeText',
  'readJson',
  'writeJson',
  'exists',
  'list',
  'mkdir',
  'remove',
  'rename',
  'copy',
  'stat',
  'readBytes',
  'writeBytes',
  'readTextAt',
  'writeTextAt',
  'readBytesAt',
  'writeBytesAt',
  'listAt',
  'statAt',
  'mkdirAt',
  'removeAt',
  'renameAt',
  'copyAt',
  'readLegacy',
  'listLegacy',
  'copyLegacyFile',
  'copyLegacyDir',
  'legacyMigrated',
  'markLegacyMigrated'
]

const FS_CAPABILITY_SET = new Set<string>(FS_CAPABILITIES)

function errorMessageOf(err: unknown): string {
  return err instanceof Error ? err.message : String(err)
}

function samePath(a: string, b: string): boolean {
  return process.platform === 'win32' ? a.toLowerCase() === b.toLowerCase() : a === b
}

/** 判断 URL 是否属于应用自身渲染页：dev 比对来源 origin，生产比对 renderer/index.html */
export function isTrustedRendererUrl(rawUrl: string | undefined): boolean {
  if (!rawUrl) return false
  let url: URL
  try {
    url = new URL(rawUrl)
  } catch {
    return false
  }
  const devUrl = process.env.ELECTRON_RENDERER_URL
  if (devUrl) {
    try {
      return url.origin === new URL(devUrl).origin
    } catch {
      return false
    }
  }
  const entry = pathToFileURL(path.join(__dirname, '../renderer/index.html'))
  // file: URL 必须指向本机：UNC 形式（file://主机/路径）的 pathname 与本地安装路径完全一致，
  // 但内容由远端主机提供，不校验 hostname 就会把攻击者控制的文档当成应用自身页面
  return url.protocol === 'file:' && url.hostname === '' && samePath(url.pathname, entry.pathname)
}

/** 以调用方所在框架（而非 webContents）的 URL 判断来源，避免同窗子框架冒用 preload 暴露的接口 */
export function isTrustedRendererEvent(event: Electron.IpcMainInvokeEvent): boolean {
  try {
    return isTrustedRendererUrl(event.senderFrame?.url)
  } catch {
    return false
  }
}

function execSafe(file: string, args: string[], timeoutMs = 15000) {
  return new Promise<{ stdout: string; stderr: string; code: number }>((resolve) => {
    execFile(
      file,
      args,
      { windowsHide: true, timeout: timeoutMs, maxBuffer: 32 * 1024 * 1024, encoding: 'buffer' },
      (err, stdout, stderr) => {
        const raw = (err as NodeJS.ErrnoException | null)?.code
        const code = typeof raw === 'number' ? raw : err ? 1 : 0
        const stderrText = decodeOutput(stderr)
        resolve({
          stdout: decodeOutput(stdout),
          stderr: stderrText || (err?.message ?? ''),
          code
        })
      }
    )
  })
}

/** 插件 id 只允许小写字母、数字与连字符，且以字母或数字开头（同时用作存储前缀与协议来源） */
const PLUGIN_ID_PATTERN = /^[a-z0-9][a-z0-9-]*$/

function isValidIcon(icon: unknown): icon is string | PluginIcon {
  if (typeof icon === 'string') return icon.length > 0
  if (typeof icon !== 'object' || icon === null) return false
  const candidate = icon as Record<string, unknown>
  if (candidate.type === 'lucide') {
    return typeof candidate.name === 'string' && candidate.name.length > 0
  }
  if (candidate.type === 'svg') {
    return typeof candidate.svg === 'string' && candidate.svg.length > 0
  }
  if (candidate.type === 'dataUri') {
    return typeof candidate.uri === 'string' && candidate.uri.length > 0
  }
  return false
}

function isValidEntry(entry: unknown): entry is PluginEntry {
  if (typeof entry !== 'object' || entry === null) return false
  const candidate = entry as Record<string, unknown>
  return (
    typeof candidate.main === 'string' &&
    candidate.main.length > 0 &&
    typeof candidate.view === 'string' &&
    candidate.view.length > 0 &&
    (candidate.style === undefined ||
      (typeof candidate.style === 'string' && candidate.style.length > 0))
  )
}

function assertManifest(manifest: PluginManifest | undefined, expectedId?: string): PluginManifest {
  if (!manifest || typeof manifest !== 'object') throw new Error(t('error.pluginMissingManifest'))
  const id = manifest.id
  if (typeof id !== 'string' || !PLUGIN_ID_PATTERN.test(id)) {
    throw new Error(t('error.pluginIdInvalid', { id: String(id) }))
  }
  if (expectedId && expectedId !== id) {
    throw new Error(t('error.pluginIdDirMismatch', { dir: expectedId, id }))
  }
  if (typeof manifest.name !== 'string' || !manifest.name) {
    throw new Error(t('error.pluginMissingName', { id }))
  }
  if (manifest.icon !== undefined && !isValidIcon(manifest.icon)) {
    throw new Error(t('error.pluginInvalidIcon', { id }))
  }
  if (manifest.kind !== undefined && manifest.kind !== 'tool' && manifest.kind !== 'skin') {
    throw new Error(t('error.pluginInvalidKind', { id }))
  }
  if (manifest.entry !== undefined && !isValidEntry(manifest.entry)) {
    throw new Error(t('error.pluginInvalidEntry', { id }))
  }
  if (
    manifest.settings !== undefined &&
    (typeof manifest.settings !== 'object' ||
      manifest.settings === null ||
      typeof manifest.settings.title !== 'string' ||
      !manifest.settings.title ||
      typeof manifest.settings.export !== 'string' ||
      !manifest.settings.export)
  ) {
    throw new Error(t('error.pluginInvalidSettings', { id }))
  }
  if (manifest.protocols !== undefined) {
    if (!Array.isArray(manifest.protocols)) {
      throw new Error(t('error.pluginProtocolsNotArray', { id }))
    }
    for (const item of manifest.protocols) {
      if (!item || typeof item.scheme !== 'string' || !item.scheme) {
        throw new Error(t('error.pluginProtocolSchemeMissing', { id }))
      }
    }
  }
  if (!Array.isArray(manifest.permissions)) {
    throw new Error(t('error.pluginMissingPermissions', { id }))
  }
  {
    const declaredPermissions = manifest.permissions
    for (const permission of declaredPermissions) {
      if (
        typeof permission !== 'string' ||
        !KNOWN_PERMISSIONS.includes(permission as PluginPermission)
      ) {
        throw new Error(t('error.pluginUnknownPermission', { id, permission: String(permission) }))
      }
    }
    if ((manifest.protocols?.length ?? 0) > 0 && !declaredPermissions.includes('protocol')) {
      throw new Error(t('error.pluginMissingProtocolPermission', { id }))
    }
  }
  return manifest
}

/**
 * 核对握手回传的元数据：protocolSchemes 必须是 manifest.protocols 的子集，
 * portability 声明的处理器必须存在；其余权限与清单校验全部以宿主扫描结果为准。
 */
function verifyReadyPayload(
  manifest: PluginManifest,
  payload: PluginReadyPayload
): {
  handlerNames: Set<string>
  protocolSchemes: Set<string>
  lifecycleHooks: Set<LifecycleHook>
} {
  if (!payload || typeof payload !== 'object') {
    throw new Error(t('error.pluginInvalidHandshake', { id: manifest.id }))
  }
  const { handlerNames, protocolSchemes, lifecycleHooks } = payload
  if (
    !Array.isArray(handlerNames) ||
    handlerNames.some((name) => typeof name !== 'string' || !name)
  ) {
    throw new Error(t('error.pluginInvalidHandlerNames', { id: manifest.id }))
  }
  const handlers = new Set(handlerNames)
  if (handlers.size !== handlerNames.length) {
    throw new Error(t('error.pluginDuplicateHandlerNames', { id: manifest.id }))
  }
  if (
    !Array.isArray(protocolSchemes) ||
    protocolSchemes.some((scheme) => typeof scheme !== 'string' || !scheme)
  ) {
    throw new Error(t('error.pluginInvalidProtocolSchemes', { id: manifest.id }))
  }
  const declaredSchemes = new Set((manifest.protocols ?? []).map((item) => item.scheme))
  for (const scheme of protocolSchemes) {
    if (!declaredSchemes.has(scheme)) {
      throw new Error(t('error.pluginUndeclaredProtocol', { id: manifest.id, scheme }))
    }
  }
  if (
    !Array.isArray(lifecycleHooks) ||
    lifecycleHooks.some((hook) => !LIFECYCLE_HOOKS.includes(hook))
  ) {
    throw new Error(t('error.pluginInvalidLifecycleHooks', { id: manifest.id }))
  }
  const portability = manifest.portability
  if (portability) {
    if (!handlers.has(portability.export)) {
      throw new Error(
        t('error.pluginMissingExportHandler', { id: manifest.id, handler: portability.export })
      )
    }
    if (portability.import && !handlers.has(portability.import)) {
      throw new Error(
        t('error.pluginMissingImportHandler', { id: manifest.id, handler: portability.import })
      )
    }
  }
  return {
    handlerNames: handlers,
    protocolSchemes: new Set(protocolSchemes),
    lifecycleHooks: new Set(lifecycleHooks)
  }
}

/** 宿主侧能力执行器：权限断言、路径越界校验与密钥加解密全部在宿主执行 */
function createCapabilityRuntime(pluginId: string, manifest: PluginManifest): CapabilityRuntime {
  const assertPermission = (permission: PluginPermission, capability: string): void => {
    const declared = manifest.permissions
    if (!declared) {
      throw new Error(t('error.pluginPermissionUndefined', { id: pluginId, capability }))
    }
    // fs:any 覆盖 fs:own：能读写任意路径的插件自然可以读写自己的数据目录与历史数据
    const covered =
      declared.includes(permission) || (permission === 'fs:own' && declared.includes('fs:any'))
    if (!covered) {
      throw new Error(
        t('error.pluginPermissionDenied', { id: pluginId, permission, capability })
      )
    }
  }

  const pluginStore = new PluginStore(pluginId)
  const baseSecrets = createSecrets(pluginId)
  const pluginFs = createPluginFs(pluginId, assertPermission)

  // storage.update 两段式协议：按 key 维护版本计数并串行化读取、写入与冲突重试
  const updateChains = new Map<string, Promise<unknown>>()
  const versions = new Map<string, number>()

  const enqueueUpdate = <T>(key: string, task: () => Promise<T>): Promise<T> => {
    const previous = updateChains.get(key) ?? Promise.resolve()
    const next = previous.then(task)
    updateChains.set(
      key,
      next.catch(() => undefined)
    )
    return next
  }

  const assertStorageKey = (key: unknown): string => {
    if (
      typeof key !== 'string' ||
      !key ||
      key.includes('/') ||
      key.includes('\\') ||
      key.includes('\0')
    ) {
      throw new Error(t('error.invalidStorageKey', { key: String(key) }))
    }
    return key
  }

  const beginStorageUpdate = (args: unknown[]): Promise<StorageUpdateBeginResult> => {
    assertPermission('storage', 'storage.update')
    const key = assertStorageKey(args[0])
    return enqueueUpdate(key, async () => {
      const value = await pluginStore.get<unknown>(key, {})
      const version = versions.get(key) ?? 0
      return { value, version }
    })
  }

  const commitStorageUpdate = (args: unknown[]): Promise<StorageUpdateCommitResult> => {
    assertPermission('storage', 'storage.update')
    const key = assertStorageKey(args[0])
    const expectedVersion = args[1]
    const value = args[2]
    return enqueueUpdate(key, async () => {
      const currentVersion = versions.get(key) ?? 0
      if (expectedVersion !== currentVersion) {
        const currentValue = await pluginStore.get<unknown>(key, {})
        return { committed: false, value: currentValue, version: currentVersion }
      }
      await pluginStore.set(key, value)
      const nextVersion = currentVersion + 1
      versions.set(key, nextVersion)
      return { committed: true, value, version: nextVersion }
    })
  }

  const run = async (capability: Capability, args: unknown[]): Promise<unknown> => {
    switch (capability) {
      case 'storage.get': {
        assertPermission('storage', 'storage.get')
        return pluginStore.get(args[0] as string, args[1])
      }
      case 'storage.set': {
        assertPermission('storage', 'storage.set')
        const key = assertStorageKey(args[0])
        return enqueueUpdate(key, () => pluginStore.set(key, args[1]))
      }
      case 'storage.update.begin':
        return beginStorageUpdate(args)
      case 'storage.update.commit':
        return commitStorageUpdate(args)
      case 'secrets.encrypt': {
        assertPermission('secrets', 'secrets.encrypt')
        return baseSecrets.encrypt(args[0] as string)
      }
      case 'secrets.decrypt': {
        assertPermission('secrets', 'secrets.decrypt')
        return baseSecrets.decrypt(args[0] as string)
      }
      case 'exec': {
        assertPermission('exec', 'exec')
        return execSafe(
          args[0] as string,
          (args[1] as string[]) ?? [],
          args[2] as number | undefined
        )
      }
      case 'spawn': {
        assertPermission('exec', 'spawn')
        const file = args[0] as string
        const spawnArgs = (args[1] as string[]) ?? []
        const child = spawnProcess(file, spawnArgs, {
          windowsHide: true,
          detached: true,
          stdio: 'ignore'
        })
        child.on('error', (err) => {
          console.error(`插件 ${pluginId} 启动外部程序失败: ${file}`, err)
        })
        child.unref()
        return undefined
      }
      case 'openPath': {
        assertPermission('dialog', 'openPath')
        return shell.openPath(args[0] as string)
      }
      case 'saveFile': {
        assertPermission('dialog', 'saveFile')
        const defaultName = args[0] as string
        const content = args[1] as string
        const filters = args[2] as FileFilter[] | undefined
        const result = await dialog.showSaveDialog({
          defaultPath: path.join(app.getPath('documents'), defaultName),
          filters: filters ?? [{ name: t('dialog.allFiles'), extensions: ['*'] }]
        })
        if (result.canceled || !result.filePath) return null
        await fs.writeFile(result.filePath, content, 'utf-8')
        return result.filePath
      }
      case 'pickFile': {
        assertPermission('dialog', 'pickFile')
        const filters = args[0] as FileFilter[] | undefined
        const result = await dialog.showOpenDialog({
          properties: ['openFile'],
          filters: filters ?? [{ name: t('dialog.allFiles'), extensions: ['*'] }]
        })
        if (result.canceled || !result.filePaths.length) return null
        return result.filePaths[0]
      }
      case 'pickDirectory': {
        assertPermission('dialog', 'pickDirectory')
        const result = await dialog.showOpenDialog({
          properties: ['openDirectory', 'createDirectory']
        })
        if (result.canceled || !result.filePaths.length) return null
        return result.filePaths[0]
      }
      default: {
        if (typeof capability === 'string' && capability.startsWith('fs.')) {
          const method = capability.slice('fs.'.length)
          if (!FS_CAPABILITY_SET.has(method)) {
            throw new Error(t('error.pluginUnknownCapability', { id: pluginId, capability }))
          }
          const target = (
            pluginFs as unknown as Record<string, (...input: unknown[]) => Promise<unknown>>
          )[method]
          if (typeof target !== 'function') {
            throw new Error(t('error.pluginUnknownCapability', { id: pluginId, capability }))
          }
          return target.apply(pluginFs, args)
        }
        throw new Error(
          t('error.pluginUnknownCapability', { id: pluginId, capability: String(capability) })
        )
      }
    }
  }

  return { run }
}

export function pluginRuntimeStatus(pluginId: string): RuntimeStatus {
  return runtimeStatus.get(pluginId) ?? { status: 'ok' }
}

function setRuntimeStatus(pluginId: string, status: 'ok' | 'failed', error?: string): void {
  if (status === 'failed') {
    runtimeStatus.set(pluginId, error === undefined ? { status } : { status, error })
  } else {
    runtimeStatus.set(pluginId, { status: 'ok' })
  }
}

function handleProcessExit(
  pluginId: string,
  process: PluginProcess | null,
  error: RpcError
): void {
  const current = registry.get(pluginId)
  if (!process || !current || current.process !== process) return
  setRuntimeStatus(pluginId, 'failed', error.message)
  console.error(`插件 ${pluginId} 子进程异常退出：${error.message}`)
}

export interface PluginStartEntry {
  id: string
  dir: string
  manifest: PluginManifest
}

/**
 * 启动插件子进程并等待 ready 握手。manifest 来自宿主扫描的 plugin.json，
 * 任何校验失败都标记 failed（仅内存态）并抛出，由调用方决定是否继续。
 */
export async function startPlugin(entry: PluginStartEntry): Promise<void> {
  const pluginId = entry.id
  if (registry.has(pluginId)) throw new Error(t('error.pluginDuplicateId', { id: pluginId }))

  let proc: PluginProcess | null = null
  let runtimeCreated = false
  try {
    const manifest = assertManifest(entry.manifest, pluginId)
    // 皮肤只登记到 registry：不启动 utilityProcess、不建能力运行时、不注册 handler 与协议
    if (manifest.kind === 'skin') {
      registry.set(pluginId, {
        manifest,
        process: null,
        handlerNames: new Set(),
        protocolSchemes: new Set(),
        lifecycleHooks: new Set()
      })
      setRuntimeStatus(pluginId, 'ok')
      return
    }
    const runtime = createCapabilityRuntime(pluginId, manifest)
    capabilityRuntimes.set(pluginId, runtime)
    runtimeCreated = true

    const entryPath = path.join(entry.dir, manifest.entry?.main ?? 'main.cjs')
    const processRef: { current: PluginProcess | null } = { current: null }
    const process = new PluginProcess({
      pluginId,
      manifest,
      entryPath,
      dataPath: pluginDataDir(pluginId),
      appPath: app.getAppPath(),
      secretsAvailable: safeStorage.isEncryptionAvailable(),
      executeCapability: (capability, args) => runtime.run(capability, args),
      onExit: (error) => handleProcessExit(pluginId, processRef.current, error)
    })
    processRef.current = process
    proc = process
    pendingStarts.add(process)

    const ready = await process.start()
    const verified = verifyReadyPayload(manifest, ready)
    registry.set(pluginId, {
      manifest,
      process,
      handlerNames: verified.handlerNames,
      protocolSchemes: verified.protocolSchemes,
      lifecycleHooks: verified.lifecycleHooks
    })
    setRuntimeStatus(pluginId, 'ok')
  } catch (err) {
    if (runtimeCreated) capabilityRuntimes.delete(pluginId)
    if (proc) await proc.kill()
    setRuntimeStatus(pluginId, 'failed', errorMessageOf(err))
    throw err
  } finally {
    if (proc) pendingStarts.delete(proc)
  }
}

export function listManifests(): PluginManifest[] {
  return [...registry.values()].map((plugin) => plugin.manifest)
}

export function isPluginRegistered(pluginId: string): boolean {
  return registry.has(pluginId)
}

let entryProvider: (() => PluginListEntry[]) | null = null

/** 由 loader 在模块初始化时注入，用于提供扫描结果与启用状态 */
export function setPluginEntryProvider(provider: () => PluginListEntry[]): void {
  entryProvider = provider
}

function defaultEntry(manifest: PluginManifest): PluginListEntry {
  const runtime = pluginRuntimeStatus(manifest.id)
  return {
    ...manifest,
    kind: (manifest.kind ?? 'tool') as PluginKind,
    entry: {
      main: manifest.entry?.main ?? 'main.cjs',
      view: manifest.entry?.view ?? 'view.js',
      style: manifest.entry?.style ?? 'style.css'
    },
    enabled: true,
    source: 'builtin',
    status: runtime.status,
    ...(runtime.error !== undefined ? { error: runtime.error } : {})
  }
}

export function listPluginEntries(): PluginListEntry[] {
  if (entryProvider) return entryProvider()
  return listManifests().map(defaultEntry)
}

/** 注销插件：移除 registry、上下文与运行期状态，kill 子进程，并注销该插件已注册的协议处理器 */
export async function unregisterPlugin(pluginId: string): Promise<void> {
  const plugin = registry.get(pluginId)
  registry.delete(pluginId)
  capabilityRuntimes.delete(pluginId)
  runtimeStatus.delete(pluginId)
  for (const [scheme, owner] of [...attachedProtocols]) {
    if (owner !== pluginId) continue
    try {
      detachPluginProtocolScheme(scheme)
    } catch (err) {
      console.error(`注销协议失败: ${scheme}`, err)
    }
    attachedProtocols.delete(scheme)
  }
  if (plugin && plugin.process) await plugin.process.kill()
}

/** 调用单个插件的 onActivate；未注册、无子进程或未声明钩子时直接返回，抛错只记日志 */
export async function activatePlugin(pluginId: string): Promise<void> {
  const plugin = registry.get(pluginId)
  if (!plugin || !plugin.process || !plugin.lifecycleHooks.has('onActivate')) return
  try {
    await plugin.process.requestLifecycle('onActivate')
  } catch (err) {
    console.error(`插件 ${pluginId} 的 onActivate 执行失败`, err)
  }
}

/** 逐个调用已注册插件的 onActivate；单个插件抛错只记日志，不中断启动 */
export async function activateAll(): Promise<void> {
  for (const pluginId of [...registry.keys()]) {
    await activatePlugin(pluginId)
  }
}

/** 调用插件的 onDeactivate；未注册、无子进程或未声明钩子时直接返回，抛错只记日志 */
export async function deactivatePlugin(pluginId: string): Promise<void> {
  const plugin = registry.get(pluginId)
  if (!plugin || !plugin.process || !plugin.lifecycleHooks.has('onDeactivate')) return
  try {
    await plugin.process.requestLifecycle('onDeactivate')
  } catch (err) {
    console.error(`插件 ${pluginId} 的 onDeactivate 执行失败`, err)
  }
}

/** 通知各插件主窗口即将关闭；只通知不等待，异步失败只记日志 */
export function notifyWindowClose(): void {
  for (const [pluginId, plugin] of registry) {
    if (!plugin.process || !plugin.lifecycleHooks.has('onWindowClose')) continue
    if (!plugin.process.alive) continue
    void plugin.process.requestLifecycle('onWindowClose').catch((err) => {
      console.error(`插件 ${pluginId} 的 onWindowClose 执行失败`, err)
    })
  }
}

/** 退出前先向所有插件子进程发送 shutdown，最多等待 2 秒后由各自 kill */
export async function shutdownAllPlugins(): Promise<void> {
  const processes = new Set<PluginProcess>()
  for (const plugin of registry.values()) {
    if (plugin.process) processes.add(plugin.process)
  }
  for (const process of pendingStarts) processes.add(process)
  await Promise.all([...processes].map((process) => process.shutdown(2000)))
}

/** 必须在 app ready 之前调用 */
export function registerSchemePrivilegesFor(manifests: PluginManifest[]): void {
  const seen = new Set<string>()
  const privileged: Electron.CustomScheme[] = []
  for (const manifest of manifests) {
    for (const item of manifest.protocols ?? []) {
      if (seen.has(item.scheme)) continue
      seen.add(item.scheme)
      privileged.push({
        scheme: item.scheme,
        privileges: {
          standard: item.standard ?? true,
          secure: item.secure ?? true,
          supportFetchAPI: item.supportFetchAPI ?? true,
          corsEnabled: item.corsEnabled ?? true,
          stream: item.stream ?? true,
          bypassCSP: item.bypassCSP ?? false
        }
      })
    }
  }
  if (privileged.length) protocol.registerSchemesAsPrivileged(privileged)
}

export function registerSchemePrivileges(): void {
  registerSchemePrivilegesFor(listManifests())
}

/** scheme -> 拥有该处理器的插件 id，用于动态注销 */
const attachedProtocols = new Map<string, string>()

export function attachProtocols(): void {
  for (const [pluginId, plugin] of registry) {
    const process = plugin.process
    // 皮肤没有子进程，也不注册自定义协议
    if (!process) continue
    for (const scheme of plugin.protocolSchemes) {
      try {
        const owner = attachedProtocols.get(scheme)
        if (owner === pluginId) continue
        if (owner !== undefined) {
          try {
            detachPluginProtocolScheme(scheme)
          } catch {
            /* 尚未注册 */
          }
          attachedProtocols.delete(scheme)
        }
        attachPluginProtocolScheme(scheme, (payload: ProtocolRequestPayload) =>
          process.requestProtocol(payload)
        )
        attachedProtocols.set(scheme, pluginId)
      } catch (err) {
        console.error(`注册协议失败: ${scheme}`, err)
      }
    }
  }
}

async function invokePlugin(pluginId: unknown, method: unknown, args: unknown): Promise<unknown> {
  if (typeof pluginId !== 'string' || !pluginId) throw new Error(t('error.invalidPluginId'))
  if (typeof method !== 'string' || !method) throw new Error(t('error.invalidMethodName'))
  const plugin = registry.get(pluginId)
  if (!plugin || !plugin.process) throw new Error(t('error.pluginNotLoaded', { id: pluginId }))
  if (!plugin.handlerNames.has(method)) {
    throw new Error(t('error.pluginMethodNotFound', { id: pluginId, method }))
  }
  return plugin.process.requestInvoke(method, args)
}

export function attachIpc(): void {
  ipcMain.handle('fiffel:list-plugins', (event) => {
    if (!isTrustedRendererEvent(event)) throw new Error(t('error.untrustedRenderer'))
    return listPluginEntries()
  })

  ipcMain.handle('fiffel:invoke', async (event, pluginId: unknown, method: unknown, args: unknown) => {
    if (!isTrustedRendererEvent(event)) throw new Error(t('error.untrustedRenderer'))
    return invokePlugin(pluginId, method, args)
  })
}

/** 供主进程内部编排调用：与 fiffel:invoke 走同一条子进程 invoke 路径 */
export async function callPluginHandler(
  pluginId: string,
  method: string,
  args: unknown
): Promise<unknown> {
  return invokePlugin(pluginId, method, args)
}
