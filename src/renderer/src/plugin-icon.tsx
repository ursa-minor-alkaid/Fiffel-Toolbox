/**
 * 插件图标渲染：支持框架内置图标名（lucide）、插件自带内联 SVG 与 data URI。
 * 内联 SVG 只渲染 svg 根元素，注入前剥离脚本元素与 on* 事件属性等可执行内容。
 */
import type { PluginIcon } from '../../shared/types'
import { pluginIcon } from './icons'

export interface PluginIconViewProps {
  icon?: string | PluginIcon
  /** 图标边长（像素），默认 15 */
  size?: number
  /** 无障碍描述；为空时按装饰性图标处理 */
  label?: string
}

/** 注入前从 svg 中移除元素：脚本类与可嵌入外部文档的元素 */
const FORBIDDEN_SVG_TAGS = 'script, foreignObject, iframe, object, embed'

/** 解析 svg 源码并剥离可执行内容，返回按 size 缩放后的 svg 根元素序列化结果；非法输入返回空串 */
function sanitizeSvg(raw: string, size: number): string {
  if (!raw || typeof DOMParser === 'undefined') return ''
  let doc: Document
  try {
    doc = new DOMParser().parseFromString(raw, 'image/svg+xml')
  } catch {
    return ''
  }
  if (doc.getElementsByTagName('parsererror').length > 0) return ''
  const root = doc.documentElement
  if (!root || root.tagName.toLowerCase() !== 'svg') return ''

  for (const node of Array.from(root.querySelectorAll(FORBIDDEN_SVG_TAGS))) {
    node.remove()
  }

  const cleanAttributes = (element: Element): void => {
    for (const attr of Array.from(element.attributes)) {
      const name = attr.name.toLowerCase()
      const value = attr.value.trim()
      if (name.startsWith('on')) {
        element.removeAttribute(attr.name)
        continue
      }
      if (
        (name === 'href' || name === 'xlink:href') &&
        /^(?:javascript|vbscript|data:text\/html)/i.test(value)
      ) {
        element.removeAttribute(attr.name)
      }
    }
    for (const child of Array.from(element.children)) cleanAttributes(child)
  }
  cleanAttributes(root)

  root.setAttribute('width', String(size))
  root.setAttribute('height', String(size))
  try {
    return new XMLSerializer().serializeToString(root)
  } catch {
    return ''
  }
}

/** 统一渲染插件图标；图标缺失时由调用方回退到首字母 */
export function PluginIconView({ icon, size = 15, label }: PluginIconViewProps): JSX.Element | null {
  if (!icon) return null

  const decorative = !label
  const a11y: { 'aria-hidden'?: boolean; role?: 'img'; 'aria-label'?: string } = decorative
    ? { 'aria-hidden': true }
    : { role: 'img', 'aria-label': label }

  if (typeof icon === 'string') {
    const Icon = pluginIcon(icon)
    if (!Icon) return null
    return <Icon size={size} strokeWidth={1.7} {...a11y} />
  }

  if (icon.type === 'lucide') {
    const Icon = pluginIcon(icon.name)
    if (!Icon) return null
    return <Icon size={size} strokeWidth={1.7} {...a11y} />
  }

  if (icon.type === 'svg') {
    const markup = sanitizeSvg(icon.svg, size)
    if (!markup) return null
    return (
      <span
        style={{
          display: 'inline-flex',
          width: size,
          height: size,
          alignItems: 'center',
          justifyContent: 'center',
          flexShrink: 0
        }}
        {...a11y}
        dangerouslySetInnerHTML={{ __html: markup }}
      />
    )
  }

  if (icon.type === 'dataUri') {
    // 只接受 data:image/，避免图标字段变成外部资源或脚本入口
    if (!/^data:image\//i.test(icon.uri)) return null
    return (
      <img
        src={icon.uri}
        width={size}
        height={size}
        alt={decorative ? '' : (label ?? '')}
        aria-hidden={decorative ? true : undefined}
        style={{ objectFit: 'contain', display: 'block' }}
        draggable={false}
      />
    )
  }

  return null
}
