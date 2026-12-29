import { Component, useEffect, useState } from 'react'
import type { ComponentType, KeyboardEvent as ReactKeyboardEvent, ReactNode } from 'react'
import type { PluginListEntry } from '../../../../shared/types'
import { PluginIconView } from '../../plugin-icon'
import { loadPluginSettingsPanel } from '../../plugin-runtime'
import { Switch, formatError } from '../controls'
import {
  SKIN_CATEGORIES,
  skinCategoryOf,
  sortSkinsInCategory,
  type SkinCategoryId
} from '../skin-categories'

export interface PluginsSectionProps {
  plugins: PluginListEntry[]
}

interface PanelBoundaryProps {
  children: ReactNode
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
          设置面板渲染失败：{this.state.error.message}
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
  const [Panel, setPanel] = useState<ComponentType | null>(null)
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    let alive = true
    setPanel(null)
    setError('')
    setLoading(true)
    void loadPluginSettingsPanel(entry)
      .then((component) => {
        if (!alive) return
        if (component) {
          setPanel(() => component)
        } else {
          setError('插件未导出设置面板')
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

  if (error) {
    return (
      <div className="banner" role="alert">
        设置面板加载失败：{error}
      </div>
    )
  }
  if (loading || !Panel) {
    return <p className="set-note">正在加载设置面板…</p>
  }
  return (
    <PanelBoundary>
      <Panel />
    </PanelBoundary>
  )
}

export default function Plugins({ plugins }: PluginsSectionProps): JSX.Element {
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

  const refresh = (): Promise<void> =>
    window.fiffel.listPlugins().then((next: PluginListEntry[]) => {
      setList(next)
    })

  const toggleEnabled = (entry: PluginListEntry, enabled: boolean): void => {
    if (busy) return
    setBusy(entry.id)
    setError('')
    void window.fiffel
      .setPluginEnabled(entry.id, enabled)
      .then(() => refresh())
      .catch((reason: unknown) => {
        setError(`${entry.name}：${formatError(reason)}`)
        // 启用失败时刷新列表以展示失败状态与错误摘要
        void refresh().catch(() => undefined)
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
        setError(`${entry.name}：${formatError(reason)}`)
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
        setError(`${entry.name}：${formatError(reason)}`)
        setConfirmTarget(null)
      })
      .finally(() => {
        setBusy(null)
      })
  }

  const renderPluginRows = (items: PluginListEntry[], emptyText: string): JSX.Element =>
    items.length === 0 ? (
      <p className="set-empty">{emptyText}</p>
    ) : (
      <>
        {items.map((plugin, index) => {
          const isUser = plugin.source === 'user'
          const pending = busy !== null
          const detail = [
            plugin.description ?? '',
            plugin.version ? `v${plugin.version}` : '',
            isUser ? '用户插件' : '内置插件'
          ]
            .filter(Boolean)
            .join(' · ')
          return (
            <div key={plugin.id}>
              {index > 0 && <span className="set-divider" aria-hidden="true" />}
              <div className="set-row">
                <span className="set-row-text">
                  <span className="set-row-title">
                    <span className="set-tool-icon" aria-hidden="true">
                      {plugin.icon ? (
                        <PluginIconView icon={plugin.icon} size={14} />
                      ) : (
                        plugin.name.slice(0, 1)
                      )}
                    </span>
                    {plugin.name}
                  </span>
                  <span className="set-row-desc">{detail || '本地插件'}</span>
                  {plugin.status === 'failed' && (
                    <span className="set-row-desc" role="alert">
                      运行失败：{plugin.error || '插件进程未启动'}
                    </span>
                  )}
                </span>
                <span className="set-row-control">
                  <button
                    type="button"
                    className="ghost"
                    disabled={pending}
                    onClick={() => reload(plugin)}
                  >
                    重新加载
                  </button>
                  {isUser && (
                    <button
                      type="button"
                      className="ghost"
                      disabled={pending}
                      onClick={() => setConfirmTarget(plugin)}
                    >
                      卸载…
                    </button>
                  )}
                  <Switch
                    checked={plugin.enabled}
                    disabled={pending}
                    onChange={(next) => toggleEnabled(plugin, next)}
                    label={`${plugin.name} 启用`}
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
            <span className="set-row-title">{plugin.settings?.title ?? plugin.name}</span>
          </span>
        </div>
        <PluginSettingsPanel entry={plugin} />
      </div>
    ))
  }

  const toolPlugins = list.filter((plugin) => plugin.kind !== 'skin')
  const skinPlugins = list.filter((plugin) => plugin.kind === 'skin')
  const currentCategory =
    SKIN_CATEGORIES.find((item) => item.id === skinCategory) ?? SKIN_CATEGORIES[0]
  const visibleSkins = sortSkinsInCategory(skinPlugins, currentCategory.id)

  const handleSkinCategoryKeyDown = (event: ReactKeyboardEvent<HTMLDivElement>): void => {
    const tabs = Array.from(event.currentTarget.querySelectorAll<HTMLButtonElement>('[role="tab"]'))
    const focusedIndex = tabs.indexOf(event.target as HTMLButtonElement)
    const selectedIndex = SKIN_CATEGORIES.findIndex((item) => item.id === currentCategory.id)
    const index = focusedIndex >= 0 ? focusedIndex : selectedIndex
    let nextIndex = index
    if (event.key === 'ArrowRight') nextIndex = (index + 1) % SKIN_CATEGORIES.length
    else if (event.key === 'ArrowLeft')
      nextIndex = (index - 1 + SKIN_CATEGORIES.length) % SKIN_CATEGORIES.length
    else if (event.key === 'Home') nextIndex = 0
    else if (event.key === 'End') nextIndex = SKIN_CATEGORIES.length - 1
    else return

    event.preventDefault()
    const nextCategory = SKIN_CATEGORIES[nextIndex]
    setSkinCategory(nextCategory.id)
    tabs[nextIndex]?.focus()
  }

  return (
    <>
      {error && (
        <div className="banner" role="alert">
          插件操作失败：{error}
        </div>
      )}

      <section className="set-block" aria-labelledby="plugin-block-tools">
        <header className="set-block-head">
          <h3 className="set-block-title" id="plugin-block-tools">
            工具插件
          </h3>
          <p className="set-block-desc">管理工具插件的启用、重载与设置</p>
        </header>

        <div className="set-group">{renderPluginRows(toolPlugins, '未发现工具插件')}</div>

        {renderPanels(toolPlugins)}
      </section>

      <section className="set-block" aria-labelledby="plugin-block-skins">
        <header className="set-block-head">
          <h3 className="set-block-title" id="plugin-block-skins">
            皮肤插件
          </h3>
          <p className="set-block-desc">按浅色、深色与风格管理皮肤插件的启用与重载</p>
        </header>

        <div className="set-group">
          <div className="set-row">
            <span className="set-row-text">
              <span className="set-row-title">皮肤分类</span>
              <span className="set-row-desc">与外观中的皮肤分类一致</span>
            </span>
            <span className="set-row-control skin-category-control">
              <div
                className="segmented skin-category-tabs"
                role="tablist"
                aria-label="皮肤插件分类"
                onKeyDown={handleSkinCategoryKeyDown}
              >
                {SKIN_CATEGORIES.map((category) => {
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
                <span className="skin-category-current">共 {visibleSkins.length} 个皮肤插件</span>
              </div>
              {renderPluginRows(visibleSkins, '该分类暂无皮肤插件')}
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
              卸载插件
            </div>
            <p className="set-note">
              确定要卸载 {confirmTarget.name} 吗？插件目录会被删除，无法恢复。
            </p>
            <div className="set-modal-actions">
              <button
                type="button"
                className="ghost"
                autoFocus
                onClick={() => setConfirmTarget(null)}
              >
                取消
              </button>
              <button
                type="button"
                className="primary"
                disabled={busy !== null}
                onClick={() => uninstall(confirmTarget)}
              >
                确认卸载
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  )
}
