import { useEffect, useState } from 'react'
import { ChevronDown } from 'lucide-react'
import type { AppInfo, UpdateProxyMode, UpdateState } from '../../../../shared/types'
import { useI18n, type Translate } from '../../i18n'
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

function updateStatusText(
  t: Translate,
  update: UpdateState | null,
  currentVersion: string
): string {
  if (!update || update.phase === 'idle') return t('settings.about.update.idle')
  switch (update.phase) {
    case 'unsupported':
      return update.error ?? t('settings.about.update.unsupported')
    case 'checking':
      return t('settings.about.update.checking')
    case 'up-to-date':
      return currentVersion
        ? t('settings.about.update.upToDateVersion', { version: currentVersion })
        : t('settings.about.update.upToDate')
    case 'available':
      return currentVersion
        ? t('settings.about.update.availableWithCurrent', {
            version: update.version ?? '',
            current: currentVersion
          })
        : t('settings.about.update.available', { version: update.version ?? '' })
    case 'downloading': {
      const total = update.total > 0 ? ` / ${formatBytes(update.total)}` : ''
      return t('settings.about.update.downloading', {
        version: update.version ?? '',
        percent: Math.round(update.percent),
        transferred: formatBytes(update.transferred),
        total
      })
    }
    case 'downloaded':
      return t('settings.about.update.downloaded', { version: update.version ?? '' })
    case 'installing':
      return t('settings.about.update.installing', { version: update.version ?? '' })
    case 'error':
      if (update.failedAt === 'download') {
        return t('settings.about.update.downloadFailed', { version: update.version ?? '' })
      }
      if (update.failedAt === 'install') {
        return t('settings.about.update.installFailed', { version: update.version ?? '' })
      }
      return t('settings.about.update.checkFailed')
  }
}

export default function About(): JSX.Element {
  const { t } = useI18n()
  const [info, setInfo] = useState<AppInfo | null>(null)
  const [infoError, setInfoError] = useState('')
  const [update, setUpdate] = useState<UpdateState | null>(null)
  const [actionError, setActionError] = useState('')
  const [dismissedError, setDismissedError] = useState('')
  const [checkPending, setCheckPending] = useState(false)
  const [startPending, setStartPending] = useState(false)
  const [promptOpen, setPromptOpen] = useState(false)
  const [licenseOpen, setLicenseOpen] = useState(false)
  const [proxyMode, setProxyMode] = useState<UpdateProxyMode>('system')
  const [proxyUrl, setProxyUrl] = useState('')
  const [savedProxyUrl, setSavedProxyUrl] = useState('')
  const [proxyReady, setProxyReady] = useState(false)
  const [proxyPending, setProxyPending] = useState(false)
  const [proxyError, setProxyError] = useState('')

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

  // 更新代理设置以主进程为准，读取失败时禁用控件并提示
  useEffect(() => {
    let alive = true
    void window.fiffel
      .getAppSettings()
      .then((settings) => {
        if (!alive) return
        setProxyMode(settings.updateProxyMode)
        setProxyUrl(settings.updateProxyUrl)
        setSavedProxyUrl(settings.updateProxyUrl)
        setProxyReady(true)
      })
      .catch((error: unknown) => {
        if (alive) setProxyError(formatError(error))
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

  const changeProxyMode = (next: UpdateProxyMode): void => {
    if (!proxyReady || proxyPending) return
    setProxyPending(true)
    setProxyError('')
    void window.fiffel
      .updateAppSettings({ updateProxyMode: next })
      .then((settings) => {
        setProxyMode(settings.updateProxyMode)
        setProxyUrl(settings.updateProxyUrl)
        setSavedProxyUrl(settings.updateProxyUrl)
      })
      .catch((error: unknown) => setProxyError(formatError(error)))
      .finally(() => setProxyPending(false))
  }

  const commitProxyUrl = (): void => {
    if (!proxyReady || proxyPending) return
    const next = proxyUrl.trim()
    if (next === savedProxyUrl) {
      if (next !== proxyUrl) setProxyUrl(next)
      return
    }
    setProxyPending(true)
    setProxyError('')
    void window.fiffel
      .updateAppSettings({ updateProxyUrl: next })
      .then((settings) => {
        setProxyMode(settings.updateProxyMode)
        setProxyUrl(settings.updateProxyUrl)
        setSavedProxyUrl(settings.updateProxyUrl)
      })
      .catch((error: unknown) => setProxyError(formatError(error)))
      .finally(() => setProxyPending(false))
  }

  const renderUpdateAction = (): JSX.Element => {
    if (!update) {
      return (
        <button type="button" className="ghost" disabled>
          {t('settings.about.checkUpdate')}
        </button>
      )
    }
    switch (update.phase) {
      case 'unsupported':
        return (
          <button type="button" className="ghost" disabled>
            {t('settings.about.checkUpdate')}
          </button>
        )
      case 'checking':
        return (
          <button type="button" className="ghost" disabled>
            {t('settings.about.checking')}
          </button>
        )
      case 'available':
        return (
          <button type="button" className="primary" onClick={() => setPromptOpen(true)}>
            {t('settings.about.installUpdate')}
          </button>
        )
      case 'downloading':
        return (
          <button type="button" className="ghost" disabled>
            {t('settings.about.downloading', { percent: Math.round(update.percent) })}
          </button>
        )
      case 'downloaded':
      case 'installing':
        return (
          <button type="button" className="primary" disabled>
            {t('settings.about.installing')}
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
              {startPending ? t('settings.about.retrying') : t('settings.about.retryUpdate')}
            </button>
          )
        }
        return (
          <button type="button" className="ghost" disabled={checkPending} onClick={runCheck}>
            {checkPending ? t('settings.about.checking') : t('settings.about.checkUpdate')}
          </button>
        )
      default:
        return (
          <button type="button" className="ghost" disabled={checkPending} onClick={runCheck}>
            {checkPending ? t('settings.about.checking') : t('settings.about.checkUpdate')}
          </button>
        )
    }
  }

  return (
    <>
      {infoError && (
        <div className="banner" role="alert">
          {t('settings.about.infoError', { error: infoError })}
        </div>
      )}
      {proxyError && (
        <div className="banner" role="alert">
          {t('settings.about.proxy.error', { error: proxyError })}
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
              {t('settings.about.updateErrorTitle')}
            </div>
            <p className="set-note set-update-error-text">{errorText}</p>
            <div className="set-modal-actions">
              <button type="button" className="primary" autoFocus onClick={closeErrorModal}>
                {t('settings.common.close')}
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
                ? t('settings.about.version', { version: info.version })
                : infoError
                  ? t('settings.about.versionUnknown')
                  : t('settings.about.versionLoading')}
            </span>
          </span>
        </div>
        <span className="set-divider" aria-hidden="true" />
        <div className="set-row">
          <span className="set-row-text">
            <span className="set-row-title">{t('settings.about.checkUpdate')}</span>
            <span className="set-row-desc">
              {updateStatusText(t, update, info?.version ?? '')}
            </span>
            {update?.phase === 'downloading' && (
              <span
                className="set-update-progress"
                role="progressbar"
                aria-valuemin={0}
                aria-valuemax={100}
                aria-valuenow={Math.round(update.percent)}
                aria-label={t('settings.about.progressAria')}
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
            <span className="set-row-title">{t('settings.about.proxy.title')}</span>
            <span className="set-row-desc">{t('settings.about.proxy.desc')}</span>
          </span>
          <span className="set-row-control">
            <span className="set-select-wrap">
              <select
                className="set-select"
                value={proxyMode}
                aria-label={t('settings.about.proxy.title')}
                disabled={!proxyReady || proxyPending}
                onChange={(event) => changeProxyMode(event.target.value as UpdateProxyMode)}
              >
                <option value="system">{t('settings.about.proxy.system')}</option>
                <option value="manual">{t('settings.about.proxy.manual')}</option>
                <option value="direct">{t('settings.about.proxy.direct')}</option>
              </select>
              <ChevronDown
                className="set-select-arrow"
                size={14}
                strokeWidth={1.75}
                aria-hidden="true"
              />
            </span>
          </span>
        </div>
        {proxyMode === 'manual' && (
          <>
            <span className="set-divider" aria-hidden="true" />
            <div className="set-row">
              <span className="set-row-text">
                <span className="set-row-title">{t('settings.about.proxy.urlTitle')}</span>
                <span className="set-row-desc">{t('settings.about.proxy.urlDesc')}</span>
              </span>
              <span className="set-row-control">
                <input
                  type="text"
                  className="set-proxy-input"
                  value={proxyUrl}
                  placeholder={t('settings.about.proxy.urlPlaceholder')}
                  aria-label={t('settings.about.proxy.urlTitle')}
                  spellCheck={false}
                  disabled={!proxyReady || proxyPending}
                  onChange={(event) => setProxyUrl(event.target.value)}
                  onBlur={commitProxyUrl}
                  onKeyDown={(event) => {
                    if (event.key === 'Enter') event.currentTarget.blur()
                  }}
                />
              </span>
            </div>
          </>
        )}
        <span className="set-divider" aria-hidden="true" />
        <div className="set-row">
          <span className="set-row-text">
            <span className="set-row-title">{t('settings.about.environment')}</span>
            <span className="set-row-desc">
              {info
                ? t('settings.about.envLine', {
                    electron: info.electron,
                    chrome: info.chrome,
                    node: info.node,
                    platform: platformLabel(info.platform)
                  })
                : '—'}
            </span>
          </span>
        </div>
        {info?.license ? (
          <>
            <span className="set-divider" aria-hidden="true" />
            <div className="set-row">
              <span className="set-row-text">
                <span className="set-row-title">{t('settings.about.license')}</span>
              </span>
              <span className="set-row-control">
                <button
                  type="button"
                  className="ghost"
                  aria-expanded={licenseOpen}
                  aria-controls="settings-license-text"
                  onClick={() => setLicenseOpen((open) => !open)}
                >
                  {licenseOpen
                    ? t('settings.about.licenseCollapse')
                    : t('settings.about.licenseExpand')}
                </button>
              </span>
            </div>
            {licenseOpen && (
              <pre className="set-license-text" id="settings-license-text">
                {info.license}
              </pre>
            )}
          </>
        ) : null}
        <span className="set-divider" aria-hidden="true" />
        <div className="set-row">
          <span className="set-row-text">
            <span className="set-row-title">{t('settings.about.restrictions')}</span>
            <span className="set-row-desc">{t('settings.about.restrictionsText')}</span>
          </span>
        </div>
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
              {t('settings.about.prompt.title')}
            </div>
            <p className="set-note">{t('settings.about.prompt.message')}</p>
            <div className="set-update-versions">
              <span className="set-update-label">{t('settings.about.prompt.latest')}</span>
              <span className="set-update-value">
                {update?.version ?? t('settings.about.prompt.unknown')}
              </span>
              <span className="set-update-label">{t('settings.about.prompt.current')}</span>
              <span className="set-update-value">
                {info?.version ?? t('settings.about.prompt.unknown')}
              </span>
            </div>
            <div className="set-modal-actions">
              <button type="button" className="ghost" autoFocus onClick={() => setPromptOpen(false)}>
                {t('settings.about.prompt.decline')}
              </button>
              <button
                type="button"
                className="primary"
                disabled={startPending}
                onClick={runStart}
              >
                {t('settings.about.prompt.accept')}
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  )
}
