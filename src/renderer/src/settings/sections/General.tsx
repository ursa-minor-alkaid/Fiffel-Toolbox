import { useEffect, useState } from 'react'
import type { CloseAction } from '../../../../shared/types'
import { Switch, Segmented, formatError, type SegmentedOption } from '../controls'

const CLOSE_ACTION_OPTIONS: SegmentedOption<CloseAction>[] = [
  { value: 'tray', label: '收到托盘' },
  { value: 'quit', label: '直接退出' }
]

export default function General(): JSX.Element {
  const [loginItem, setLoginItem] = useState(false)
  const [loginReady, setLoginReady] = useState(false)
  const [loginPending, setLoginPending] = useState(false)
  const [loginError, setLoginError] = useState('')

  const [closeAction, setCloseAction] = useState<CloseAction>('tray')
  const [closeReady, setCloseReady] = useState(false)
  const [closePending, setClosePending] = useState(false)
  const [closeError, setCloseError] = useState('')

  const [confirmOpen, setConfirmOpen] = useState(false)
  const [restartPending, setRestartPending] = useState(false)
  const [restartError, setRestartError] = useState('')

  // 读取系统真实的自启状态，失败时显示错误并保持禁用
  useEffect(() => {
    let alive = true
    void window.fiffel
      .getLoginItem()
      .then((state) => {
        if (!alive) return
        setLoginItem(state.openAtLogin)
        setLoginReady(true)
      })
      .catch((error: unknown) => {
        if (!alive) return
        setLoginError(formatError(error))
      })
    return () => {
      alive = false
    }
  }, [])

  // 关闭行为存在主进程，读取失败时整行禁用并提示
  useEffect(() => {
    let alive = true
    void window.fiffel
      .getAppSettings()
      .then((settings) => {
        if (!alive) return
        setCloseAction(settings.closeAction)
        setCloseReady(true)
      })
      .catch((error: unknown) => {
        if (!alive) return
        setCloseError(formatError(error))
      })
    return () => {
      alive = false
    }
  }, [])

  // 重启确认框打开期间支持 Esc 关闭
  useEffect(() => {
    if (!confirmOpen) return
    const onKeyDown = (event: KeyboardEvent): void => {
      if (event.key === 'Escape') setConfirmOpen(false)
    }
    document.addEventListener('keydown', onKeyDown)
    return () => document.removeEventListener('keydown', onKeyDown)
  }, [confirmOpen])

  // 不乐观更新：以主进程返回值回填开关状态
  const changeLoginItem = (next: boolean): void => {
    if (!loginReady || loginPending) return
    setLoginPending(true)
    setLoginError('')
    void window.fiffel
      .setLoginItem(next)
      .then((state) => {
        setLoginItem(state.openAtLogin)
      })
      .catch((error: unknown) => {
        setLoginError(formatError(error))
      })
      .finally(() => {
        setLoginPending(false)
      })
  }

  // 以 updateAppSettings 的返回值回填分段选择
  const changeCloseAction = (next: CloseAction): void => {
    if (!closeReady || closePending) return
    setClosePending(true)
    setCloseError('')
    void window.fiffel
      .updateAppSettings({ closeAction: next })
      .then((settings) => {
        setCloseAction(settings.closeAction)
      })
      .catch((error: unknown) => {
        setCloseError(formatError(error))
      })
      .finally(() => {
        setClosePending(false)
      })
  }

  const handleRestart = (): void => {
    if (restartPending) return
    setRestartPending(true)
    setRestartError('')
    void window.fiffel
      .restartApp()
      .then(() => {
        setConfirmOpen(false)
      })
      .catch((error: unknown) => {
        setRestartError(formatError(error))
        setConfirmOpen(false)
      })
      .finally(() => {
        setRestartPending(false)
      })
  }

  return (
    <>
      {loginError && (
        <div className="banner" role="alert">
          开机自启：{loginError}
        </div>
      )}
      {closeError && (
        <div className="banner" role="alert">
          关闭窗口时：{closeError}
        </div>
      )}
      {restartError && (
        <div className="banner" role="alert">
          重启应用：{restartError}
        </div>
      )}

      <div className="set-group">
        <div className="set-row">
          <span className="set-row-text">
            <span className="set-row-title">开机自启</span>
            <span className="set-row-desc">登录系统后自动启动 Fiffel</span>
          </span>
          <span className="set-row-control">
            <Switch
              checked={loginItem}
              disabled={!loginReady || loginPending}
              onChange={changeLoginItem}
              label="开机自启"
            />
          </span>
        </div>
        <span className="set-divider" aria-hidden="true" />
        <div className="set-row">
          <span className="set-row-text">
            <span className="set-row-title">关闭窗口时</span>
            <span className="set-row-desc">收到托盘可从托盘菜单彻底退出应用</span>
          </span>
          <span className="set-row-control">
            <Segmented
              value={closeAction}
              options={CLOSE_ACTION_OPTIONS}
              onChange={changeCloseAction}
              ariaLabel="关闭窗口时"
              disabled={!closeReady || closePending}
            />
          </span>
        </div>
      </div>

      <div className="set-group">
        <div className="set-row">
          <span className="set-row-text">
            <span className="set-row-title">重启应用</span>
            <span className="set-row-desc">重新启动 Fiffel 以应用设置</span>
          </span>
          <span className="set-row-control">
            <button type="button" className="ghost" onClick={() => setConfirmOpen(true)}>
              重启…
            </button>
          </span>
        </div>
      </div>

      {confirmOpen && (
        <div
          className="modal-backdrop"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget) setConfirmOpen(false)
          }}
        >
          <div
            className="modal"
            role="dialog"
            aria-modal="true"
            aria-labelledby="settings-restart-title"
          >
            <div className="modal-title" id="settings-restart-title">
              重启应用
            </div>
            <p className="set-note">确定要立即重启 Fiffel 吗？未保存的更改可能会丢失。</p>
            <div className="set-modal-actions">
              <button type="button" className="ghost" autoFocus onClick={() => setConfirmOpen(false)}>
                取消
              </button>
              <button
                type="button"
                className="primary"
                disabled={restartPending}
                onClick={handleRestart}
              >
                确认重启
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  )
}
