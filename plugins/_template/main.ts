import { defineHandler, defineManifest, definePlugin } from '@fiffel/sdk/main'
import manifestJson from './plugin.json'

const manifest = defineManifest(manifestJson)

const handlers = {
  /** 只读处理器：返回当前时间戳，用于验证视图与主进程通道 */
  ping: defineHandler({
    run: (): { ok: true; at: number } => ({ ok: true, at: Date.now() })
  }),

  /** 只读处理器：返回当前清单摘要 */
  info: defineHandler({
    run: () => ({
      id: manifest.id,
      name: manifest.name,
      version: manifest.version ?? '',
      description: manifest.description ?? '',
      permissions: manifest.permissions ?? []
    })
  })
}

export default definePlugin({ manifest, handlers })
