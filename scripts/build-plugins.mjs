/**
 * 插件独立构建：对每个含 plugin.json 的 plugins/<分类>/<id>/ 产出独立产物，产物仍按 id 扁平输出。
 *   out/plugins/<id>/plugin.json   清单原样拷贝
 *   out/plugins/<id>/main.cjs      主进程入口（CJS，platform node，依赖内联）
 *   out/plugins/<id>/view.js       渲染层入口（ESM，react 与 @fiffel/sdk/* 保持 external）
 *   out/plugins/<id>/style.css     经 postcss-plugin-scope 作用域化的插件样式
 * 皮肤插件（manifest.kind === 'skin'）只产出 plugin.json 与样式文件（entry.style，缺省 style.css）：
 * 样式按现状保留 html[data-skin='<id>'] 选择器，不做 [data-plugin] 作用域化。
 * 用法：node scripts/build-plugins.mjs [--only <id>] [--out <dir>]
 */
import fs from 'node:fs'
import path from 'node:path'
import { builtinModules } from 'node:module'
import { fileURLToPath } from 'node:url'
import { build } from 'vite'
// @ts-ignore 纯 JS 的 PostCSS 插件没有类型声明
import pluginScope from './postcss-plugin-scope.mjs'
// @ts-ignore 纯 JS 的 Vite 守卫插件没有类型声明
import forbidNode from './vite-plugin-forbid-node.mjs'
import { auditSkinStyle, loadThemeContract } from './theme-contract.mjs'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const PLUGINS_DIR = path.join(ROOT, 'plugins')

/** 视图必须保留的裸模块导入，框架运行期用 import map 提供同一份实例 */
const VIEW_EXTERNALS = [
  'react',
  'react/jsx-runtime',
  'react-dom',
  'react-dom/client',
  '@fiffel/sdk/renderer',
  '@fiffel/sdk/theme',
  '@fiffel/sdk/paths'
]

/** 主进程入口内联的 SDK 模块，其余 @fiffel/sdk/* 不在主进程发布面内 */
const SDK_ALIAS = {
  '@fiffel/sdk/main': path.join(ROOT, 'src/sdk/main.ts'),
  '@fiffel/sdk/paths': path.join(ROOT, 'src/sdk/paths.ts')
}

const NODE_BUILTINS = new Set(builtinModules.map((name) => name.replace(/^node:/, '')))

/**
 * src/sdk 内部允许使用 Node 内置模块（例如 paths.ts 的 node:path）。
 * forbidNode 在 pre 阶段只拦截 plugins/ 下的直接引入；此插件把放行后的内置模块标记为 external。
 */
function nodeBuiltinsExternal() {
  return {
    name: 'fiffel-node-builtins-external',
    // 必须在 vite:resolve 之前返回，否则非 SSR 构建会把内置模块替换成空模块
    enforce: 'pre',
    resolveId(source) {
      if (source.startsWith('node:')) return { id: source, external: true }
      if (NODE_BUILTINS.has(source)) return { id: source, external: true }
      return null
    }
  }
}

function parseArgs(argv) {
  const options = { only: '', out: 'out/plugins' }
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i]
    if (arg === '--only') {
      const value = argv[i + 1]
      if (!value) throw new Error('--only 缺少插件 id')
      options.only = value
      i += 1
    } else if (arg === '--out') {
      const value = argv[i + 1]
      if (!value) throw new Error('--out 缺少输出目录')
      options.out = value
      i += 1
    } else {
      throw new Error(`未知参数：${arg}`)
    }
  }
  return options
}

/** 遍历 plugins/<分类>/<id>/plugin.json，返回 { id, dir }（id 为叶子目录名，dir 为源目录全路径） */
function listPlugins(only) {
  const all = []
  const seen = new Map()
  for (const category of fs.readdirSync(PLUGINS_DIR, { withFileTypes: true })) {
    if (!category.isDirectory()) continue
    // 下划线开头的目录是脚手架，点号开头的是隐藏目录，不参与构建
    if (category.name.startsWith('_') || category.name.startsWith('.')) continue
    const categoryDir = path.join(PLUGINS_DIR, category.name)
    for (const entry of fs.readdirSync(categoryDir, { withFileTypes: true })) {
      if (!entry.isDirectory()) continue
      if (entry.name.startsWith('_') || entry.name.startsWith('.')) continue
      const dir = path.join(categoryDir, entry.name)
      if (!fs.existsSync(path.join(dir, 'plugin.json'))) continue
      // 产物按 id 扁平输出，不同分类下不能出现同名插件
      if (seen.has(entry.name)) {
        throw new Error(
          `插件 id 重复：${entry.name}（plugins/${seen.get(entry.name)} 与 plugins/${category.name}/${entry.name}）`
        )
      }
      seen.set(entry.name, `${category.name}/${entry.name}`)
      all.push({ id: entry.name, dir })
    }
  }
  all.sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0))
  if (!only) return all
  const hit = all.find((plugin) => plugin.id === only)
  if (!hit) throw new Error(`未找到插件：${only}（plugins/<分类>/${only}/plugin.json 不存在）`)
  return [hit]
}

function firstOutput(result) {
  const list = Array.isArray(result) ? result : [result]
  for (const item of list) {
    if (item && Array.isArray(item.output)) return item.output
  }
  throw new Error('构建未返回产物')
}

async function buildMain(pluginDir) {
  const entry = path.join(pluginDir, 'main.ts')
  if (!fs.existsSync(entry)) throw new Error('缺少入口文件 main.ts')
  const result = await build({
    configFile: false,
    root: ROOT,
    publicDir: false,
    logLevel: 'warn',
    resolve: { alias: SDK_ALIAS, preserveSymlinks: true },
    plugins: [forbidNode(), nodeBuiltinsExternal()],
    build: {
      write: false,
      target: 'node18',
      minify: false,
      emptyOutDir: false,
      lib: { entry, formats: ['cjs'], fileName: () => 'main' },
      rollupOptions: {
        output: {
          format: 'cjs',
          exports: 'named',
          entryFileNames: 'main.cjs',
          inlineDynamicImports: true
        }
      }
    }
  })
  const chunk = firstOutput(result).find((item) => item.type === 'chunk' && item.isEntry)
  if (!chunk) throw new Error('主进程构建未产出入口代码')
  return chunk.code
}

async function buildView(pluginDir) {
  const entry = path.join(pluginDir, 'view.tsx')
  if (!fs.existsSync(entry)) throw new Error('缺少入口文件 view.tsx')
  const result = await build({
    configFile: false,
    root: ROOT,
    publicDir: false,
    logLevel: 'warn',
    resolve: { preserveSymlinks: true },
    esbuild: { jsx: 'automatic' },
    css: { postcss: { plugins: [pluginScope()] } },
    plugins: [forbidNode()],
    build: {
      write: false,
      target: 'es2022',
      minify: false,
      emptyOutDir: false,
      lib: { entry, formats: ['es'], fileName: () => 'view' },
      rollupOptions: {
        external: VIEW_EXTERNALS,
        output: {
          format: 'es',
          entryFileNames: 'view.js',
          assetFileNames: 'style.css',
          inlineDynamicImports: true
        }
      }
    }
  })
  const output = firstOutput(result)
  const chunk = output.find((item) => item.type === 'chunk' && item.isEntry)
  if (!chunk) throw new Error('渲染层构建未产出入口代码')
  const css = output.find(
    (item) => item.type === 'asset' && item.fileName.toLowerCase().endsWith('.css')
  )
  let cssText = ''
  if (css) {
    const source = css.source
    cssText = typeof source === 'string' ? source : Buffer.from(source).toString('utf8')
  }
  return { code: chunk.code, css: cssText }
}

/** 皮肤样式相对 url(...) 引用的资产来源目录 */
const SKIN_ASSETS_DIR = path.join(ROOT, 'src/renderer/src/assets')
/** 与 fiffel-plugin: 协议放行清单一致：assets/ 下仅字体与图片 */
const SKIN_ASSET_EXTENSIONS = new Set([
  '.woff2',
  '.woff',
  '.ttf',
  '.otf',
  '.eot',
  '.png',
  '.jpg',
  '.jpeg',
  '.gif',
  '.webp',
  '.svg',
  '.avif',
  '.ico',
  '.bmp'
])

function stripCssComments(css) {
  return css.replace(/\/\*[\s\S]*?\*\//g, ' ')
}

function escapeRe(value) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
}

/** 当前 plugins/<分类>/ 下的插件目录名，用于检查皮肤样式是否混入其他插件 id */
function listPluginIds() {
  if (!fs.existsSync(PLUGINS_DIR)) return []
  const ids = []
  for (const category of fs.readdirSync(PLUGINS_DIR, { withFileTypes: true })) {
    if (!category.isDirectory()) continue
    if (category.name.startsWith('_') || category.name.startsWith('.')) continue
    const categoryDir = path.join(PLUGINS_DIR, category.name)
    for (const entry of fs.readdirSync(categoryDir, { withFileTypes: true })) {
      if (!entry.isDirectory()) continue
      if (entry.name.startsWith('_') || entry.name.startsWith('.')) continue
      if (!fs.existsSync(path.join(categoryDir, entry.name, 'plugin.json'))) continue
      ids.push(entry.name)
    }
  }
  return ids
}

/**
 * 校验皮肤样式：
 * - 必须定义 THEME_VARS 与 SKIN_REQUIRED_VARS 中的全部变量，且必须位于皮肤根块
 *   [data-skin='<id>'] 或 html[data-skin='<id>'] 内；
 * - 不得定义 mustNotDefine 变量（密度、--nav-tone、插件私有、运行时），仅记录警告；
 * - 不得出现插件 id 或插件类名选择器（皮肤使用 html[data-skin='<id>']）；
 * - 不得引用其他皮肤 id。
 */
function validateSkinStyle(id, cssText) {
  const stripped = stripCssComments(cssText)
  const audit = auditSkinStyle(cssText, id, loadThemeContract())
  for (const item of audit.forbidden) {
    console.warn(
      `[build:plugins] 皮肤 ${id} 警告：不得定义 ${item.name}（第 ${item.line} 行）：${item.reason}`
    )
  }
  if (audit.missingTheme.length) {
    throw new Error(`皮肤 ${id} 样式缺少 THEME_VARS 契约变量：${audit.missingTheme.join('、')}`)
  }
  if (audit.missingRequired.length) {
    throw new Error(
      `皮肤 ${id} 样式缺少 SKIN_REQUIRED_VARS 契约变量：${audit.missingRequired.join('、')}`
    )
  }
  if (audit.misplaced.length) {
    const detail = audit.misplaced
      .map((item) => `${item.name}（第 ${item.line} 行，选择器 ${item.selector}）`)
      .join('、')
    throw new Error(
      `皮肤 ${id} 样式以下契约变量未定义在根块 [data-skin='${id}'] 或 html[data-skin='${id}'] 内：${detail}`
    )
  }
  if (/\[data-plugin\b/.test(stripped)) {
    throw new Error(`皮肤 ${id} 样式不得出现插件作用域选择器 [data-plugin=...]`)
  }
  const classHit = stripped.match(/\.plugin-[A-Za-z0-9_-]+/)
  if (classHit) {
    throw new Error(`皮肤 ${id} 样式不得出现插件类名选择器：${classHit[0]}`)
  }
  for (const pluginId of listPluginIds()) {
    if (pluginId === id) continue
    const re = new RegExp(`\\.${escapeRe(pluginId)}(?![A-Za-z0-9_-])|\\.${escapeRe(pluginId)}-`)
    const hit = stripped.match(re)
    if (hit) {
      throw new Error(`皮肤 ${id} 样式不得出现插件 ${pluginId} 的类名选择器：${hit[0]}`)
    }
  }
  const skinRe = /\[data-skin\s*=\s*['"]?([^'"\]\s]+)/g
  let skinMatch
  while ((skinMatch = skinRe.exec(stripped))) {
    if (skinMatch[1] !== id) {
      throw new Error(`皮肤 ${id} 样式不得引用其他皮肤或插件 id：${skinMatch[1]}`)
    }
  }
}

function readManifest(pluginDir) {
  const raw = fs.readFileSync(path.join(pluginDir, 'plugin.json'), 'utf8')
  const manifest = JSON.parse(raw)
  if (!manifest || typeof manifest !== 'object' || Array.isArray(manifest)) {
    throw new Error('plugin.json 必须是对象')
  }
  return manifest
}

/** 皮肤样式文件名：取 manifest.entry.style，缺省 style.css；不允许路径穿越 */
function skinStyleName(manifest) {
  const raw = manifest.entry && manifest.entry.style
  const name = typeof raw === 'string' && raw.trim() ? raw.trim() : 'style.css'
  if (name !== path.basename(name) || name.includes('..') || !name.toLowerCase().endsWith('.css')) {
    throw new Error(`皮肤样式文件名非法：${name}`)
  }
  return name
}

/**
 * 扫描皮肤样式里的相对 url(...)，按运行时基址 fiffel-plugin://<id>/<style> 解析为
 * 产物内相对路径（../assets/x 归一化为 assets/x），源文件固定从 src/renderer/src/assets 读取。
 * 内联 data:、绝对地址与片段引用不处理。
 */
function collectSkinAssets(id, styleName, cssText) {
  const stripped = stripCssComments(cssText)
  const baseDir = path.posix.dirname(`/${styleName}`)
  const urlRe = /url\(\s*(?:"([^"]*)"|'([^']*)'|([^)'"\s]+))\s*\)/g
  const assets = new Map()
  let match
  while ((match = urlRe.exec(stripped))) {
    const ref = (match[1] ?? match[2] ?? match[3] ?? '').trim()
    if (!ref) continue
    if (/^(?:data:|https?:|file:|#)/i.test(ref) || ref.startsWith('//') || ref.startsWith('/')) continue
    if (ref.includes('\\')) throw new Error(`皮肤 ${id} 样式资产地址非法：${ref}`)
    const clean = ref.split(/[?#]/)[0]
    if (!clean) continue
    const target = path.posix.resolve(baseDir, clean).replace(/^\/+/, '')
    if (!target.startsWith('assets/')) {
      throw new Error(`皮肤 ${id} 样式引用的相对资产必须位于 assets/ 目录：${ref}`)
    }
    const ext = path.posix.extname(target).toLowerCase()
    if (!SKIN_ASSET_EXTENSIONS.has(ext)) {
      throw new Error(`皮肤 ${id} 样式引用的资产类型不在白名单：${ref}`)
    }
    const sourceRel = target.slice('assets/'.length)
    const source = path.join(SKIN_ASSETS_DIR, ...sourceRel.split('/'))
    if (!fs.existsSync(source)) {
      throw new Error(
        `皮肤 ${id} 缺少样式引用资产：${sourceRel}（期望 ${path.relative(ROOT, source)}）`
      )
    }
    if (!assets.has(target)) assets.set(target, source)
  }
  return [...assets.entries()].map(([target, source]) => ({ target, source }))
}

/** 皮肤产物：plugin.json、样式文件与相对 url(...) 引用的资产，跳过 main / view 构建，不做 CSS 作用域化 */
function buildSkin(id, pluginDir, targetDir) {
  const manifest = readManifest(pluginDir)
  const styleName = skinStyleName(manifest)
  const source = path.join(pluginDir, styleName)
  if (!fs.existsSync(source)) throw new Error(`皮肤缺少样式文件 ${styleName}`)
  const cssText = fs.readFileSync(source, 'utf8')
  validateSkinStyle(id, cssText)
  const assets = collectSkinAssets(id, styleName, cssText)

  fs.rmSync(targetDir, { recursive: true, force: true })
  fs.mkdirSync(targetDir, { recursive: true })
  fs.copyFileSync(path.join(pluginDir, 'plugin.json'), path.join(targetDir, 'plugin.json'))
  fs.writeFileSync(path.join(targetDir, styleName), cssText, 'utf8')
  for (const asset of assets) {
    const dest = path.join(targetDir, ...asset.target.split('/'))
    fs.mkdirSync(path.dirname(dest), { recursive: true })
    fs.copyFileSync(asset.source, dest)
  }
}

async function buildPlugin(id, pluginDir, outRoot) {
  const targetDir = path.join(outRoot, id)
  const manifest = readManifest(pluginDir)
  if (manifest.kind === 'skin') {
    buildSkin(id, pluginDir, targetDir)
    return
  }
  const mainCode = await buildMain(pluginDir)
  const view = await buildView(pluginDir)

  fs.rmSync(targetDir, { recursive: true, force: true })
  fs.mkdirSync(targetDir, { recursive: true })
  fs.copyFileSync(path.join(pluginDir, 'plugin.json'), path.join(targetDir, 'plugin.json'))
  fs.writeFileSync(path.join(targetDir, 'main.cjs'), mainCode, 'utf8')
  fs.writeFileSync(path.join(targetDir, 'view.js'), view.code, 'utf8')
  // 没有插件样式的插件（例如 inbox-manager）也产出空 style.css，保持产物布局一致
  fs.writeFileSync(path.join(targetDir, 'style.css'), view.css, 'utf8')
}

async function main() {
  const options = parseArgs(process.argv.slice(2))
  const outRoot = path.resolve(ROOT, options.out)
  const plugins = listPlugins(options.only)
  const failures = []

  for (const plugin of plugins) {
    const id = plugin.id
    try {
      await buildPlugin(id, plugin.dir, outRoot)
      console.log(`[build:plugins] ${id} 构建完成 -> ${path.relative(ROOT, path.join(outRoot, id)).split(path.sep).join('/')}`)
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err)
      failures.push({ id, message })
      console.error(`[build:plugins] ${id} 构建失败：${message}`)
    }
  }

  if (failures.length) {
    console.error(`[build:plugins] 共 ${failures.length} 个插件构建失败：${failures.map((item) => item.id).join('、')}`)
    process.exitCode = 1
    return
  }
  console.log(`[build:plugins] 共构建 ${plugins.length} 个插件：${plugins.map((plugin) => plugin.id).join('、')}`)
}

main().catch((err) => {
  console.error(`[build:plugins] 构建中止：${err instanceof Error ? err.message : String(err)}`)
  process.exitCode = 1
})
