import { useEffect, useState, type MouseEvent as ReactMouseEvent } from 'react'
import { useI18n } from './i18n'

/** 标题栏与侧栏顶部共用的双击最大化：窗口按钮、更新角标与折叠按钮不触发 */
export function toggleMaximize(event: ReactMouseEvent<HTMLElement>): void {
  if (
    (event.target as HTMLElement).closest('.titlebar-controls, .titlebar-update, .sidebar-toggle')
  )
    return
  void window.fiffel.windowAction('maximize')
}

interface TitleBarProps {
  title: string
  /** 主进程检测到可用更新（下载或安装中）时为真，标题栏显示角标 */
  updateAvailable?: boolean
  onUpdateClick?: () => void
}

/** 自绘标题栏，替代系统边框，使皮肤可以覆盖整窗 */
export default function TitleBar({
  title,
  updateAvailable = false,
  onUpdateClick
}: TitleBarProps): JSX.Element {
  const { t } = useI18n()
  const [maximized, setMaximized] = useState(false)

  useEffect(() => {
    let alive = true
    const sync = async (): Promise<void> => {
      const state = await window.fiffel.windowState().catch(() => null)
      if (alive && state) setMaximized(state.maximized)
    }
    void sync()
    const off = window.fiffel.onWindowState((state) => setMaximized(state.maximized))
    return () => {
      alive = false
      off()
    }
  }, [])

  return (
    <div className="titlebar" onDoubleClick={toggleMaximize}>
      <span className="titlebar-title">{title}</span>
      {updateAvailable && (
        <button
          type="button"
          className="titlebar-update"
          data-skin-exempt
          title={t('titlebar.updateAvailable')}
          onClick={() => onUpdateClick?.()}
        >
          {t('titlebar.updateAvailable')}
        </button>
      )}
      <div className="titlebar-drag" />
      <div className="titlebar-controls">
        <button
          type="button"
          className="titlebar-btn"
          title={t('titlebar.minimize')}
          aria-label={t('titlebar.minimize')}
          onClick={() => void window.fiffel.windowAction('minimize')}
        >
          <span className="titlebar-glyph minimize" />
        </button>
        <button
          type="button"
          className="titlebar-btn"
          title={maximized ? t('titlebar.restore') : t('titlebar.maximize')}
          aria-label={maximized ? t('titlebar.restore') : t('titlebar.maximize')}
          onClick={() => void window.fiffel.windowAction('maximize')}
        >
          <span className={`titlebar-glyph ${maximized ? 'restore' : 'maximize'}`} />
        </button>
        <button
          type="button"
          className="titlebar-btn close"
          title={t('titlebar.close')}
          aria-label={t('titlebar.close')}
          onClick={() => void window.fiffel.windowAction('close')}
        >
          <span className="titlebar-glyph close" />
        </button>
      </div>
    </div>
  )
}
