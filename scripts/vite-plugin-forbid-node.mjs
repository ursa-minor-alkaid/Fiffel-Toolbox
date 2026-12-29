/**
 * 构建期守卫：plugins/ 下的模块禁止直接引入 node:* 与 electron。
 * 命中时抛出错误，错误信息包含文件路径与行号；框架自身（src/ 等）不受影响。
 */

import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const PLUGINS_DIR = path.join(ROOT, 'plugins') + path.sep

function isPluginModule(file) {
  if (!file) return false
  return path.resolve(file).startsWith(PLUGINS_DIR)
}

function rel(file) {
  return path.relative(ROOT, file).split(path.sep).join('/')
}

function isForbidden(specifier) {
  return specifier === 'electron' || specifier.startsWith('node:')
}

function findLine(file, specifier) {
  try {
    const lines = fs.readFileSync(file, 'utf8').split(/\r?\n/)
    const re = new RegExp(`['"]${specifier.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}['"]`)
    for (let i = 0; i < lines.length; i++) {
      if (re.test(lines[i])) return i + 1
    }
  } catch {}
  return 1
}

function fail(file, line, specifier) {
  return new Error(
    `[fiffel-forbid-node] ${rel(file)}:${line} 插件禁止直接引入 ${specifier}，请改用 @fiffel/sdk/main 提供的 PluginContext 能力`
  )
}

export default function forbidNode() {
  return {
    name: 'fiffel-forbid-node',
    enforce: 'pre',
    resolveId(source, importer) {
      if (!isForbidden(source)) return null
      if (!isPluginModule(importer)) return null
      const file = importer.split('?')[0]
      throw fail(file, findLine(file, source), source)
    },
    transform(code, id) {
      const file = id.split('?')[0]
      if (!isPluginModule(file)) return null
      const lines = code.split(/\r?\n/)
      const re = /(?:from\s+|import\s*\(\s*|import\s+|require\s*\(\s*)['"](node:[^'"]+|electron)['"]/
      for (let i = 0; i < lines.length; i++) {
        const m = lines[i].match(re)
        if (m) throw fail(file, i + 1, m[1])
      }
      return null
    }
  }
}
