import { app } from 'electron'
import { promises as fs } from 'node:fs'
import path from 'node:path'
import { t } from './i18n'

/** 存储文件损坏：原文件已另存备份，调用方必须报错并停止写入 */
export class StoreCorruptError extends Error {
  constructor(
    readonly ns: string,
    readonly backupPath: string | null,
    readonly reason: string
  ) {
    super(
      backupPath
        ? t('error.storeCorruptBackedUp', { ns, reason, backupPath })
        : t('error.storeCorruptBackupFailed', { ns, reason })
    )
    this.name = 'StoreCorruptError'
  }
}

/** 每个插件一个命名空间的 JSON 存储，写入串行化 + 原子替换 */
export class JsonStore {
  private cache = new Map<string, unknown>()
  private chains = new Map<string, Promise<unknown>>()

  private dir(): string {
    return path.join(app.getPath('userData'), 'data')
  }

  private file(ns: string): string {
    return path.join(this.dir(), `${ns}.json`)
  }

  /**
   * 读取命名空间数据。只有文件不存在才回退 fallback。
   * 读取失败或内容损坏时抛错，绝不返回兜底值：调用方见到兜底值会判定为「首次运行」
   * 并立刻回写，从而用空数据覆盖仍然可恢复的原始文件。
   */
  async read<T>(ns: string, fallback: T): Promise<T> {
    if (this.cache.has(ns)) return this.cache.get(ns) as T

    let raw: string
    try {
      raw = await fs.readFile(this.file(ns), 'utf-8')
    } catch (err) {
      const code = (err as NodeJS.ErrnoException).code
      if (code === 'ENOENT') {
        // 真正的首次运行：文件还没生成，回退合法
        this.cache.set(ns, fallback)
        return fallback
      }
      // 被占用、权限不足等瞬时错误同样不能回退，否则一次抖动就会清空数据
      throw new Error(
        t('error.storeReadFailed', { ns, code: code ?? t('error.unknownCode') })
      )
    }

    try {
      const parsed = JSON.parse(raw) as T
      this.cache.set(ns, parsed)
      return parsed
    } catch (err) {
      const backupPath = `${this.file(ns)}.corrupt-${Date.now()}`
      let saved: string | null = null
      try {
        await fs.copyFile(this.file(ns), backupPath)
        saved = backupPath
      } catch {
        /* 备份失败也要继续报错，损坏文件必须原样保留 */
      }
      throw new StoreCorruptError(
        ns,
        saved,
        err instanceof Error ? err.message : t('error.jsonParseFailed')
      )
    }
  }

  /** 落盘成功后才更新缓存，避免磁盘写失败时内存与磁盘分叉 */
  private async persist<T>(ns: string, value: T): Promise<void> {
    await fs.mkdir(this.dir(), { recursive: true })
    const tmp = `${this.file(ns)}.tmp`
    await fs.writeFile(tmp, JSON.stringify(value, null, 2), 'utf-8')
    await fs.rename(tmp, this.file(ns))
    this.cache.set(ns, value)
  }

  write<T>(ns: string, value: T): Promise<void> {
    const prev = this.chains.get(ns) ?? Promise.resolve()
    const next = prev.then(() => this.persist(ns, value))
    this.chains.set(ns, next.catch(() => undefined))
    return next
  }

  /** 用 mutator 修改命名空间下的对象，避免并发覆盖 */
  update<T extends Record<string, unknown>>(ns: string, mutator: (current: T) => T): Promise<T> {
    const prev = this.chains.get(ns) ?? Promise.resolve()
    // 必须在本链内直接落盘：若复用 write()，它会排到「包含本次 update 的链」之后，
    // 两个重叠的 update 会互相等待对方完成而永久死锁
    const next = prev.then(async () => {
      const current = await this.read<T>(ns, {} as T)
      const updated = mutator(structuredClone(current))
      await this.persist(ns, updated)
      return updated
    })
    this.chains.set(ns, next.catch(() => undefined))
    return next
  }
}
