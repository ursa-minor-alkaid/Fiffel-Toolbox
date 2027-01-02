import type { MessageKey, Translate } from '../i18n'

/** 设置页分类：顺序即左侧导航顺序 */
export type SectionId = 'appearance' | 'general' | 'plugins' | 'data' | 'diagnostics' | 'about'

export interface SettingsSection {
  id: SectionId
  label: string
  description: string
}

const SECTION_ORDER: SectionId[] = ['general', 'appearance', 'plugins', 'data', 'diagnostics', 'about']

const SECTION_KEYS: Record<SectionId, { label: MessageKey; description: MessageKey }> = {
  appearance: {
    label: 'settings.section.appearance.label',
    description: 'settings.section.appearance.description'
  },
  general: {
    label: 'settings.section.general.label',
    description: 'settings.section.general.description'
  },
  plugins: {
    label: 'settings.section.plugins.label',
    description: 'settings.section.plugins.description'
  },
  data: {
    label: 'settings.section.data.label',
    description: 'settings.section.data.description'
  },
  diagnostics: {
    label: 'settings.section.diagnostics.label',
    description: 'settings.section.diagnostics.description'
  },
  about: {
    label: 'settings.section.about.label',
    description: 'settings.section.about.description'
  }
}

/** 按当前语言生成设置分类列表，顺序固定不随语言变化 */
export function settingsSections(t: Translate): SettingsSection[] {
  return SECTION_ORDER.map((id) => ({
    id,
    label: t(SECTION_KEYS[id].label),
    description: t(SECTION_KEYS[id].description)
  }))
}

export const DEFAULT_SECTION: SectionId = 'general'
