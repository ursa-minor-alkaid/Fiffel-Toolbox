/**
 * 插件子进程引导脚本（阶段 5 进程级隔离）。
 *
 * 仅在 Electron utilityProcess（存在 process.parentPort）中启动消息循环；
 * 主进程 require 回退路径下 process.parentPort 不存在，本脚本什么都不做，
 * 插件产物仍以 exports.default 暴露模块。本文件属框架代码，允许引入 Node 内置模块，
 * 但不得引入 electron。
 */
import { randomBytes } from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import type { ExecResult, FileFilter, PluginContext, PluginMainModule } from './shared/types'
import {
  fromRpcError,
  toRpcError,
  type Capability,
  type ChildToHost,
  type FsCapability,
  type HostToChild,
  type LifecycleHook,
  type PluginInitPayload,
  type PluginReadyPayload,
  type RpcError,
  type StorageUpdateBeginResult,
  type StorageUpdateCommitResult
} from './shared/plugin-rpc'

/** electron 注入的 process.parentPort 最小界面，避免引入 electron 类型 */
interface ParentPortLike {
  on(event: 'message', listener: (event: { data: unknown }) => void): void
  postMessage(message: unknown): void
}

type PluginModuleInput = PluginMainModule | { default?: PluginMainModule }

interface PendingCall {
  resolve: (value: unknown) => void
  reject: (reason: unknown) => void
}

/** fs 能力名与 PluginContext.fs 成员一一对应，参数原样按顺序转成 ctx-call.args */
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

const LIFECYCLE_HOOKS: readonly LifecycleHook[] = ['onActivate', 'onDeactivate', 'onWindowClose']

let started = false

function getParentPort(): ParentPortLike | null {
  const port = (process as unknown as { parentPort?: ParentPortLike }).parentPort
  return port ?? null
}

function resolvePluginModule(input: PluginModuleInput): PluginMainModule {
  if (!input) return {} as PluginMainModule
  return (input as { default?: PluginMainModule }).default ?? (input as PluginMainModule)
}

function formatLogValue(value: unknown): string {
  if (typeof value === 'string') return value
  if (value instanceof Error) return value.stack ?? `${value.name}: ${value.message}`
  try {
    const json = JSON.stringify(value)
    return json === undefined ? String(value) : json
  } catch {
    return String(value)
  }
}

function formatLogArgs(args: unknown[]): string {
  return args.map(formatLogValue).join(' ')
}

export function startPluginProcess(input: PluginModuleInput): void {
  const port = getParentPort()
  if (!port || started) return
  started = true

  const plugin = resolvePluginModule(input)
  const handlers = plugin.handlers ?? {}
  const protocolHandlers = plugin.protocolHandlers ?? {}
  const lifecycle = plugin.lifecycle
  // 同步能力无法走宿主断言，这里按清单声明做本地门禁，保持未声明即拒绝
  const declaredPermissions = new Set(plugin.manifest?.permissions ?? [])

  const pending = new Map<number, PendingCall>()
  let nextCallId = 1
  let context: PluginContext | null = null

  const post = (message: ChildToHost): boolean => {
    try {
      port.postMessage(message)
      return true
    } catch {
      return false
    }
  }

  const sendLog = (level: 'error' | 'warn' | 'info', message: string): void => {
    post({ type: 'log', level, message })
  }

  /** 子进程递增 id 发起能力调用，等宿主以 ctx-result 原样回传同一 id */
  const callCapability = <T>(capability: Capability, args: unknown[]): Promise<T> => {
    const id = nextCallId
    nextCallId += 1
    return new Promise<T>((resolve, reject) => {
      pending.set(id, {
        resolve: (value) => resolve(value as T),
        reject
      })
      if (!post({ type: 'ctx-call', id, capability, args })) {
        pending.delete(id)
        reject(new Error(`无法向宿主发送能力调用：${capability}`))
      }
    })
  }

  const fs = Object.fromEntries(
    FS_CAPABILITIES.map((name) => [
      name,
      (...args: unknown[]) => callCapability(`fs.${name}`, args)
    ])
  ) as unknown as PluginContext['fs']

  const buildContext = (init: PluginInitPayload): PluginContext => ({
    storage: {
      get: <T>(key: string, fallback: T): Promise<T> =>
        callCapability<T>('storage.get', [key, fallback]),
      set: (key: string, value: unknown): Promise<void> =>
        callCapability<void>('storage.set', [key, value]),
      update: async <T extends Record<string, unknown>>(
        key: string,
        mutator: (current: T) => T
      ): Promise<T> => {
        const begin = await callCapability<StorageUpdateBeginResult>('storage.update.begin', [key])
        let value = begin.value
        let version = begin.version
        for (;;) {
          const next = mutator(value as T)
          const result = await callCapability<StorageUpdateCommitResult>('storage.update.commit', [
            key,
            version,
            next
          ])
          if (result.committed) return result.value as T
          // 版本冲突：宿主回传当前值与新版本，基于新值重跑 mutator 后重试
          value = result.value
          version = result.version
        }
      }
    },
    fs,
    secrets: {
      available: () => init.secretsAvailable && declaredPermissions.has('secrets'),
      encrypt: (plain: string): Promise<string> =>
        callCapability<string>('secrets.encrypt', [plain]),
      decrypt: (cipher: string): Promise<string> =>
        callCapability<string>('secrets.decrypt', [cipher])
    },
    exec: (file: string, args: string[], timeoutMs?: number): Promise<ExecResult> =>
      callCapability<ExecResult>('exec', [file, args, timeoutMs]),
    spawn: (file: string, args: string[]): Promise<void> =>
      callCapability<void>('spawn', [file, args]),
    openPath: (target: string): Promise<string> => callCapability<string>('openPath', [target]),
    saveFile: (defaultName: string, content: string, filters?: FileFilter[]): Promise<string | null> =>
      callCapability<string | null>('saveFile', [defaultName, content, filters]),
    pickFile: (filters?: FileFilter[]): Promise<string | null> =>
      callCapability<string | null>('pickFile', [filters]),
    pickDirectory: (): Promise<string | null> => callCapability<string | null>('pickDirectory', []),
    randomId: (bytes = 16): string => randomBytes(bytes).toString('hex'),
    dataPath: init.dataPath,
    appPath: init.appPath
  })

  const requireContext = (): PluginContext => {
    if (!context) throw new Error('插件尚未收到 init，无法执行操作')
    return context
  }

  const replyError = (type: 'result' | 'protocol-response', id: number, error: RpcError): void => {
    if (type === 'result') post({ type: 'result', id, ok: false, error })
    else post({ type: 'protocol-response', id, ok: false, error })
  }

  const handleInvoke = async (id: number, method: string, args: unknown): Promise<void> => {
    try {
      const ctx = requireContext()
      const handler = Object.prototype.hasOwnProperty.call(handlers, method)
        ? handlers[method]
        : undefined
      if (typeof handler !== 'function') throw new Error(`插件没有方法 ${method}`)
      const value = await handler(args, ctx)
      if (!post({ type: 'result', id, ok: true, value })) {
        post({ type: 'result', id, ok: false, error: toRpcError(new Error('插件返回值无法跨进程传输')) })
      }
    } catch (err) {
      replyError('result', id, toRpcError(err))
    }
  }

  const handleLifecycle = async (id: number, hook: LifecycleHook): Promise<void> => {
    try {
      const ctx = requireContext()
      const fn = lifecycle?.[hook]
      if (typeof fn !== 'function') {
        post({ type: 'result', id, ok: true, value: undefined })
        return
      }
      const value = await fn(ctx)
      if (!post({ type: 'result', id, ok: true, value })) {
        post({
          type: 'result',
          id,
          ok: false,
          error: toRpcError(new Error('生命周期钩子返回值无法跨进程传输'))
        })
      }
    } catch (err) {
      replyError('result', id, toRpcError(err))
    }
  }

  const handleProtocolRequest = async (
    message: Extract<HostToChild, { type: 'protocol-request' }>
  ): Promise<void> => {
    const { id, scheme } = message
    try {
      const ctx = requireContext()
      const handler = Object.prototype.hasOwnProperty.call(protocolHandlers, scheme)
        ? protocolHandlers[scheme]
        : undefined
      if (typeof handler !== 'function') throw new Error(`插件没有协议处理器 ${scheme}`)

      const headers = new Headers()
      for (const pair of message.headers ?? []) {
        if (Array.isArray(pair) && pair.length >= 2) {
          headers.append(String(pair[0]), String(pair[1]))
        }
      }
      const method = typeof message.method === 'string' && message.method ? message.method : 'GET'
      const upperMethod = method.toUpperCase()
      const init: RequestInit = { method, headers }
      if (message.body && message.body.length > 0 && upperMethod !== 'GET' && upperMethod !== 'HEAD') {
        init.body = new Uint8Array(message.body)
      }
      const request = new Request(message.url, init)
      const response = await handler(request, ctx)

      const responseHeaders: [string, string][] = []
      response.headers.forEach((value, key) => {
        responseHeaders.push([key, value])
      })
      let body: Uint8Array | null = null
      if (response.body !== null) {
        body = new Uint8Array(await response.arrayBuffer())
      }
      if (
        !post({
          type: 'protocol-response',
          id,
          ok: true,
          status: response.status,
          statusText: response.statusText,
          headers: responseHeaders,
          body
        })
      ) {
        post({
          type: 'protocol-response',
          id,
          ok: false,
          error: toRpcError(new Error('协议响应无法跨进程传输'))
        })
      }
    } catch (err) {
      replyError('protocol-response', id, toRpcError(err))
    }
  }

  const handleCtxResult = (message: Extract<HostToChild, { type: 'ctx-result' }>): void => {
    const entry = pending.get(message.id)
    if (!entry) return
    pending.delete(message.id)
    if (message.ok) entry.resolve(message.value)
    else entry.reject(fromRpcError(message.error))
  }

  const dispatch = (raw: unknown): void => {
    if (!raw || typeof raw !== 'object') return
    const message = raw as HostToChild
    switch (message.type) {
      case 'init':
        context = buildContext(message.payload)
        break
      case 'ctx-result':
        handleCtxResult(message)
        break
      case 'invoke':
        void handleInvoke(message.id, message.method, message.args)
        break
      case 'lifecycle':
        void handleLifecycle(message.id, message.hook)
        break
      case 'protocol-request':
        void handleProtocolRequest(message)
        break
      case 'shutdown':
        process.exit(0)
        break
      default:
        break
    }
  }

  port.on('message', (event) => {
    dispatch(event?.data)
  })

  // 未捕获错误与 console.error 通过 log 消息回传宿主；主进程回退路径不会走到这里
  const originalConsoleError = console.error
  console.error = (...args: unknown[]): void => {
    sendLog('error', formatLogArgs(args))
    originalConsoleError.apply(console, args)
  }
  process.on('uncaughtException', (err) => {
    sendLog('error', `插件进程未捕获异常：${formatLogValue(err)}`)
    process.exit(1)
  })
  process.on('unhandledRejection', (reason) => {
    sendLog('error', `插件进程未处理的 Promise 拒绝：${formatLogValue(reason)}`)
  })

  const ready: PluginReadyPayload = {
    handlerNames: Object.keys(handlers),
    protocolSchemes: Object.keys(protocolHandlers),
    lifecycleHooks: LIFECYCLE_HOOKS.filter((hook) => typeof lifecycle?.[hook] === 'function')
  }
  post({ type: 'ready', payload: ready })
}

function reportFatal(port: ParentPortLike, message: string): void {
  const envelope: ChildToHost = { type: 'log', level: 'error', message }
  try {
    port.postMessage(envelope)
  } catch {
    /* 端口不可用时仅退出 */
  }
  process.exit(1)
}

function samePath(a: string, b: string): boolean {
  return process.platform === 'win32' ? a.toLowerCase() === b.toLowerCase() : a === b
}

function isExistingFile(filePath: unknown): filePath is string {
  if (typeof filePath !== 'string' || !filePath) return false
  if (!path.isAbsolute(filePath)) return false
  try {
    return fs.statSync(filePath).isFile()
  } catch {
    return false
  }
}

/**
 * 解析插件入口绝对路径：优先 argv[2]，其次 argv[1]，
 * 仍失败时在 argv 中扫描第一个不是引导入口自身的绝对路径文件（跳过 argv[0] 可执行文件）。
 */
function resolveEntryPath(): string | null {
  let selfPath = ''
  try {
    selfPath = path.resolve(__filename)
  } catch {
    /* 非 CJS 环境无法比较自身路径 */
  }
  const isPluginEntry = (candidate: unknown): candidate is string => {
    if (!isExistingFile(candidate)) return false
    if (selfPath && samePath(path.resolve(candidate), selfPath)) return false
    return true
  }
  for (const candidate of [process.argv[2], process.argv[1]]) {
    if (isPluginEntry(candidate)) return candidate
  }
  for (let i = 1; i < process.argv.length; i += 1) {
    const candidate = process.argv[i]
    if (isPluginEntry(candidate)) return candidate
  }
  return null
}

/**
 * 框架引导入口：宿主以 utilityProcess.fork 启动本文件，
 * 插件入口绝对路径从 argv 解析，require 后取模块 default ?? mod 启动消息循环。
 * 主进程 require 回退路径下没有 parentPort，此处不执行任何动作。
 */
function bootstrapEntry(): void {
  const port = getParentPort()
  if (!port) return
  const entryPath = resolveEntryPath()
  if (!entryPath) {
    reportFatal(
      port,
      `插件进程启动失败：无法解析插件入口路径，argv=${JSON.stringify(process.argv)}`
    )
    return
  }
  let loaded: unknown
  try {
    loaded = require(entryPath)
  } catch (err) {
    reportFatal(port, `插件进程加载插件入口失败：${formatLogValue(err)}`)
    return
  }
  startPluginProcess(loaded as PluginModuleInput)
}

bootstrapEntry()
