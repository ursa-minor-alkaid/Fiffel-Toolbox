/**
 * 插件子进程宿主：每个启用的插件由 utilityProcess 承载，主进程不再 require 插件模块。
 * 负责 init/ready 握手、请求超时（对话框等待期间暂停计时）、能力调用转发、
 * 崩溃与退出时清理挂起请求，以及先 shutdown 后 kill 的关闭流程。
 * 所有跨进程消息遵循 src/shared/plugin-rpc.ts。
 */
import { utilityProcess } from 'electron'
import type { UtilityProcess } from 'electron'
import path from 'node:path'
import {
  DEFAULT_INVOKE_TIMEOUT_MS,
  DIALOG_CAPABILITIES,
  fromRpcError,
  toRpcError
} from '../shared/plugin-rpc'
import type {
  Capability,
  ChildToHost,
  HostToChild,
  LifecycleHook,
  PluginInitPayload,
  PluginReadyPayload,
  RpcError
} from '../shared/plugin-rpc'
import type { PluginManifest } from '../shared/types'
import { t } from './i18n'

/** 转发到子进程的协议请求；body 整块传输，不做流式拆分 */
export interface ProtocolRequestPayload {
  scheme: string
  url: string
  method: string
  headers: [string, string][]
  body: Uint8Array | null
}

/** 子进程返回的协议响应，由主进程重建为 Response */
export interface ProtocolResponsePayload {
  status: number
  statusText: string
  headers: [string, string][]
  body: Uint8Array | null
}

export interface PluginProcessOptions {
  pluginId: string
  manifest: PluginManifest
  /** 插件入口文件绝对路径（manifest.entry.main，缺省 main.cjs），作为参数传给框架引导入口 */
  entryPath: string
  dataPath: string
  appPath: string
  secretsAvailable: boolean
  executeCapability: (capability: Capability, args: unknown[]) => Promise<unknown>
  onExit?: (error: RpcError) => void
}

interface PendingRequest {
  kind: 'result' | 'protocol'
  resolve: (value: unknown) => void
  reject: (error: Error) => void
  /** 剩余超时毫秒数，暂停与恢复时累计 */
  remaining: number
  startedAt: number
  timer: NodeJS.Timeout | null
  paused: boolean
}

function resolveTimeout(manifest: PluginManifest): number {
  const configured = manifest.timeoutMs
  if (typeof configured === 'number' && Number.isFinite(configured) && configured > 0) {
    return configured
  }
  return DEFAULT_INVOKE_TIMEOUT_MS
}

export class PluginProcess {
  private readonly pluginId: string
  private readonly timeoutMs: number
  private readonly entryPath: string
  private readonly initPayload: PluginInitPayload
  private readonly executeCapability: PluginProcessOptions['executeCapability']
  private readonly onExit?: (error: RpcError) => void

  private child: UtilityProcess | null = null
  private exited = false
  private stopping = false
  private exitFailure: RpcError | null = null
  private readyWaiter: {
    resolve: (payload: PluginReadyPayload) => void
    reject: (error: Error) => void
  } | null = null
  private nextId = 1
  private readonly pending = new Map<number, PendingRequest>()
  private dialogCalls = 0
  private readonly exitWaiters = new Set<() => void>()

  constructor(options: PluginProcessOptions) {
    this.pluginId = options.pluginId
    this.timeoutMs = resolveTimeout(options.manifest)
    this.entryPath = options.entryPath
    this.initPayload = {
      pluginId: options.pluginId,
      dataPath: options.dataPath,
      appPath: options.appPath,
      secretsAvailable: options.secretsAvailable
    }
    this.executeCapability = options.executeCapability
    this.onExit = options.onExit
  }

  get alive(): boolean {
    return this.child !== null && !this.exited
  }

  /** 启动子进程、发送 init 并等待 ready 握手 */
  start(): Promise<PluginReadyPayload> {
    if (this.child) {
      return Promise.reject(new Error(t('error.pluginProcessAlreadyStarted', { id: this.pluginId })))
    }
    let child: UtilityProcess
    try {
      // 统一 fork 框架引导入口，由它按 argv[2] 加载插件入口，兼容裸 CJS 与构建产物
      const bootstrapEntry = path.join(__dirname, 'plugin-bootstrap.cjs')
      child = utilityProcess.fork(bootstrapEntry, [this.entryPath], {
        serviceName: `fiffel-plugin-${this.pluginId}`
      })
    } catch (err) {
      return Promise.reject(err)
    }
    this.child = child
    child.on('message', (message: unknown) => this.handleMessage(message))
    child.on('exit', (code: number) => this.handleExit(code))
    child.on('error', (type: string, location: string) => {
      console.error(`插件 ${this.pluginId} 子进程错误：${type}（${location}）`)
    })

    return new Promise<PluginReadyPayload>((resolve, reject) => {
      // 启动握手使用默认上限，避免 manifest.timeoutMs 较短时把模块加载误判为超时
      const timer = setTimeout(() => {
        if (!this.readyWaiter) return
        this.readyWaiter = null
        reject(
          fromRpcError({
            name: 'TimeoutError',
            message: t('error.pluginStartTimeout', {
              id: this.pluginId,
              timeout: DEFAULT_INVOKE_TIMEOUT_MS
            }),
            code: 'ETIMEDOUT'
          })
        )
      }, DEFAULT_INVOKE_TIMEOUT_MS)
      this.readyWaiter = {
        resolve: (payload) => {
          clearTimeout(timer)
          resolve(payload)
        },
        reject: (error) => {
          clearTimeout(timer)
          reject(error)
        }
      }
      const init: HostToChild = { type: 'init', payload: this.initPayload }
      try {
        child.postMessage(init)
      } catch (err) {
        this.readyWaiter = null
        clearTimeout(timer)
        reject(fromRpcError(toRpcError(err)))
      }
    })
  }

  requestInvoke(method: string, args: unknown): Promise<unknown> {
    return this.request('result', (id) => ({ type: 'invoke', id, method, args }))
  }

  async requestLifecycle(hook: LifecycleHook): Promise<void> {
    await this.request('result', (id) => ({ type: 'lifecycle', id, hook }))
  }

  requestProtocol(payload: ProtocolRequestPayload): Promise<ProtocolResponsePayload> {
    return this.request<ProtocolResponsePayload>('protocol', (id) => ({
      type: 'protocol-request',
      id,
      scheme: payload.scheme,
      url: payload.url,
      method: payload.method,
      headers: payload.headers,
      body: payload.body
    }))
  }

  /** 立即终止子进程并清理挂起请求 */
  kill(): Promise<void> {
    return this.stopProcess(0)
  }

  /** 先发送 shutdown，等待最多 graceMs 后仍未退出则 kill */
  shutdown(graceMs = 2000): Promise<void> {
    return this.stopProcess(graceMs)
  }

  private request<T>(kind: PendingRequest['kind'], build: (id: number) => HostToChild): Promise<T> {
    if (!this.child || this.exited) {
      return Promise.reject(
        fromRpcError(this.exitFailure ?? this.exitedError(t('error.pluginProcessNotRunning')))
      )
    }
    const id = this.nextId
    this.nextId += 1
    return new Promise<T>((resolve, reject) => {
      const pending: PendingRequest = {
        kind,
        resolve: (value) => resolve(value as T),
        reject,
        remaining: this.timeoutMs,
        startedAt: Date.now(),
        timer: null,
        paused: false
      }
      this.pending.set(id, pending)
      if (this.dialogCalls > 0) {
        pending.paused = true
      } else {
        this.startTimer(id, pending)
      }
      try {
        const message = build(id)
        this.child?.postMessage(message)
      } catch (err) {
        this.settleReject(id, fromRpcError(toRpcError(err)))
      }
    })
  }

  private startTimer(id: number, pending: PendingRequest): void {
    pending.paused = false
    pending.startedAt = Date.now()
    pending.timer = setTimeout(() => {
      pending.timer = null
      this.settleReject(id, fromRpcError(this.timeoutError()))
    }, pending.remaining)
  }

  private pauseTimers(): void {
    const now = Date.now()
    for (const pending of this.pending.values()) {
      if (pending.paused) continue
      if (pending.timer) {
        clearTimeout(pending.timer)
        pending.timer = null
      }
      pending.remaining = Math.max(0, pending.remaining - (now - pending.startedAt))
      pending.paused = true
    }
  }

  private resumeTimers(): void {
    for (const [id, pending] of this.pending) {
      if (!pending.paused) continue
      this.startTimer(id, pending)
    }
  }

  private settleResolve(id: number, value: unknown): void {
    const pending = this.pending.get(id)
    if (!pending) return
    this.pending.delete(id)
    if (pending.timer) clearTimeout(pending.timer)
    pending.resolve(value)
  }

  private settleReject(id: number, error: Error): void {
    const pending = this.pending.get(id)
    if (!pending) return
    this.pending.delete(id)
    if (pending.timer) clearTimeout(pending.timer)
    pending.reject(error)
  }

  private handleReady(payload: PluginReadyPayload): void {
    const waiter = this.readyWaiter
    if (!waiter) return
    this.readyWaiter = null
    waiter.resolve(payload)
  }

  private handleMessage(raw: unknown): void {
    if (!raw || typeof raw !== 'object') return
    const message = raw as ChildToHost
    switch (message.type) {
      case 'ready':
        this.handleReady(message.payload)
        break
      case 'result': {
        const pending = this.pending.get(message.id)
        if (!pending || pending.kind !== 'result') return
        if (message.ok) this.settleResolve(message.id, message.value)
        else this.settleReject(message.id, fromRpcError(toRpcError(message.error)))
        break
      }
      case 'protocol-response': {
        const pending = this.pending.get(message.id)
        if (!pending || pending.kind !== 'protocol') return
        if (message.ok) {
          const response: ProtocolResponsePayload = {
            status: message.status,
            statusText: message.statusText,
            headers: message.headers,
            body: message.body
          }
          this.settleResolve(message.id, response)
        } else {
          this.settleReject(message.id, fromRpcError(toRpcError(message.error)))
        }
        break
      }
      case 'ctx-call':
        this.handleCtxCall(message)
        break
      case 'log':
        this.logRemote(message.level, message.message)
        break
    }
  }

  private handleCtxCall(message: Extract<ChildToHost, { type: 'ctx-call' }>): void {
    const id = message.id
    if (
      typeof message.capability !== 'string' ||
      !Array.isArray(message.args) ||
      typeof id !== 'number'
    ) {
      this.sendCtxResult({
        type: 'ctx-result',
        id,
        ok: false,
        error: { name: 'Error', message: t('error.invalidCapabilityArgs') }
      })
      return
    }
    const isDialog = DIALOG_CAPABILITIES.has(message.capability as Capability)
    if (isDialog) {
      this.dialogCalls += 1
      if (this.dialogCalls === 1) this.pauseTimers()
    }
    void Promise.resolve()
      .then(() => this.executeCapability(message.capability, message.args))
      .then(
        (value) => {
          this.sendCtxResult({ type: 'ctx-result', id, ok: true, value })
        },
        (err) => {
          this.sendCtxResult({ type: 'ctx-result', id, ok: false, error: toRpcError(err) })
        }
      )
      .finally(() => {
        if (!isDialog) return
        this.dialogCalls -= 1
        if (this.dialogCalls === 0) this.resumeTimers()
      })
  }

  private sendCtxResult(message: Extract<HostToChild, { type: 'ctx-result' }>): void {
    if (!this.child || this.exited) return
    try {
      this.child.postMessage(message)
    } catch (err) {
      console.error(`插件 ${this.pluginId} 能力结果回传失败`, err)
    }
  }

  private logRemote(level: string, message: unknown): void {
    if (typeof message !== 'string') return
    const line = `[插件 ${this.pluginId}] ${message}`
    if (level === 'error') console.error(line)
    else if (level === 'warn') console.warn(line)
    else console.log(line)
  }

  private timeoutError(): RpcError {
    return {
      name: 'TimeoutError',
      message: t('error.pluginCallTimeout', { id: this.pluginId, timeout: this.timeoutMs }),
      code: 'ETIMEDOUT'
    }
  }

  private exitedError(reason: string): RpcError {
    return {
      name: 'PluginProcessExited',
      message: t('error.pluginProcessMessage', { id: this.pluginId, reason })
    }
  }

  private handleExit(code: number): void {
    if (this.exited) return
    this.exited = true
    this.child = null
    const failure = this.exitedError(t('error.pluginProcessExitCode', { code }))
    this.exitFailure = failure
    const readyWaiter = this.readyWaiter
    this.readyWaiter = null
    if (readyWaiter) readyWaiter.reject(fromRpcError(failure))
    for (const id of [...this.pending.keys()]) {
      this.settleReject(id, fromRpcError(failure))
    }
    for (const resolve of [...this.exitWaiters]) resolve()
    this.exitWaiters.clear()
    if (this.stopping) return
    this.onExit?.(failure)
  }

  private waitForExit(timeoutMs: number): Promise<void> {
    if (this.exited || !this.child) return Promise.resolve()
    return new Promise((resolve) => {
      let settled = false
      const done = (): void => {
        if (settled) return
        settled = true
        clearTimeout(timer)
        this.exitWaiters.delete(done)
        resolve()
      }
      const timer = setTimeout(done, timeoutMs)
      this.exitWaiters.add(done)
    })
  }

  private rejectPendingForStop(): void {
    const failure = this.exitedError(t('error.pluginProcessStopped'))
    for (const id of [...this.pending.keys()]) {
      this.settleReject(id, fromRpcError(failure))
    }
  }

  private async stopProcess(graceMs: number): Promise<void> {
    const child = this.child
    if (!child || this.exited) return
    this.stopping = true
    this.rejectPendingForStop()
    if (graceMs > 0) {
      const shutdown: HostToChild = { type: 'shutdown' }
      try {
        child.postMessage(shutdown)
      } catch {
        /* 子进程可能已经退出 */
      }
      await this.waitForExit(graceMs)
    }
    if (!this.exited) {
      try {
        child.kill()
      } catch (err) {
        console.error(`结束插件 ${this.pluginId} 子进程失败`, err)
      }
      await this.waitForExit(500)
    }
  }
}
