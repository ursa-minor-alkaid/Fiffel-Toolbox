import { Blocks, Boxes, Database, Info, Palette, SlidersHorizontal } from 'lucide-react'
import type { LucideIcon } from 'lucide-react'
import type { PluginListEntry } from '../../../shared/types'
import type { Skin, SkinId } from '../skins'
import { SETTINGS_SECTIONS, type SectionId } from './categories'
import Appearance from './sections/Appearance'
import General from './sections/General'
import Tools from './sections/Tools'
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
  hidden: string[]
  onHiddenChange(ids: string[]): void
  onResetOrder(): void
}

const NAV_ICONS: Record<SectionId, LucideIcon> = {
  appearance: Palette,
  general: SlidersHorizontal,
  tools: Blocks,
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
  hidden,
  onHiddenChange,
  onResetOrder
}: SettingsPageProps): JSX.Element {
  const current = SETTINGS_SECTIONS.find((item) => item.id === section) ?? SETTINGS_SECTIONS[0]
  const titleId = `settings-title-${current.id}`

  return (
    <div className="settings">
      <nav className="settings-nav" aria-label="设置分类">
        {SETTINGS_SECTIONS.map((item) => {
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
          {current.id === 'tools' && (
            <Tools
              plugins={plugins.filter((plugin) => plugin.kind !== 'skin')}
              hidden={hidden}
              onHiddenChange={onHiddenChange}
              onResetOrder={onResetOrder}
            />
          )}
          {current.id === 'plugins' && <Plugins plugins={plugins} />}
          {current.id === 'data' && <Data plugins={plugins} />}
          {current.id === 'about' && <About />}
        </section>
      </div>
    </div>
  )
}
