/**
 * 渲染层插件运行时：按清单从 fiffel-plugin: 协议动态加载插件视图与设置面板，
 * 并注入/移除插件样式。视图模块按插件 id 缓存，避免重复加载。
 */
import type { ComponentType } from 'react'
import type { PluginListEntry } from '../../shared/types'

/** 插件 id -> view.js 模块的加载结果（失败后移除缓存以便重试） */
const viewModules = new Map<string, Promise<Record<string, unknown>>>()

function pluginAssetUrl(pluginId: string, fileName: string): string {
  return `fiffel-plugin://${pluginId}/${fileName}`
}

function isComponentLike(value: unknown): value is ComponentType {
  if (typeof value === 'function') return true
  return typeof value === 'object' && value !== null
}

function loadViewModule(entry: PluginListEntry): Promise<Record<string, unknown>> {
  const cached = viewModules.get(entry.id)
  if (cached) return cached
  const url = pluginAssetUrl(entry.id, entry.entry.view)
  const pending = import(/* @vite-ignore */ url) as Promise<Record<string, unknown>>
  viewModules.set(entry.id, pending)
  pending.catch(() => {
    // 加载失败不留在缓存里，允许调用方重试
    if (viewModules.get(entry.id) === pending) viewModules.delete(entry.id)
  })
  return pending
}

/** 按清单加载插件视图组件；加载失败抛错，由调用方交给错误边界处理 */
export async function loadPluginView(entry: PluginListEntry): Promise<ComponentType | null> {
  const mod = await loadViewModule(entry)
  const component = mod.default
  if (!isComponentLike(component)) {
    throw new Error(`插件 ${entry.id} 的视图模块缺少默认导出组件`)
  }
  return component
}

/** 按清单加载插件贡献的设置面板；插件未声明 settings 时返回 null */
export async function loadPluginSettingsPanel(
  entry: PluginListEntry
): Promise<ComponentType | null> {
  const contribution = entry.settings
  if (!contribution) return null
  const mod = await loadViewModule(entry)
  const component = mod[contribution.export]
  return isComponentLike(component) ? component : null
}

/** 确保插件样式已注入页面；重复调用不重复插入 */
export function ensurePluginStyle(entry: PluginListEntry): void {
  const fileName = entry.entry.style
  if (!fileName) return
  if (document.head.querySelector(`link[data-plugin-style="${entry.id}"]`)) return
  const link = document.createElement('link')
  link.rel = 'stylesheet'
  link.href = pluginAssetUrl(entry.id, fileName)
  link.dataset.pluginStyle = entry.id
  document.head.appendChild(link)
}

/** 插件被禁用或卸载时移除其样式 */
export function releasePluginStyle(pluginId: string): void {
  const links = document.head.querySelectorAll(`link[data-plugin-style="${pluginId}"]`)
  for (const link of Array.from(links)) link.remove()
}
