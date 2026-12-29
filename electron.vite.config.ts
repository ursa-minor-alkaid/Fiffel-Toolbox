import { resolve } from 'node:path'
import { defineConfig, externalizeDepsPlugin } from 'electron-vite'
import react from '@vitejs/plugin-react'
// @ts-ignore 纯 JS 的 PostCSS 插件没有类型声明
import pluginScope from './scripts/postcss-plugin-scope.mjs'
// @ts-ignore 纯 JS 的 Vite 守卫插件没有类型声明
import forbidNode from './scripts/vite-plugin-forbid-node.mjs'
// @ts-ignore 纯 JS 的 Vite 插件没有类型声明
import cspFrameSrc from './scripts/vite-plugin-csp.mjs'

/** 插件与框架之间唯一的发布面：插件只允许通过这些别名导入 */
const sdkAlias = {
  '@fiffel/sdk/main': resolve(__dirname, 'src/sdk/main.ts'),
  '@fiffel/sdk/paths': resolve(__dirname, 'src/sdk/paths.ts'),
  '@fiffel/sdk/renderer': resolve(__dirname, 'src/sdk/renderer.ts'),
  '@fiffel/sdk/theme': resolve(__dirname, 'src/sdk/theme.ts')
}

export default defineConfig({
  main: {
    resolve: { alias: sdkAlias },
    plugins: [forbidNode(), externalizeDepsPlugin()],
    build: {
      // 插件引导入口 out/main/plugin-bootstrap.cjs 由独立脚本产出，不能被主进程构建清空
      emptyOutDir: false
    }
  },
  preload: {
    resolve: { alias: sdkAlias },
    plugins: [externalizeDepsPlugin()]
  },
  renderer: {
    root: resolve(__dirname, 'src/renderer'),
    resolve: { alias: sdkAlias },
    css: {
      postcss: {
        plugins: [pluginScope()]
      }
    },
    server: {
      fs: {
        // 插件目录在 renderer root 之外，需要放行整个工程目录
        allow: [resolve(__dirname)]
      }
    },
    plugins: [react(), cspFrameSrc(resolve(__dirname))],
    build: {
      rollupOptions: {
        // React 保留裸导入，由 index.html 的 import map 指向 fiffel-plugin://__sdk__/<文件>，
        // 这样框架与动态加载的插件视图共用同一份 React 实例
        external: ['react', 'react/jsx-runtime', 'react-dom', 'react-dom/client']
      }
    }
  }
})
