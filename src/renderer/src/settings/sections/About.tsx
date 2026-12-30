import { useEffect, useState } from 'react'
import type { AppInfo, UpdateState } from '../../../../shared/types'
import { formatError } from '../controls'

function platformLabel(platform: string): string {
  switch (platform) {
    case 'win32':
      return 'Windows'
    case 'darwin':
      return 'macOS'
    case 'linux':
      return 'Linux'
    default:
      return platform
  }
}

function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 MB'
  const mb = bytes / (1024 * 1024)
  if (mb >= 1024) return `${(mb / 1024).toFixed(2)} GB`
  return `${mb.toFixed(1)} MB`
}

function updateStatusText(update: UpdateState | null, currentVersion: string): string {
  if (!update || update.phase === 'idle') return '点击右侧按钮检查是否有新版本'
  switch (update.phase) {
    case 'unsupported':
      return update.error ?? '当前平台暂不支持自动更新'
    case 'checking':
      return '正在检查更新…'
    case 'up-to-date':
      return currentVersion ? `当前已是最新版本（版本 ${currentVersion}）` : '当前已是最新版本'
    case 'available':
      return `发现新版本 ${update.version ?? ''}${currentVersion ? `，当前版本 ${currentVersion}` : ''}`
    case 'downloading': {
      const total = update.total > 0 ? ` / ${formatBytes(update.total)}` : ''
      return `正在下载新版本 ${update.version ?? ''}：${Math.round(update.percent)}%（${formatBytes(update.transferred)}${total}）`
    }
    case 'downloaded':
      return `新版本 ${update.version ?? ''} 已下载，正在开始安装…`
    case 'installing':
      return `正在安装新版本 ${update.version ?? ''}，应用即将重启…`
    case 'error':
      if (update.failedAt === 'download') return `下载新版本 ${update.version ?? ''} 失败`
      if (update.failedAt === 'install') return `安装新版本 ${update.version ?? ''} 失败`
      return '检查更新失败'
  }
}

export default function About(): JSX.Element {
  const [info, setInfo] = useState<AppInfo | null>(null)
  const [infoError, setInfoError] = useState('')
  const [update, setUpdate] = useState<UpdateState | null>(null)
  const [actionError, setActionError] = useState('')
  const [dismissedError, setDismissedError] = useState('')
  const [checkPending, setCheckPending] = useState(false)
  const [startPending, setStartPending] = useState(false)
  const [promptOpen, setPromptOpen] = useState(false)

  const updateError = update?.phase === 'error' && update.error ? update.error : ''
  const errorText = actionError || updateError
  const showErrorModal = Boolean(errorText) && dismissedError !== errorText

  useEffect(() => {
    if (!errorText) setDismissedError('')
  }, [errorText])

  useEffect(() => {
    let alive = true
    void window.fiffel
      .appInfo()
      .then((value) => {
        if (alive) setInfo(value)
      })
      .catch((error: unknown) => {
        if (alive) setInfoError(formatError(error))
      })
    return () => {
      alive = false
    }
  }, [])

  // 进入关于页时读取主进程持有的更新状态并订阅后续变化，不自动检查
  useEffect(() => {
    let alive = true
    const off = window.fiffel.onUpdateState((next) => {
      if (alive) setUpdate(next)
    })
    void window.fiffel
      .getUpdateState()
      .then((current) => {
        if (alive) setUpdate(current)
      })
      .catch((error: unknown) => {
        if (alive) setActionError(formatError(error))
      })
    return () => {
      alive = false
      off()
    }
  }, [])

  // 更新弹窗打开期间支持 Esc 关闭
  useEffect(() => {
    if (!promptOpen && !showErrorModal) return
    const onKeyDown = (event: KeyboardEvent): void => {
      if (event.key !== 'Escape') return
      if (promptOpen) setPromptOpen(false)
      if (showErrorModal) setDismissedError(errorText)
    }
    document.addEventListener('keydown', onKeyDown)
    return () => document.removeEventListener('keydown', onKeyDown)
  }, [promptOpen, showErrorModal, errorText])

  const closeErrorModal = (): void => {
    setDismissedError(errorText)
  }

  const runCheck = (): void => {
    if (checkPending || startPending) return
    setDismissedError('')
    setActionError('')
    setCheckPending(true)
    void window.fiffel
      .checkForUpdates()
      .then((next) => {
        setUpdate(next)
        if (next.phase === 'available') setPromptOpen(true)
      })
      .catch((error: unknown) => setActionError(formatError(error)))
      .finally(() => setCheckPending(false))
  }

  const runStart = (): void => {
    if (startPending) return
    setPromptOpen(false)
    setDismissedError('')
    setActionError('')
    setStartPending(true)
    void window.fiffel
      .startUpdate()
      .then((next) => setUpdate(next))
      .catch((error: unknown) => setActionError(formatError(error)))
      .finally(() => setStartPending(false))
  }

  const renderUpdateAction = (): JSX.Element => {
    if (!update) {
      return (
        <button type="button" className="ghost" disabled>
          检查更新
        </button>
      )
    }
    switch (update.phase) {
      case 'unsupported':
        return (
          <button type="button" className="ghost" disabled>
            检查更新
          </button>
        )
      case 'checking':
        return (
          <button type="button" className="ghost" disabled>
            检查中…
          </button>
        )
      case 'available':
        return (
          <button type="button" className="primary" onClick={() => setPromptOpen(true)}>
            安装更新
          </button>
        )
      case 'downloading':
        return (
          <button type="button" className="ghost" disabled>
            下载中 {Math.round(update.percent)}%
          </button>
        )
      case 'downloaded':
      case 'installing':
        return (
          <button type="button" className="primary" disabled>
            正在安装…
          </button>
        )
      case 'error':
        if (update.version && update.failedAt !== 'check') {
          return (
            <button
              type="button"
              className="primary"
              disabled={startPending}
              onClick={runStart}
            >
              {startPending ? '正在重试…' : '重试更新'}
            </button>
          )
        }
        return (
          <button type="button" className="ghost" disabled={checkPending} onClick={runCheck}>
            {checkPending ? '检查中…' : '检查更新'}
          </button>
        )
      default:
        return (
          <button type="button" className="ghost" disabled={checkPending} onClick={runCheck}>
            {checkPending ? '检查中…' : '检查更新'}
          </button>
        )
    }
  }

  return (
    <>
      {infoError && (
        <div className="banner" role="alert">
          读取应用信息失败：{infoError}
        </div>
      )}
      {showErrorModal && (
        <div
          className="modal-backdrop"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget) closeErrorModal()
          }}
        >
          <div
            className="modal"
            role="alertdialog"
            aria-modal="true"
            aria-labelledby="settings-update-error-title"
          >
            <div className="modal-title" id="settings-update-error-title">
              更新失败
            </div>
            <p className="set-note set-update-error-text">{errorText}</p>
            <div className="set-modal-actions">
              <button type="button" className="primary" autoFocus onClick={closeErrorModal}>
                关闭
              </button>
            </div>
          </div>
        </div>
      )}

      <div className="set-group">
        <div className="set-row">
          <span className="set-row-text">
            <span className="set-row-title">{info?.name ?? 'Fiffel'}</span>
            <span className="set-row-desc">
              {info
                ? `版本 ${info.version}`
                : infoError
                  ? '版本未知'
                  : '正在读取应用信息…'}
            </span>
          </span>
        </div>
        <span className="set-divider" aria-hidden="true" />
        <div className="set-row">
          <span className="set-row-text">
            <span className="set-row-title">检查更新</span>
            <span className="set-row-desc">{updateStatusText(update, info?.version ?? '')}</span>
            {update?.phase === 'downloading' && (
              <span
                className="set-update-progress"
                role="progressbar"
                aria-valuemin={0}
                aria-valuemax={100}
                aria-valuenow={Math.round(update.percent)}
                aria-label="更新下载进度"
              >
                <span
                  className="set-update-progress-bar"
                  style={{ width: `${update.percent}%` }}
                />
              </span>
            )}
          </span>
          <span className="set-row-control">{renderUpdateAction()}</span>
        </div>
        <span className="set-divider" aria-hidden="true" />
        <div className="set-row">
          <span className="set-row-text">
            <span className="set-row-title">运行环境</span>
            <span className="set-row-desc">
              {info
                ? `Electron ${info.electron} · Chromium ${info.chrome} · Node ${info.node} · 平台 ${platformLabel(info.platform)}`
                : '—'}
            </span>
          </span>
        </div>
        {info?.license ? (
          <>
            <span className="set-divider" aria-hidden="true" />
            <details className="set-license">
              <summary>许可证</summary>
              <pre className="set-license-text">{info.license}</pre>
            </details>
          </>
        ) : null}
      </div>

      {promptOpen && (
        <div
          className="modal-backdrop"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget) setPromptOpen(false)
          }}
        >
          <div
            className="modal"
            role="dialog"
            aria-modal="true"
            aria-labelledby="settings-update-title"
          >
            <div className="modal-title" id="settings-update-title">
              发现新版本
            </div>
            <p className="set-note">
              是否需要安装更新？点击“需要”后将自动下载并安装，安装完成后应用会自动重启。
            </p>
            <div className="set-update-versions">
              <span className="set-update-label">最新版本</span>
              <span className="set-update-value">{update?.version ?? '未知'}</span>
              <span className="set-update-label">当前版本</span>
              <span className="set-update-value">{info?.version ?? '未知'}</span>
            </div>
            <div className="set-modal-actions">
              <button type="button" className="ghost" autoFocus onClick={() => setPromptOpen(false)}>
                不需要
              </button>
              <button
                type="button"
                className="primary"
                disabled={startPending}
                onClick={runStart}
              >
                需要
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  )
}
