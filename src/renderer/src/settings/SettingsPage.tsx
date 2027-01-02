import { useEffect, useRef, useState } from 'react'
import type { KeyboardEvent as ReactKeyboardEvent, MouseEvent } from 'react'
import { Activity, Boxes, Database, Info, Palette, SlidersHorizontal } from 'lucide-react'
import type { LucideIcon } from 'lucide-react'
import type { PluginListEntry } from '../../../shared/types'
import { useI18n } from '../i18n'
import type { Skin, SkinId } from '../skins'
import { settingsSections, type SectionId } from './categories'
import { SEARCH_INDEX, filterSearchEntries, type SearchIndexEntry } from './search-index'
import { RestartBanner } from './restart'
import Appearance from './sections/Appearance'
import General from './sections/General'
import Plugins from './sections/Plugins'
import Data from './sections/Data'
import Diagnostics from './sections/Diagnostics'
import About from './sections/About'

export interface SettingsPageProps {
  section: SectionId
  onSectionChange(section: SectionId): void
  skin: SkinId
  skins: Skin[]
  onSkinChange(skin: SkinId): void
  plugins: PluginListEntry[]
  onRefreshPlugins(): Promise<PluginListEntry[]>
  hiddenPlugins: string[]
  onToggleHidden(id: string, hidden: boolean): void
}

const NAV_ICONS: Record<SectionId, LucideIcon> = {
  appearance: Palette,
  general: SlidersHorizontal,
  plugins: Boxes,
  data: Database,
  diagnostics: Activity,
  about: Info
}

interface LocateRequest {
  id: string
  section: SectionId
  seq: number
}

export default function SettingsPage({
  section,
  onSectionChange,
  skin,
  skins,
  onSkinChange,
  plugins,
  onRefreshPlugins,
  hiddenPlugins,
  onToggleHidden
}: SettingsPageProps): JSX.Element {
  const { t } = useI18n()
  const [portraitHidden, setPortraitHidden] = useState(false)
  const portraitRef = useRef<HTMLDivElement>(null)
  const bodyRef = useRef<HTMLDivElement>(null)
  const locateSeq = useRef(0)
  const processedSeq = useRef(0)
  const [query, setQuery] = useState('')
  const [activeResult, setActiveResult] = useState(0)
  const [locateRequest, setLocateRequest] = useState<LocateRequest | null>(null)
  const sections = settingsSections(t)
  const current = sections.find((item) => item.id === section) ?? sections[0]
  const titleId = `settings-title-${current.id}`
  const trimmedQuery = query.trim()
  const showResults = trimmedQuery.length > 0
  const results = showResults ? filterSearchEntries(SEARCH_INDEX, query, t) : []

  // 选中搜索结果后等目标分区的 DOM 更新，再滚动居中、聚焦首个控件并短暂高亮
  useEffect(() => {
    if (!locateRequest || locateRequest.section !== section) return
    if (processedSeq.current === locateRequest.seq) return
    processedSeq.current = locateRequest.seq
    const target = bodyRef.current?.querySelector<HTMLElement>(
      `[data-setting="${locateRequest.id}"]`
    )
    if (!target) return
    target.scrollIntoView({ block: 'center' })
    target.classList.add('is-located')
    const focusable = target.querySelector<HTMLElement>(
      'button:not(:disabled), input:not(:disabled), select:not(:disabled), textarea:not(:disabled), a[href], [tabindex]:not([tabindex="-1"])'
    )
    focusable?.focus()
    const timer = window.setTimeout(() => {
      target.classList.remove('is-located')
    }, 1500)
    return () => {
      window.clearTimeout(timer)
      target.classList.remove('is-located')
    }
  }, [locateRequest, section])

  const selectResult = (entry: SearchIndexEntry): void => {
    setQuery('')
    setActiveResult(0)
    locateSeq.current += 1
    setLocateRequest({ id: entry.id, section: entry.section, seq: locateSeq.current })
    onSectionChange(entry.section)
  }

  const handleSearchKeyDown = (event: ReactKeyboardEvent<HTMLInputElement>): void => {
    if (event.key === 'Escape') {
      event.preventDefault()
      setQuery('')
      setActiveResult(0)
      return
    }
    if (!showResults) return
    if (event.key === 'ArrowDown') {
      event.preventDefault()
      if (results.length > 0) setActiveResult((index) => (index + 1) % results.length)
    } else if (event.key === 'ArrowUp') {
      event.preventDefault()
      if (results.length > 0) {
        setActiveResult((index) => (index - 1 + results.length) % results.length)
      }
    } else if (event.key === 'Enter') {
      event.preventDefault()
      const entry = results[activeResult] ?? results[0]
      if (entry) selectResult(entry)
    }
  }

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
        <div className="settings-search">
          <input
            type="search"
            className="settings-search-input"
            value={query}
            placeholder={t('settings.search.placeholder')}
            aria-label={t('settings.search.aria')}
            spellCheck={false}
            onChange={(event) => {
              setQuery(event.target.value)
              setActiveResult(0)
            }}
            onKeyDown={handleSearchKeyDown}
          />
          {showResults && (
            <div
              className="settings-search-results"
              role="listbox"
              aria-label={t('settings.search.aria')}
            >
              {results.length === 0 ? (
                <p className="settings-search-empty">{t('settings.search.empty')}</p>
              ) : (
                results.map((entry, index) => {
                  const active = index === activeResult
                  const sectionLabel =
                    sections.find((item) => item.id === entry.section)?.label ?? ''
                  return (
                    <button
                      key={entry.id}
                      type="button"
                      role="option"
                      aria-selected={active}
                      data-skin-exempt=""
                      className={`settings-nav-item settings-search-result${active ? ' active' : ''}`}
                      onMouseDown={(event) => event.preventDefault()}
                      onClick={() => selectResult(entry)}
                    >
                      <span className="settings-search-result-label">{t(entry.title)}</span>
                      <span className="settings-search-result-section">{sectionLabel}</span>
                    </button>
                  )
                })
              )}
            </div>
          )}
        </div>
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

      <div className="settings-body" ref={bodyRef}>
        <RestartBanner />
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
            <Plugins
              plugins={plugins}
              onRefreshPlugins={onRefreshPlugins}
              hiddenPlugins={hiddenPlugins}
              onToggleHidden={onToggleHidden}
            />
          )}
          {current.id === 'data' && <Data plugins={plugins} />}
          {current.id === 'diagnostics' && <Diagnostics />}
          {current.id === 'about' && <About />}
        </section>
      </div>
    </div>
  )
}
