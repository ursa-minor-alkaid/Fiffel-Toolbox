import { useEffect, useState } from 'react'
import { useI18n } from '../../i18n'
import { Switch, formatError } from '../controls'
import ResourceUsage from '../ResourceUsage'
import { RestartBadge, markRestartRequired, useRestartRequired } from '../restart'

export default function Diagnostics(): JSX.Element {
  const { t } = useI18n()
  const restartRequired = useRestartRequired()
  const [hardwareAcceleration, setHardwareAcceleration] = useState(false)
  const [hardwareReady, setHardwareReady] = useState(false)
  const [hardwarePending, setHardwarePending] = useState(false)
  const [hardwareError, setHardwareError] = useState('')
  const [logsPending, setLogsPending] = useState(false)
  const [logsError, setLogsError] = useState('')

  // 硬件加速以主进程设置为准，读取失败时保持禁用并提示
  useEffect(() => {
    let alive = true
    void window.fiffel
      .getAppSettings()
      .then((settings) => {
        if (!alive) return
        setHardwareAcceleration(settings.hardwareAcceleration)
        setHardwareReady(true)
      })
      .catch((error: unknown) => {
        if (alive) setHardwareError(formatError(error))
      })
    return () => {
      alive = false
    }
  }, [])

  // 不乐观更新：以主进程返回值回填开关状态，成功后标记需重启
  const changeHardwareAcceleration = (next: boolean): void => {
    if (!hardwareReady || hardwarePending) return
    setHardwarePending(true)
    setHardwareError('')
    void window.fiffel
      .updateAppSettings({ hardwareAcceleration: next })
      .then((settings) => {
        setHardwareAcceleration(settings.hardwareAcceleration)
        markRestartRequired()
      })
      .catch((error: unknown) => {
        setHardwareError(formatError(error))
      })
      .finally(() => {
        setHardwarePending(false)
      })
  }

  const openLogs = (): void => {
    if (logsPending) return
    setLogsPending(true)
    setLogsError('')
    void window.fiffel
      .openLogs()
      .catch((error: unknown) => {
        setLogsError(formatError(error))
      })
      .finally(() => {
        setLogsPending(false)
      })
  }

  return (
    <>
      {hardwareError && (
        <div className="banner" role="alert">
          {t('settings.diagnostics.hardwareAcceleration.error', { error: hardwareError })}
        </div>
      )}
      {logsError && (
        <div className="banner" role="alert">
          {t('settings.diagnostics.logs.error', { error: logsError })}
        </div>
      )}

      <div className="set-group">
        <ResourceUsage />
      </div>

      <div className="set-group">
        <div className="set-row" data-setting="diagnostics-hardware-acceleration">
          <span className="set-row-text">
            <span className="set-row-title">
              {t('settings.diagnostics.hardwareAcceleration.title')}
              {restartRequired && <RestartBadge />}
            </span>
            <span className="set-row-desc">
              {t('settings.diagnostics.hardwareAcceleration.desc')}
            </span>
          </span>
          <span className="set-row-control">
            <Switch
              checked={hardwareAcceleration}
              disabled={!hardwareReady || hardwarePending}
              onChange={changeHardwareAcceleration}
              label={t('settings.diagnostics.hardwareAcceleration.title')}
            />
          </span>
        </div>
        <span className="set-divider" aria-hidden="true" />
        <div className="set-row" data-setting="diagnostics-logs">
          <span className="set-row-text">
            <span className="set-row-title">{t('settings.diagnostics.logs.title')}</span>
            <span className="set-row-desc">{t('settings.diagnostics.logs.desc')}</span>
          </span>
          <span className="set-row-control">
            <button type="button" className="ghost" disabled={logsPending} onClick={openLogs}>
              {t('settings.diagnostics.logs.open')}
            </button>
          </span>
        </div>
      </div>
    </>
  )
}
