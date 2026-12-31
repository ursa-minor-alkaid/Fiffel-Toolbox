/**
 * 托盘与设置页「重启应用」在源码模式下使用的静默重建脚本。
 * 由主进程以 ELECTRON_RUN_AS_NODE=1 启动，--root 传入不含 # 的盘符路径（如 W:/），
 * 复用 electron-vite CLI 与 .tmp/electron.vite.verify.config.ts 构建，避免 Vite/Rollup
 * 在含 # 或中文路径下解析相对导入失败，全程不弹终端窗口。
 */
import fs from 'node:fs'
import path from 'node:path'
import { execFileSync } from 'node:child_process'

const rootArgIndex = process.argv.indexOf('--root')
const rootArg = rootArgIndex >= 0 ? process.argv[rootArgIndex + 1] : process.cwd()
const root = path.resolve(rootArg).replace(/\\/g, '/') + '/'

const env = { ...process.env, ELECTRON_RUN_AS_NODE: '1' }

const VERIFY_CONFIG_RELATIVE = '.tmp/electron.vite.verify.config.ts'
const VERIFY_CONFIG_CONTENT = `// rebuild-source.mjs 生成：三个入口开启 preserveSymlinks
import base from '../electron.vite.config'

type Entry = Record<string, unknown>

function withPreserveSymlinks(entry: Entry | undefined): Entry {
  const current = (entry ?? {}) as Entry
  const resolve = (current.resolve ?? {}) as Entry
  return { ...current, resolve: { ...resolve, preserveSymlinks: true } }
}

const config = base as unknown as Record<string, Entry>

export default {
  ...config,
  main: withPreserveSymlinks(config.main),
  preload: withPreserveSymlinks(config.preload),
  renderer: withPreserveSymlinks(config.renderer)
}
`

function runNodeScript(relativePath, args = []) {
  const scriptPath = `${root}${relativePath}`
  console.log(`[rebuild] 运行 ${relativePath}`)
  execFileSync(process.execPath, [scriptPath, ...args], {
    cwd: root,
    env,
    stdio: ['ignore', 'inherit', 'inherit']
  })
}

function ensureVerifyConfig() {
  const configPath = `${root}${VERIFY_CONFIG_RELATIVE}`
  if (fs.existsSync(configPath)) {
    console.log(`[rebuild] 复用已有 ${VERIFY_CONFIG_RELATIVE}`)
    return
  }
  fs.mkdirSync(path.dirname(configPath), { recursive: true })
  fs.writeFileSync(configPath, VERIFY_CONFIG_CONTENT, 'utf-8')
  console.log(`[rebuild] 生成 ${VERIFY_CONFIG_RELATIVE}`)
}

function buildElectron() {
  console.log('[rebuild] 构建主进程、预加载与渲染层')
  ensureVerifyConfig()
  const cliPath = `${root}node_modules/electron-vite/bin/electron-vite.js`
  execFileSync(
    process.execPath,
    [cliPath, 'build', '--config', VERIFY_CONFIG_RELATIVE],
    {
      cwd: root,
      env,
      stdio: ['ignore', 'inherit', 'inherit']
    }
  )
}

async function main() {
  runNodeScript('scripts/build-plugins.mjs')
  runNodeScript('scripts/build-skin-boot.mjs')
  runNodeScript('scripts/build-sdk-modules.mjs')
  buildElectron()
  runNodeScript('scripts/build-plugin-bootstrap.mjs')
  console.log('[rebuild] 完成')
}

main().catch((err) => {
  console.error(err)
  process.exit(1)
})
