import { useState } from 'react'
import type { PluginManifest } from '../../../../shared/types'
import { pluginIcon } from '../../icons'
import { Switch } from '../controls'

export interface ToolsSectionProps {
  plugins: PluginManifest[]
  hidden: string[]
  onHiddenChange(ids: string[]): void
  onResetOrder(): void
}

export default function Tools({
  plugins,
  hidden,
  onHiddenChange,
  onResetOrder
}: ToolsSectionProps): JSX.Element {
  const [resetDone, setResetDone] = useState(false)

  const visibleCount = plugins.reduce(
    (count, plugin) => count + (hidden.includes(plugin.id) ? 0 : 1),
    0
  )

  const togglePlugin = (id: string, nextVisible: boolean): void => {
    if (nextVisible) {
      if (!hidden.includes(id)) return
      onHiddenChange(hidden.filter((item) => item !== id))
      return
    }
    if (hidden.includes(id)) return
    onHiddenChange([...hidden, id])
  }

  const handleReset = (): void => {
    onResetOrder()
    setResetDone(true)
  }

  return (
    <>
      <div className="set-group">
        {plugins.length === 0 ? (
          <p className="set-empty">未发现可管理的工具</p>
        ) : (
          plugins.map((plugin, index) => {
            const Icon = pluginIcon(plugin.icon)
            const visible = !hidden.includes(plugin.id)
            const lastVisible = visible && visibleCount <= 1
            const description = plugin.description ?? '本地工具'
            return (
              <div key={plugin.id}>
                {index > 0 && <span className="set-divider" aria-hidden="true" />}
                <div className="set-row">
                  <span className="set-row-text">
                    <span className="set-row-title">
                      <span className="set-tool-icon" aria-hidden="true">
                        {Icon ? (
                          <Icon size={14} strokeWidth={1.75} />
                        ) : (
                          plugin.name.slice(0, 1)
                        )}
                      </span>
                      {plugin.name}
                    </span>
                    <span className="set-row-desc">
                      {lastVisible
                        ? `${description} · 至少保留一个可见工具`
                        : description}
                    </span>
                  </span>
                  <span className="set-row-control">
                    <Switch
                      checked={visible}
                      disabled={lastVisible}
                      onChange={(next) => togglePlugin(plugin.id, next)}
                      label={`${plugin.name} 显示`}
                    />
                  </span>
                </div>
              </div>
            )
          })
        )}
      </div>

      <p className="set-note">在侧边栏拖动条目即可调整顺序</p>

      <div className="set-group">
        <div className="set-row">
          <span className="set-row-text">
            <span className="set-row-title">排序</span>
            <span className="set-row-desc">恢复侧边栏工具的默认排列顺序</span>
          </span>
          <span className="set-row-control">
            {resetDone && (
              <span className="set-note" role="status">
                已恢复默认排序
              </span>
            )}
            <button type="button" className="ghost" onClick={handleReset}>
              恢复默认排序
            </button>
          </span>
        </div>
      </div>
    </>
  )
}
