/**
 * 插件渲染侧 SDK：插件视图与框架之间唯一的渲染层发布面。
 * 插件视图只允许从 @fiffel/sdk/renderer 导入，不得直接引用 src/ 下的框架内部模块。
 */
import { useEffect } from 'react'

export { usePlugin, formatSize, formatTime } from '../renderer/src/utils'
export { filePathOf } from '../renderer/src/bridge'

export type {
  ExecResult,
  PluginContext,
  PluginDataPortability,
  PluginHandler,
  PluginMainModule,
  PluginManifest,
  PluginProtocol,
  ProtocolHandler
} from '../shared/types'

/**
 * 插件浮层的挂载点：body 级容器，带 data-plugin 作用域标记。
 * 插件 CSS 在构建期会加上 [data-plugin='<id>'] 前缀，直接挂到 document.body 的浮层会丢样式，
 * 因此所有 createPortal 都应挂到这里。
 */
export function pluginPortalRoot(pluginId: string): HTMLElement {
  const id = `fiffel-portal-${pluginId}`
  const existing = document.getElementById(id)
  if (existing) return existing
  const node = document.createElement('div')
  node.id = id
  node.dataset.plugin = pluginId
  document.body.appendChild(node)
  return node
}

/**
 * 申请框架页首能力：
 * - collapsible：页首与工具条可折叠（为收起动画预留 max-height 与过渡）
 * - immersive：隐藏框架页首与提示条，让插件内容铺满窗口
 * 插件不得自行修改 document.documentElement 或 document.body 的类名。
 */
export function useChrome(options: { collapsible?: boolean; immersive?: boolean }): void {
  const { collapsible = false, immersive = false } = options
  useEffect(() => {
    const root = document.documentElement
    if (collapsible) root.dataset.chromeCollapsible = 'true'
    else delete root.dataset.chromeCollapsible
    return () => {
      delete root.dataset.chromeCollapsible
    }
  }, [collapsible])
  useEffect(() => {
    const root = document.documentElement
    if (immersive) root.dataset.chromeImmersive = 'true'
    else delete root.dataset.chromeImmersive
    return () => {
      delete root.dataset.chromeImmersive
    }
  }, [immersive])
}
