import { Component, useEffect, useState } from 'react'
import type { ComponentType, KeyboardEvent as ReactKeyboardEvent, ReactNode } from 'react'
import type { PluginListEntry } from '../../../../shared/types'
import { useI18n } from '../../i18n'
import { localizeManifest } from '../../i18n/manifest'
import { PluginIconView } from '../../plugin-icon'
import { loadPluginSettingsPanel } from '../../plugin-runtime'
import { Switch, formatError } from '../controls'
import {
  skinCategories,
  skinCategoryOf,
  sortSkinsInCategory,
  type SkinCategoryId
} from '../skin-categories'

export interface PluginsSectionProps {
  plugins: PluginListEntry[]
  onRefreshPlugins(): Promise<PluginListEntry[]>
  hiddenPlugins: string[]
  onToggleHidden(id: string, hidden: boolean): void
}

interface PanelBoundaryProps {
  children: ReactNode
  /** 把错误信息格式化成当前语言的提示 */
  formatErrorTitle(message: string): string
}

interface PanelBoundaryState {
  error: Error | null
}

/** 插件设置面板渲染异常时只显示错误占位，不影响列表 */
class PanelBoundary extends Component<PanelBoundaryProps, PanelBoundaryState> {
  state: PanelBoundaryState = { error: null }

  static getDerivedStateFromError(error: unknown): PanelBoundaryState {
    return { error: error instanceof Error ? error : new Error(String(error)) }
  }

  render(): ReactNode {
    if (this.state.error) {
      return (
        <div className="banner" role="alert">
          {this.props.formatErrorTitle(this.state.error.message)}
        </div>
      )
    }
    return this.props.children
  }
}

interface PluginSettingsPanelProps {
  entry: PluginListEntry
}

/** 加载并渲染插件贡献的设置面板；加载失败时显示错误占位 */
function PluginSettingsPanel({ entry }: PluginSettingsPanelProps): JSX.Element {
  const { t } = useI18n()
  const [Panel, setPanel] = useState<ComponentType | null>(null)
  const [error, setError] = useState('')
  const [missing, setMissing] = useState(false)
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    let alive = true
    setPanel(null)
    setError('')
    setMissing(false)
    setLoading(true)
    void loadPluginSettingsPanel(entry)
      .then((component) => {
        if (!alive) return
        if (component) {
          setPanel(() => component)
        } else {
          // 只记录状态，展示时按当前语言取文案
          setMissing(true)
        }
      })
      .catch((reason: unknown) => {
        if (alive) setError(formatError(reason))
      })
      .finally(() => {
        if (alive) setLoading(false)
      })
    return () => {
      alive = false
    }
  }, [entry])

  if (error || missing) {
    return (
      <div className="banner" role="alert">
        {missing
          ? t('settings.plugins.panelLoadError', { error: t('settings.plugins.panelMissing') })
          : t('settings.plugins.panelLoadError', { error })}
      </div>
    )
  }
  if (loading || !Panel) {
    return <p className="set-note">{t('settings.plugins.panelLoading')}</p>
  }
  return (
    <PanelBoundary
      formatErrorTitle={(message) => t('settings.plugins.panelRenderError', { message })}
    >
      <Panel />
    </PanelBoundary>
  )
}

export default function Plugins({
  plugins,
  onRefreshPlugins,
  hiddenPlugins,
  onToggleHidden
}: PluginsSectionProps): JSX.Element {
  const { t, locale } = useI18n()
  const [list, setList] = useState<PluginListEntry[]>(plugins)
  const [busy, setBusy] = useState<string | null>(null)
  const [error, setError] = useState('')
  const [confirmTarget, setConfirmTarget] = useState<PluginListEntry | null>(null)
  const [panelSeq, setPanelSeq] = useState<Record<string, number>>({})
  const [skinCategory, setSkinCategory] = useState<SkinCategoryId>('light')

  useEffect(() => {
    setList(plugins)
  }, [plugins])

  // 卸载确认框打开期间支持 Esc 关闭
  useEffect(() => {
    if (!confirmTarget) return
    const onKeyDown = (event: KeyboardEvent): void => {
      if (event.key === 'Escape') setConfirmTarget(null)
    }
    document.addEventListener('keydown', onKeyDown)
    return () => document.removeEventListener('keydown', onKeyDown)
  }, [confirmTarget])

  const refresh = (): Promise<PluginListEntry[]> =>
    onRefreshPlugins().then((next) => {
      setList(next)
      return next
    })

  const toggleEnabled = (entry: PluginListEntry, enabled: boolean): void => {
    if (busy) return
    setBusy(entry.id)
    setError('')
    // 先按目标状态更新开关，等待主进程加载或卸载期间不出现开关回弹与整列变灰
    setList((current) =>
      current.map((item) => (item.id === entry.id ? { ...item, enabled } : item))
    )
    void window.fiffel
      .setPluginEnabled(entry.id, enabled)
      .then(() => refresh())
      .catch((reason: unknown) => {
        setError(`${localizeManifest(entry, locale).name}：${formatError(reason)}`)
        // 启用失败时刷新列表以展示失败状态与错误摘要
        void refresh().catch(() => {
          setList((current) =>
            current.map((item) => (item.id === entry.id ? { ...item, enabled: !enabled } : item))
          )
        })
      })
      .finally(() => {
        setBusy(null)
      })
  }

  const reload = (entry: PluginListEntry): void => {
    if (busy) return
    setBusy(entry.id)
    setError('')
    void (async () => {
      try {
        await window.fiffel.reloadPlugin(entry.id)
        setPanelSeq((current) => ({ ...current, [entry.id]: (current[entry.id] ?? 0) + 1 }))
      } catch (reason) {
        setError(`${localizeManifest(entry, locale).name}：${formatError(reason)}`)
      } finally {
        try {
          await refresh()
        } catch {
          /* 刷新失败时保留当前列表 */
        }
        setBusy(null)
      }
    })()
  }

  const uninstall = (entry: PluginListEntry): void => {
    if (busy) return
    setBusy(entry.id)
    setError('')
    void window.fiffel
      .uninstallPlugin(entry.id)
      .then(() => refresh())
      .then(() => {
        setConfirmTarget(null)
      })
      .catch((reason: unknown) => {
        setError(`${localizeManifest(entry, locale).name}：${formatError(reason)}`)
        setConfirmTarget(null)
      })
      .finally(() => {
        setBusy(null)
      })
  }

  const renderPluginRows = (
    items: PluginListEntry[],
    emptyText: string,
    showSidebarToggle: boolean
  ): JSX.Element =>
    items.length === 0 ? (
      <p className="set-empty">{emptyText}</p>
    ) : (
      <>
        {items.map((plugin, index) => {
          const isUser = plugin.source === 'user'
          const text = localizeManifest(plugin, locale)
          const rowBusy = busy === plugin.id
          const sidebarHidden = showSidebarToggle && hiddenPlugins.includes(plugin.id)
          const detail = [
            text.description ?? '',
            plugin.version ? `v${plugin.version}` : '',
            isUser ? t('settings.plugins.detail.user') : t('settings.plugins.detail.builtin')
          ]
            .filter(Boolean)
            .join(' · ')
          return (
            <div key={plugin.id}>
              {index > 0 && <span className="set-divider" aria-hidden="true" />}
              <div className={`set-row${sidebarHidden ? ' is-sidebar-hidden' : ''}`}>
                <span className="set-row-text">
                  <span className="set-row-title">
                    <span className="set-tool-icon" aria-hidden="true">
                      {plugin.icon ? (
                        <PluginIconView icon={plugin.icon} size={14} />
                      ) : (
                        plugin.name.slice(0, 1)
                      )}
                    </span>
                    {text.name}
                  </span>
                  <span className="set-row-desc">
                    {detail || t('settings.plugins.detail.fallback')}
                  </span>
                  {plugin.status === 'failed' && (
                    <span className="set-row-desc" role="alert">
                      {t('settings.plugins.failed', {
                        error: plugin.error || t('settings.plugins.notStarted')
                      })}
                    </span>
                  )}
                </span>
                <span className="set-row-control">
                  <button
                    type="button"
                    className="ghost"
                    disabled={rowBusy}
                    onClick={() => reload(plugin)}
                  >
                    {t('settings.plugins.reload')}
                  </button>
                  {isUser && (
                    <button
                      type="button"
                      className="ghost"
                      disabled={rowBusy}
                      onClick={() => setConfirmTarget(plugin)}
                    >
                      {t('settings.plugins.uninstall')}
                    </button>
                  )}
                  {showSidebarToggle && (
                    <span className="set-switch-labeled">
                      <span className="set-switch-label">{t('settings.plugins.sidebarShort')}</span>
                      <Switch
                        checked={!hiddenPlugins.includes(plugin.id)}
                        onChange={(next) => onToggleHidden(plugin.id, !next)}
                        label={t('settings.plugins.showInSidebar', { name: text.name })}
                      />
                    </span>
                  )}
                  <Switch
                    checked={plugin.enabled}
                    onChange={(next) => toggleEnabled(plugin, next)}
                    label={t('settings.plugins.enableAria', { name: text.name })}
                  />
                </span>
              </div>
            </div>
          )
        })}
      </>
    )

  const renderPanels = (items: PluginListEntry[]): JSX.Element[] => {
    const panels = items.filter((plugin) => plugin.enabled && Boolean(plugin.settings))
    return panels.map((plugin) => (
      <div className="set-group" key={`${plugin.id}-${panelSeq[plugin.id] ?? 0}`}>
        <div className="set-row">
          <span className="set-row-text">
            <span className="set-row-title">
              {plugin.settings?.title ?? localizeManifest(plugin, locale).name}
            </span>
          </span>
        </div>
        <div className="set-panel">
          <PluginSettingsPanel entry={plugin} />
        </div>
      </div>
    ))
  }

  const toolPlugins = list.filter((plugin) => plugin.kind !== 'skin')
  const skinPlugins = list.filter((plugin) => plugin.kind === 'skin')
  const categories = skinCategories(t)
  const currentCategory = categories.find((item) => item.id === skinCategory) ?? categories[0]
  const visibleSkins = sortSkinsInCategory(skinPlugins, currentCategory.id)

  const handleSkinCategoryKeyDown = (event: ReactKeyboardEvent<HTMLDivElement>): void => {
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

  return (
    <>
      {error && (
        <div className="banner" role="alert">
          {t('settings.plugins.actionFailed', { error })}
        </div>
      )}

      <section
        className="set-block"
        aria-labelledby="plugin-block-tools"
        data-setting="plugin-block-tools"
      >
        <header className="set-block-head">
          <h3 className="set-block-title" id="plugin-block-tools">
            {t('settings.plugins.tools.title')}
          </h3>
          <p className="set-block-desc">{t('settings.plugins.tools.desc')}</p>
        </header>

        <div className="set-group">
          {renderPluginRows(toolPlugins, t('settings.plugins.tools.empty'), true)}
        </div>

        {renderPanels(toolPlugins)}
      </section>

      <section
        className="set-block"
        aria-labelledby="plugin-block-skins"
        data-setting="plugin-block-skins"
      >
        <header className="set-block-head">
          <h3 className="set-block-title" id="plugin-block-skins">
            {t('settings.plugins.skins.title')}
          </h3>
          <p className="set-block-desc">{t('settings.plugins.skins.desc')}</p>
        </header>

        <div className="set-group">
          <div className="set-row">
            <span className="set-row-text">
              <span className="set-row-title">{t('settings.plugins.skins.category')}</span>
              <span className="set-row-desc">{t('settings.plugins.skins.categoryDesc')}</span>
            </span>
            <span className="set-row-control skin-category-control">
              <div
                className="segmented skin-category-tabs"
                role="tablist"
                aria-label={t('settings.plugins.skins.categoryAria')}
                onKeyDown={handleSkinCategoryKeyDown}
              >
                {categories.map((category) => {
                  const selected = category.id === currentCategory.id
                  return (
                    <button
                      key={category.id}
                      type="button"
                      role="tab"
                      id={`skin-plugin-tab-${category.id}`}
                      className={`segmented-item skin-category-tab${selected ? ' active' : ''}`}
                      aria-selected={selected}
                      aria-controls={`skin-plugin-panel-${category.id}`}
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
              id={`skin-plugin-panel-${currentCategory.id}`}
              aria-labelledby={`skin-plugin-tab-${currentCategory.id}`}
            >
              <div className="skin-category-meta">
                <span className="skin-category-desc">{currentCategory.description}</span>
                <span className="skin-category-current">
                  {t('settings.plugins.skins.count', { count: visibleSkins.length })}
                </span>
              </div>
              {renderPluginRows(visibleSkins, t('settings.plugins.skins.empty'), false)}
            </div>
          </div>
        </div>

        {renderPanels(skinPlugins)}
      </section>

      {confirmTarget && (
        <div
          className="modal-backdrop"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget) setConfirmTarget(null)
          }}
        >
          <div
            className="modal"
            role="dialog"
            aria-modal="true"
            aria-labelledby="settings-uninstall-title"
          >
            <div className="modal-title" id="settings-uninstall-title">
              {t('settings.plugins.uninstall.title')}
            </div>
            <p className="set-note">
              {t('settings.plugins.uninstall.message', {
                name: localizeManifest(confirmTarget, locale).name
              })}
            </p>
            <div className="set-modal-actions">
              <button
                type="button"
                className="ghost"
                autoFocus
                onClick={() => setConfirmTarget(null)}
              >
                {t('settings.common.cancel')}
              </button>
              <button
                type="button"
                className="primary"
                disabled={busy !== null}
                onClick={() => uninstall(confirmTarget)}
              >
                {t('settings.plugins.uninstall.confirm')}
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  )
}
