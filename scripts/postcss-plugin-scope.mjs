/**
 * 构建期 CSS 作用域化（PostCSS 插件）。
 * 只处理 plugins/<分类>/<id>/ 下的 CSS：
 * - 普通选择器加前缀 `[data-plugin='<id>'] `；
 * - `:root` 改写为 `[data-plugin='<id>']`；
 * - 以 `html` / `body` 开头的选择器直接抛错终止构建；
 * - `@keyframes` 内的百分比选择器不加前缀；
 * - `@media` / `@supports` 内的规则照常处理（由 PostCSS 递归访问）。
 */

import path from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const PLUGINS_DIR = path.join(ROOT, 'plugins') + path.sep

function pluginIdFromFile(file) {
  if (!file) return null
  const abs = path.resolve(file)
  if (!abs.startsWith(PLUGINS_DIR)) return null
  if (!abs.toLowerCase().endsWith('.css')) return null
  const rest = abs.slice(PLUGINS_DIR.length).split(path.sep)
  // 两层布局：分类/插件/文件，插件 id 取第二段
  if (rest.length < 3 || !rest[0] || !rest[1]) return null
  return rest[1]
}

function isInsideKeyframes(rule) {
  for (let node = rule.parent; node; node = node.parent) {
    if (node.type === 'atrule' && /keyframes$/i.test(node.name)) return true
  }
  return false
}

function scopeRule(rule, pluginId) {
  const prefix = `[data-plugin='${pluginId}']`
  const selectors = rule.selectors.map((raw) => {
    const selector = raw.trim()
    if (/^(?:html|body)(?![\w-])/i.test(selector)) {
      throw rule.error(`插件 CSS 不允许以 html/body 开头的选择器: ${selector}`, {
        plugin: 'fiffel-plugin-scope'
      })
    }
    if (/^:root(?![\w-])/.test(selector)) {
      return selector.replace(/^:root/, prefix)
    }
    return `${prefix} ${selector}`
  })
  rule.selectors = selectors
}

export default function pluginScope() {
  return {
    postcssPlugin: 'fiffel-plugin-scope',
    Rule(rule) {
      const file = rule.source && rule.source.input && rule.source.input.file
      const pluginId = pluginIdFromFile(file)
      if (!pluginId) return
      if (isInsideKeyframes(rule)) return
      scopeRule(rule, pluginId)
    }
  }
}

pluginScope.postcss = true
