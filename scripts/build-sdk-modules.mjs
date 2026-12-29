/**
 * 共享 SDK 模块构建：产出框架与插件运行期共用的七份 ESM 文件，由 import map 映射到
 * fiffel-plugin://__sdk__/<文件名>，保证框架与所有插件拿到同一份 React 与 SDK 实例。
 *   react.js               打包 react 实现（默认导出与具名导出与 npm 包一致）
 *   react-jsx-runtime.js   react/jsx-runtime，react 保持 external
 *   react-dom.js           react-dom，react 保持 external，scheduler 内联
 *   react-dom-client.js    react-dom/client，react 与 react-dom 保持 external
 *   sdk-renderer.js        src/sdk/renderer.ts，react 保持 external
 *   sdk-theme.js           src/sdk/theme.ts
 *   sdk-paths.js           src/sdk/paths.ts（渲染层无 node:path，改用纯字符串实现）
 * 用法：node scripts/build-sdk-modules.mjs [--out <dir>]
 */
import fs from 'node:fs'
import path from 'node:path'
import { createRequire } from 'node:module'
import { fileURLToPath } from 'node:url'
import { build } from 'vite'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const require = createRequire(import.meta.url)

/** 不能作为 export const 标识符名使用的保留字 */
const RESERVED = new Set([
  'default',
  'class',
  'function',
  'var',
  'let',
  'const',
  'if',
  'else',
  'for',
  'while',
  'do',
  'switch',
  'case',
  'break',
  'continue',
  'return',
  'new',
  'delete',
  'typeof',
  'instanceof',
  'in',
  'of',
  'this',
  'super',
  'import',
  'export',
  'extends',
  'static',
  'yield',
  'await',
  'catch',
  'finally',
  'try',
  'throw',
  'with',
  'debugger',
  'enum',
  'void',
  'null',
  'true',
  'false',
  'implements',
  'interface',
  'package',
  'private',
  'protected',
  'public'
])

/**
 * 渲染层没有 node:path，sdk-paths.js 用纯字符串实现同名助手：
 * Windows 上按 win32 语义（正反斜杠均为分隔符，保留盘符），其余平台按 POSIX 语义。
 * 浏览器拿不到工作目录，resolvePath 的相对路径以根目录为基准。
 */
const PATH_SHIM = String.raw`
const WIN = typeof navigator !== 'undefined' && /Windows/i.test(navigator.userAgent || '')
export const sep = WIN ? '\\' : '/'
function isSep(ch) {
  return ch === '/' || (WIN && ch === '\\')
}
function splitSegments(text) {
  return text.split(WIN ? /[\\/]+/ : /\/+/)
}
function normalizeText(input) {
  let prefix = ''
  let rest = input
  if (WIN) {
    const drive = /^([a-zA-Z]:)([\\/])?/.exec(rest)
    if (drive) {
      prefix = drive[1] + (drive[2] ? sep : '')
      rest = rest.slice(drive[0].length)
    } else if (isSep(rest.charAt(0))) {
      const double = isSep(rest.charAt(1))
      prefix = double ? sep + sep : sep
      rest = rest.slice(double ? 2 : 1)
    }
  } else if (rest.charAt(0) === '/') {
    prefix = '/'
    rest = rest.slice(1)
  }
  if (!rest) return prefix || '.'
  const segments = []
  const parts = splitSegments(rest)
  for (let i = 0; i < parts.length; i += 1) {
    const part = parts[i]
    if (!part || part === '.') continue
    if (part === '..') {
      const last = segments[segments.length - 1]
      if (segments.length && last !== '..') segments.pop()
      else if (!prefix) segments.push('..')
      continue
    }
    segments.push(part)
  }
  if (!segments.length) return prefix || '.'
  return prefix + segments.join(sep)
}
export function joinPath(...parts) {
  const usable = parts.filter((item) => typeof item === 'string' && item.length > 0)
  if (!usable.length) return '.'
  return normalizeText(usable.join(sep))
}
export function basename(target, suffix) {
  const text = typeof target === 'string' ? target : ''
  let end = text.length
  while (end > 1 && isSep(text.charAt(end - 1))) end -= 1
  const trimmed = text.slice(0, end)
  if (!trimmed) return ''
  if (trimmed.length === 1 && isSep(trimmed)) return ''
  if (WIN && /^[a-zA-Z]:[\\/]?$/.test(trimmed)) return ''
  let start = trimmed.length
  while (start > 0 && !isSep(trimmed.charAt(start - 1))) start -= 1
  let base = trimmed.slice(start)
  if (suffix && base.endsWith(suffix)) base = base.slice(0, base.length - suffix.length)
  return base
}
export function dirname(target) {
  const text = typeof target === 'string' ? target : ''
  if (!text) return '.'
  let end = text.length
  while (end > 1 && isSep(text.charAt(end - 1))) end -= 1
  const trimmed = text.slice(0, end)
  if (WIN && /^[a-zA-Z]:$/.test(trimmed)) return trimmed
  let index = trimmed.length
  while (index > 0 && !isSep(trimmed.charAt(index - 1))) index -= 1
  if (index === 0) return '.'
  const rootEnd = index - 1
  if (rootEnd === 0) return sep
  if (WIN && /^[a-zA-Z]:$/.test(trimmed.slice(0, rootEnd))) return trimmed.slice(0, rootEnd) + sep
  let cut = rootEnd
  while (cut > 0 && isSep(trimmed.charAt(cut - 1))) cut -= 1
  if (cut === 0) return sep
  if (WIN && /^[a-zA-Z]:$/.test(trimmed.slice(0, cut))) return trimmed.slice(0, cut) + sep
  return trimmed.slice(0, cut)
}
export function extname(target) {
  const text = typeof target === 'string' ? target : ''
  let end = text.length
  while (end > 1 && isSep(text.charAt(end - 1))) end -= 1
  const trimmed = text.slice(0, end)
  let start = trimmed.length
  while (start > 0 && !isSep(trimmed.charAt(start - 1))) start -= 1
  const base = trimmed.slice(start)
  if (!base || base === '.' || base === '..') return ''
  const dot = base.lastIndexOf('.')
  if (dot <= 0) return ''
  return base.slice(dot)
}
export function isAbsolute(target) {
  const text = typeof target === 'string' ? target : ''
  if (!text) return false
  if (WIN) return /^[a-zA-Z]:[\\/]/.test(text) || isSep(text.charAt(0))
  return text.charAt(0) === '/'
}
export function resolvePath(...parts) {
  let resolved = ''
  let absolute = false
  for (let i = parts.length - 1; i >= 0; i -= 1) {
    const part = parts[i]
    if (!part) continue
    resolved = resolved ? part + sep + resolved : part
    if (isAbsolute(part)) {
      absolute = true
      break
    }
  }
  if (!resolved) return sep
  if (!absolute) return normalizeText(sep + resolved)
  return normalizeText(resolved)
}
export function relativePath(from, to) {
  if (from === to) return ''
  const a = normalizeText(typeof from === 'string' ? from : '')
  const b = normalizeText(typeof to === 'string' ? to : '')
  if (a === b) return ''
  if (isAbsolute(from) !== isAbsolute(to)) return b
  if (WIN) {
    const da = /^([a-zA-Z]:)/.exec(a)
    const db = /^([a-zA-Z]:)/.exec(b)
    if ((da ? da[1].toLowerCase() : '') !== (db ? db[1].toLowerCase() : '')) return b
  }
  const aSegs = splitSegments(a).filter((item) => item && item !== '.')
  const bSegs = splitSegments(b).filter((item) => item && item !== '.')
  let i = 0
  const max = Math.min(aSegs.length, bSegs.length)
  while (i < max && aSegs[i] === bSegs[i]) i += 1
  const ups = []
  for (let k = i; k < aSegs.length; k += 1) ups.push('..')
  const rest = bSegs.slice(i)
  if (!ups.length && !rest.length) return ''
  if (!ups.length) return rest.join(sep)
  if (!rest.length) return ups.join(sep)
  return ups.join(sep) + sep + rest.join(sep)
}
export default {
  sep,
  join: joinPath,
  basename,
  dirname,
  extname,
  isAbsolute,
  resolve: resolvePath,
  relative: relativePath
}
`

function parseArgs(argv) {
  let out = 'out/sdk'
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i]
    if (arg === '--out') {
      const value = argv[i + 1]
      if (!value) throw new Error('--out 缺少输出目录')
      out = value
      i += 1
    } else {
      throw new Error(`未知参数：${arg}`)
    }
  }
  return { out }
}

function toPosixPath(target) {
  return target.split(path.sep).join('/')
}

/** CommonJS 包转 ESM 入口：默认导出原模块对象，并把其可枚举导出逐个具名导出 */
function cjsBridgeEntry(request) {
  const mod = require(request)
  const resolved = toPosixPath(require.resolve(request))
  const keys = [...new Set(Object.keys(mod))]
    .filter((key) => key !== '__esModule' && /^[A-Za-z_$][\w$]*$/.test(key) && !RESERVED.has(key))
    .sort()
  const lines = [`import Mod from ${JSON.stringify(resolved)}`, 'export default Mod']
  for (const key of keys) {
    lines.push(`export const ${key} = Mod.${key}`)
  }
  return lines.join('\n')
}

function firstOutput(result) {
  const list = Array.isArray(result) ? result : [result]
  for (const item of list) {
    if (item && Array.isArray(item.output)) return item.output
  }
  throw new Error('构建未返回产物')
}

async function buildOne(spec) {
  const entryId = `virtual:fiffel-sdk/${spec.name}`
  const virtualId = `\0${entryId}`
  const plugins = []
  if (spec.virtual !== undefined || spec.pathShim) {
    plugins.push({
      name: 'fiffel-sdk-virtual',
      enforce: 'pre',
      resolveId(source) {
        if (spec.virtual !== undefined && source === entryId) return virtualId
        if (spec.pathShim && source === 'node:path') return `${virtualId}/path-shim`
        return null
      },
      load(id) {
        if (spec.virtual !== undefined && id === virtualId) return spec.virtual
        if (spec.pathShim && id === `${virtualId}/path-shim`) return PATH_SHIM
        return null
      }
    })
  }
  const result = await build({
    configFile: false,
    root: ROOT,
    publicDir: false,
    logLevel: 'warn',
    resolve: { preserveSymlinks: true },
    plugins,
    build: {
      write: false,
      target: 'es2022',
      minify: false,
      emptyOutDir: false,
      rollupOptions: {
        input: spec.virtual !== undefined ? entryId : spec.input,
        external: spec.external ?? [],
        // 入口必须保留全部具名导出，否则 TS 源码入口会被摇成空块
        preserveEntrySignatures: 'strict',
        output: {
          format: 'es',
          entryFileNames: `${spec.name}.js`,
          inlineDynamicImports: true
        }
      }
    }
  })
  const chunk = firstOutput(result).find((item) => item.type === 'chunk' && item.isEntry)
  if (!chunk) throw new Error(`${spec.name} 构建未产出入口代码`)
  return chunk.code
}

const SPECS = [
  { name: 'react', virtual: cjsBridgeEntry('react') },
  { name: 'react-jsx-runtime', virtual: cjsBridgeEntry('react/jsx-runtime'), external: ['react'] },
  { name: 'react-dom', virtual: cjsBridgeEntry('react-dom'), external: ['react'] },
  {
    name: 'react-dom-client',
    virtual: cjsBridgeEntry('react-dom/client'),
    external: ['react', 'react-dom']
  },
  {
    name: 'sdk-renderer',
    input: path.join(ROOT, 'src/sdk/renderer.ts'),
    external: ['react', 'react/jsx-runtime', 'react-dom', 'react-dom/client']
  },
  { name: 'sdk-theme', input: path.join(ROOT, 'src/sdk/theme.ts') },
  { name: 'sdk-paths', input: path.join(ROOT, 'src/sdk/paths.ts'), pathShim: true }
]

async function main() {
  const options = parseArgs(process.argv.slice(2))
  const outDir = path.resolve(ROOT, options.out)
  fs.rmSync(outDir, { recursive: true, force: true })
  fs.mkdirSync(outDir, { recursive: true })
  const written = []
  for (const spec of SPECS) {
    const code = await buildOne(spec)
    fs.writeFileSync(path.join(outDir, `${spec.name}.js`), code, 'utf8')
    written.push(`${spec.name}.js`)
  }
  console.log(
    `[build:sdk] 共产出 ${written.length} 个共享模块 -> ${path.relative(ROOT, outDir).split(path.sep).join('/')}`
  )
}

main().catch((err) => {
  console.error(`[build:sdk] 构建中止：${err instanceof Error ? err.message : String(err)}`)
  process.exitCode = 1
})
