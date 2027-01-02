import { useEffect, useState, useSyncExternalStore } from 'react'
import { useI18n } from '../i18n'
import { formatError } from './controls'

/** 需重启标记：主进程设置已写入但需重启后才生效 */
let restartRequired = false
const listeners = new Set<() => void>()

/** 标记当前会话存在待生效的设置改动 */
export function markRestartRequired(): void {
  if (restartRequired) return
  restartRequired = true
  listeners.forEach((listener) => listener())
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}

function getSnapshot(): boolean {
  return restartRequired
}

/** 订阅需重启标记，供横幅与行内标记共用 */
export function useRestartRequired(): boolean {
  return useSyncExternalStore(subscribe, getSnapshot)
}

export interface RestartConfirmDialogProps {
  open: boolean
  onClose(): void
}

/** 重启确认弹窗：General 的重启行与设置页横幅共用 */
export function RestartConfirmDialog({
  open,
  onClose
}: RestartConfirmDialogProps): JSX.Element | null {
  const { t } = useI18n()
  const [pending, setPending] = useState(false)
  const [error, setError] = useState('')

  // 打开期间支持 Esc 关闭，关闭时清掉上一次的失败提示
  useEffect(() => {
    if (!open) return
    const onKeyDown = (event: KeyboardEvent): void => {
      if (event.key === 'Escape') {
        setError('')
        onClose()
      }
    }
    document.addEventListener('keydown', onKeyDown)
    return () => document.removeEventListener('keydown', onKeyDown)
  }, [open, onClose])

  if (!open) return null

  const handleClose = (): void => {
    setError('')
    onClose()
  }

  const handleRestart = (): void => {
    if (pending) return
    setPending(true)
    setError('')
    void window.fiffel
      .restartApp()
      .then(() => {
        handleClose()
      })
      .catch((reason: unknown) => {
        setError(formatError(reason))
      })
      .finally(() => {
        setPending(false)
      })
  }

  return (
    <div
      className="modal-backdrop"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) handleClose()
      }}
    >
      <div
        className="modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby="settings-restart-title"
      >
        <div className="modal-title" id="settings-restart-title">
          {t('settings.general.restart.title')}
        </div>
        {error && (
          <div className="banner" role="alert">
            {t('settings.general.banner.restart', { error })}
          </div>
        )}
        <p className="set-note">{t('settings.general.restart.confirmMessage')}</p>
        <div className="set-modal-actions">
          <button type="button" className="ghost" autoFocus onClick={handleClose}>
            {t('settings.common.cancel')}
          </button>
          <button
            type="button"
            className="primary"
            disabled={pending}
            onClick={handleRestart}
          >
            {t('settings.general.restart.confirm')}
          </button>
        </div>
      </div>
    </div>
  )
}

/** 行标题旁的需重启标记 */
export function RestartBadge(): JSX.Element {
  const { t } = useI18n()
  return <span className="set-restart-badge">{t('settings.restartRequired.badge')}</span>
}

/** 设置页正文顶部的需重启横幅，按钮打开重启确认弹窗 */
export function RestartBanner(): JSX.Element | null {
  const { t } = useI18n()
  const required = useRestartRequired()
  const [confirmOpen, setConfirmOpen] = useState(false)

  if (!required) return null

  return (
    <>
      <div className="set-restart-banner" role="status">
        <span>{t('settings.restartRequired.banner')}</span>
        <button type="button" className="primary" onClick={() => setConfirmOpen(true)}>
          {t('settings.restartRequired.button')}
        </button>
      </div>
      <RestartConfirmDialog open={confirmOpen} onClose={() => setConfirmOpen(false)} />
    </>
  )
}
