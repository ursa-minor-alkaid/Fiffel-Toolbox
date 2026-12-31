import { useRef, useState } from 'react'
import type { MouseEvent } from 'react'
import { Boxes, Database, Info, Palette, SlidersHorizontal } from 'lucide-react'
import type { LucideIcon } from 'lucide-react'
import type { PluginListEntry } from '../../../shared/types'
import { useI18n } from '../i18n'
import type { Skin, SkinId } from '../skins'
import { settingsSections, type SectionId } from './categories'
import Appearance from './sections/Appearance'
import General from './sections/General'
import Plugins from './sections/Plugins'
import Data from './sections/Data'
import About from './sections/About'

export interface SettingsPageProps {
  section: SectionId
  onSectionChange(section: SectionId): void
  skin: SkinId
  skins: Skin[]
  onSkinChange(skin: SkinId): void
  plugins: PluginListEntry[]
  onRefreshPlugins(): Promise<PluginListEntry[]>
}

const NAV_ICONS: Record<SectionId, LucideIcon> = {
  appearance: Palette,
  general: SlidersHorizontal,
  plugins: Boxes,
  data: Database,
  about: Info
}

export default function SettingsPage({
  section,
  onSectionChange,
  skin,
  skins,
  onSkinChange,
  plugins,
  onRefreshPlugins
}: SettingsPageProps): JSX.Element {
  const { t } = useI18n()
  const [portraitHidden, setPortraitHidden] = useState(false)
  const portraitRef = useRef<HTMLDivElement>(null)
  const sections = settingsSections(t)
  const current = sections.find((item) => item.id === section) ?? sections[0]
  const titleId = `settings-title-${current.id}`

  const handleDoubleClick = (event: MouseEvent<HTMLDivElement>): void => {
    if (skin !== 'anti-human') return
    // 只响应设置页空白区域的双击，避免按钮、下拉菜单与卡片内容误触发
    const target = event.target
    if (
      !(target instanceof Element) ||
      !target.matches('.settings, .settings-body, .settings-section')
    ) {
      return
    }
    const rect = portraitRef.current?.getBoundingClientRect()
    if (!rect || rect.width === 0 || rect.height === 0) return
    const { clientX, clientY } = event
    if (clientX < rect.left || clientX > rect.right || clientY < rect.top || clientY > rect.bottom) return
    setPortraitHidden((hidden) => !hidden)
  }

  return (
    <div className="settings" onDoubleClick={handleDoubleClick}>
      <nav className="settings-nav" aria-label={t('settings.nav.aria')}>
        {sections.map((item) => {
          const Icon = NAV_ICONS[item.id]
          const active = item.id === current.id
          return (
            <button
              key={item.id}
              type="button"
              className={`settings-nav-item${active ? ' active' : ''}`}
              aria-current={active ? 'page' : undefined}
              onClick={() => onSectionChange(item.id)}
            >
              <Icon size={16} strokeWidth={1.75} aria-hidden="true" />
              <span>{item.label}</span>
            </button>
          )
        })}
      </nav>

      {skin === 'anti-human' && (
        <div
          ref={portraitRef}
          className={`settings-skin-figure${portraitHidden ? ' is-hidden' : ''}`}
          aria-hidden="true"
        />
      )}

      <div className="settings-body">
        <section className="settings-section" aria-labelledby={titleId}>
          <header className="settings-section-head">
            <h2 id={titleId}>{current.label}</h2>
            <p>{current.description}</p>
          </header>
          {current.id === 'appearance' && (
            <Appearance skin={skin} skins={skins} onSkinChange={onSkinChange} />
          )}
          {current.id === 'general' && <General />}
          {current.id === 'plugins' && (
            <Plugins plugins={plugins} onRefreshPlugins={onRefreshPlugins} />
          )}
          {current.id === 'data' && <Data plugins={plugins} />}
          {current.id === 'about' && <About />}
        </section>
      </div>
    </div>
  )
}
