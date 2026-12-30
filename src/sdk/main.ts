/**
 * 插件主进程侧 SDK：插件与框架之间唯一的主进程发布面。
 * 插件只允许从 @fiffel/sdk/main 导入，不得直接引用 src/ 下的框架内部模块。
 */
import type {
  ExecResult,
  Locale,
  ManifestTranslation,
  ManifestTranslations,
  PluginContext,
  PluginDataPortability,
  PluginEntry,
  PluginHandler,
  PluginIcon,
  PluginKind,
  PluginMainModule,
  PluginManifest,
  PluginPermission,
  PluginProtocol,
  PluginSettingsContribution,
  ProtocolHandler
} from '../shared/types'

export type {
  ExecResult,
  Locale,
  ManifestTranslation,
  ManifestTranslations,
  PluginContext,
  PluginDataPortability,
  PluginEntry,
  PluginHandler,
  PluginIcon,
  PluginKind,
  PluginMainModule,
  PluginManifest,
  PluginPermission,
  PluginProtocol,
  PluginSettingsContribution,
  ProtocolHandler
}

/* ---------- 声明与模块入口 ---------- */

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function requireString(source: Record<string, unknown>, key: string, label: string): string {
  const value = source[key]
  if (typeof value !== 'string' || !value) throw new Error(`${label}.${key} 必须是非空字符串`)
  return value
}

function optionalString(
  source: Record<string, unknown>,
  key: string,
  label: string
): string | undefined {
  const value = source[key]
  if (value === undefined || value === null) return undefined
  if (typeof value !== 'string') throw new Error(`${label}.${key} 必须是字符串`)
  return value
}

function readProtocols(raw: unknown, label: string): PluginProtocol[] | undefined {
  if (raw === undefined || raw === null) return undefined
  if (!Array.isArray(raw)) throw new Error(`${label}.protocols 必须是数组`)
  return raw.map((item, index) => {
    if (!isRecord(item)) throw new Error(`${label}.protocols[${index}] 必须是对象`)
    const scheme = requireString(item, 'scheme', `${label}.protocols[${index}]`)
    const protocol: PluginProtocol = { scheme }
    for (const key of [
      'standard',
      'secure',
      'supportFetchAPI',
      'corsEnabled',
      'stream',
      'bypassCSP'
    ] as const) {
      const value = item[key]
      if (value === undefined || value === null) continue
      if (typeof value !== 'boolean') {
        throw new Error(`${label}.protocols[${index}].${key} 必须是布尔值`)
      }
      protocol[key] = value
    }
    return protocol
  })
}

function readPortability(raw: unknown, label: string): PluginDataPortability | undefined {
  if (raw === undefined || raw === null) return undefined
  if (!isRecord(raw)) throw new Error(`${label}.portability 必须是对象`)
  const portability: PluginDataPortability = {
    export: requireString(raw, 'export', `${label}.portability`)
  }
  const importName = optionalString(raw, 'import', `${label}.portability`)
  if (importName) portability.import = importName
  const description = optionalString(raw, 'description', `${label}.portability`)
  if (description) portability.description = description
  return portability
}

/** 宿主认可的能力权限；未知权限名在加载期直接报错 */
const KNOWN_PERMISSIONS: readonly PluginPermission[] = [
  'storage',
  'fs:own',
  'fs:any',
  'exec',
  'dialog',
  'secrets',
  'protocol'
]

function readPermissions(raw: unknown, label: string): PluginPermission[] | undefined {
  if (raw === undefined || raw === null) return undefined
  if (!Array.isArray(raw)) throw new Error(`${label}.permissions 必须是数组`)
  return raw.map((item, index) => {
    if (typeof item !== 'string' || !KNOWN_PERMISSIONS.includes(item as PluginPermission)) {
      throw new Error(
        `${label}.permissions[${index}] 不是已知权限：${String(item)}（可用：${KNOWN_PERMISSIONS.join('、')}）`
      )
    }
    return item as PluginPermission
  })
}

function readKind(raw: unknown, label: string): PluginKind | undefined {
  if (raw === undefined || raw === null) return undefined
  if (raw !== 'tool' && raw !== 'skin') {
    throw new Error(`${label}.kind 只能是 tool 或 skin`)
  }
  return raw
}

function readTimeoutMs(raw: unknown, label: string): number | undefined {
  if (raw === undefined || raw === null) return undefined
  if (typeof raw !== 'number' || !Number.isFinite(raw) || raw <= 0) {
    throw new Error(`${label}.timeoutMs 必须是正数`)
  }
  return raw
}

function readIcon(raw: unknown, label: string): string | PluginIcon | undefined {
  if (raw === undefined || raw === null) return undefined
  if (typeof raw === 'string') {
    if (!raw) throw new Error(`${label}.icon 必须是非空字符串`)
    return raw
  }
  if (!isRecord(raw)) throw new Error(`${label}.icon 必须是字符串或图标对象`)
  if (raw.type === 'lucide') {
    return { type: 'lucide', name: requireString(raw, 'name', `${label}.icon`) }
  }
  if (raw.type === 'svg') {
    return { type: 'svg', svg: requireString(raw, 'svg', `${label}.icon`) }
  }
  if (raw.type === 'dataUri') {
    return { type: 'dataUri', uri: requireString(raw, 'uri', `${label}.icon`) }
  }
  throw new Error(`${label}.icon.type 只能是 lucide、svg 或 dataUri`)
}

function readEntry(raw: unknown, label: string): PluginEntry | undefined {
  if (raw === undefined || raw === null) return undefined
  if (!isRecord(raw)) throw new Error(`${label}.entry 必须是对象`)
  const entry: PluginEntry = {
    main: optionalString(raw, 'main', `${label}.entry`) || 'main.cjs',
    view: optionalString(raw, 'view', `${label}.entry`) || 'view.js',
    style: optionalString(raw, 'style', `${label}.entry`) || 'style.css'
  }
  return entry
}

function readSettings(raw: unknown, label: string): PluginSettingsContribution | undefined {
  if (raw === undefined || raw === null) return undefined
  if (!isRecord(raw)) throw new Error(`${label}.settings 必须是对象`)
  return {
    title: requireString(raw, 'title', `${label}.settings`),
    export: requireString(raw, 'export', `${label}.settings`)
  }
}

/** 宿主认可的语言代码，与 shared/types 的 LOCALES 保持一致 */
const KNOWN_LOCALES = ['zh-CN', 'zh-TW', 'en', 'fr'] as const

/**
 * 读取清单的 i18n 译文：键必须是宿主认可的语言代码，值只能含非空字符串字段。
 * 未知语言键或非法字段在加载期直接抛错，避免宿主在运行中遇到半合法清单。
 */
function readI18n(raw: unknown, label: string): ManifestTranslations | undefined {
  if (raw === undefined || raw === null) return undefined
  if (!isRecord(raw)) throw new Error(`${label}.i18n 必须是对象`)
  const result: ManifestTranslations = {}
  for (const [locale, value] of Object.entries(raw)) {
    if (!(KNOWN_LOCALES as readonly string[]).includes(locale)) {
      throw new Error(
        `${label}.i18n 含未知语言：${locale}（可用：${KNOWN_LOCALES.join('、')}）`
      )
    }
    if (!isRecord(value)) throw new Error(`${label}.i18n.${locale} 必须是对象`)
    const entry: ManifestTranslation = {}
    for (const key of ['name', 'description', 'portabilityDescription'] as const) {
      const text = optionalString(value, key, `${label}.i18n.${locale}`)
      if (text) entry[key] = text
    }
    result[locale as Locale] = entry
  }
  return result
}

/**
 * 读取 plugin.json 并收窄为 PluginManifest。
 * 声明非法时在插件加载期直接抛错，避免宿主在运行中遇到半合法清单。
 */
export function defineManifest(raw: unknown): PluginManifest {
  if (!isRecord(raw)) throw new Error('plugin.json 必须是对象')
  const label = 'plugin.json'
  const manifest: PluginManifest = {
    id: requireString(raw, 'id', label),
    name: requireString(raw, 'name', label)
  }
  const icon = readIcon(raw.icon, label)
  if (icon) manifest.icon = icon
  const description = optionalString(raw, 'description', label)
  if (description) manifest.description = description
  const version = optionalString(raw, 'version', label)
  if (version) manifest.version = version
  const kind = readKind(raw.kind, label)
  if (kind) manifest.kind = kind
  const entry = readEntry(raw.entry, label)
  if (entry) manifest.entry = entry
  const settings = readSettings(raw.settings, label)
  if (settings) manifest.settings = settings
  const i18n = readI18n(raw.i18n, label)
  if (i18n) manifest.i18n = i18n
  const protocols = readProtocols(raw.protocols, label)
  if (protocols) manifest.protocols = protocols
  const portability = readPortability(raw.portability, label)
  if (portability) manifest.portability = portability
  const permissions = readPermissions(raw.permissions, label)
  if (permissions) manifest.permissions = permissions
  const timeoutMs = readTimeoutMs(raw.timeoutMs, label)
  if (timeoutMs !== undefined) manifest.timeoutMs = timeoutMs
  return manifest
}

/** 插件主进程模块的唯一出口：返回框架约定的 { manifest, handlers, protocolHandlers } */
export function definePlugin(module: PluginMainModule): PluginMainModule {
  return module
}

/* ---------- 处理器 ---------- */

export interface HandlerDefinition<A, R> {
  /** 入参校验与收窄；缺省时原样透传 */
  input?: (raw: unknown) => A
  /** 返回值校验；缺省时原样透传 */
  output?: (value: unknown) => R
  run: (args: A, ctx: PluginContext) => Promise<R> | R
}

/** 声明一个带入参校验的处理器，宿主调用时统一走 input */
export function defineHandler<A, R>(definition: HandlerDefinition<A, R>): PluginHandler {
  return async (raw: unknown, ctx: PluginContext) => {
    const args = definition.input ? definition.input(raw) : (raw as A)
    const result = await definition.run(args, ctx)
    return definition.output ? definition.output(result) : result
  }
}

/* ---------- 入参校验小工具 ---------- */

export function expectObject(raw: unknown, label: string): Record<string, unknown> {
  if (!isRecord(raw)) throw new Error(`${label} 必须是对象`)
  return raw
}

export function expectString(value: unknown, label: string): string {
  if (typeof value !== 'string' || !value) throw new Error(`${label} 必须是非空字符串`)
  return value
}

export function optionalStringValue(value: unknown, label: string): string | undefined {
  if (value === undefined || value === null) return undefined
  if (typeof value !== 'string') throw new Error(`${label} 必须是字符串`)
  return value
}

export function expectBoolean(value: unknown, label: string): boolean {
  if (typeof value !== 'boolean') throw new Error(`${label} 必须是布尔值`)
  return value
}

export function expectNumber(value: unknown, label: string): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) throw new Error(`${label} 必须是有限数值`)
  return value
}

export function expectArray(value: unknown, label: string): unknown[] {
  if (!Array.isArray(value)) throw new Error(`${label} 必须是数组`)
  return value
}
