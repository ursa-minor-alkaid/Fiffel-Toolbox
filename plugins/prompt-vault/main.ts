import {
  defineHandler,
  defineManifest,
  definePlugin,
  expectArray,
  expectObject,
  expectString,
  optionalStringValue
} from '@fiffel/sdk/main'
import type { PluginContext } from '@fiffel/sdk/main'
import manifestJson from './plugin.json'
import type { PromptEntry, PromptVaultData, ExportResult } from './types'
import seedFile from './seed/cherry-prompts.json'

interface StoredPromptState {
  prompts: PromptEntry[]
  /** 拆分前的合并数据只导入一次，避免清空后再次被旧文件覆盖 */
  legacyImported?: boolean
  /** 随程序分发的种子提示词已合并到的版本号 */
  seedVersion?: number
}

/** 拆分前由 vault 插件保存的提示词结构 */
interface LegacyPrompt {
  id?: string
  title?: string
  /** 旧版分类字段，拆分后不再使用 */
  category?: string
  emoji?: string
  tags?: unknown[]
  updatedDate?: string
  version?: string
  content?: string
  updatedAt?: number
}

interface LegacyVault {
  prompts?: LegacyPrompt[]
}

const STORE_KEY = 'prompts'

/** 全局导入导出的提示词载荷，只包含提示词本身 */
interface PortablePromptData {
  prompts: PromptEntry[]
}

/** 随程序分发的 Cherry Studio 提示词种子，首次启动时合并一次 */
interface SeedFile {
  version?: number
  prompts?: LegacyPrompt[]
}

const SEED = seedFile as SeedFile
const SEED_VERSION = typeof SEED.version === 'number' ? SEED.version : 0

const now = (): number => Date.now()

const newId = (prefix: string): string =>
  `${prefix}-${now()}-${Math.random().toString(36).slice(2, 8)}`

function normalize(entry: LegacyPrompt): PromptEntry {
  return {
    id: typeof entry.id === 'string' && entry.id ? entry.id : newId('prompt'),
    title: entry.title ?? '',
    emoji: entry.emoji ?? '',
    tags: Array.isArray(entry.tags)
      ? entry.tags.map((value) => String(value)).filter(Boolean)
      : [],
    updatedDate: entry.updatedDate ?? '',
    version: entry.version ?? '',
    content: entry.content ?? '',
    updatedAt: typeof entry.updatedAt === 'number' ? entry.updatedAt : 0
  }
}

/** 读取拆分前 vault.vault.json 里的提示词列表，文件不存在时返回空数组 */
async function readLegacyPrompts(ctx: PluginContext): Promise<PromptEntry[]> {
  try {
    const raw = await ctx.fs.readText('legacy/vault.vault.json')
    const parsed = JSON.parse(raw) as LegacyVault
    return Array.isArray(parsed.prompts) ? parsed.prompts.map(normalize) : []
  } catch {
    return []
  }
}

const SEED_PROMPTS: PromptEntry[] = Array.isArray(SEED.prompts)
  ? SEED.prompts.map(normalize)
  : []

/** 种子提示词追加到列表末尾，同 id 或同标题同正文的条目跳过，避免重复 */
function mergeSeedPrompts(prompts: PromptEntry[]): PromptEntry[] {
  const ids = new Set(prompts.map((item) => item.id))
  const bodies = new Set(prompts.map((item) => `${item.title}\u0000${item.content}`))
  const additions = SEED_PROMPTS.filter(
    (item) => !ids.has(item.id) && !bodies.has(`${item.title}\u0000${item.content}`)
  )
  return additions.length ? [...prompts, ...additions] : prompts
}

async function readPrompts(ctx: PluginContext): Promise<PromptEntry[]> {
  const stored = await ctx.storage.get<StoredPromptState>(STORE_KEY, { prompts: [] })
  let prompts = Array.isArray(stored.prompts) ? stored.prompts.map(normalize) : []
  let dirty = false

  if (!stored.legacyImported) {
    // 首次运行：优先保留自身已有数据，否则导入旧合并仓库里的提示词
    if (!prompts.length) prompts = await readLegacyPrompts(ctx)
    dirty = true
  }

  // 种子提示词只合并一次，之后用户删除或修改都不会被重新写回
  if ((stored.seedVersion ?? 0) < SEED_VERSION) {
    prompts = mergeSeedPrompts(prompts)
    dirty = true
  }

  if (dirty) {
    await ctx.storage.set(STORE_KEY, {
      prompts,
      legacyImported: true,
      seedVersion: SEED_VERSION
    })
  }
  return prompts
}

async function writePrompts(ctx: PluginContext, prompts: PromptEntry[]): Promise<void> {
  await ctx.storage.set(STORE_KEY, {
    prompts,
    legacyImported: true,
    seedVersion: SEED_VERSION
  })
}

function buildMarkdown(prompts: PromptEntry[]): string {
  const lines: string[] = ['# 提示词备份', '', `导出时间：${new Date().toISOString()}`, '']
  lines.push(`## 提示词（${prompts.length}）`, '')

  for (const prompt of prompts) {
    lines.push(`### ${prompt.emoji ? `${prompt.emoji} ` : ''}${prompt.title || '(未命名)'}`, '')
    lines.push(`- 标签：${prompt.tags.join(', ') || '-'}`)
    lines.push(`- 更新日期：${prompt.updatedDate || '-'}`)
    lines.push(`- 版本：${prompt.version || '-'}`)
    lines.push('', '```text', prompt.content.trim(), '```', '')
  }

  return lines.join('\n')
}

interface SavePromptInput {
  id?: string
  title?: string
  emoji?: string
  tags?: string[]
  updatedDate?: string
  version?: string
  content?: string
}

interface IdInput {
  id: string
}

interface ReorderInput {
  ids: string[]
}

interface ExportAllInput {
  format: 'md' | 'json'
}

interface PortableImportInput {
  prompts: PromptEntry[]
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
    run: async (_args, ctx): Promise<PromptVaultData> => {
      const prompts = await readPrompts(ctx)
      return { prompts }
    }
  }),

  savePrompt: defineHandler({
    input: (raw): SavePromptInput => {
      const label = 'prompt-vault.savePrompt 入参'
      const payload = argsObject(raw, label)
      const tags =
        payload.tags === undefined || payload.tags === null
          ? undefined
          : expectArray(payload.tags, `${label}.tags`).map((value, index) => {
              if (typeof value !== 'string') {
                throw new Error(`${label}.tags[${index}] 必须是字符串`)
              }
              return value
            })
      return {
        id: optionalStringValue(payload.id, `${label}.id`),
        title: optionalStringValue(payload.title, `${label}.title`),
        emoji: optionalStringValue(payload.emoji, `${label}.emoji`),
        tags,
        updatedDate: optionalStringValue(payload.updatedDate, `${label}.updatedDate`),
        version: optionalStringValue(payload.version, `${label}.version`),
        content: optionalStringValue(payload.content, `${label}.content`)
      }
    },
    run: async (payload, ctx): Promise<PromptVaultData> => {
      const prompts = await readPrompts(ctx)
      const id = payload.id ? payload.id : newId('prompt')

      const entry: PromptEntry = {
        id,
        title: payload.title ?? '',
        emoji: payload.emoji ?? '',
        tags: payload.tags ?? [],
        updatedDate: payload.updatedDate ?? '',
        version: payload.version ?? '',
        content: payload.content ?? '',
        updatedAt: now()
      }

      const exists = prompts.some((item) => item.id === id)
      const next = exists
        ? prompts.map((item) => (item.id === id ? entry : item))
        : [entry, ...prompts]
      await writePrompts(ctx, next)
      return { prompts: next }
    }
  }),

  deletePrompt: defineHandler({
    input: (raw): IdInput => {
      const label = 'prompt-vault.deletePrompt 入参'
      const payload = expectObject(raw, label)
      return { id: expectString(payload.id, `${label}.id`) }
    },
    run: async ({ id }, ctx): Promise<PromptVaultData> => {
      const prompts = await readPrompts(ctx)
      const next = prompts.filter((item) => item.id !== id)
      await writePrompts(ctx, next)
      return { prompts: next }
    }
  }),

  /** 按前端拖动后的 id 顺序保存，未列出的条目保持原有相对次序排在末尾 */
  reorderPrompts: defineHandler({
    input: (raw): ReorderInput => {
      const label = 'prompt-vault.reorderPrompts 入参'
      const payload = argsObject(raw, label)
      const ids =
        payload.ids === undefined || payload.ids === null
          ? []
          : expectArray(payload.ids, `${label}.ids`).filter(
              (value): value is string => typeof value === 'string'
            )
      return { ids }
    },
    run: async ({ ids }, ctx): Promise<PromptVaultData> => {
      const prompts = await readPrompts(ctx)
      const rank = new Map(ids.map((id, index) => [id, index]))
      const next = prompts
        .map((item, index) => ({ item, index }))
        .sort((a, b) => {
          const ra = rank.get(a.item.id) ?? Number.MAX_SAFE_INTEGER
          const rb = rank.get(b.item.id) ?? Number.MAX_SAFE_INTEGER
          return ra === rb ? a.index - b.index : ra - rb
        })
        .map((entry) => entry.item)

      const changed = next.some((item, index) => item.id !== prompts[index].id)
      if (changed) await writePrompts(ctx, next)
      return { prompts: next }
    }
  }),

  exportAll: defineHandler({
    input: (raw): ExportAllInput => {
      const label = 'prompt-vault.exportAll 入参'
      const payload = argsObject(raw, label)
      const format = optionalStringValue(payload.format, `${label}.format`)
      if (format && format !== 'md' && format !== 'json') {
        throw new Error(`${label}.format 只能是 md 或 json`)
      }
      return { format: format === 'json' ? 'json' : 'md' }
    },
    run: async ({ format }, ctx): Promise<ExportResult> => {
      const prompts = await readPrompts(ctx)
      const stamp = new Date().toISOString().slice(0, 10)

      if (format === 'json') {
        const payload = {
          exportedAt: new Date().toISOString(),
          prompts
        }
        const saved = await ctx.saveFile(
          `fiffel-prompts-${stamp}.json`,
          JSON.stringify(payload, null, 2),
          [{ name: 'JSON', extensions: ['json'] }]
        )
        return { savedTo: saved, promptCount: prompts.length }
      }

      const markdown = buildMarkdown(prompts)
      const saved = await ctx.saveFile(`fiffel-prompts-${stamp}.md`, markdown, [
        { name: 'Markdown', extensions: ['md'] }
      ])
      return { savedTo: saved, promptCount: prompts.length }
    }
  }),

  /** 全局数据导出：返回全部提示词的纯数据副本，保留原顺序 */
  portableExport: defineHandler({
    input: () => undefined,
    run: async (_args, ctx): Promise<PortablePromptData> => {
      const prompts = await readPrompts(ctx)
      return { prompts: prompts.map((prompt) => ({ ...prompt, tags: [...prompt.tags] })) }
    }
  }),

  /** 全局导入：整库覆盖提示词，保留本机初始化标记，不重新合并种子提示词 */
  portableImport: defineHandler({
    input: (raw): PortableImportInput => {
      const label = 'prompt-vault.portableImport 入参'
      const payload =
        raw && typeof raw === 'object' && !Array.isArray(raw)
          ? (raw as Record<string, unknown>)
          : {}
      if (!Array.isArray(payload.prompts)) {
        throw new Error(`${label}：导入数据格式不正确：缺少 prompts 数组`)
      }
      const seen = new Set<string>()
      const prompts: PromptEntry[] = []
      for (const item of payload.prompts) {
        if (!item || typeof item !== 'object' || Array.isArray(item)) {
          throw new Error(`${label}：导入数据格式不正确：提示词条目不是对象`)
        }
        const entry = item as Record<string, unknown>
        if (typeof entry.id !== 'string' || !entry.id.trim()) {
          throw new Error(`${label}：导入数据格式不正确：提示词缺少 id`)
        }
        if (seen.has(entry.id)) {
          throw new Error(`${label}：导入数据格式不正确：提示词 id 重复（${entry.id}）`)
        }
        if (
          typeof entry.title !== 'string' ||
          typeof entry.emoji !== 'string' ||
          !Array.isArray(entry.tags) ||
          typeof entry.updatedDate !== 'string' ||
          typeof entry.version !== 'string' ||
          typeof entry.content !== 'string' ||
          typeof entry.updatedAt !== 'number' ||
          !Number.isFinite(entry.updatedAt)
        ) {
          throw new Error(`${label}：导入数据格式不正确：提示词字段缺失或类型错误`)
        }
        seen.add(entry.id)
        prompts.push(
          normalize({
            id: entry.id,
            title: entry.title as string,
            emoji: entry.emoji as string,
            tags: entry.tags as unknown[],
            updatedDate: entry.updatedDate as string,
            version: entry.version as string,
            content: entry.content as string,
            updatedAt: entry.updatedAt as number
          })
        )
      }
      return { prompts }
    },
    run: async ({ prompts }, ctx): Promise<PortablePromptData> => {
      const stored = await ctx.storage.get<StoredPromptState>(STORE_KEY, { prompts: [] })
      // 种子版本取本机记录与当前程序版本的较大值，避免导入后再次合并种子提示词
      const seedVersion = Math.max(
        typeof stored.seedVersion === 'number' ? stored.seedVersion : 0,
        SEED_VERSION
      )
      await ctx.storage.set(STORE_KEY, { prompts, legacyImported: true, seedVersion })
      return { prompts }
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
