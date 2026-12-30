/**
 * 构建期生成 CSP 的 frame-src：把已注册插件声明的自定义协议写入 index.html 的 CSP。
 * 插件协议不再硬编码在框架 HTML 里；没有任何插件声明协议时收紧为 'none'。
 */
import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'

/** 从 plugins/<分类>/<id>/plugin.json 收集声明的协议 scheme */
function collectSchemes(root) {
  const dir = join(root, 'plugins')
  if (!existsSync(dir)) return []
  const schemes = new Set()
  for (const category of readdirSync(dir, { withFileTypes: true })) {
    if (!category.isDirectory()) continue
    if (category.name.startsWith('_') || category.name.startsWith('.')) continue
    const categoryDir = join(dir, category.name)
    for (const entry of readdirSync(categoryDir, { withFileTypes: true })) {
      if (!entry.isDirectory()) continue
      if (entry.name.startsWith('_') || entry.name.startsWith('.')) continue
      const file = join(categoryDir, entry.name, 'plugin.json')
      if (!existsSync(file)) continue
      try {
        const manifest = JSON.parse(readFileSync(file, 'utf8'))
        for (const item of manifest.protocols ?? []) {
          if (typeof item?.scheme === 'string' && item.scheme) schemes.add(item.scheme)
        }
      } catch {
        // 清单解析失败由 scripts/check-plugins.mjs 报错，这里不阻塞构建
      }
    }
  }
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
