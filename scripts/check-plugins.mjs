// 插件一致性检查
// 用法：node scripts/check-plugins.mjs
// 存在 error 级问题时退出码 1，仅有 warn 级问题时退出码 0。
// 完整报告写入 .tmp/check-plugins-report.txt，目录不存在时自动创建。
// 仅使用 Node 内置模块，插件 id 列表取 plugins/ 下含 plugin.json 的目录名（递归发现，不写死层级）。

import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { THEME_SOURCE, auditSkinStyle, loadThemeContract } from './theme-contract.mjs'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const PLUGINS_DIR = path.join(ROOT, 'plugins')
const SRC_DIR = path.join(ROOT, 'src')
const REPORT_DIR = path.join(ROOT, '.tmp')
const REPORT_FILE = path.join(REPORT_DIR, 'check-plugins-report.txt')

// 框架样式来源：从中提取框架定义的共享类名
const FRAMEWORK_STYLE_FILES = [
  path.join(ROOT, 'src/renderer/src/styles.css'),
  path.join(ROOT, 'src/renderer/src/settings.css')
]
const FRAMEWORK_SKINS_DIR = path.join(ROOT, 'src/renderer/src/skins')
// 主题变量契约来源与解析由 scripts/theme-contract.mjs 统一提供，必须与 src/sdk/theme.ts 保持同步

const ID_PATTERN = /^[a-z0-9][a-z0-9-]*$/
const KNOWN_PERMISSIONS = new Set(['storage', 'fs:own', 'fs:any', 'exec', 'dialog', 'secrets', 'protocol'])
const SKIP_DIRS = new Set(['node_modules', 'dist', 'out', '.git', '.tmp', 'local'])
/** 插件目录相对 plugins/ 的最大深度，防止误扫深层目录 */
const MAX_PLUGIN_DEPTH = 5
const CODE_EXTS = new Set(['.ts', '.tsx', '.js', '.jsx', '.mjs', '.cjs'])
const NON_VIEW_EXTS = new Set(['.ts', '.js', '.mjs', '.cjs'])
const FRAMEWORK_EXTS = new Set(['.css', '.ts', '.tsx', '.html'])

const REVERSE_IMPORT_RE = /from\s+['"](?:\.\.\/)+src\//
const NODE_IMPORT_RE = /(?:from\s+|import\s+)['"](node:[^'"]+|electron)['"]|require\(\s*['"](node:[^'"]+|electron)['"]\s*\)/

const CHECKS = [
  ['structure', '1. 结构'],
  ['id-charset', '2. id 字符集'],
  ['reverse-import', '3. 反向引用'],
  ['node-import', '4. Node / Electron 直引'],
  ['css-scope', '5. CSS 作用域'],
  ['skin-hardcode', '6. 皮肤硬编码'],
  ['important', '7. !important'],
  ['framework-leak', '8. 框架泄漏'],
  ['contract', '9. 契约静态项'],
  ['manifest-source', '10. 声明唯一来源'],
  ['hardcode-color', '11. 写死颜色'],
  ['skin-vars', '12. 皮肤变量完整'],
  ['var-contract', '13. 变量契约'],
  ['permissions', '14. 权限声明'],
  ['userdata-path', '15. userDataPath 引用'],
  ['splash-motion', '16. 皮肤开屏动画']
]

const issues = []

function rel(p) {
  return path.relative(ROOT, p).split(path.sep).join('/')
}

function add(check, level, file, line, message) {
  issues.push({ check, level, file: rel(file), line: Number.isFinite(line) ? line : 1, message })
}

function walk(dir, exts) {
  const out = []
  if (!fs.existsSync(dir)) return out
  const entries = fs.readdirSync(dir, { withFileTypes: true })
  for (const entry of entries) {
    const full = path.join(dir, entry.name)
    if (entry.isDirectory()) {
      if (SKIP_DIRS.has(entry.name)) continue
      out.push(...walk(full, exts))
    } else if (entry.isFile() && exts.has(path.extname(entry.name).toLowerCase())) {
      out.push(full)
    }
  }
  return out.sort((a, b) => rel(a).localeCompare(rel(b)))
}

function readLines(file) {
  return fs.readFileSync(file, 'utf8').split(/\r?\n/)
}

function scanLines(file, re, onMatch) {
  const lines = readLines(file)
  for (let i = 0; i < lines.length; i++) {
    const m = lines[i].match(re)
    if (m) onMatch(i + 1, lines[i], m)
  }
}

function escapeRe(s) {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
}

/** 递归发现 plugins/ 下含 plugin.json 的目录，返回 { id, dir }（id 为插件目录名，dir 为源目录全路径） */
function listPlugins() {
  const out = []
  const walk = (dir, depth) => {
    let entries
    try {
      entries = fs.readdirSync(dir, { withFileTypes: true })
    } catch (err) {
      if (err && err.code === 'ENOENT') return
      throw err
    }
    for (const entry of entries) {
      // 下划线开头的目录是脚手架（如 plugins/tools/_template），不参与校验
      if (
        !entry.isDirectory() ||
        SKIP_DIRS.has(entry.name) ||
        entry.name.startsWith('.') ||
        entry.name.startsWith('_')
      ) {
        continue
      }
      const child = path.join(dir, entry.name)
      if (fs.existsSync(path.join(child, 'plugin.json'))) {
        out.push({ id: entry.name, dir: child })
        continue
      }
      if (depth + 1 < MAX_PLUGIN_DEPTH) walk(child, depth + 1)
    }
  }
  walk(PLUGINS_DIR, 0)
  return out.sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0))
}

function lineIndex(text) {
  const starts = [0]
  for (let i = 0; i < text.length; i++) {
    if (text[i] === '\n') starts.push(i + 1)
  }
  return (idx) => {
    let lo = 0
    let hi = starts.length - 1
    while (lo < hi) {
      const mid = (lo + hi + 1) >> 1
      if (starts[mid] <= idx) lo = mid
      else hi = mid - 1
    }
    return lo + 1
  }
}

function stripCssComments(css) {
  return css.replace(/\/\*[\s\S]*?\*\//g, (m) => m.replace(/[^\n]/g, ' '))
}

function splitSelectors(selectorText) {
  const out = []
  let depth = 0
  let start = 0
  for (let i = 0; i < selectorText.length; i++) {
    const ch = selectorText[i]
    if (ch === '(' || ch === '[') depth++
    else if (ch === ')' || ch === ']') depth = Math.max(0, depth - 1)
    else if (ch === ',' && depth === 0) {
      out.push(selectorText.slice(start, i))
      start = i + 1
    }
  }
  out.push(selectorText.slice(start))
  return out
}

// 提取 CSS 选择器列表（逐个处理逗号分隔的选择器），返回 { selector, line }
function extractCssSelectors(css) {
  const result = []
  const stripped = stripCssComments(css)
  const lineOf = lineIndex(stripped)
  let segStart = 0
  for (let i = 0; i < stripped.length; i++) {
    const ch = stripped[i]
    if (ch !== '{' && ch !== '}') continue
    if (ch === '{') {
      const raw = stripped.slice(segStart, i)
      const selector = raw.trim()
      if (selector && !selector.startsWith('@') && !selector.includes(';')) {
        const base = segStart + raw.indexOf(selector)
        let offset = 0
        for (const part of splitSelectors(selector)) {
          const trimmed = part.trim()
          if (trimmed) {
            const lead = part.length - part.trimStart().length
            result.push({ selector: trimmed, line: lineOf(base + offset + lead) })
          }
          offset += part.length + 1
        }
      }
    }
    segStart = i + 1
  }
  return result
}

// 提取 CSS 选择器中的类名，返回 Map<类名, 首次出现行号>
function extractCssClasses(css) {
  const classes = new Map()
  const stripped = stripCssComments(css)
  const lineOf = lineIndex(stripped)
  let segStart = 0
  for (let i = 0; i < stripped.length; i++) {
    const ch = stripped[i]
    if (ch !== '{' && ch !== '}') continue
    if (ch === '{') {
      const raw = stripped.slice(segStart, i)
      const selector = raw.trim()
      if (selector && !selector.startsWith('@') && !selector.includes(';')) {
        const base = segStart + raw.indexOf(selector)
        let offset = 0
        for (const part of splitSelectors(selector)) {
          const trimmed = part.trim()
          if (trimmed) {
            const lead = part.length - part.trimStart().length
            const partBase = base + offset + lead
            const clsRe = /\.(-?[A-Za-z_][\w-]*)/g
            let m
            while ((m = clsRe.exec(trimmed))) {
              const cls = m[1]
              if (!classes.has(cls)) classes.set(cls, lineOf(partBase + m.index))
            }
          }
          offset += part.length + 1
        }
      }
    }
    segStart = i + 1
  }
  return classes
}

// 从框架样式中收集框架定义的共享类名
function collectFrameworkClasses() {
  const shared = new Set()
  const files = [...FRAMEWORK_STYLE_FILES]
  if (fs.existsSync(FRAMEWORK_SKINS_DIR)) {
    for (const entry of fs.readdirSync(FRAMEWORK_SKINS_DIR, { withFileTypes: true })) {
      if (entry.isFile() && entry.name.toLowerCase().endsWith('.css')) {
        files.push(path.join(FRAMEWORK_SKINS_DIR, entry.name))
      }
    }
  }
  for (const file of files) {
    if (!fs.existsSync(file)) continue
    for (const cls of extractCssClasses(fs.readFileSync(file, 'utf8')).keys()) {
      shared.add(cls)
    }
  }
  return shared
}

function scanCssFile(file, pluginId, sharedClasses, allowedVars, options = {}) {
  const skin = options.skin === true
  const otherPluginIds = options.otherPluginIds ?? []
  const text = fs.readFileSync(file, 'utf8')
  const stripped = stripCssComments(text)
  const lines = text.split(/\r?\n/)

  // 5. CSS 作用域：工具插件复用框架共享类记 warn、自有未前缀类记 warn，出现 html/body 全局元素选择器记 error；
  //    皮肤允许 html[data-skin='<自身 id>'] 与 [data-skin='<自身 id>']，不检查类名前缀与共享类
  const classes = extractCssClasses(text)
  if (!skin) {
    const overwritten = []
    const unprefixed = []
    for (const [cls, line] of classes) {
      if (sharedClasses.has(cls)) {
        overwritten.push({ cls, line })
        continue
      }
      if (cls.startsWith(`${pluginId}-`) || cls.startsWith(`plugin-${pluginId}`)) continue
      unprefixed.push({ cls, line })
    }
    if (overwritten.length) {
      const minLine = Math.min(...overwritten.map((b) => b.line))
      const names = overwritten.map((b) => b.cls).join(', ')
      add('css-scope', 'warn', file, minLine, `复用框架共享类: ${names}`)
    }
    if (unprefixed.length) {
      const minLine = Math.min(...unprefixed.map((b) => b.line))
      const names = unprefixed.map((b) => b.cls).join(', ')
      add('css-scope', 'warn', file, minLine, `未以 ${pluginId}- 或 plugin-${pluginId} 开头的类名: ${names}`)
    }
  }
  const ownSkinSelectorRe = new RegExp(`^html\\[data-skin=['"]${escapeRe(pluginId)}['"]\\]`)
  const globalSelectors = extractCssSelectors(text).filter((s) => {
    if (!/^(?:html|body)(?![\w-])/i.test(s.selector)) return false
    return !(skin && ownSkinSelectorRe.test(s.selector))
  })
  if (globalSelectors.length) {
    const first = globalSelectors[0]
    const names = globalSelectors.slice(0, 5).map((s) => s.selector).join(', ')
    add('css-scope', 'error', file, first.line, `出现 html/body 全局元素选择器: ${names}`)
  }

  // 6. 皮肤硬编码：工具插件禁止任何 [data-skin；皮肤只允许引用自身 id，
  //    不得出现 [data-plugin、其它皮肤 id 与其它插件的类名（与 scripts/build-plugins.mjs 的皮肤校验同一口径）
  if (skin) {
    const lineOf = lineIndex(stripped)
    const foreignSkins = []
    const skinRefRe = /\[data-skin\s*=\s*['"]?([^'"\]\s]+)/g
    // 只认 [data-skin] 这种存在性选择器；[data-skin-exempt] 之类属性不是皮肤引用
    const bareSkinRe = /\[data-skin\s*\]/g
    let sm
    while ((sm = skinRefRe.exec(stripped))) {
      if (sm[1] !== pluginId) foreignSkins.push({ id: sm[1], line: lineOf(sm.index) })
    }
    while ((sm = bareSkinRe.exec(stripped))) {
      foreignSkins.push({ id: '(未指定 id)', line: lineOf(sm.index) })
    }
    if (foreignSkins.length) {
      const names = [...new Set(foreignSkins.map((f) => f.id))].join(', ')
      add('skin-hardcode', 'error', file, foreignSkins[0].line, `皮肤只允许引用自身 id ${pluginId}，出现: ${names}`)
    }
    const dataPluginMatch = /\[\s*data-plugin\b/.exec(stripped)
    if (dataPluginMatch) {
      add('skin-hardcode', 'error', file, lineOf(dataPluginMatch.index), '皮肤样式不得出现插件作用域选择器 [data-plugin]')
    }
    // 其它插件 id 与其类名前缀（api-vault / prompt-vault 取 vault 段，inbox-manager 取 inbox 与 manager 段）
    const foreignPrefixes = new Set()
    for (const otherId of otherPluginIds) {
      foreignPrefixes.add(otherId)
      for (const seg of otherId.split('-')) {
        if (seg.length >= 4) foreignPrefixes.add(seg)
      }
    }
    const pluginClassHits = []
    for (const [cls, line] of classes) {
      let hit = cls.startsWith('plugin-')
      if (!hit) {
        for (const prefix of foreignPrefixes) {
          if (cls === prefix || cls.startsWith(`${prefix}-`)) {
            hit = true
            break
          }
        }
      }
      if (hit) pluginClassHits.push({ name: `.${cls}`, line })
    }
    if (pluginClassHits.length) {
      const names = pluginClassHits.slice(0, 5).map((h) => h.name).join(', ')
      add('skin-hardcode', 'error', file, pluginClassHits[0].line, `皮肤样式不得出现其它插件的类名: ${names}`)
    }
  } else {
    const skinHits = []
    let skinCount = 0
    for (let i = 0; i < lines.length; i++) {
      let idx = 0
      while ((idx = lines[i].indexOf('[data-skin', idx)) !== -1) {
        skinCount++
        skinHits.push(i + 1)
        idx += '[data-skin'.length
      }
    }
    if (skinCount > 0) {
      add('skin-hardcode', 'error', file, skinHits[0], `出现 [data-skin ${skinCount} 次，前 5 处行号: ${skinHits.slice(0, 5).join(', ')}`)
    }
  }

  // 7. !important
  const importantHits = []
  for (let i = 0; i < lines.length; i++) {
    const n = lines[i].split('!important').length - 1
    for (let k = 0; k < n; k++) importantHits.push(i + 1)
  }
  if (importantHits.length > 0) {
    add('important', 'error', file, importantHits[0], `!important 出现 ${importantHits.length} 次`)
  }

  // 皮肤是颜色与变量的来源，允许写死颜色与自定义内部变量，规则 11 与 13 只检查工具插件
  if (skin) {
    const splashRe = new RegExp(
      `\\[\\s*data-skin\\s*=\\s*(['"])${escapeRe(pluginId)}\\1\\s*\\][^{}]*\\.splash(?![\\w-])`
    )
    if (!splashRe.test(stripped)) {
      add(
        'splash-motion',
        'error',
        file,
        1,
        `缺少开屏动画样式：需在 [data-skin='${pluginId}'] 作用域内定义 .splash 相关规则`
      )
    }
    const framesRe = new RegExp(`@keyframes\\s+splash-${escapeRe(pluginId)}-[\\w-]+`)
    if (!framesRe.test(stripped)) {
      add(
        'splash-motion',
        'error',
        file,
        1,
        `缺少皮肤专属开屏 keyframes：命名需以 splash-${pluginId}- 开头`
      )
    }
    return
  }

  // 11. 写死颜色
  const colorRe = /#(?:[0-9a-fA-F]{8}|[0-9a-fA-F]{6}|[0-9a-fA-F]{3,4})(?![0-9a-fA-F\w-])|\b(?:rgba?|hsla?)\s*\(/g
  const lineOfColor = lineIndex(stripped)
  const colorHits = []
  let cm
  while ((cm = colorRe.exec(stripped))) {
    colorHits.push({ text: cm[0].trim(), line: lineOfColor(cm.index) })
  }
  if (colorHits.length > 0) {
    const sample = colorHits.slice(0, 5).map((h) => `${h.text}（第 ${h.line} 行）`).join(', ')
    add('hardcode-color', 'error', file, colorHits[0].line, `写死颜色 ${colorHits.length} 处: ${sample}`)
  }

  // 13. 变量契约：var(--x) 引用的变量必须属于 THEME_VARS、SKIN_SLOTS 或本插件的 --plugin-<id>-*
  const varRefRe = /var\(\s*(--[A-Za-z0-9-]+)/g
  const lineOfVar = lineIndex(stripped)
  const unknownVars = new Map()
  let vrm
  while ((vrm = varRefRe.exec(stripped))) {
    const name = vrm[1]
    if (allowedVars.has(name)) continue
    if (name.startsWith(`--plugin-${pluginId}-`)) continue
    if (!unknownVars.has(name)) unknownVars.set(name, lineOfVar(vrm.index))
  }
  if (unknownVars.size > 0) {
    const names = [...unknownVars.keys()]
    const firstLine = Math.min(...unknownVars.values())
    add(
      'var-contract',
      'error',
      file,
      firstLine,
      `引用未契约变量: ${names.join(', ')}（仅允许 THEME_VARS、SKIN_SLOTS 或 --plugin-${pluginId}-*）`
    )
  }
}

function main() {
  const plugins = listPlugins()
  const pluginIds = plugins.map((plugin) => plugin.id)

  // 预读 plugin.json
  const manifests = new Map()
  for (const { id, dir } of plugins) {
    const manifestPath = path.join(dir, 'plugin.json')
    if (!fs.existsSync(manifestPath)) continue
    try {
      const value = JSON.parse(fs.readFileSync(manifestPath, 'utf8'))
      manifests.set(id, { dir, path: manifestPath, value })
    } catch (err) {
      manifests.set(id, { dir, path: manifestPath, error: err.message })
    }
  }

  // 皮肤插件：清单 kind 为 skin；其余目录按工具插件校验
  const skinIds = new Set()
  for (const [id, manifest] of manifests) {
    if (!manifest.error && manifest.value?.kind === 'skin') skinIds.add(id)
  }
  const skinStyleName = (manifest) => {
    const raw = manifest?.value?.entry?.style
    return typeof raw === 'string' && raw.trim() ? raw.trim() : 'style.css'
  }

  // 1. 结构 + 2. id 字符集
  for (const { id, dir } of plugins) {
    if (skinIds.has(id)) {
      // 皮肤不要求 main.ts / view.tsx，只要求清单与 entry.style（缺省 style.css）指向的样式文件
      const styleName = skinStyleName(manifests.get(id))
      const stylePath = path.join(dir, styleName)
      if (!fs.existsSync(stylePath)) add('structure', 'error', stylePath, 1, `缺少皮肤样式文件 ${styleName}`)
    } else {
      for (const f of ['main.ts', 'view.tsx']) {
        const p = path.join(dir, f)
        if (!fs.existsSync(p)) add('structure', 'error', p, 1, `缺少必需文件 ${f}`)
      }
    }
    const manifest = manifests.get(id)
    if (!manifest) {
      add('structure', 'warn', path.join(dir, 'plugin.json'), 1, '缺少 plugin.json')
    } else if (manifest.error) {
      add('structure', 'error', manifest.path, 1, `plugin.json 解析失败: ${manifest.error}`)
    } else if (manifest.value?.id !== id) {
      add('structure', 'error', manifest.path, 1, `plugin.json 的 id (${String(manifest.value?.id)}) 与目录名 ${id} 不一致`)
    }
    if (!ID_PATTERN.test(id)) {
      add('id-charset', 'error', dir, 1, `插件 id 不合法（应为 /^[a-z0-9][a-z0-9-]*$/）: ${id}`)
    }
  }

  // 3. 反向引用 + 4. Node 直引 + CSS 检查
  for (const { dir } of plugins) {
    for (const file of walk(dir, CODE_EXTS)) {
      scanLines(file, REVERSE_IMPORT_RE, (lineNo, _line, m) => {
        add('reverse-import', 'error', file, lineNo, `反向引用框架内部: ${m[0]}`)
      })
    }
    for (const file of walk(dir, NON_VIEW_EXTS)) {
      scanLines(file, NODE_IMPORT_RE, (lineNo, _line, m) => {
        add('node-import', 'error', file, lineNo, `非视图文件直接引入: ${m[1] || m[2]}`)
      })
    }
  }
  const sharedClasses = collectFrameworkClasses()
  // 规则 13 的允许集合只包含 THEME_VARS 与 SKIN_SLOTS，SKIN_REQUIRED_VARS 不进入工具插件的允许集合
  let contract = null
  try {
    contract = loadThemeContract()
  } catch (err) {
    add('skin-vars', 'error', THEME_SOURCE, 1, `主题契约解析失败: ${err instanceof Error ? err.message : String(err)}`)
  }
  const themeVars = contract ? contract.themeVars : []
  const skinSlots = contract ? contract.skinSlots : []
  const allowedVars = new Set([...themeVars, ...skinSlots])
  for (const { id, dir } of plugins) {
    const isSkin = skinIds.has(id)
    const otherPluginIds = isSkin ? pluginIds.filter((other) => other !== id) : []
    for (const file of walk(dir, new Set(['.css']))) {
      scanCssFile(file, id, sharedClasses, allowedVars, { skin: isSkin, otherPluginIds })
    }
  }

  // 12. 皮肤变量完整：皮肤插件样式必须定义 THEME_VARS 与 SKIN_REQUIRED_VARS 的全部变量，
  //     且均需定义在皮肤根块 [data-skin='<id>'] 或 html[data-skin='<id>'] 内；不得定义 mustNotDefine 变量
  //     （与 scripts/build-plugins.mjs 的皮肤校验共用 scripts/theme-contract.mjs，同一口径）
  if (contract) {
    for (const id of skinIds) {
      const styleName = skinStyleName(manifests.get(id))
      const file = path.join(manifests.get(id).dir, styleName)
      if (!fs.existsSync(file)) continue
      const audit = auditSkinStyle(fs.readFileSync(file, 'utf8'), id, contract)
      const rootHint = `[data-skin='${id}'] 或 html[data-skin='${id}']`
      if (audit.missingTheme.length) {
        add(
          'skin-vars',
          'error',
          file,
          1,
          `皮肤 ${id} 样式缺少 THEME_VARS 契约变量 ${audit.missingTheme.length} 个: ${audit.missingTheme.join(', ')}`
        )
      }
      if (audit.missingRequired.length) {
        add(
          'skin-vars',
          'error',
          file,
          1,
          `皮肤 ${id} 样式缺少 SKIN_REQUIRED_VARS 契约变量 ${audit.missingRequired.length} 个: ${audit.missingRequired.join(', ')}`
        )
      }
      if (audit.misplaced.length) {
        const detail = audit.misplaced
          .map((item) => `${item.name}（第 ${item.line} 行，选择器 ${item.selector}）`)
          .join('; ')
        const firstLine = Math.min(...audit.misplaced.map((item) => item.line))
        add(
          'skin-vars',
          'error',
          file,
          firstLine,
          `皮肤 ${id} 以下契约变量未定义在根块 ${rootHint} 内 ${audit.misplaced.length} 个: ${detail}`
        )
      }
      for (const item of audit.forbidden) {
        add(
          'skin-vars',
          'warn',
          file,
          item.line,
          `皮肤 ${id} 不得定义 ${item.name}（warn）: ${item.reason}`
        )
      }
    }
  }

  // 8. 框架泄漏
  const leakPatterns = new Map()
  const addLeak = (label, re) => {
    if (!leakPatterns.has(label)) leakPatterns.set(label, re)
  }
  for (const { id } of plugins) {
    addLeak(`插件 id ${id}`, new RegExp(`\\b${escapeRe(id)}\\b`))
    for (const seg of id.split('-')) {
      if (seg.length >= 4) addLeak(`插件类名前缀 ${seg}-`, new RegExp(`\\b${escapeRe(seg)}-`))
    }
  }
  const schemes = new Set()
  for (const { id, dir } of plugins) {
    const manifest = manifests.get(id)
    const protocols = manifest && !manifest.error ? manifest.value?.protocols : null
    if (Array.isArray(protocols)) {
      for (const p of protocols) {
        if (typeof p?.scheme === 'string' && p.scheme.trim()) schemes.add(p.scheme.trim())
      }
    }
    for (const file of walk(dir, CODE_EXTS)) {
      const text = fs.readFileSync(file, 'utf8')
      const re = /scheme\s*:\s*['"]([^'"]+)['"]/g
      let m
      while ((m = re.exec(text))) schemes.add(m[1])
    }
  }
  for (const scheme of schemes) {
    addLeak(`插件协议 scheme ${scheme}`, new RegExp(`\\b${escapeRe(scheme)}\\b`))
  }
  addLeak('数据目录 webapp-data', /webapp-data/)
  addLeak('疑似 webapp 侧栏标识 app-rail（待判定）', /app-rail/)

  for (const file of walk(SRC_DIR, FRAMEWORK_EXTS)) {
    const lines = readLines(file)
    for (let i = 0; i < lines.length; i++) {
      const labels = []
      for (const [label, re] of leakPatterns) {
        if (re.test(lines[i]) && !labels.includes(label)) labels.push(label)
      }
      if (labels.length) {
        add('framework-leak', 'warn', file, i + 1, `疑似插件相关内容: ${labels.join('; ')}`)
      }
    }
  }

  // 9. 契约静态项
  for (const { id } of plugins) {
    const manifest = manifests.get(id)
    if (!manifest || manifest.error) continue
    const v = manifest.value
    const nonEmpty = (x) => typeof x === 'string' && x.trim().length > 0
    for (const field of ['id', 'name']) {
      if (!nonEmpty(v?.[field])) add('contract', 'error', manifest.path, 1, `必填字段 ${field} 缺失或不是非空字符串`)
    }
    // 内置皮肤不单独发版，不要求 version 字段
    if (!skinIds.has(id) && !nonEmpty(v?.version)) add('contract', 'warn', manifest.path, 1, '必填字段 version 缺失或不是非空字符串')
    if (v?.portability !== undefined) {
      for (const field of ['export', 'import']) {
        if (!nonEmpty(v.portability?.[field])) add('contract', 'error', manifest.path, 1, `portability.${field} 缺失或不是非空字符串`)
      }
    }
    if (v?.protocols !== undefined) {
      if (!Array.isArray(v.protocols)) {
        add('contract', 'error', manifest.path, 1, 'protocols 不是数组')
      } else {
        v.protocols.forEach((p, idx) => {
          if (!nonEmpty(p?.scheme)) add('contract', 'error', manifest.path, 1, `protocols[${idx}].scheme 缺失或不是非空字符串`)
        })
      }
    }
  }

  // 10. 声明唯一来源
  for (const { id, dir } of plugins) {
    const manifest = manifests.get(id)
    if (!manifest) continue
    const mainPath = path.join(dir, 'main.ts')
    if (!fs.existsSync(mainPath)) continue
    const text = fs.readFileSync(mainPath, 'utf8')
    const hasImport = /from\s+['"]\.\/plugin\.json['"]/.test(text) && /\bdefineManifest\b/.test(text)
    if (!hasImport) {
      add('manifest-source', 'error', mainPath, 1, 'main.ts 未通过 defineManifest 引用 ./plugin.json')
    }
    const idLiteralRe = new RegExp(`\\bid\\s*:\\s*['"]${escapeRe(id)}['"]`)
    scanLines(mainPath, idLiteralRe, (lineNo) => {
      add('manifest-source', 'error', mainPath, lineNo, 'manifest 必须来自 plugin.json，不得在 main.ts 内联 id 字段')
    })
  }

  // 14. 权限声明
  for (const { id } of plugins) {
    const manifest = manifests.get(id)
    if (!manifest || manifest.error) continue
    const v = manifest.value
    if (!Array.isArray(v?.permissions)) {
      add('permissions', 'error', manifest.path, 1, 'permissions 缺失或不是数组')
      continue
    }
    for (const p of v.permissions) {
      if (typeof p !== 'string' || !KNOWN_PERMISSIONS.has(p)) {
        add('permissions', 'error', manifest.path, 1, `未知权限名: ${String(p)}`)
      }
    }
    const hasProtocols = Array.isArray(v?.protocols) && v.protocols.length > 0
    if (hasProtocols && !v.permissions.includes('protocol')) {
      add('permissions', 'error', manifest.path, 1, 'manifest.protocols 非空时必须声明 protocol 权限')
    }
  }

  // 15. 插件代码不得使用 ctx.userDataPath
  for (const { dir } of plugins) {
    for (const file of walk(dir, new Set(['.ts', '.tsx']))) {
      scanLines(file, /ctx\.userDataPath\b/, (lineNo) => {
        add('userdata-path', 'error', file, lineNo, '插件代码不得使用 ctx.userDataPath，请改用 ctx.fs / ctx.dataPath')
      })
    }
  }

  // 汇总与报告
  const counts = { error: 0, warn: 0 }
  for (const it of issues) {
    if (it.level === 'error') counts.error++
    else counts.warn++
  }

  const checkOrder = new Map(CHECKS.map(([key], idx) => [key, idx]))
  issues.sort((a, b) => {
    const d = (checkOrder.get(a.check) ?? 99) - (checkOrder.get(b.check) ?? 99)
    if (d !== 0) return d
    const f = a.file.localeCompare(b.file)
    if (f !== 0) return f
    if (a.line !== b.line) return a.line - b.line
    return a.message.localeCompare(b.message)
  })

  const out = []
  out.push('插件一致性检查报告')
  out.push(`插件列表: ${pluginIds.length ? pluginIds.join(', ') : '(无)'}`)
  out.push('')
  out.push('汇总')
  out.push(`  error: ${counts.error}`)
  out.push(`  warn: ${counts.warn}`)
  out.push('')

  for (const [key, title] of CHECKS) {
    const list = issues.filter((it) => it.check === key)
    const e = list.filter((it) => it.level === 'error').length
    const w = list.filter((it) => it.level === 'warn').length
    out.push(`[${title}] error ${e} / warn ${w}`)
    if (!list.length) {
      out.push('  (无)')
    } else {
      for (const it of list) out.push(`  ${it.level} ${it.file}:${it.line} ${it.message}`)
    }
    out.push('')
  }

  const report = out.join('\n')
  fs.mkdirSync(REPORT_DIR, { recursive: true })
  fs.writeFileSync(REPORT_FILE, report, 'utf8')
  process.stdout.write(report)
  console.log(`\n报告已写入: ${rel(REPORT_FILE)}`)

  if (counts.error > 0) process.exit(1)
}

main()
