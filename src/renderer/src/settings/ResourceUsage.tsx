import { useEffect, useState } from 'react'
import type {
  ResourceProcessEntry,
  ResourceProcessType,
  ResourceUsage as ResourceUsageData
} from '../../../shared/types'
import { useI18n, type MessageKey } from '../i18n'
import { formatError } from './controls'

/** 采样间隔（毫秒） */
const SAMPLE_INTERVAL_MS = 2000
/** 走势图保留的样本数，约 60 秒 */
const HISTORY_LIMIT = 30
/** GPU 内存走势的纵向下限（8 MB） */
const GPU_MEMORY_FLOOR = 8 * 1024 * 1024

/** 进程图例的固定顺序 */
const TYPE_ORDER: ResourceProcessType[] = ['main', 'gpu', 'renderer', 'utility', 'other']

/** 进程类型到文案键的映射 */
const TYPE_LABEL_KEYS: Record<ResourceProcessType, MessageKey> = {
  main: 'settings.diagnostics.usage.type.main',
  gpu: 'settings.diagnostics.usage.type.gpu',
  renderer: 'settings.diagnostics.usage.type.renderer',
  utility: 'settings.diagnostics.usage.type.utility',
  other: 'settings.diagnostics.usage.type.other'
}

/** 一次采样：CPU 占比与 GPU 进程的内存、CPU */
interface UsageSample {
  cpu: number
  gpuMemory: number
  gpuCpu: number
}

/** 走势图几何：少于 2 个样本时 ready 为假，只画基线 */
interface SeriesGeometry {
  ready: boolean
  linePoints: string
  areaPath: string
}

function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B'
  if (bytes < 1024) return `${Math.round(bytes)} B`
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`
  if (bytes < 1024 * 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)} MB`
  return `${(bytes / (1024 * 1024 * 1024)).toFixed(2)} GB`
}

/** 百分比取一位小数，整数时去掉多余的 .0 */
function formatPercent(value: number): string {
  if (!Number.isFinite(value) || value <= 0) return '0'
  const fixed = value.toFixed(1)
  return fixed.endsWith('.0') ? fixed.slice(0, -2) : fixed
}

/** 把样本值映射到 120×32 的折线与面积路径，纵向按 scaleMax 缩放 */
function buildSeries(values: number[], scaleMax: number): SeriesGeometry {
  const points = values.map((value, index) => {
    const x = values.length <= 1 ? 0 : (index / (values.length - 1)) * 120
    const ratio = scaleMax > 0 ? Math.min(1, Math.max(0, value / scaleMax)) : 0
    return [x, 32 - ratio * 30] as const
  })
  const ready = points.length >= 2
  const linePoints = points.map(([x, y]) => `${x.toFixed(2)},${y.toFixed(2)}`).join(' ')
  const areaPath = ready
    ? `M 0 32 L ${points.map(([x, y]) => `${x.toFixed(2)} ${y.toFixed(2)}`).join(' L ')} L 120 32 Z`
    : ''
  return { ready, linePoints, areaPath }
}

export default function ResourceUsage(): JSX.Element {
  const { t } = useI18n()
  const [usage, setUsage] = useState<ResourceUsageData | null>(null)
  const [history, setHistory] = useState<UsageSample[]>([])
  const [error, setError] = useState('')

  // 挂载后立即采样一次，之后每 2 秒刷新；卸载后清定时器并忽略迟到响应
  useEffect(() => {
    let alive = true
    const sample = async (): Promise<void> => {
      try {
        const value = await window.fiffel.resourceUsage()
        if (!alive) return
        const gpu = value.processes.find((entry) => entry.type === 'gpu')
        setUsage(value)
        setError('')
        setHistory((prev) =>
          [
            ...prev,
            {
              cpu: value.cpuPercent,
              gpuMemory: gpu ? gpu.memoryBytes : 0,
              gpuCpu: gpu ? gpu.cpuPercent : 0
            }
          ].slice(-HISTORY_LIMIT)
        )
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

  const percentText = usage ? formatPercent(usage.memoryPercent) : '0'
  const cpuText = usage ? formatPercent(usage.cpuPercent) : '0'
  const appShare = usage ? Math.min(100, Math.max(0, usage.memoryPercent)) : 0
  const restBytes = usage ? Math.max(0, usage.systemMemoryBytes - usage.memoryBytes) : 0

  const gpuEntry = usage ? usage.processes.find((entry) => entry.type === 'gpu') : undefined
  const gpuMemory = gpuEntry ? gpuEntry.memoryBytes : 0
  const gpuCpu = gpuEntry ? gpuEntry.cpuPercent : 0

  // CPU 走势：纵向下限 10，向上取整到 10 的倍数
  const cpuPeak = history.reduce((max, item) => Math.max(max, item.cpu), 0)
  const cpuScaleMax = Math.max(10, Math.ceil(cpuPeak / 10) * 10)
  const cpuSeries = buildSeries(
    history.map((item) => item.cpu),
    cpuScaleMax
  )

  // GPU 内存走势：纵向下限 8 MB，按峰值乘 1.15 向上取整到 1 MB
  const gpuPeak = history.reduce((max, item) => Math.max(max, item.gpuMemory), 0)
  const gpuScaleMax = Math.max(
    GPU_MEMORY_FLOOR,
    Math.ceil((gpuPeak * 1.15) / (1024 * 1024)) * 1024 * 1024
  )
  const gpuSeries = buildSeries(
    history.map((item) => item.gpuMemory),
    gpuScaleMax
  )

  const orderedProcesses: ResourceProcessEntry[] = usage
    ? TYPE_ORDER.flatMap((type) => usage.processes.filter((entry) => entry.type === type))
    : []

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
          <div className="set-usage-head">
            <span className="set-usage-label">{t('settings.diagnostics.usage.title')}</span>
            <span className="set-usage-meta">
              {error && (
                <span className="set-usage-error">
                  {t('settings.diagnostics.usage.errorInline', { error })}
                </span>
              )}
              <span className="set-usage-refresh">
                {t('settings.diagnostics.usage.refresh')}
              </span>
            </span>
          </div>
          <div className="set-usage-figure">
            <span className="set-usage-bytes">{formatBytes(usage.memoryBytes)}</span>
            <span className="set-usage-percent">
              {t('settings.diagnostics.usage.systemShare', { percent: percentText })}
            </span>
            <span className="set-usage-cpu">
              {t('settings.diagnostics.usage.cpu', { percent: cpuText, cores: usage.cores })}
            </span>
          </div>
          <div
            className="set-usage-bar"
            role="img"
            aria-label={t('settings.diagnostics.usage.barAria')}
          >
            {appShare > 0 && (
              <span className="set-usage-bar-app" style={{ width: `${appShare}%` }} />
            )}
          </div>
          <div className="set-usage-legend">
            <span className="set-usage-legend-item">
              <span className="set-usage-dot is-app" aria-hidden="true" />
              {t('settings.diagnostics.usage.memoryLabel')}
              <span className="set-usage-legend-value">{formatBytes(usage.memoryBytes)}</span>
            </span>
            <span className="set-usage-legend-item">
              <span className="set-usage-dot is-rest" aria-hidden="true" />
              {t('settings.diagnostics.usage.barRest')}
              <span className="set-usage-legend-value">{formatBytes(restBytes)}</span>
            </span>
          </div>
          <div className="set-usage-charts">
            <div className="set-usage-panel is-cpu">
              <div className="set-usage-panel-head">
                <span className="set-usage-panel-label">
                  {t('settings.diagnostics.usage.cpuLabel')}
                </span>
                <span className="set-usage-panel-value">{`${cpuText}%`}</span>
              </div>
              <span className="set-usage-panel-meta">
                {t('settings.diagnostics.usage.cpu', { percent: cpuText, cores: usage.cores })}
              </span>
              <svg
                className="set-usage-series"
                viewBox="0 0 120 32"
                preserveAspectRatio="none"
                role="img"
                aria-label={t('settings.diagnostics.usage.seriesAria')}
              >
                <line className="set-usage-series-base" x1="0" y1="31.5" x2="120" y2="31.5" />
                {cpuSeries.ready && (
                  <>
                    <path className="set-usage-series-area" d={cpuSeries.areaPath} />
                    <polyline className="set-usage-series-line" points={cpuSeries.linePoints} />
                  </>
                )}
              </svg>
            </div>
            <div className="set-usage-panel is-gpu">
              <div className="set-usage-panel-head">
                <span className="set-usage-panel-label">
                  {t('settings.diagnostics.usage.gpuLabel')}
                </span>
                <span className="set-usage-panel-value">{formatBytes(gpuMemory)}</span>
              </div>
              <span className="set-usage-panel-meta">
                {t('settings.diagnostics.usage.gpuMeta', {
                  memory: formatBytes(gpuMemory),
                  percent: formatPercent(gpuCpu)
                })}
              </span>
              <svg
                className="set-usage-series"
                viewBox="0 0 120 32"
                preserveAspectRatio="none"
                role="img"
                aria-label={t('settings.diagnostics.usage.gpuSeriesAria')}
              >
                <line className="set-usage-series-base" x1="0" y1="31.5" x2="120" y2="31.5" />
                {gpuSeries.ready && (
                  <>
                    <path className="set-usage-series-area" d={gpuSeries.areaPath} />
                    <polyline className="set-usage-series-line" points={gpuSeries.linePoints} />
                  </>
                )}
              </svg>
            </div>
          </div>
          <div
            className="set-usage-processes"
            role="list"
            aria-label={t('settings.diagnostics.usage.legendAria')}
          >
            {orderedProcesses.map((entry) => (
              <span className="set-usage-legend-item" role="listitem" key={entry.type}>
                <span
                  className={`set-usage-dot type-${entry.type}`}
                  aria-hidden="true"
                />
                {entry.type === 'utility'
                  ? t('settings.diagnostics.usage.type.utility', { count: entry.count })
                  : t(TYPE_LABEL_KEYS[entry.type])}
                <span className="set-usage-legend-value">{formatBytes(entry.memoryBytes)}</span>
                <span className="set-usage-legend-value">{`CPU ${formatPercent(entry.cpuPercent)}%`}</span>
              </span>
            ))}
          </div>
        </div>
      )}
    </>
  )
}
