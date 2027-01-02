import { useEffect, useState, type KeyboardEvent } from 'react'
import { Check } from 'lucide-react'
import { useI18n } from '../../i18n'
import {
  readDensity,
  readFontScale,
  readReduceMotion,
  readSidebarLaunch,
  setDensity,
  setFontScale,
  setReduceMotion,
  writeSidebarLaunch,
  type Density,
  type FontScale,
  type SidebarLaunch
} from '../../prefs'
import type { Skin, SkinId } from '../../skins'
import { Segmented, Switch, type SegmentedOption } from '../controls'
import {
  skinCategories,
  skinCategoryOf,
  sortSkinsInCategory,
  type SkinCategoryId
} from '../skin-categories'

export interface AppearanceSectionProps {
  skin: SkinId
  skins: Skin[]
  onSkinChange(skin: SkinId): void
}

/** 根据缩略图底色亮度选线条墨色，保证每种皮肤下都可见 */
function lineInk(background: string): string {
  const raw = background.replace('#', '')
  const full =
    raw.length === 3
      ? raw
          .split('')
          .map((char) => char + char)
          .join('')
      : raw
  const value = Number.parseInt(full.slice(0, 6), 16)
  if (!Number.isFinite(value)) return 'rgba(255, 255, 255, 0.18)'
  const r = (value >> 16) & 0xff
  const g = (value >> 8) & 0xff
  const b = value & 0xff
  return (0.299 * r + 0.587 * g + 0.114 * b) / 255 > 0.55
    ? 'rgba(0, 0, 0, 0.16)'
    : 'rgba(255, 255, 255, 0.18)'
}

export default function Appearance({
  skin,
  skins,
  onSkinChange
}: AppearanceSectionProps): JSX.Element {
  const { t } = useI18n()
  const [reduceMotion, setReduceMotionState] = useState<boolean>(readReduceMotion)
  const [sidebarLaunch, setSidebarLaunchState] = useState<SidebarLaunch>(readSidebarLaunch)
  const [density, setDensityState] = useState<Density>(readDensity)
  const [fontScale, setFontScaleState] = useState<FontScale>(readFontScale)
  const [skinCategory, setSkinCategory] = useState<SkinCategoryId>(() =>
    skins.some((item) => item.id === skin) ? skinCategoryOf(skin) : 'light'
  )

  const sidebarLaunchOptions: SegmentedOption<SidebarLaunch>[] = [
    { value: 'remember', label: t('settings.appearance.sidebar.remember') },
    { value: 'expanded', label: t('settings.appearance.sidebar.expanded') },
    { value: 'collapsed', label: t('settings.appearance.sidebar.collapsed') }
  ]

  const densityOptions: SegmentedOption<Density>[] = [
    { value: 'compact', label: t('settings.appearance.density.compact') },
    { value: 'normal', label: t('settings.appearance.density.normal') },
    { value: 'loose', label: t('settings.appearance.density.loose') }
  ]

  const fontScaleOptions: SegmentedOption<FontScale>[] = [
    { value: 'small', label: t('settings.appearance.fontScale.small') },
    { value: 'medium', label: t('settings.appearance.fontScale.medium') },
    { value: 'large', label: t('settings.appearance.fontScale.large') }
  ]

  useEffect(() => {
    if (skins.some((item) => item.id === skin)) setSkinCategory(skinCategoryOf(skin))
  }, [skin, skins])

  const categories = skinCategories(t)
  const currentCategory = categories.find((item) => item.id === skinCategory) ?? categories[0]
  const visibleSkins = sortSkinsInCategory(skins, currentCategory.id)
  const activeSkin = skins.find((item) => item.id === skin)

  const handleCategoryKeyDown = (event: KeyboardEvent<HTMLDivElement>): void => {
    const tabs = Array.from(event.currentTarget.querySelectorAll<HTMLButtonElement>('[role="tab"]'))
    const focusedIndex = tabs.indexOf(event.target as HTMLButtonElement)
    const selectedIndex = categories.findIndex((item) => item.id === currentCategory.id)
    const index = focusedIndex >= 0 ? focusedIndex : selectedIndex
    let nextIndex = index
    if (event.key === 'ArrowRight') nextIndex = (index + 1) % categories.length
    else if (event.key === 'ArrowLeft') nextIndex = (index - 1 + categories.length) % categories.length
    else if (event.key === 'Home') nextIndex = 0
    else if (event.key === 'End') nextIndex = categories.length - 1
    else return

    event.preventDefault()
    const nextCategory = categories[nextIndex]
    setSkinCategory(nextCategory.id)
    tabs[nextIndex]?.focus()
  }

  const changeReduceMotion = (enabled: boolean): void => {
    setReduceMotion(enabled)
    setReduceMotionState(enabled)
  }

  const changeSidebarLaunch = (value: SidebarLaunch): void => {
    writeSidebarLaunch(value)
    setSidebarLaunchState(value)
  }

  const changeDensity = (value: Density): void => {
    setDensity(value)
    setDensityState(value)
  }

  const changeFontScale = (value: FontScale): void => {
    setFontScale(value)
    setFontScaleState(value)
  }

  return (
    <>
      <div className="set-group">
        <div className="set-row" data-setting="appearance-skin">
          <span className="set-row-text">
            <span className="set-row-title">{t('settings.appearance.skin.title')}</span>
            <span className="set-row-desc">{t('settings.appearance.skin.desc')}</span>
          </span>
          <span className="set-row-control skin-category-control">
            <div
              className="segmented skin-category-tabs"
              role="tablist"
              aria-label={t('settings.appearance.skin.categoryAria')}
              onKeyDown={handleCategoryKeyDown}
            >
              {categories.map((category) => {
                const selected = category.id === currentCategory.id
                return (
                  <button
                    key={category.id}
                    type="button"
                    role="tab"
                    id={`skin-tab-${category.id}`}
                    className={`segmented-item skin-category-tab${selected ? ' active' : ''}`}
                    aria-selected={selected}
                    aria-controls={`skin-panel-${category.id}`}
                    tabIndex={selected ? 0 : -1}
                    onClick={() => setSkinCategory(category.id)}
                  >
                    {category.label}
                  </button>
                )
              })}
            </div>
          </span>
        </div>
        <span className="set-divider" aria-hidden="true" />
        <div className="set-row">
          <div
            className="skin-category-panel"
            role="tabpanel"
            id={`skin-panel-${currentCategory.id}`}
            aria-labelledby={`skin-tab-${currentCategory.id}`}
          >
            <div className="skin-category-meta">
              <span className="skin-category-desc">{currentCategory.description}</span>
              {activeSkin && (
                <span className="skin-category-current">
                  {t('settings.appearance.currentSkin')}<span className="skin-category-current-name">{activeSkin.name}</span>
                </span>
              )}
            </div>
            {visibleSkins.length > 0 ? (
              <div
                className="skin-grid"
                role="group"
                aria-label={t('settings.appearance.skinGroupAria', {
                  category: currentCategory.label
                })}
              >
                {visibleSkins.map((item) => {
                  const active = item.id === skin
                  const line = lineInk(item.swatch[0])
                  return (
                    <button
                      key={item.id}
                      type="button"
                      className={`skin-card${active ? ' active' : ''}`}
                      aria-pressed={active}
                      title={item.hint}
                      onClick={() => onSkinChange(item.id)}
                    >
                      <span
                        className="skin-card-thumb"
                        aria-hidden="true"
                        style={{ backgroundColor: item.swatch[0] }}
                      >
                        <span
                          className="skin-card-bar"
                          style={{ backgroundColor: item.swatch[1] }}
                        />
                        <span
                          className="skin-card-side"
                          style={{ backgroundColor: item.swatch[1] }}
                        />
                        <span
                          className="skin-card-dot"
                          style={{ backgroundColor: item.swatch[2] }}
                        />
                        <span className="skin-card-line" style={{ backgroundColor: line }} />
                        <span className="skin-card-line" style={{ backgroundColor: line }} />
                        <span className="skin-card-line" style={{ backgroundColor: line }} />
                      </span>
                      <span className="skin-card-label">
                        <span
                          className="skin-card-swatch"
                          aria-hidden="true"
                          style={{
                            backgroundColor: item.swatch[0],
                            borderColor: item.swatch[1],
                            boxShadow: `inset 0 0 0 2px ${item.swatch[2]}`
                          }}
                        />
                        <span className="skin-card-name">{item.name}</span>
                        <span className="skin-card-hint">{item.hint}</span>
                        {active && (
                          <span className="skin-card-check" aria-hidden="true">
                            <Check size={14} strokeWidth={1.75} />
                          </span>
                        )}
                      </span>
                    </button>
                  )
                })}
              </div>
            ) : (
              <p className="set-empty">{t('settings.appearance.empty')}</p>
            )}
          </div>
        </div>
      </div>

      <div className="set-group">
        <div className="set-row" data-setting="appearance-reduce-motion">
          <span className="set-row-text">
            <span className="set-row-title">{t('settings.appearance.reduceMotion.title')}</span>
            <span className="set-row-desc">{t('settings.appearance.reduceMotion.desc')}</span>
          </span>
          <span className="set-row-control">
            <Switch
              checked={reduceMotion}
              onChange={changeReduceMotion}
              label={t('settings.appearance.reduceMotion.title')}
            />
          </span>
        </div>
        <span className="set-divider" aria-hidden="true" />
        <div className="set-row" data-setting="appearance-sidebar">
          <span className="set-row-text">
            <span className="set-row-title">{t('settings.appearance.sidebar.title')}</span>
            <span className="set-row-desc">{t('settings.appearance.sidebar.desc')}</span>
          </span>
          <span className="set-row-control">
            <Segmented
              value={sidebarLaunch}
              options={sidebarLaunchOptions}
              onChange={changeSidebarLaunch}
              ariaLabel={t('settings.appearance.sidebar.aria')}
            />
          </span>
        </div>
        <span className="set-divider" aria-hidden="true" />
        <div className="set-row" data-setting="appearance-density">
          <span className="set-row-text">
            <span className="set-row-title">{t('settings.appearance.density.title')}</span>
            <span className="set-row-desc">{t('settings.appearance.density.desc')}</span>
          </span>
          <span className="set-row-control">
            <Segmented
              value={density}
              options={densityOptions}
              onChange={changeDensity}
              ariaLabel={t('settings.appearance.density.title')}
            />
          </span>
        </div>
        <span className="set-divider" aria-hidden="true" />
        <div className="set-row" data-setting="appearance-font-scale">
          <span className="set-row-text">
            <span className="set-row-title">{t('settings.appearance.fontScale.title')}</span>
            <span className="set-row-desc">{t('settings.appearance.fontScale.desc')}</span>
          </span>
          <span className="set-row-control">
            <Segmented
              value={fontScale}
              options={fontScaleOptions}
              onChange={changeFontScale}
              ariaLabel={t('settings.appearance.fontScale.title')}
            />
          </span>
        </div>
      </div>
    </>
  )
}
