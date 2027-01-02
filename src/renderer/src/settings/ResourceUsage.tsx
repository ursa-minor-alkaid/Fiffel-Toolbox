import { useEffect, useState } from 'react'
import type { ResourceUsage as ResourceUsageData } from '../../../shared/types'
import { useI18n } from '../i18n'
import { formatError } from './controls'

/** 采样间隔（毫秒） */
const SAMPLE_INTERVAL_MS = 2000

export default function ResourceUsage(): JSX.Element {
  const { t } = useI18n()
  const [usage, setUsage] = useState<ResourceUsageData | null>(null)
  const [error, setError] = useState('')

  // 挂载后立即采样一次，之后每 2 秒刷新；卸载后清定时器并忽略迟到响应
  useEffect(() => {
    let alive = true
    const sample = async (): Promise<void> => {
      try {
        const value = await window.fiffel.resourceUsage()
        if (!alive) return
        setUsage(value)
        setError('')
      } catch (err: unknown) {
        if (!alive) return
        setError(formatError(err))
      }
    }
    void sample()
    const timer = window.setInterval(() => void sample(), SAMPLE_INTERVAL_MS)
    return () => {
      alive = false
      window.clearInterval(timer)
    }
  }, [])

  const appShare = usage ? Math.min(100, Math.max(0, usage.memoryPercent)) : 0
  const percentText = usage ? (Math.round(appShare * 10) / 10).toString() : '0'

  return (
    <>
      {error && !usage && (
        <div className="banner" role="alert">
          {t('settings.diagnostics.usage.error', { error })}
        </div>
      )}
      <div className="set-row" data-setting="diagnostics-resource-usage">
        <span className="set-row-text">
          <span className="set-row-title">{t('settings.diagnostics.usage.title')}</span>
          <span className="set-row-desc">{t('settings.diagnostics.usage.desc')}</span>
        </span>
      </div>
      {usage === null ? (
        error ? null : <p className="set-note">{t('settings.diagnostics.usage.loading')}</p>
      ) : (
        <div className="set-usage">
          <div
            className="set-usage-bar"
            role="img"
            aria-label={t('settings.diagnostics.usage.barAria')}
          >
            {appShare > 0 && (
              <span className="set-usage-bar-app" style={{ width: `${appShare}%` }} />
            )}
          </div>
          <span className="set-usage-percent">{percentText}%</span>
        </div>
      )}
    </>
  )
}
