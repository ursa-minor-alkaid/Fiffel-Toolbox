import { promises as fs } from 'node:fs'
import path from 'node:path'
import type { PluginContext, PluginMainModule } from '../../src/shared/types'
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
    const raw = await fs.readFile(
      path.join(ctx.userDataPath, 'data', 'vault.vault.json'),
      'utf-8'
    )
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

const mod: PluginMainModule = {
  manifest: {
    id: 'prompt-vault',
    name: '提示词',
    icon: 'file-text',
    description: '集中保存提示词，支持搜索、拖动排序、复制与导出',
    version: '0.3.0',
    portability: {
      export: 'portableExport',
      import: 'portableImport',
      description: '导出与恢复全部提示词'
    }
  },

  handlers: {
    async load(_args, ctx): Promise<PromptVaultData> {
      const prompts = await readPrompts(ctx)
      return { prompts }
    },

    async savePrompt(args, ctx): Promise<PromptVaultData> {
      const payload = (args ?? {}) as Partial<PromptEntry>
      const prompts = await readPrompts(ctx)
      const id = typeof payload.id === 'string' && payload.id ? payload.id : newId('prompt')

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
    },

    async deletePrompt(args, ctx): Promise<PromptVaultData> {
      const { id } = (args ?? {}) as { id: string }
      const prompts = await readPrompts(ctx)
      const next = prompts.filter((item) => item.id !== id)
      await writePrompts(ctx, next)
      return { prompts: next }
    },

    /** 按前端拖动后的 id 顺序保存，未列出的条目保持原有相对次序排在末尾 */
    async reorderPrompts(args, ctx): Promise<PromptVaultData> {
      const { ids } = (args ?? {}) as { ids?: unknown }
      const order = Array.isArray(ids)
        ? ids.filter((value): value is string => typeof value === 'string')
        : []
      const prompts = await readPrompts(ctx)
      const rank = new Map(order.map((id, index) => [id, index]))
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
    },

    async exportAll(args, ctx): Promise<ExportResult> {
      const { format = 'md' } = (args ?? {}) as { format?: 'md' | 'json' }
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
    },

    /** 全局数据导出：返回全部提示词的纯数据副本，保留原顺序 */
    async portableExport(_args, ctx): Promise<PortablePromptData> {
      const prompts = await readPrompts(ctx)
      return { prompts: prompts.map((prompt) => ({ ...prompt, tags: [...prompt.tags] })) }
    },

    /** 全局导入：整库覆盖提示词，保留本机初始化标记，不重新合并种子提示词 */
    async portableImport(args, ctx): Promise<PortablePromptData> {
      const payload = (args ?? {}) as { prompts?: unknown }
      if (
        !payload ||
        typeof payload !== 'object' ||
        Array.isArray(payload) ||
        !Array.isArray(payload.prompts)
      ) {
        throw new Error('导入数据格式不正确：缺少 prompts 数组')
      }
      const seen = new Set<string>()
      const prompts: PromptEntry[] = []
      for (const item of payload.prompts) {
        if (!item || typeof item !== 'object' || Array.isArray(item)) {
          throw new Error('导入数据格式不正确：提示词条目不是对象')
        }
        const entry = item as Record<string, unknown>
        if (typeof entry.id !== 'string' || !entry.id.trim()) {
          throw new Error('导入数据格式不正确：提示词缺少 id')
        }
        if (seen.has(entry.id)) {
          throw new Error(`导入数据格式不正确：提示词 id 重复（${entry.id}）`)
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
          throw new Error('导入数据格式不正确：提示词字段缺失或类型错误')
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
      const stored = await ctx.storage.get<StoredPromptState>(STORE_KEY, { prompts: [] })
      // 种子版本取本机记录与当前程序版本的较大值，避免导入后再次合并种子提示词
      const seedVersion = Math.max(
        typeof stored.seedVersion === 'number' ? stored.seedVersion : 0,
        SEED_VERSION
      )
      await ctx.storage.set(STORE_KEY, { prompts, legacyImported: true, seedVersion })
      return { prompts }
    }
  }
}

export default mod
