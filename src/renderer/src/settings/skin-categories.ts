import type { MessageKey, Translate } from '../i18n'
import type { SkinId } from '../skins'

export type SkinCategoryId = 'light' | 'dark' | 'style'

export interface SkinCategory {
  id: SkinCategoryId
  label: string
  description: string
}

const SKIN_CATEGORY_ORDER_IDS: SkinCategoryId[] = ['light', 'dark', 'style']

const SKIN_CATEGORY_KEYS: Record<SkinCategoryId, { label: MessageKey; description: MessageKey }> = {
  light: {
    label: 'settings.skinCategory.light.label',
    description: 'settings.skinCategory.light.description'
  },
  dark: {
    label: 'settings.skinCategory.dark.label',
    description: 'settings.skinCategory.dark.description'
  },
  style: {
    label: 'settings.skinCategory.style.label',
    description: 'settings.skinCategory.style.description'
  }
}

/** 按当前语言生成皮肤分类，顺序与键盘左右切换顺序一致 */
export function skinCategories(t: Translate): SkinCategory[] {
  return SKIN_CATEGORY_ORDER_IDS.map((id) => ({
    id,
    label: t(SKIN_CATEGORY_KEYS[id].label),
    description: t(SKIN_CATEGORY_KEYS[id].description)
  }))
}

export const SKIN_CATEGORY_ORDER: Record<SkinCategoryId, string[]> = {
  light: ['plain', 'liquid-glass', 'windows-11'],
  dark: ['github-dark', 'terminal', 'cosmos'],
  style: ['paper', 'pasture', 'cyanotype', 'anti-human']
}

export function skinCategoryOf(id: SkinId): SkinCategoryId {
  if (id === 'plain' || id === 'liquid-glass' || id === 'windows-11') return 'light'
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
