import {
  defineHandler,
  defineManifest,
  definePlugin,
  expectArray,
  expectBoolean,
  expectObject,
  expectString,
  optionalStringValue
} from '@fiffel/sdk/main'
import type { PluginContext } from '@fiffel/sdk/main'
import manifestJson from './plugin.json'
import type { ApiEntry, ApiVaultData, ExportResult } from './types'

interface StoredApiState {
  apis: ApiEntry[]
  /** 拆分前的合并数据只导入一次，避免清空后再次被旧文件覆盖 */
  legacyImported?: boolean
}

/** 拆分前由 vault 插件保存的 API 结构，模型可能还是单个 model 字段 */
interface LegacyApi {
  id?: string
  name?: string
  provider?: string
  baseUrl?: string
  models?: unknown[]
  model?: string
  keyCipher?: string
  note?: string
  updatedAt?: number
}

interface LegacyVault {
  apis?: LegacyApi[]
}

const STORE_KEY = 'apis'

/** 全局导入导出的 API 配置载荷，默认不含密钥，选择包含密钥时写入明文 key */
interface PortableApiEntry {
  id: string
  name: string
  provider: string
  baseUrl: string
  models: string[]
  note: string
  updatedAt: number
  key?: string
  keyDecryptFailed?: boolean
}

interface PortableApiData {
  apis: PortableApiEntry[]
}

const now = (): number => Date.now()

const newId = (prefix: string): string =>
  `${prefix}-${now()}-${Math.random().toString(36).slice(2, 8)}`

function normalize(entry: LegacyApi): ApiEntry {
  const models = Array.isArray(entry.models) ? entry.models.map((value) => String(value)) : []
  if (!models.length && entry.model) models.push(entry.model)
  return {
    id: typeof entry.id === 'string' && entry.id ? entry.id : newId('api'),
    name: entry.name ?? '',
    provider: entry.provider ?? '',
    baseUrl: entry.baseUrl ?? '',
    models,
    keyCipher: entry.keyCipher ?? '',
    note: entry.note ?? '',
    updatedAt: typeof entry.updatedAt === 'number' ? entry.updatedAt : 0
  }
}

/** 读取拆分前 vault.vault.json 里的 API 列表，文件不存在时返回空数组 */
async function readLegacyApis(ctx: PluginContext): Promise<ApiEntry[]> {
  try {
    const raw = await ctx.fs.readText('legacy/vault.vault.json')
    const parsed = JSON.parse(raw) as LegacyVault
    return Array.isArray(parsed.apis) ? parsed.apis.map(normalize) : []
  } catch {
    return []
  }
}

async function readApis(ctx: PluginContext): Promise<ApiEntry[]> {
  const stored = await ctx.storage.get<StoredApiState>(STORE_KEY, { apis: [] })
  const apis = Array.isArray(stored.apis) ? stored.apis.map(normalize) : []
  if (stored.legacyImported) return apis

  // 首次运行：优先保留自身已有数据，否则导入旧合并仓库里的 API
  const merged = apis.length ? apis : await readLegacyApis(ctx)
  await ctx.storage.set(STORE_KEY, { apis: merged, legacyImported: true })
  return merged
}

async function writeApis(ctx: PluginContext, apis: ApiEntry[]): Promise<void> {
  await ctx.storage.set(STORE_KEY, { apis, legacyImported: true })
}

/** 导出与导入回传共用的纯配置字段；key 仅在导出选择包含密钥时出现 */
function toPortableApi(api: ApiEntry): PortableApiEntry {
  return {
    id: api.id,
    name: api.name,
    provider: api.provider,
    baseUrl: api.baseUrl,
    models: [...api.models],
    note: api.note,
    updatedAt: api.updatedAt
  }
}

function maskKey(secret: string): string {
  if (!secret) return ''
  // 短密钥全遮蔽：9 位密钥遮罩后仍暴露 8 位，等同于泄露明文
  if (secret.length <= 12) return '*'.repeat(secret.length)
  const visible = Math.min(4, Math.floor(secret.length / 4))
  const stars = Math.max(4, Math.min(secret.length - visible * 2, 12))
  return `${secret.slice(0, visible)}${'*'.repeat(stars)}${secret.slice(-visible)}`
}

interface DecryptOutcome {
  ok: boolean
  value: string
}

async function buildMarkdown(
  apis: ApiEntry[],
  includeSecrets: boolean,
  decrypt: (cipher: string) => Promise<DecryptOutcome>
): Promise<string> {
  const lines: string[] = ['# API 配置备份', '', `导出时间：${new Date().toISOString()}`, '']
  lines.push(`## API 配置（${apis.length}）`, '')

  for (const api of apis) {
    const secret = await decrypt(api.keyCipher)
    let keyText: string
    if (!secret.ok) keyText = '密钥解密失败，密文已原样保留'
    else keyText = includeSecrets ? secret.value : maskKey(secret.value)
    lines.push(`### ${api.name || '(未命名)'}`, '')
    lines.push(`- 服务商：${api.provider || '-'}`)
    lines.push(`- Base URL：${api.baseUrl || '-'}`)
    lines.push(`- 模型：${api.models.filter(Boolean).join(' / ') || '-'}`)
    lines.push(`- API Key：${keyText}`)
    if (api.note) lines.push(`- 备注：${api.note}`)
    lines.push('')
  }

  return lines.join('\n')
}

interface SaveApiInput {
  id?: string
  name?: string
  provider?: string
  baseUrl?: string
  models?: string[]
  note?: string
  plainKey?: string
}

interface IdInput {
  id: string
}

interface ExportAllInput {
  format: 'md' | 'json'
  includeSecrets: boolean
}

interface PortableExportInput {
  includeSecrets: boolean
}

interface PortableImportInput {
  apis: PortableApiEntry[]
}

/** 入参缺省视为空对象，其余必须是对象 */
function argsObject(raw: unknown, label: string): Record<string, unknown> {
  if (raw === undefined || raw === null) return {}
  return expectObject(raw, label)
}

const manifest = defineManifest(manifestJson)

const handlers = {
  load: defineHandler({
    input: () => undefined,
    run: async (_args, ctx): Promise<ApiVaultData> => {
      const apis = await readApis(ctx)
      return { apis, encryptionAvailable: ctx.secrets.available() }
    }
  }),

  saveApi: defineHandler({
    input: (raw): SaveApiInput => {
      const label = 'api-vault.saveApi 入参'
      const payload = argsObject(raw, label)
      const models =
        payload.models === undefined || payload.models === null
          ? undefined
          : expectArray(payload.models, `${label}.models`).map((value) =>
              String(value).trim()
            )
      return {
        id: optionalStringValue(payload.id, `${label}.id`),
        name: optionalStringValue(payload.name, `${label}.name`),
        provider: optionalStringValue(payload.provider, `${label}.provider`),
        baseUrl: optionalStringValue(payload.baseUrl, `${label}.baseUrl`),
        models,
        note: optionalStringValue(payload.note, `${label}.note`),
        plainKey: optionalStringValue(payload.plainKey, `${label}.plainKey`)
      }
    },
    run: async (payload, ctx): Promise<ApiVaultData> => {
      const apis = await readApis(ctx)
      const id = payload.id ? payload.id : newId('api')
      const existing = apis.find((item) => item.id === id)
      const models = payload.models ?? existing?.models ?? []

      // 未填写新密钥时沿用已有密文；加密失败直接抛错，绝不写入空串或明文
      let keyCipher = existing?.keyCipher ?? ''
      if (payload.plainKey !== undefined && payload.plainKey !== '') {
        try {
          keyCipher = await ctx.secrets.encrypt(payload.plainKey)
        } catch (err) {
          throw err instanceof Error ? err : new Error('密钥加密失败，已保留原有密文')
        }
      }

      const entry: ApiEntry = {
        id,
        name: payload.name ?? existing?.name ?? '',
        provider: payload.provider ?? existing?.provider ?? '',
        baseUrl: payload.baseUrl ?? existing?.baseUrl ?? '',
        models,
        note: payload.note ?? existing?.note ?? '',
        keyCipher,
        updatedAt: now()
      }

      const next = existing
        ? apis.map((item) => (item.id === id ? entry : item))
        : [entry, ...apis]
      await writeApis(ctx, next)
      return { apis: next, encryptionAvailable: ctx.secrets.available() }
    }
  }),

  deleteApi: defineHandler({
    input: (raw): IdInput => {
      const label = 'api-vault.deleteApi 入参'
      const payload = expectObject(raw, label)
      return { id: expectString(payload.id, `${label}.id`) }
    },
    run: async ({ id }, ctx): Promise<ApiVaultData> => {
      const apis = await readApis(ctx)
      const next = apis.filter((item) => item.id !== id)
      await writeApis(ctx, next)
      return { apis: next, encryptionAvailable: ctx.secrets.available() }
    }
  }),

  revealApiKey: defineHandler({
    input: (raw): IdInput => {
      const label = 'api-vault.revealApiKey 入参'
      const payload = expectObject(raw, label)
      return { id: expectString(payload.id, `${label}.id`) }
    },
    run: async ({ id }, ctx): Promise<{ ok: boolean; value: string; error?: string }> => {
      const apis = await readApis(ctx)
      const entry = apis.find((item) => item.id === id)
      if (!entry || !entry.keyCipher) return { ok: false, value: '' }
      try {
        const value = await ctx.secrets.decrypt(entry.keyCipher)
        return { ok: Boolean(value), value }
      } catch (err) {
        return {
          ok: false,
          value: '',
          error: err instanceof Error ? err.message : '密钥解密失败，密文已原样保留'
        }
      }
    }
  }),

  exportAll: defineHandler({
    input: (raw): ExportAllInput => {
      const label = 'api-vault.exportAll 入参'
      const payload = argsObject(raw, label)
      const format = optionalStringValue(payload.format, `${label}.format`)
      if (format && format !== 'md' && format !== 'json') {
        throw new Error(`${label}.format 只能是 md 或 json`)
      }
      const includeSecrets =
        payload.includeSecrets === undefined || payload.includeSecrets === null
          ? false
          : expectBoolean(payload.includeSecrets, `${label}.includeSecrets`)
      return { format: format === 'json' ? 'json' : 'md', includeSecrets }
    },
    run: async ({ format, includeSecrets }, ctx): Promise<ExportResult> => {
      const apis = await readApis(ctx)
      const stamp = new Date().toISOString().slice(0, 10)
      let decryptFailed = 0
      const decryptKey = async (cipher: string): Promise<DecryptOutcome> => {
        try {
          return { ok: true, value: await ctx.secrets.decrypt(cipher) }
        } catch {
          decryptFailed += 1
          return { ok: false, value: '' }
        }
      }

      if (format === 'json') {
        const payload = {
          exportedAt: new Date().toISOString(),
          apis: await Promise.all(
            apis.map(async ({ keyCipher, ...rest }) => {
              const secret = await decryptKey(keyCipher)
              const key = secret.ok
                ? includeSecrets
                  ? secret.value
                  : maskKey(secret.value)
                : '密钥解密失败，密文已原样保留'
              return {
                ...rest,
                models: rest.models.filter(Boolean),
                key,
                ...(secret.ok ? {} : { keyDecryptFailed: true })
              }
            })
          )
        }
        const saved = await ctx.saveFile(`fiffel-apis-${stamp}.json`, JSON.stringify(payload, null, 2), [
          { name: 'JSON', extensions: ['json'] }
        ])
        return { savedTo: saved, apiCount: apis.length, decryptFailed }
      }

      const markdown = await buildMarkdown(apis, includeSecrets, decryptKey)
      const saved = await ctx.saveFile(`fiffel-apis-${stamp}.md`, markdown, [
        { name: 'Markdown', extensions: ['md'] }
      ])
      return { savedTo: saved, apiCount: apis.length, decryptFailed }
    }
  }),

  /** 全局数据导出：默认只输出配置字段，选择包含密钥时附带明文密钥 */
  portableExport: defineHandler({
    input: (raw): PortableExportInput => {
      const label = 'api-vault.portableExport 入参'
      const payload = argsObject(raw, label)
      const includeSecrets =
        payload.includeSecrets === undefined || payload.includeSecrets === null
          ? false
          : expectBoolean(payload.includeSecrets, `${label}.includeSecrets`)
      return { includeSecrets }
    },
    run: async ({ includeSecrets }, ctx): Promise<PortableApiData> => {
      const apis = await readApis(ctx)
      if (!includeSecrets) return { apis: apis.map(toPortableApi) }
      const entries: PortableApiEntry[] = []
      for (const api of apis) {
        const entry = toPortableApi(api)
        if (api.keyCipher) {
          try {
            const value = await ctx.secrets.decrypt(api.keyCipher)
            if (value) entry.key = value
          } catch {
            entry.keyDecryptFailed = true
          }
        }
        entries.push(entry)
      }
      return { apis: entries }
    }
  }),

  /** 全局导入：整库覆盖 API 配置；包内不含密钥时清空密钥，含明文密钥时在本机重新加密 */
  portableImport: defineHandler({
    input: (raw): PortableImportInput => {
      const label = 'api-vault.portableImport 入参'
      const payload =
        raw && typeof raw === 'object' && !Array.isArray(raw)
          ? (raw as Record<string, unknown>)
          : {}
      if (!Array.isArray(payload.apis)) {
        throw new Error(`${label}：导入数据格式不正确：缺少 apis 数组`)
      }
      const seen = new Set<string>()
      const apis: PortableApiEntry[] = []
      for (const item of payload.apis) {
        if (!item || typeof item !== 'object' || Array.isArray(item)) {
          throw new Error(`${label}：导入数据格式不正确：API 条目不是对象`)
        }
        const entry = item as Record<string, unknown>
        if (typeof entry.id !== 'string' || !entry.id.trim()) {
          throw new Error(`${label}：导入数据格式不正确：API 配置缺少 id`)
        }
        if (seen.has(entry.id)) {
          throw new Error(`${label}：导入数据格式不正确：API 配置 id 重复（${entry.id}）`)
        }
        if (
          typeof entry.name !== 'string' ||
          typeof entry.provider !== 'string' ||
          typeof entry.baseUrl !== 'string' ||
          typeof entry.note !== 'string' ||
          !Array.isArray(entry.models) ||
          entry.models.some((value) => typeof value !== 'string') ||
          typeof entry.updatedAt !== 'number' ||
          !Number.isFinite(entry.updatedAt)
        ) {
          throw new Error(`${label}：导入数据格式不正确：API 配置字段缺失或类型错误`)
        }
        if (entry.key !== undefined && entry.key !== null && typeof entry.key !== 'string') {
          throw new Error(`${label}：导入数据格式不正确：API 配置密钥类型错误`)
        }
        seen.add(entry.id)
        const parsed: PortableApiEntry = {
          id: entry.id,
          name: entry.name as string,
          provider: entry.provider as string,
          baseUrl: entry.baseUrl as string,
          models: [...(entry.models as string[])],
          note: entry.note as string,
          updatedAt: entry.updatedAt as number
        }
        if (typeof entry.key === 'string' && entry.key) parsed.key = entry.key
        apis.push(parsed)
      }
      return { apis }
    },
    run: async ({ apis }, ctx): Promise<PortableApiData> => {
      const stored: ApiEntry[] = []
      for (const item of apis) {
        let keyCipher = ''
        if (item.key) {
          try {
            keyCipher = await ctx.secrets.encrypt(item.key)
          } catch {
            throw new Error(`导入 ${item.name || item.id} 的密钥失败：当前环境无法加密密钥`)
          }
        }
        stored.push({
          id: item.id,
          name: item.name,
          provider: item.provider,
          baseUrl: item.baseUrl,
          models: [...item.models],
          // 包内不含密钥时置空；包含明文密钥时在本机重新加密保存
          keyCipher,
          note: item.note,
          updatedAt: item.updatedAt
        })
      }
      const current = await ctx.storage.get<StoredApiState>(STORE_KEY, { apis: [] })
      // 保留本机已完成的旧库迁移标记；首次使用也视为已初始化，避免导入后再从旧合并仓库迁移
      await ctx.storage.set(STORE_KEY, { apis: stored, legacyImported: current.legacyImported ?? true })
      return { apis: stored.map(toPortableApi) }
    }
  })
}

/**
 * 把 userData 下的历史数据复制到插件数据目录，幂等；全部成功后写标记。
 * 失败时不写标记，下次启动重试；历史文件一律保留。
 */
async function migrateLegacyData(ctx: PluginContext): Promise<void> {
  try {
    if (await ctx.fs.legacyMigrated()) return
    await ctx.fs.copyLegacyFile('data/vault.vault.json', 'legacy/vault.vault.json')
    const prefix = `${manifest.id}.`
    const files = await ctx.fs.listLegacy('data')
    for (const file of files) {
      if (!file.startsWith(prefix) || !file.endsWith('.json')) continue
      const key = file.slice(prefix.length, -'.json'.length)
      if (!key) continue
      await ctx.fs.copyLegacyFile(`data/${file}`, `store/${key}.json`)
    }
    await ctx.fs.markLegacyMigrated()
  } catch (err) {
    console.error(`[${manifest.id}] 历史数据迁移失败：`, err)
  }
}

const lifecycle = { onActivate: migrateLegacyData }

export default definePlugin({ manifest, handlers, lifecycle })
