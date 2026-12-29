/**
 * 插件子进程框架引导入口构建：把 src/plugin-bootstrap.ts 打成独立 CJS。
 *   out/main/plugin-bootstrap.cjs
 * 宿主以 utilityProcess.fork(该文件, [插件入口绝对路径]) 启动；
 * Node 内置模块保持 external，其余依赖（含 src/shared/plugin-rpc.ts）内联。
 */
import fs from 'node:fs'
import path from 'node:path'
import { builtinModules } from 'node:module'
import { fileURLToPath } from 'node:url'
import { build } from 'vite'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const ENTRY = path.join(ROOT, 'src/plugin-bootstrap.ts')
const OUT_DIR = path.join(ROOT, 'out/main')
const OUT_FILE = path.join(OUT_DIR, 'plugin-bootstrap.cjs')

const NODE_BUILTINS = new Set(builtinModules.map((name) => name.replace(/^node:/, '')))

/** 引导入口允许使用 Node 内置模块，按现有 external 规则保持 require 形态 */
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

function firstOutput(result) {
  const list = Array.isArray(result) ? result : [result]
  for (const item of list) {
    if (item && Array.isArray(item.output)) return item.output
  }
  throw new Error('构建未返回产物')
}

async function buildBootstrap() {
  const result = await build({
    configFile: false,
    root: ROOT,
    publicDir: false,
    logLevel: 'warn',
    resolve: { preserveSymlinks: true },
    plugins: [nodeBuiltinsExternal()],
    build: {
      write: false,
      target: 'node18',
      minify: false,
      emptyOutDir: false,
      lib: { entry: ENTRY, formats: ['cjs'], fileName: () => 'plugin-bootstrap' },
      rollupOptions: {
        output: {
          format: 'cjs',
          exports: 'named',
          entryFileNames: 'plugin-bootstrap.cjs',
          inlineDynamicImports: true
        }
      }
    }
  })
  const chunk = firstOutput(result).find((item) => item.type === 'chunk' && item.isEntry)
  if (!chunk) throw new Error('引导入口构建未产出入口代码')
  return chunk.code
}

async function main() {
  const code = await buildBootstrap()
  fs.mkdirSync(OUT_DIR, { recursive: true })
  fs.writeFileSync(OUT_FILE, code, 'utf8')
  console.log(
    `[build:bootstrap] 引导入口构建完成 -> ${path.relative(ROOT, OUT_FILE).split(path.sep).join('/')}`
  )
}

main().catch((err) => {
  console.error(`[build:bootstrap] 构建中止：${err instanceof Error ? err.message : String(err)}`)
  process.exitCode = 1
})
