/**
 * 插件子进程与宿主之间的消息契约（阶段 5 进程级隔离）。
 *
 * 约束：
 * - 所有跨进程数据必须可结构化克隆；函数、Error 实例、Response / Request / 流不可传输。
 * - 错误统一用 RpcError 传输，保留 name 与 code，插件依赖 code 区分 ENOENT / EPERM / EBUSY / EACCES。
 * - 能力调用的权限校验、路径越界校验、密钥加解密全部留在宿主执行，子进程只拿到结果。
 * - id 命名空间：invoke / lifecycle / protocol-request 使用宿主递增的请求 id；
 *   ctx-call 使用子进程递增的调用 id，宿主以 ctx-result 原样回传同一个 id。
 */

/** 跨进程错误信封 */
export interface RpcError {
  name: string
  message: string
  code?: string
}

/** fs 能力方法名，与 PluginContext.fs 的成员一一对应 */
export type FsCapability =
  | 'readText'
  | 'writeText'
  | 'readJson'
  | 'writeJson'
  | 'exists'
  | 'list'
  | 'mkdir'
  | 'remove'
  | 'rename'
  | 'copy'
  | 'stat'
  | 'readBytes'
  | 'writeBytes'
  | 'readTextAt'
  | 'writeTextAt'
  | 'readBytesAt'
  | 'writeBytesAt'
  | 'listAt'
  | 'statAt'
  | 'mkdirAt'
  | 'removeAt'
  | 'renameAt'
  | 'copyAt'
  | 'readLegacy'
  | 'listLegacy'
  | 'copyLegacyFile'
  | 'copyLegacyDir'
  | 'legacyMigrated'
  | 'markLegacyMigrated'

/** 能力名：宿主据此分派到既有实现并做权限断言 */
export type Capability =
  | 'storage.get'
  | 'storage.set'
  | 'storage.update.begin'
  | 'storage.update.commit'
  | 'secrets.encrypt'
  | 'secrets.decrypt'
  | 'exec'
  | 'spawn'
  | 'openPath'
  | 'saveFile'
  | 'pickFile'
  | 'pickDirectory'
  | `fs.${FsCapability}`

/** 生命周期钩子名 */
export type LifecycleHook = 'onActivate' | 'onDeactivate' | 'onWindowClose'

/** storage.update 的两段式协议：begin 取值与版本，commit 携带版本写入 */
export interface StorageUpdateBeginResult {
  value: unknown
  version: number
}

export type StorageUpdateCommitResult =
  | { committed: true; value: unknown; version: number }
  | { committed: false; value: unknown; version: number }

/** 子进程启动时由宿主下发的常量，避免同步能力退化为 RPC */
export interface PluginInitPayload {
  pluginId: string
  /** 插件数据目录绝对路径 */
  dataPath: string
  /** 应用根目录 */
  appPath: string
  /** safeStorage 是否可用（快照，子进程内保持同步语义） */
  secretsAvailable: boolean
}

/** 握手：子进程加载插件模块后回传的元数据，宿主据此核对（不信任自报权限） */
export interface PluginReadyPayload {
  handlerNames: string[]
  protocolSchemes: string[]
  lifecycleHooks: LifecycleHook[]
}

export type HostToChild =
  | { type: 'init'; payload: PluginInitPayload }
  | { type: 'invoke'; id: number; method: string; args: unknown }
  | { type: 'lifecycle'; id: number; hook: LifecycleHook }
  | {
      type: 'protocol-request'
      id: number
      scheme: string
      url: string
      method: string
      headers: [string, string][]
      body: Uint8Array | null
    }
  | { type: 'ctx-result'; id: number; ok: true; value: unknown }
  | { type: 'ctx-result'; id: number; ok: false; error: RpcError }
  | { type: 'shutdown' }

export type ChildToHost =
  | { type: 'ready'; payload: PluginReadyPayload }
  | { type: 'result'; id: number; ok: true; value: unknown }
  | { type: 'result'; id: number; ok: false; error: RpcError }
  | { type: 'ctx-call'; id: number; capability: Capability; args: unknown[] }
  | {
      type: 'protocol-response'
      id: number
      ok: true
      status: number
      statusText: string
      headers: [string, string][]
      body: Uint8Array | null
    }
  | { type: 'protocol-response'; id: number; ok: false; error: RpcError }
  | { type: 'log'; level: 'error' | 'warn' | 'info'; message: string }

/** 默认单次调用超时；对话框类能力等待期间不计时，插件可用 manifest.timeoutMs 覆盖 */
export const DEFAULT_INVOKE_TIMEOUT_MS = 30000

/** 等待期间不计入超时的能力（用户在对话框上停留不应被判超时） */
export const DIALOG_CAPABILITIES: ReadonlySet<Capability> = new Set<Capability>([
  'saveFile',
  'pickFile',
  'pickDirectory'
])

/** 把任意抛出物收敛成可传输的错误信封 */
export function toRpcError(err: unknown): RpcError {
  if (err && typeof err === 'object') {
    const source = err as { name?: unknown; message?: unknown; code?: unknown }
    const name = typeof source.name === 'string' && source.name ? source.name : 'Error'
    const message = typeof source.message === 'string' ? source.message : String(err)
    const code = typeof source.code === 'string' ? source.code : undefined
    return code === undefined ? { name, message } : { name, message, code }
  }
  return { name: 'Error', message: String(err) }
}

/** 在子进程侧按信封重建 Error，保留 name 与 code */
export function fromRpcError(error: RpcError): Error {
  const rebuilt = new Error(error.message)
  rebuilt.name = error.name
  if (error.code !== undefined) {
    ;(rebuilt as Error & { code?: string }).code = error.code
  }
  return rebuilt
}
