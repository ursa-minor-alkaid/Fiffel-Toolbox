/**
 * 构建期生成 CSP 的 frame-src：把已注册插件声明的自定义协议写入 index.html 的 CSP。
 * 插件协议不再硬编码在框架 HTML 里；没有任何插件声明协议时收紧为 'none'。
 */
import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'

/** 插件目录相对 plugins/ 的最大深度，防止误扫深层目录 */
const MAX_PLUGIN_DEPTH = 5

/** 递归发现 plugins/ 下含 plugin.json 的插件目录，收集声明的协议 scheme */
function collectSchemes(root) {
  const dir = join(root, 'plugins')
  if (!existsSync(dir)) return []
  const schemes = new Set()
  const walk = (current, depth) => {
    let entries
    try {
      entries = readdirSync(current, { withFileTypes: true })
    } catch {
      return
    }
    for (const entry of entries) {
      if (!entry.isDirectory()) continue
      if (entry.name.startsWith('_') || entry.name.startsWith('.')) continue
      const child = join(current, entry.name)
      const file = join(child, 'plugin.json')
      if (existsSync(file)) {
        try {
          const manifest = JSON.parse(readFileSync(file, 'utf8'))
          for (const item of manifest.protocols ?? []) {
            if (typeof item?.scheme === 'string' && item.scheme) schemes.add(item.scheme)
          }
        } catch {
          // 清单解析失败由 scripts/check-plugins.mjs 报错，这里不阻塞构建
        }
        continue
      }
      if (depth + 1 < MAX_PLUGIN_DEPTH) walk(child, depth + 1)
    }
  }
  walk(dir, 0)
  return [...schemes]
}

export default function cspFrameSrc(root) {
  return {
    name: 'fiffel-csp-frame-src',
    transformIndexHtml(html) {
      const schemes = collectSchemes(root)
      const value = schemes.length ? schemes.map((scheme) => `${scheme}:`).join(' ') : "'none'"
      // 只替换 CSP 指令本身：遇到分号或属性结束引号即停，避免吞掉后续 HTML
      return html.replace(/frame-src\s+[^;"]*/g, `frame-src ${value}`)
    }
  }
}
