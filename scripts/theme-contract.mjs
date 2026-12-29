// 主题契约解析与皮肤变量校验的共用模块。
// 从 src/sdk/theme.ts 显式定位各导出块，供 check-plugins.mjs 与 build-plugins.mjs 共用，保持口径一致。
// 解析失败一律抛出带导出名与原因的明确错误。
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
export const THEME_SOURCE = path.join(ROOT, 'src/sdk/theme.ts')

// 皮肤不得定义的变量与理由。
// 注意：--nav-tone 不在此列。框架按 .nav-item[data-tone='N'] 写入导航色调，皮肤在根块定义会被元素级规则覆盖（无效），
// 但在 [data-skin='<id>'] .nav-item[data-tone='N'] 或 [data-skin='<id>'] .nav-item.active 这类元素级规则中覆写是合法且生效的。
export const SKIN_FORBIDDEN_VARS = {
  '--density-row-delta': '密度行高偏移由框架按密度设置写入，皮肤定义会与密度切换冲突',
  '--density-group-delta': '密度分组间距偏移由框架按密度设置写入，皮肤定义会与密度切换冲突',
  '--density-nav-gap-delta': '密度导航间距偏移由框架按密度设置写入，皮肤定义会与密度切换冲突',
  '--density-nav-height-delta': '密度导航项高度偏移由框架按密度设置写入，皮肤定义会与密度切换冲突',
  '--density-nav-pad-delta': '密度导航内边距偏移由框架按密度设置写入，皮肤定义会与密度切换冲突',
  '--drag-y': '拖拽位移由框架拖拽逻辑运行时写入，皮肤不得定义',
  '--plugin-prompt-vault-drag-bg': 'prompt-vault 插件私有变量，皮肤不得定义',
  '--plugin-webapp-rail-count-tracking': 'webapp 插件私有变量，皮肤不得定义'
}

function displayPath(file) {
  const relative = path.relative(ROOT, file).split(path.sep).join('/')
  return relative.startsWith('..') ? file : relative
}

function escapeRe(value) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
}

function skipQuoted(text, start) {
  const quote = text[start]
  let i = start + 1
  while (i < text.length) {
    const ch = text[i]
    if (ch === '\\') {
      i += 2
      continue
    }
    if (ch === quote) return i
    i += 1
  }
  return text.length - 1
}

// 从 startIndex 处的 open 字符扫描到匹配的 close 字符，跳过字符串与 TS 注释
function findMatchingDelimiter(text, startIndex, open, close) {
  let depth = 0
  for (let i = startIndex; i < text.length; i += 1) {
    const ch = text[i]
    if (ch === "'" || ch === '"' || ch === '`') {
      i = skipQuoted(text, i)
      continue
    }
    if (ch === '/' && text[i + 1] === '/') {
      const nl = text.indexOf('\n', i)
      if (nl === -1) return -1
      i = nl
      continue
    }
    if (ch === '/' && text[i + 1] === '*') {
      const end = text.indexOf('*/', i + 2)
      if (end === -1) return -1
      i = end + 1
      continue
    }
    if (ch === open) depth += 1
    else if (ch === close) {
      depth -= 1
      if (depth === 0) return i
    }
  }
  return -1
}

// 去掉 TS 注释，保留字符串字面量与换行（长度不变）
function stripTsComments(text) {
  let out = ''
  let i = 0
  while (i < text.length) {
    const ch = text[i]
    if (ch === "'" || ch === '"' || ch === '`') {
      const end = skipQuoted(text, i)
      out += text.slice(i, end + 1)
      i = end + 1
      continue
    }
    if (ch === '/' && text[i + 1] === '/') {
      const nl = text.indexOf('\n', i)
      const end = nl === -1 ? text.length : nl
      out += ' '.repeat(end - i)
      i = end
      continue
    }
    if (ch === '/' && text[i + 1] === '*') {
      const end = text.indexOf('*/', i + 2)
      const stop = end === -1 ? text.length : end + 2
      out += text.slice(i, stop).replace(/[^\n]/g, ' ')
      i = stop
      continue
    }
    out += ch
    i += 1
  }
  return out
}

function locateExportBlock(source, exportName, open, close, label) {
  const re = new RegExp(`^[ \\t]*export\\s+const\\s+${exportName}\\s*=\\s*\\${open}`, 'm')
  const match = re.exec(source)
  if (!match) {
    throw new Error(`${label} 中未找到导出块 ${exportName}（需写成独立对象或数组字面量导出）`)
  }
  const openIndex = match.index + match[0].length - 1
  const closeIndex = findMatchingDelimiter(source, openIndex, open, close)
  if (closeIndex === -1) {
    throw new Error(`${label} 的导出块 ${exportName} 未找到匹配的 ${close}`)
  }
  if (!/^\s*as\s+const\b/.test(source.slice(closeIndex + 1))) {
    throw new Error(`${label} 的导出块 ${exportName} 未以 ${close} as const 结尾`)
  }
  return source.slice(openIndex + 1, closeIndex)
}

function parseVarList(source, exportName, label) {
  const content = stripTsComments(locateExportBlock(source, exportName, '{', '}', label))
  const vars = []
  const re = /['"](--[a-z0-9-]+)['"]\s*:/gi
  let match
  while ((match = re.exec(content))) {
    if (!vars.includes(match[1])) vars.push(match[1])
  }
  if (!vars.length) throw new Error(`${label} 的导出块 ${exportName} 未解析出任何变量名`)
  return vars
}

function parseSharedClasses(source, label) {
  const content = stripTsComments(locateExportBlock(source, 'SHARED_CLASSES', '[', ']', label))
  const classes = []
  const re = /['"]([A-Za-z][A-Za-z0-9_-]*)['"]/g
  let match
  while ((match = re.exec(content))) {
    if (!classes.includes(match[1])) classes.push(match[1])
  }
  if (!classes.length) throw new Error(`${label} 的导出块 SHARED_CLASSES 未解析出任何类名`)
  return classes
}

/** 解析 src/sdk/theme.ts 契约：显式定位 THEME_VARS、SKIN_REQUIRED_VARS、SKIN_SLOTS、SHARED_CLASSES */
export function loadThemeContract(themeSource = THEME_SOURCE) {
  const label = displayPath(themeSource)
  if (!fs.existsSync(themeSource)) throw new Error(`缺少主题契约文件：${label}`)
  const source = fs.readFileSync(themeSource, 'utf8')
  return {
    themeVars: parseVarList(source, 'THEME_VARS', label),
    skinRequiredVars: parseVarList(source, 'SKIN_REQUIRED_VARS', label),
    skinSlots: parseVarList(source, 'SKIN_SLOTS', label),
    sharedClasses: parseSharedClasses(source, label)
  }
}

function stripCssComments(css) {
  return css.replace(/\/\*[\s\S]*?\*\//g, (m) => m.replace(/[^\n]/g, ' '))
}

function lineIndex(text) {
  const starts = [0]
  for (let i = 0; i < text.length; i += 1) {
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

function skipCssString(css, start) {
  const quote = css[start]
  let i = start + 1
  while (i < css.length) {
    const ch = css[i]
    if (ch === '\\') {
      i += 2
      continue
    }
    if (ch === quote) return i
    i += 1
  }
  return css.length - 1
}

function findCssBlockEnd(css, openIndex, limit) {
  let depth = 0
  for (let i = openIndex; i < limit; i += 1) {
    const ch = css[i]
    if (ch === "'" || ch === '"') {
      i = skipCssString(css, i)
      continue
    }
    if (ch === '{') depth += 1
    else if (ch === '}') {
      depth -= 1
      if (depth === 0) return i
    }
  }
  return -1
}

function splitSelectorList(selectorText) {
  const out = []
  let depth = 0
  let start = 0
  for (let i = 0; i < selectorText.length; i += 1) {
    const ch = selectorText[i]
    if (ch === '(' || ch === '[') depth += 1
    else if (ch === ')' || ch === ']') depth = Math.max(0, depth - 1)
    else if (ch === ',' && depth === 0) {
      out.push(selectorText.slice(start, i))
      start = i + 1
    }
  }
  out.push(selectorText.slice(start))
  return out
}

// 父规则选择器恰为 [data-skin='<id>'] 或 html[data-skin='<id>']（单双引号均可）
function isSkinRootSelector(selectorText, skinId) {
  const rootRe = new RegExp(`^(?:html)?\\[\\s*data-skin\\s*=\\s*(['"])${escapeRe(skinId)}\\1\\s*\\]$`)
  return splitSelectorList(selectorText).some((part) => rootRe.test(part.trim()))
}

// 递归收集样式规则（@media 等条件规则内部继续收集），跳过 @keyframes 等自身以 @ 开头的块头
function collectStyleRules(css, start, end, out) {
  let i = start
  let segStart = start
  while (i < end) {
    const ch = css[i]
    if (ch === "'" || ch === '"') {
      i = skipCssString(css, i) + 1
      continue
    }
    if (ch === '{') {
      const header = css.slice(segStart, i).trim()
      const close = findCssBlockEnd(css, i, end)
      if (close === -1) throw new Error('皮肤样式存在未闭合的 CSS 块')
      if (header.startsWith('@')) {
        collectStyleRules(css, i + 1, close, out)
      } else if (header) {
        out.push({ selector: header, bodyStart: i + 1, bodyEnd: close })
      }
      i = close + 1
      segStart = i
      continue
    }
    if (ch === ';') {
      segStart = i + 1
      i += 1
      continue
    }
    i += 1
  }
}

// 提取规则块自身的声明（嵌套子块内的声明不算本规则声明）
function extractRuleDeclarations(css, rule, lineOf) {
  const decls = []
  let i = rule.bodyStart
  let segStart = rule.bodyStart
  let parenDepth = 0
  const record = (endIndex) => {
    const segment = css.slice(segStart, endIndex)
    const match = /^\s*(--[A-Za-z0-9-]+)\s*:/.exec(segment)
    if (!match) return
    const name = match[1]
    decls.push({ name, line: lineOf(segStart + segment.indexOf(name)) })
  }
  while (i < rule.bodyEnd) {
    const ch = css[i]
    if (ch === "'" || ch === '"') {
      i = skipCssString(css, i) + 1
      continue
    }
    if (ch === '(') {
      parenDepth += 1
      i += 1
      continue
    }
    if (ch === ')') {
      parenDepth = Math.max(0, parenDepth - 1)
      i += 1
      continue
    }
    if (ch === '{') {
      const close = findCssBlockEnd(css, i, rule.bodyEnd)
      if (close === -1) break
      i = close + 1
      segStart = i
      parenDepth = 0
      continue
    }
    if (ch === ';' && parenDepth === 0) {
      record(i)
      segStart = i + 1
      i += 1
      continue
    }
    i += 1
  }
  record(rule.bodyEnd)
  return decls
}

/**
 * 校验皮肤样式变量定义：
 * - missingTheme / missingRequired：契约变量在整个文件内都未定义；
 * - misplaced：已定义但未定义在皮肤根块内（附变量名、行号与所在选择器）；
 * - forbidden：定义了 SKIN_FORBIDDEN_VARS 中的变量（附行号与理由）。
 */
export function auditSkinStyle(cssText, skinId, contract = loadThemeContract()) {
  const stripped = stripCssComments(cssText)
  const lineOf = lineIndex(stripped)
  const rules = []
  collectStyleRules(stripped, 0, stripped.length, rules)

  const allDefs = new Map()
  const rootDefs = new Map()
  for (const rule of rules) {
    const isRoot = isSkinRootSelector(rule.selector, skinId)
    for (const decl of extractRuleDeclarations(stripped, rule, lineOf)) {
      if (!allDefs.has(decl.name)) {
        allDefs.set(decl.name, { line: decl.line, selector: rule.selector })
      }
      if (isRoot && !rootDefs.has(decl.name)) {
        rootDefs.set(decl.name, { line: decl.line, selector: rule.selector })
      }
    }
  }

  const required = []
  const seenRequired = new Set()
  for (const name of [...contract.themeVars, ...contract.skinRequiredVars]) {
    if (seenRequired.has(name)) continue
    seenRequired.add(name)
    required.push(name)
  }

  const missingTheme = contract.themeVars.filter((name) => !rootDefs.has(name) && !allDefs.has(name))
  const missingRequired = contract.skinRequiredVars.filter(
    (name) => !rootDefs.has(name) && !allDefs.has(name)
  )
  const misplaced = []
  for (const name of required) {
    if (rootDefs.has(name) || !allDefs.has(name)) continue
    const def = allDefs.get(name)
    misplaced.push({ name, line: def.line, selector: def.selector })
  }

  const forbidden = []
  const seenForbidden = new Set()
  const defRe = /(--[A-Za-z0-9-]+)\s*:/g
  let match
  while ((match = defRe.exec(stripped))) {
    const name = match[1]
    if (seenForbidden.has(name)) continue
    if (!Object.prototype.hasOwnProperty.call(SKIN_FORBIDDEN_VARS, name)) continue
    seenForbidden.add(name)
    forbidden.push({ name, line: lineOf(match.index), reason: SKIN_FORBIDDEN_VARS[name] })
  }

  return { missingTheme, missingRequired, misplaced, forbidden }
}
