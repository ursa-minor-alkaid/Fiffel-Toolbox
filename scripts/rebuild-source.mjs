/**
 * 托盘与设置页「重启应用」在源码模式下使用的静默重建脚本。
 * 由主进程以 ELECTRON_RUN_AS_NODE=1 启动，--root 传入不含 # 的盘符路径（如 W:/），
 * 避免 Vite/Rollup 在含 # 或中文路径下解析相对导入失败，全程不弹终端窗口。
 */
import path from 'node:path'
import { execFileSync } from 'node:child_process'
import { pathToFileURL } from 'node:url'

const rootArgIndex = process.argv.indexOf('--root')
const rootArg = rootArgIndex >= 0 ? process.argv[rootArgIndex + 1] : process.cwd()
const root = path.resolve(rootArg).replace(/\\/g, '/') + '/'

const env = { ...process.env, ELECTRON_RUN_AS_NODE: '1' }

function runNodeScript(relativePath) {
  const scriptPath = `${root}${relativePath}`
  console.log(`[rebuild] 运行 ${relativePath}`)
  execFileSync(process.execPath, [scriptPath], {
    cwd: root,
    env,
    stdio: ['ignore', 'inherit', 'inherit']
  })
}

const sdkAlias = {
  '@fiffel/sdk/main': `${root}src/sdk/main.ts`,
  '@fiffel/sdk/paths': `${root}src/sdk/paths.ts`,
  '@fiffel/sdk/renderer': `${root}src/sdk/renderer.ts`,
  '@fiffel/sdk/theme': `${root}src/sdk/theme.ts`
}

async function main() {
  runNodeScript('scripts/build-plugins.mjs')
  runNodeScript('scripts/build-skin-boot.mjs')
  runNodeScript('scripts/build-sdk-modules.mjs')

  console.log('[rebuild] 构建主进程、预加载与渲染层')
  const { build, externalizeDepsPlugin } = await import('electron-vite')
  const { default: forbidNode } = await import(
    pathToFileURL(`${root}scripts/vite-plugin-forbid-node.mjs`).href
  )
  const { default: pluginScope } = await import(
    pathToFileURL(`${root}scripts/postcss-plugin-scope.mjs`).href
  )
  const { default: cspFrameSrc } = await import(
    pathToFileURL(`${root}scripts/vite-plugin-csp.mjs`).href
  )

  await build({
    configFile: false,
    root,
    main: {
      resolve: { alias: sdkAlias, preserveSymlinks: true },
      plugins: [forbidNode(), externalizeDepsPlugin()],
      build: {
        outDir: `${root}out/main`,
        emptyOutDir: false,
        lib: { entry: `${root}src/main/index.ts` }
      }
    },
    preload: {
      resolve: { alias: sdkAlias, preserveSymlinks: true },
      plugins: [externalizeDepsPlugin()],
      build: {
        outDir: `${root}out/preload`,
        emptyOutDir: false,
        lib: { entry: `${root}src/preload/index.ts` }
      }
    },
    renderer: {
      root: `${root}src/renderer`,
      resolve: { alias: sdkAlias, preserveSymlinks: true },
      css: { postcss: { plugins: [pluginScope()] } },
      plugins: [cspFrameSrc(root)],
      build: {
        outDir: `${root}out/renderer`,
        emptyOutDir: false,
        rollupOptions: {
          input: `${root}src/renderer/index.html`,
          external: ['react', 'react/jsx-runtime', 'react-dom', 'react-dom/client']
        }
      }
    }
  })

  runNodeScript('scripts/build-plugin-bootstrap.mjs')
  console.log('[rebuild] 完成')
}

main().catch((err) => {
  console.error(err)
  process.exit(1)
})
