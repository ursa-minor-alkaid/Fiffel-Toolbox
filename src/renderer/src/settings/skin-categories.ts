import type { SkinId } from '../skins'

export type SkinCategoryId = 'light' | 'dark' | 'style'

export interface SkinCategory {
  id: SkinCategoryId
  label: string
  description: string
}

export const SKIN_CATEGORIES: SkinCategory[] = [
  { id: 'light', label: '浅色', description: '明亮底色，简洁清爽的基础外观' },
  { id: 'dark', label: '深色', description: '深色底面，适合暗光环境使用' },
  { id: 'style', label: '风格', description: '具有独立配色与视觉特征的主题外观' }
]

export const SKIN_CATEGORY_ORDER: Record<SkinCategoryId, string[]> = {
  light: ['plain', 'liquid-glass'],
  dark: ['terminal', 'cosmos', 'github-dark'],
  style: ['paper', 'pasture', 'cyanotype']
}

export function skinCategoryOf(id: SkinId): SkinCategoryId {
  if (id === 'plain' || id === 'liquid-glass') return 'light'
  if (id === 'terminal' || id === 'cosmos' || id === 'github-dark') return 'dark'
  return 'style'
}

/** 按外观页相同偏好顺序排列某分类下的皮肤 */
export function sortSkinsInCategory<T extends { id: SkinId }>(
  items: T[],
  category: SkinCategoryId
): T[] {
  const preferredOrder = SKIN_CATEGORY_ORDER[category]
  return items
    .filter((item) => skinCategoryOf(item.id) === category)
    .sort((a, b) => {
      const aIndex = preferredOrder.indexOf(a.id)
      const bIndex = preferredOrder.indexOf(b.id)
      return (
        (aIndex === -1 ? preferredOrder.length : aIndex) -
        (bIndex === -1 ? preferredOrder.length : bIndex)
      )
    })
}
