/**
 * 皮肤首屏预置生成：递归扫描 plugins/ 下含 plugin.json 的目录，取其中 kind 为 skin 的清单，
 * 重写 src/renderer/index.html 中 skin-boot 标记之间的首屏内联块（皮肤 id 列表、样式文件名与各自的 windowBg），
 * 并在设置 data-skin 后立即插入当前皮肤的样式表链接，避免首屏绘制时落到框架默认配色。
 * 新增或删除皮肤只需增删 plugins/ 下的皮肤目录（如 plugins/skins/<分类>/<id>/）并重新构建，无需手改 index.html。
 * 用法：node scripts/build-skin-boot.mjs
 */
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const PLUGINS_DIR = path.join(ROOT, 'plugins')
/** 插件目录相对 plugins/ 的最大深度，防止误扫深层目录 */
const MAX_PLUGIN_DEPTH = 5
const INDEX_FILE = path.join(ROOT, 'src/renderer/index.html')
const START_MARKER = '<!-- skin-boot:start -->'
const END_MARKER = '<!-- skin-boot:end -->'
/** 无皮肤规则时的默认窗口底色，与首屏静态样式保持一致 */
const BASE_BG = '#06050d'
const COLOR_RE = /^#[0-9a-f]{6}$/i

function rel(file) {
  return path.relative(ROOT, file).split(path.sep).join('/')
}

/** 读取皮肤样式文件名：entry.style 为非空字符串时取之，否则回落到 style.css */
function readStyle(manifest) {
  const raw = manifest.entry && typeof manifest.entry === 'object' ? manifest.entry.style : undefined
  if (typeof raw === 'string' && raw.trim()) return raw.trim()
  return 'style.css'
}

/** 读取皮肤清单：递归发现 plugins/ 下含 plugin.json 的目录，返回按 id 排序的 { id, windowBg, style } 列表；windowBg 缺省为 null */
function readSkins() {
  const manifests = []
  const walk = (dir, depth) => {
    let entries
    try {
      entries = fs.readdirSync(dir, { withFileTypes: true })
    } catch (err) {
      if (err && err.code === 'ENOENT') return
      throw err
    }
    for (const entry of entries) {
      if (!entry.isDirectory()) continue
      // 下划线开头的目录是脚手架（如 plugins/tools/_template），点号开头的是隐藏目录，不参与扫描
      if (entry.name.startsWith('_') || entry.name.startsWith('.')) continue
      const child = path.join(dir, entry.name)
      const manifestPath = path.join(child, 'plugin.json')
      if (fs.existsSync(manifestPath)) {
        manifests.push({ dirName: entry.name, manifestPath })
        continue
      }
      if (depth + 1 < MAX_PLUGIN_DEPTH) walk(child, depth + 1)
    }
  }
  walk(PLUGINS_DIR, 0)

  const skins = []
  for (const { dirName, manifestPath } of manifests) {
    let manifest
    try {
      manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'))
    } catch (err) {
      throw new Error(`解析插件清单失败 ${rel(manifestPath)}：${err instanceof Error ? err.message : String(err)}`)
    }
    if (!manifest || manifest.kind !== 'skin') continue
    if (typeof manifest.id !== 'string' || !manifest.id) {
      throw new Error(`皮肤清单缺少 id：${rel(manifestPath)}`)
    }
    if (manifest.id !== dirName) {
      throw new Error(`皮肤目录名 ${dirName} 与 manifest.id ${manifest.id} 不一致`)
    }
    let windowBg = null
    if (manifest.windowBg !== undefined && manifest.windowBg !== null) {
      if (typeof manifest.windowBg !== 'string' || !COLOR_RE.test(manifest.windowBg)) {
        throw new Error(`皮肤 ${manifest.id} 的 windowBg 必须是 #rrggbb 形式：${String(manifest.windowBg)}`)
      }
      windowBg = manifest.windowBg
    }
    skins.push({ id: manifest.id, windowBg, style: readStyle(manifest) })
  }
  return skins.sort((a, b) => a.id.localeCompare(b.id))
}

/** 生成标记之间的首屏内联脚本与样式 */
function renderBlock(skins) {
  const known = JSON.stringify(skins.map((skin) => skin.id))
  const styles = JSON.stringify(Object.fromEntries(skins.map((skin) => [skin.id, skin.style])))
  const rules = skins
    .filter((skin) => skin.windowBg)
    .map(
      (skin) =>
        `      html[data-skin='${skin.id}'],\n      html[data-skin='${skin.id}'] body {\n        background: ${skin.windowBg};\n      }`
    )
    .join('\n')
  const lines = [
    '    <script>',
    '      try {',
    `        var known = ${known}`,
    "        var stored = localStorage.getItem('fiffel:skin') || localStorage.getItem('toolbox:skin')",
    '        if (known.indexOf(stored) < 0) {',
    "          var legacy = localStorage.getItem('toolbox:theme')",
    "          stored = legacy === 'light' ? 'paper' : legacy === 'dark' ? 'terminal' : 'plain'",
    '        }',
    '        document.documentElement.dataset.skin = stored',
    `        var styles = ${styles}`,
    '        var styleFile = styles[stored]',
    '        if (styleFile) {',
    "          var link = document.createElement('link')",
    "          link.rel = 'stylesheet'",
    "          link.href = 'fiffel-plugin://' + stored + '/' + styleFile",
    '          link.dataset.skinStyle = stored',
    '          document.head.appendChild(link)',
    '        }',
    '        document.documentElement.dataset.reduceMotion =',
    "          localStorage.getItem('fiffel:reduce-motion') === '1' ? '1' : '0'",
    "        var density = localStorage.getItem('fiffel:density')",
    '        document.documentElement.dataset.density =',
    "          density === 'compact' || density === 'loose' ? density : 'normal'",
    "        var fontScale = localStorage.getItem('fiffel:font-scale')",
    '        document.documentElement.dataset.fontScale =',
    "          fontScale === 'small' || fontScale === 'large' ? fontScale : 'medium'",
    '      } catch (e) {}',
    '    </script>',
    '    <style>',
    '      html,',
    '      body {',
    `        background: ${BASE_BG};`,
    '      }'
  ]
  if (rules) lines.push(rules)
  lines.push('    </style>')
  return lines.join('\n')
}

function main() {
  const skins = readSkins()
  const html = fs.readFileSync(INDEX_FILE, 'utf8')
  const start = html.indexOf(START_MARKER)
  const end = html.indexOf(END_MARKER)
  if (start < 0 || end < 0 || end < start) {
    throw new Error(`${rel(INDEX_FILE)} 缺少首屏预置标记 ${START_MARKER} / ${END_MARKER}`)
  }
  const next =
    html.slice(0, start + START_MARKER.length) +
    '\n' +
    renderBlock(skins) +
    '\n    ' +
    html.slice(end)
  if (next !== html) fs.writeFileSync(INDEX_FILE, next, 'utf8')
  console.log(
    `[build:skin-boot] 首屏预置：${skins.length ? skins.map((skin) => skin.id).join('、') : '(无皮肤)'}`
  )
}

try {
  main()
} catch (err) {
  console.error(`[build:skin-boot] 生成失败：${err instanceof Error ? err.message : String(err)}`)
  process.exitCode = 1
}
