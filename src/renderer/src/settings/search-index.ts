import type { MessageKey, Translate } from '../i18n'
import type { SectionId } from './categories'

/** 可定位的设置条目：id 与页面上的 data-setting 一一对应 */
export interface SearchIndexEntry {
  id: string
  section: SectionId
  title: MessageKey
  desc?: MessageKey
}

/** 静态登记可定位条目；动态插件行不参与索引 */
export const SEARCH_INDEX: SearchIndexEntry[] = [
  {
    id: 'general-login-item',
    section: 'general',
    title: 'settings.general.loginItem.title',
    desc: 'settings.general.loginItem.desc'
  },
  {
    id: 'general-close-action',
    section: 'general',
    title: 'settings.general.closeAction.title',
    desc: 'settings.general.closeAction.desc'
  },
  {
    id: 'general-language',
    section: 'general',
    title: 'settings.general.language.title',
    desc: 'settings.general.language.desc'
  },
  {
    id: 'general-restart',
    section: 'general',
    title: 'settings.general.restart.title',
    desc: 'settings.general.restart.desc'
  },
  {
    id: 'appearance-skin',
    section: 'appearance',
    title: 'settings.appearance.skin.title',
    desc: 'settings.appearance.skin.desc'
  },
  {
    id: 'appearance-reduce-motion',
    section: 'appearance',
    title: 'settings.appearance.reduceMotion.title',
    desc: 'settings.appearance.reduceMotion.desc'
  },
  {
    id: 'appearance-sidebar',
    section: 'appearance',
    title: 'settings.appearance.sidebar.title',
    desc: 'settings.appearance.sidebar.desc'
  },
  {
    id: 'appearance-density',
    section: 'appearance',
    title: 'settings.appearance.density.title',
    desc: 'settings.appearance.density.desc'
  },
  {
    id: 'appearance-font-scale',
    section: 'appearance',
    title: 'settings.appearance.fontScale.title',
    desc: 'settings.appearance.fontScale.desc'
  },
  {
    id: 'plugin-block-tools',
    section: 'plugins',
    title: 'settings.plugins.tools.title',
    desc: 'settings.plugins.tools.desc'
  },
  {
    id: 'plugin-block-skins',
    section: 'plugins',
    title: 'settings.plugins.skins.title',
    desc: 'settings.plugins.skins.desc'
  },
  {
    id: 'data-storage',
    section: 'data',
    title: 'settings.data.storage.title',
    desc: 'settings.data.storage.desc'
  },
  {
    id: 'data-directory',
    section: 'data',
    title: 'settings.data.title'
  },
  {
    id: 'data-portable',
    section: 'data',
    title: 'settings.data.portable.title',
    desc: 'settings.data.portable.desc'
  },
  {
    id: 'data-portable-actions',
    section: 'data',
    title: 'settings.data.portable.export'
  },
  {
    id: 'diagnostics-resource-usage',
    section: 'diagnostics',
    title: 'settings.diagnostics.usage.title',
    desc: 'settings.diagnostics.usage.desc'
  },
  {
    id: 'diagnostics-hardware-acceleration',
    section: 'diagnostics',
    title: 'settings.diagnostics.hardwareAcceleration.title',
    desc: 'settings.diagnostics.hardwareAcceleration.desc'
  },
  {
    id: 'diagnostics-logs',
    section: 'diagnostics',
    title: 'settings.diagnostics.logs.title',
    desc: 'settings.diagnostics.logs.desc'
  },
  {
    id: 'about-update',
    section: 'about',
    title: 'settings.about.checkUpdate',
    desc: 'settings.about.update.idle'
  },
  {
    id: 'about-auto-check',
    section: 'about',
    title: 'settings.about.autoCheck.title',
    desc: 'settings.about.autoCheck.desc'
  },
  {
    id: 'about-proxy',
    section: 'about',
    title: 'settings.about.proxy.title',
    desc: 'settings.about.proxy.desc'
  },
  {
    id: 'about-environment',
    section: 'about',
    title: 'settings.about.environment'
  },
  {
    id: 'about-repository',
    section: 'about',
    title: 'settings.about.repository.title',
    desc: 'settings.about.repository.desc'
  },
  {
    id: 'about-license',
    section: 'about',
    title: 'settings.about.license'
  },
  {
    id: 'about-restrictions',
    section: 'about',
    title: 'settings.about.restrictions',
    desc: 'settings.about.restrictionsText'
  }
]

/** 按当前语言翻译标题与说明后做大小写不敏感的子串匹配 */
export function filterSearchEntries(
  entries: SearchIndexEntry[],
  query: string,
  t: Translate
): SearchIndexEntry[] {
  const needle = query.trim().toLowerCase()
  if (!needle) return []
  return entries.filter((entry) => {
    const haystack = [t(entry.title), entry.desc ? t(entry.desc) : '']
      .join(' ')
      .toLowerCase()
    return haystack.includes(needle)
  })
}
