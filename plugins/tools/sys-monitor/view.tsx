import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { formatSize, formatTime, usePlugin } from '@fiffel/sdk/renderer'
import type {
  SysApp,
  SysDiskSample,
  SysFast,
  SysGpuSample,
  SysNetSample,
  SysSlow,
  SysStatic,
  SysStaticDisk,
  SysStaticGpu,
  SysStaticNet,
  SysTop,
  SysWifi
} from './types'
import './sys-monitor.css'

/** 快档采样间隔（毫秒） */
const FAST_INTERVAL_MS = 1000
/** 慢档采样间隔（毫秒） */
const SLOW_INTERVAL_MS = 3000
/** 曲线保留的样本数，约 60 秒 */
const HISTORY_LIMIT = 60
/** 快档采样过期阈值（毫秒） */
const STALE_MS = 10000
/** 尚无采样数据时的异常提示 */
const NO_SAMPLE_TEXT = '尚无采样数据'
/** 采样过期时的异常提示 */
const STALE_SAMPLE_TEXT = '采样已过期（超过 10 秒未更新）'

type Tone = 'pink' | 'cyan' | 'green' | 'amber' | 'pink-hot'

interface ChartSeries {
  values: number[]
  tone: Tone
}

interface ChartGeometry {
  ready: boolean
  linePoints: string
  areaPath: string
}

interface FastHistorySample {
  cpu: number
  memPct: number
  diskBusy: Record<string, number>
  gpuUtil: Record<string, number>
  netRx: Record<string, number>
  netTx: Record<string, number>
}

interface DiskEntry {
  name: string
  info: SysStaticDisk | null
  sample: SysDiskSample | null
}

interface GpuEntry {
  name: string
  info: SysStaticGpu | null
  sample: SysGpuSample | null
}

interface NetEntry {
  iface: string
  info: SysStaticNet | null
  sample: SysNetSample | null
  wifi: SysWifi | null
  isWifi: boolean
}

interface StatItem {
  label: string
  value: string
}

interface DetailModel {
  title: string
  subtitle: string
  readout: string
  readoutSub: string
  chart: JSX.Element
  stats: StatItem[]
  apps: JSX.Element | null
}

function asArray<T>(value: T[] | null | undefined): T[] {
  return Array.isArray(value) ? value : []
}

function num(value: unknown): number {
  return typeof value === 'number' && Number.isFinite(value) ? value : 0
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value))
}

function errorText(err: unknown): string {
  const raw = err instanceof Error ? err.message : String(err)
  const stripped = raw.replace(/^Error invoking remote method '[^']*':\s*(?:Error:\s*)?/, '').trim()
  return stripped || raw
}

function textOf(value: unknown, fallback = '—'): string {
  if (typeof value !== 'string') return fallback
  const trimmed = value.trim()
  return trimmed || fallback
}

/** 按优先级取第一条非空原因 */
function issueText(...reasons: (string | null | undefined)[]): string {
  for (const reason of reasons) {
    if (typeof reason !== 'string') continue
    const trimmed = reason.trim()
    if (trimmed) return trimmed
  }
  return ''
}

/** 快档基础采样状态：无数据或过期时给出提示，正常时返回空串 */
function sampleFallback(fast: SysFast | null, now: number): string {
  const ts = fast ? num(fast.ts) : 0
  if (ts <= 0) return NO_SAMPLE_TEXT
  return now - ts > STALE_MS ? STALE_SAMPLE_TEXT : ''
}

/** 静态信息里是否为无线网卡 */
function isWirelessType(info: SysStaticNet | null): boolean {
  const typeText = textOf(info?.type, '').toLowerCase()
  return (
    typeText.includes('wireless') ||
    typeText.includes('wifi') ||
    typeText.includes('wi-fi') ||
    typeText.includes('802.11')
  )
}

/** 磁盘异常原因：快档 issues → 静态 issues → 缺少该磁盘采样 → 无数据/过期 */
function diskIssueOf(
  disk: DiskEntry,
  fast: SysFast | null,
  stat: SysStatic | null,
  fallback: string,
  fastReady: boolean
): string {
  const reason = issueText(fast?.issues?.disks, stat?.issues?.disks)
  if (reason) return reason
  if (fastReady && !disk.sample) return '无法读取该磁盘的计数器'
  return fallback
}

/** 网卡异常原因：Wi-Fi / 网络 issues → 缺少速率采样 → 无线连接信息缺失 → 无数据/过期 */
function netIssueOf(
  net: NetEntry,
  fast: SysFast | null,
  slow: SysSlow | null,
  fallback: string,
  fastReady: boolean
): string {
  const reason = issueText(slow?.issues?.wifi, fast?.issues?.net)
  if (reason) return reason
  if (fastReady && !net.sample) return '网络速率采样不可用'
  if (slow !== null && slow.wifi === null && isWirelessType(net.info)) {
    return 'Wi-Fi 连接信息不可用（可能未连接）'
  }
  return fallback
}

/** 显卡异常原因：快档 issues → 静态 issues → 缺少该显卡采样 → 无数据/过期 */
function gpuIssueOf(
  gpu: GpuEntry,
  fast: SysFast | null,
  stat: SysStatic | null,
  fallback: string,
  fastReady: boolean,
  staticGpuNames: string[]
): string {
  const reason = issueText(fast?.issues?.gpu, stat?.issues?.gpu)
  if (reason) return reason
  if (fastReady && !gpu.sample) {
    // 名字对应不上时按静态列表序号兜底，快档同序号有采样就不报
    const index = staticGpuNames.indexOf(gpu.name)
    const sampledByIndex = index >= 0 && index < asArray(fast?.gpu).length
    if (!sampledByIndex) return '显卡采样不可用'
  }
  return fallback
}

function byteText(value: unknown): string {
  const bytes = Math.max(0, num(value))
  // 字节级数值四舍五入，避免速率出现长小数（如 27.397260273972606 B/s）
  return formatSize(bytes < 1024 ? Math.round(bytes) : bytes)
}

function rateText(value: unknown): string {
  return `${byteText(value)}/s`
}

function pctText(value: unknown): string {
  const fixed = clamp(num(value), 0, 100).toFixed(1)
  return `${fixed.endsWith('.0') ? fixed.slice(0, -2) : fixed}%`
}

function countText(value: unknown): string {
  if (typeof value !== 'number' || !Number.isFinite(value) || value < 0) return '—'
  return String(Math.round(value))
}

function speedText(value: unknown, unit: string): string {
  const amount = num(value)
  if (amount <= 0) return '—'
  const fixed = amount.toFixed(1)
  return `${fixed.endsWith('.0') ? fixed.slice(0, -2) : fixed} ${unit}`
}

function uptimeText(value: unknown): string {
  if (typeof value !== 'number' || !Number.isFinite(value) || value < 0) return '—'
  const total = Math.floor(value)
  const days = Math.floor(total / 86400)
  const hours = Math.floor((total % 86400) / 3600)
  const minutes = Math.floor((total % 3600) / 60)
  const seconds = total % 60
  if (days > 0) return `${days} 天 ${hours} 小时`
  if (hours > 0) return `${hours} 小时 ${minutes} 分`
  return `${minutes} 分 ${seconds} 秒`
}

function clockText(value: unknown): string {
  if (typeof value !== 'number' || !Number.isFinite(value) || value <= 0) return '—'
  const date = new Date(value)
  const pad = (n: number): string => String(n).padStart(2, '0')
  return `${pad(date.getHours())}:${pad(date.getMinutes())}:${pad(date.getSeconds())}`
}

/** 百分比纵轴：峰值留出余量并向上取整到 10 的倍数，下限 10，上限 100 */
function scalePercent(values: number[]): number {
  const peak = values.reduce((max, value) => Math.max(max, num(value)), 0)
  return clamp(Math.max(10, Math.ceil((peak * 1.15) / 10) * 10), 10, 100)
}

/** 速率纵轴：按 1024 进制取半步长向上取整，下限 1 KB/s */
function scaleRate(values: number[]): number {
  const peak = values.reduce((max, value) => Math.max(max, num(value)), 0)
  if (peak <= 0) return 1024
  const raw = peak * 1.15
  if (!Number.isFinite(raw)) return peak
  const unit = Math.pow(1024, Math.floor(Math.log(raw) / Math.log(1024)))
  const step = unit / 2
  return Math.max(1024, Math.ceil(raw / step) * step)
}

function buildGeometry(
  values: number[],
  scaleMax: number,
  width: number,
  height: number,
  padTop: number,
  padBottom: number
): ChartGeometry {
  const points = values.map((value, index) => {
    const x = values.length <= 1 ? 0 : (index / (values.length - 1)) * width
    const ratio = scaleMax > 0 ? clamp(num(value) / scaleMax, 0, 1) : 0
    const y = height - padBottom - ratio * (height - padTop - padBottom)
    return [x, y] as const
  })
  const ready = points.length >= 2
  const linePoints = points.map(([x, y]) => `${x.toFixed(2)},${y.toFixed(2)}`).join(' ')
  const baseY = height - padBottom
  const areaPath = ready
    ? `M 0 ${baseY} L ${points.map(([x, y]) => `${x.toFixed(2)} ${y.toFixed(2)}`).join(' L ')} L ${width} ${baseY} Z`
    : ''
  return { ready, linePoints, areaPath }
}

function MiniChart({
  series,
  scaleMax,
  label
}: {
  series: ChartSeries[]
  scaleMax: number
  label: string
}): JSX.Element {
  return (
    <svg
      className="sys-monitor-spark"
      viewBox="0 0 120 32"
      preserveAspectRatio="none"
      role="img"
      aria-label={label}
    >
      {series.map((item, index) => {
        const geo = buildGeometry(item.values, scaleMax, 120, 32, 2, 2)
        if (!geo.ready) return null
        return (
          <g key={index} className={`sys-monitor-tone-${item.tone}`}>
            <path className="sys-monitor-chart-area" d={geo.areaPath} />
            <polyline className="sys-monitor-chart-line" points={geo.linePoints} />
          </g>
        )
      })}
      <line className="sys-monitor-chart-base" x1="0" y1="31.5" x2="120" y2="31.5" />
    </svg>
  )
}

function DetailChart({
  series,
  scaleMax,
  peakLabel,
  label,
  legend
}: {
  series: ChartSeries[]
  scaleMax: number
  peakLabel: string
  label: string
  legend?: JSX.Element
}): JSX.Element {
  return (
    <div className="sys-monitor-chart-block">
      <div className="sys-monitor-chart-grid">
        <div className="sys-monitor-chart-axis" aria-hidden="true">
          <span className="sys-monitor-chart-axis-label">{peakLabel}</span>
          <span className="sys-monitor-chart-axis-label">0</span>
        </div>
        <svg
          className="sys-monitor-chart"
          viewBox="0 0 600 160"
          preserveAspectRatio="none"
          role="img"
          aria-label={label}
        >
          {[0.25, 0.5, 0.75].map((ratio) => (
            <line
              key={ratio}
              className="sys-monitor-chart-guide"
              x1="0"
              y1={160 * ratio}
              x2="600"
              y2={160 * ratio}
            />
          ))}
          {series.map((item, index) => {
            const geo = buildGeometry(item.values, scaleMax, 600, 160, 4, 4)
            if (!geo.ready) return null
            return (
              <g key={index} className={`sys-monitor-tone-${item.tone}`}>
                <path className="sys-monitor-chart-area" d={geo.areaPath} />
                <polyline className="sys-monitor-chart-line" points={geo.linePoints} />
              </g>
            )
          })}
          <line className="sys-monitor-chart-base" x1="0" y1="156" x2="600" y2="156" />
        </svg>
      </div>
      {legend}
    </div>
  )
}

function ResourceCard({
  active,
  title,
  badge,
  value,
  sub,
  tone,
  series,
  scaleMax,
  chartLabel,
  issue,
  issueTitle,
  onClick
}: {
  active: boolean
  title: string
  badge?: string
  value: string
  sub?: string
  tone: Tone
  series: ChartSeries[]
  scaleMax: number
  chartLabel: string
  issue?: string
  issueTitle?: string
  onClick: () => void
}): JSX.Element {
  const className = [
    'sys-monitor-card',
    active ? 'sys-monitor-card-active' : '',
    issue ? 'is-error' : ''
  ]
    .filter(Boolean)
    .join(' ')
  // 已有异常原因时不再显示「采集中…」占位，避免同一张卡片上矛盾
  const shownValue = issue && value === '采集中…' ? '—' : value
  const shownSub = issue && sub === '采集中…' ? undefined : sub
  return (
    <div
      role="button"
      tabIndex={0}
      aria-pressed={active}
      className={className}
      onClick={onClick}
      onKeyDown={(event) => {
        if (event.key === 'Enter' || event.key === ' ') {
          event.preventDefault()
          onClick()
        }
      }}
    >
      <div className="sys-monitor-card-head">
        <span className="sys-monitor-card-title" title={title}>
          {title}
        </span>
        {badge && (
          <span className="sys-monitor-card-badge" title={badge}>
            {badge}
          </span>
        )}
        {issue && (
          <span className="sys-monitor-card-issue" title={issueTitle || issue}>
            {issue}
          </span>
        )}
      </div>
      <div className="sys-monitor-card-value mono">{shownValue}</div>
      {shownSub && (
        <div className="sys-monitor-card-sub" title={shownSub}>
          {shownSub}
        </div>
      )}
      <MiniChart series={series} scaleMax={scaleMax} label={chartLabel} />
    </div>
  )
}

function AppRow({
  label,
  valueText,
  subText,
  share,
  tone,
  muted = false
}: {
  label: string
  valueText: string
  subText: string
  share: number | null
  tone: Tone
  muted?: boolean
}): JSX.Element {
  return (
    <div className={muted ? 'sys-monitor-app sys-monitor-app-other' : 'sys-monitor-app'}>
      <div className="sys-monitor-app-head">
        <span className="sys-monitor-app-name" title={label}>
          {label}
        </span>
        <span className="sys-monitor-app-value mono" title={valueText}>
          {valueText}
        </span>
      </div>
      {subText && (
        <div className="sys-monitor-app-sub" title={subText}>
          {subText}
        </div>
      )}
      {share !== null && (
        <div className="sys-monitor-app-bar">
          <span
            className={`sys-monitor-app-bar-fill sys-monitor-tone-${tone}`}
            style={{ width: `${share}%` }}
          />
        </div>
      )}
    </div>
  )
}

function AppsList({
  top,
  tone,
  metric,
  formatValue,
  formatSub
}: {
  top: SysTop | null | undefined
  tone: Tone
  metric: (app: SysApp) => number
  formatValue: (app: SysApp) => string
  formatSub?: (app: SysApp) => string
}): JSX.Element {
  const items = asArray(top?.items).filter((item): item is SysApp => Boolean(item))
  const other = top?.other ?? null
  if (items.length === 0 && !other) {
    return <div className="sys-monitor-placeholder">暂无应用占用数据</div>
  }
  const total = num(top?.total)
  const shareOf = (app: SysApp): number | null => {
    if (total <= 0) return null
    return clamp((num(metric(app)) / total) * 100, 0, 100)
  }
  const otherCount = Math.round(num(other?.pids))
  const otherLabel = otherCount > 0 ? `其他（${otherCount} 个应用）` : '其他'
  return (
    <div className="sys-monitor-apps">
      {items.map((app, index) => (
        <AppRow
          key={`${textOf(app.name, 'app')}-${index}`}
          label={textOf(app.name, '未知应用')}
          valueText={formatValue(app)}
          subText={formatSub ? formatSub(app) : ''}
          share={shareOf(app)}
          tone={tone}
        />
      ))}
      {other && (
        <AppRow
          label={otherLabel}
          valueText={formatValue(other)}
          subText={formatSub ? formatSub(other) : ''}
          share={shareOf(other)}
          tone={tone}
          muted
        />
      )}
    </div>
  )
}

export default function SysStatusView(): JSX.Element {
  const { invoke } = usePlugin('sys-monitor')

  const [stat, setStat] = useState<SysStatic | null>(null)
  const [fast, setFast] = useState<SysFast | null>(null)
  const [slow, setSlow] = useState<SysSlow | null>(null)
  const [history, setHistory] = useState<FastHistorySample[]>([])
  const [selectedKey, setSelectedKey] = useState('cpu')
  const [errors, setErrors] = useState({ stat: '', fast: '', slow: '' })

  const mountedRef = useRef(true)
  const busyRef = useRef({ stat: false, fast: false, slow: false })

  const loadStatic = useCallback(async (): Promise<void> => {
    if (busyRef.current.stat) return
    busyRef.current.stat = true
    try {
      const data = await invoke<SysStatic>('getStatic')
      if (!mountedRef.current) return
      setStat(data ?? null)
      setErrors((prev) => (prev.stat ? { ...prev, stat: '' } : prev))
    } catch (err) {
      if (!mountedRef.current) return
      const message = errorText(err)
      setErrors((prev) => (prev.stat === message ? prev : { ...prev, stat: message }))
    } finally {
      busyRef.current.stat = false
    }
  }, [invoke])

  const loadFast = useCallback(async (): Promise<void> => {
    if (busyRef.current.fast) return
    busyRef.current.fast = true
    try {
      const data = await invoke<SysFast>('getFast')
      if (!mountedRef.current) return
      setFast(data ?? null)
      if (data) {
        const memTotal = num(data.mem?.total)
        const memUsed = num(data.mem?.used)
        const diskBusy: Record<string, number> = {}
        for (const item of asArray(data.disks)) {
          if (item && typeof item.name === 'string' && item.name) {
            diskBusy[item.name] = num(item.busy)
          }
        }
        const gpuUtil: Record<string, number> = {}
        for (const item of asArray(data.gpu)) {
          if (item && typeof item.name === 'string' && item.name) {
            gpuUtil[item.name] = num(item.util)
          }
        }
        const netRx: Record<string, number> = {}
        const netTx: Record<string, number> = {}
        for (const item of asArray(data.net)) {
          if (item && typeof item.iface === 'string' && item.iface) {
            netRx[item.iface] = num(item.rxBps)
            netTx[item.iface] = num(item.txBps)
          }
        }
        const sample: FastHistorySample = {
          cpu: clamp(num(data.cpu?.load), 0, 100),
          memPct: memTotal > 0 ? clamp((memUsed / memTotal) * 100, 0, 100) : 0,
          diskBusy,
          gpuUtil,
          netRx,
          netTx
        }
        setHistory((prev) => [...prev, sample].slice(-HISTORY_LIMIT))
      }
      setErrors((prev) => (prev.fast ? { ...prev, fast: '' } : prev))
    } catch (err) {
      if (!mountedRef.current) return
      const message = errorText(err)
      setErrors((prev) => (prev.fast === message ? prev : { ...prev, fast: message }))
    } finally {
      busyRef.current.fast = false
    }
  }, [invoke])

  const loadSlow = useCallback(async (): Promise<void> => {
    if (busyRef.current.slow) return
    busyRef.current.slow = true
    try {
      const data = await invoke<SysSlow>('getSlow')
      if (!mountedRef.current) return
      setSlow(data ?? null)
      setErrors((prev) => (prev.slow ? { ...prev, slow: '' } : prev))
    } catch (err) {
      if (!mountedRef.current) return
      const message = errorText(err)
      setErrors((prev) => (prev.slow === message ? prev : { ...prev, slow: message }))
    } finally {
      busyRef.current.slow = false
    }
  }, [invoke])

  // 挂载后立即各取一次，之后按 1 秒 / 3 秒轮询；卸载后停止定时器并忽略迟到响应
  useEffect(() => {
    mountedRef.current = true
    void loadStatic()
    void loadFast()
    void loadSlow()
    const fastTimer = window.setInterval(() => void loadFast(), FAST_INTERVAL_MS)
    const slowTimer = window.setInterval(() => void loadSlow(), SLOW_INTERVAL_MS)
    return () => {
      mountedRef.current = false
      window.clearInterval(fastTimer)
      window.clearInterval(slowTimer)
    }
  }, [loadStatic, loadFast, loadSlow])

  const refresh = useCallback((): void => {
    void loadStatic()
    void loadFast()
    void loadSlow()
  }, [loadStatic, loadFast, loadSlow])

  const disks = useMemo<DiskEntry[]>(() => {
    const staticList = asArray(stat?.disks).filter((item): item is SysStaticDisk => Boolean(item))
    const sampleList = asArray(fast?.disks).filter((item): item is SysDiskSample => Boolean(item))
    const names: string[] = []
    for (const item of staticList) {
      if (typeof item.name === 'string' && item.name && !names.includes(item.name)) names.push(item.name)
    }
    for (const item of sampleList) {
      if (typeof item.name === 'string' && item.name && !names.includes(item.name)) names.push(item.name)
    }
    return names.map((name) => ({
      name,
      info: staticList.find((item) => item?.name === name) ?? null,
      sample: sampleList.find((item) => item?.name === name) ?? null
    }))
  }, [fast, stat])

  const gpus = useMemo<GpuEntry[]>(() => {
    const staticList = asArray(stat?.gpu).filter((item): item is SysStaticGpu => Boolean(item))
    const sampleList = asArray(fast?.gpu).filter((item): item is SysGpuSample => Boolean(item))
    const names: string[] = []
    for (const item of staticList) {
      if (typeof item.name === 'string' && item.name && !names.includes(item.name)) names.push(item.name)
    }
    for (const item of sampleList) {
      if (typeof item.name === 'string' && item.name && !names.includes(item.name)) names.push(item.name)
    }
    return names.map((name) => ({
      name,
      info: staticList.find((item) => item?.name === name) ?? null,
      sample: sampleList.find((item) => item?.name === name) ?? null
    }))
  }, [fast, stat])

  const nets = useMemo<NetEntry[]>(() => {
    const sampleList = asArray(fast?.net).filter(
      (item): item is SysNetSample =>
        Boolean(item) && typeof item.iface === 'string' && item.iface.length > 0
    )
    const staticList = asArray(stat?.net).filter((item): item is SysStaticNet => Boolean(item))
    const wifi = slow?.wifi && typeof slow.wifi.iface === 'string' && slow.wifi.iface ? slow.wifi : null
    const ifaces: string[] = []
    const push = (iface: string | undefined): void => {
      if (iface && !ifaces.includes(iface)) ifaces.push(iface)
    }
    // Wi-Fi 优先，其余活动网卡按采样顺序
    if (wifi) push(wifi.iface)
    for (const item of sampleList) push(item.iface)
    return ifaces.map((iface) => {
      const info = staticList.find((item) => item?.iface === iface) ?? null
      const sample = sampleList.find((item) => item.iface === iface) ?? null
      const wifiMatch = wifi && wifi.iface === iface ? wifi : null
      const typeText = textOf(info?.type, '').toLowerCase()
      const isWifi =
        Boolean(wifiMatch) ||
        typeText.includes('wireless') ||
        typeText.includes('wifi') ||
        typeText.includes('wi-fi') ||
        typeText.includes('802.11')
      return { iface, info, sample, wifi: wifiMatch, isWifi }
    })
  }, [fast, slow, stat])

  const activeKey = useMemo<string>(() => {
    if (selectedKey === 'cpu' || selectedKey === 'mem') return selectedKey
    if (selectedKey.startsWith('disk:') && disks.some((item) => `disk:${item.name}` === selectedKey)) {
      return selectedKey
    }
    if (selectedKey.startsWith('net:') && nets.some((item) => `net:${item.iface}` === selectedKey)) {
      return selectedKey
    }
    if (selectedKey.startsWith('gpu:') && gpus.some((item) => `gpu:${item.name}` === selectedKey)) {
      return selectedKey
    }
    return 'cpu'
  }, [selectedKey, disks, nets, gpus])

  const activeDisk = activeKey.startsWith('disk:')
    ? disks.find((item) => `disk:${item.name}` === activeKey) ?? null
    : null
  const activeNet = activeKey.startsWith('net:')
    ? nets.find((item) => `net:${item.iface}` === activeKey) ?? null
    : null
  const activeGpu = activeKey.startsWith('gpu:')
    ? gpus.find((item) => `gpu:${item.name}` === activeKey) ?? null
    : null

  const cpuLoad = clamp(num(fast?.cpu?.load), 0, 100)
  const cpuSpeed = num(fast?.cpu?.speed)
  const cpuCoreCount =
    asArray(fast?.cpu?.cores).length || Math.max(0, Math.round(num(stat?.cpu?.cores)))
  const cpuValues = history.map((item) => num(item.cpu))
  const cpuScale = scalePercent(cpuValues)

  const memTotal = num(fast?.mem?.total) || num(stat?.mem?.total)
  const memUsed = num(fast?.mem?.used)
  const memPct = memTotal > 0 ? clamp((memUsed / memTotal) * 100, 0, 100) : 0
  const memAvailable = fast
    ? typeof fast.mem?.available === 'number' && Number.isFinite(fast.mem.available)
      ? fast.mem.available
      : Math.max(0, memTotal - memUsed)
    : 0
  const memValues = history.map((item) => num(item.memPct))
  const memScale = scalePercent(memValues)

  const fastNow = Date.now()
  const fastReady = Boolean(fast && num(fast.ts) > 0)
  const fastFallback = sampleFallback(fast, fastNow)

  const cpuIssue = issueText(fast?.issues?.cpu, stat?.issues?.cpu) || fastFallback
  const memReason = issueText(fast?.issues?.mem, stat?.issues?.mem)
  const memSlowIssue = textOf(slow?.issues?.mem, '')
  const memIssue = memReason || (memSlowIssue ? '内存细项采样失败' : '') || fastFallback
  const memIssueTitle = memReason || memSlowIssue || memIssue

  // 显卡按名字对应，对应不上时以静态列表序号兜底，只需判断快档是否有同序号采样
  const staticGpuNames = gpus.filter((item) => item.info !== null).map((item) => item.name)
  const diskIssues = new Map<string, string>()
  for (const disk of disks) {
    diskIssues.set(disk.name, diskIssueOf(disk, fast, stat, fastFallback, fastReady))
  }
  const netIssues = new Map<string, string>()
  for (const net of nets) {
    netIssues.set(net.iface, netIssueOf(net, fast, slow, fastFallback, fastReady))
  }
  const gpuIssues = new Map<string, string>()
  for (const gpu of gpus) {
    gpuIssues.set(gpu.name, gpuIssueOf(gpu, fast, stat, fastFallback, fastReady, staticGpuNames))
  }

  let activeIssue = ''
  if (activeKey === 'cpu') activeIssue = cpuIssue
  else if (activeKey === 'mem') activeIssue = memIssue
  else if (activeDisk) activeIssue = diskIssues.get(activeDisk.name) ?? ''
  else if (activeNet) activeIssue = netIssues.get(activeNet.iface) ?? ''
  else if (activeGpu) activeIssue = gpuIssues.get(activeGpu.name) ?? ''

  const errorMessage = [
    errors.stat ? `硬件信息：${errors.stat}` : '',
    errors.fast ? `实时采样：${errors.fast}` : '',
    errors.slow ? `扩展采样：${errors.slow}` : ''
  ]
    .filter(Boolean)
    .join('；')

  let model: DetailModel
  if (activeKey === 'cpu') {
    const cpuInfo = stat?.cpu
    const brand = textOf(cpuInfo?.brand, '')
    const physical = Math.round(num(cpuInfo?.physicalCores))
    const speedMax = num(cpuInfo?.speedMax)
    const subtitle =
      [
        brand,
        cpuCoreCount > 0 ? `${cpuCoreCount} 个逻辑核` : '',
        physical > 0 ? `${physical} 个物理核` : '',
        speedMax > 0 ? `基准 ${speedMax} GHz` : ''
      ]
        .filter(Boolean)
        .join(' · ') || '处理器'
    model = {
      title: 'CPU',
      subtitle,
      readout: fast ? pctText(cpuLoad) : '—',
      readoutSub: fast ? speedText(cpuSpeed, 'GHz') : '采集中…',
      chart: (
        <DetailChart
          series={[{ values: cpuValues, tone: 'pink' }]}
          scaleMax={cpuScale}
          peakLabel={`${cpuScale}%`}
          label="CPU 占用率历史曲线（最近 60 秒）"
        />
      ),
      stats: [
        { label: '占用', value: fast ? pctText(cpuLoad) : '—' },
        { label: '频率', value: speedText(cpuSpeed, 'GHz') },
        { label: '进程数', value: countText(fast?.counts?.processes) },
        { label: '线程数', value: countText(fast?.counts?.threads) },
        { label: '句柄数', value: countText(slow?.handles) },
        { label: '开机时长', value: uptimeText(fast?.uptime) }
      ],
      apps: (
        <AppsList
          top={fast?.top?.cpu}
          tone="pink"
          metric={(app) => num(app.cpu)}
          formatValue={(app) => pctText(num(app.cpu))}
        />
      )
    }
  } else if (activeKey === 'mem') {
    const slots = asArray(stat?.mem?.slots)
    const slotTotal = slots.reduce((sum, slot) => sum + num(slot?.size), 0)
    const maxClock = slots.reduce((max, slot) => Math.max(max, num(slot?.clockSpeed)), 0)
    const slotText =
      slots.length > 0
        ? `${slots.length} 条${slotTotal > 0 ? ` · ${byteText(slotTotal)}` : ''}${
            maxClock > 0 ? ` · ${maxClock} MHz` : ''
          }`
        : '—'
    const slowMem = slow?.mem
    model = {
      title: '内存',
      subtitle:
        memTotal > 0
          ? `总量 ${byteText(memTotal)}${slots.length > 0 ? ` · ${slots.length} 条内存` : ''}`
          : '内存',
      readout: fast ? pctText(memPct) : '—',
      readoutSub: fast ? `${byteText(memUsed)} / ${byteText(memTotal)}` : '采集中…',
      chart: (
        <DetailChart
          series={[{ values: memValues, tone: 'cyan' }]}
          scaleMax={memScale}
          peakLabel={`${memScale}%`}
          label="内存已用占比历史曲线（最近 60 秒）"
        />
      ),
      stats: [
        { label: '已用', value: fast ? `${byteText(memUsed)}（${pctText(memPct)}）` : '—' },
        { label: '可用', value: fast ? byteText(memAvailable) : '—' },
        {
          label: '已提交',
          value: slowMem
            ? `${byteText(slowMem.committed)} / ${byteText(slowMem.commitLimit)}`
            : '—'
        },
        { label: '已缓存', value: slowMem ? byteText(slowMem.cached) : '—' },
        { label: '分页缓冲池', value: slowMem ? byteText(slowMem.pagedPool) : '—' },
        { label: '非分页缓冲池', value: slowMem ? byteText(slowMem.nonPagedPool) : '—' },
        { label: '为硬件保留', value: slowMem ? byteText(slowMem.hardwareReserved) : '—' },
        { label: '插槽与频率', value: slotText }
      ],
      apps: (
        <AppsList
          top={fast?.top?.mem}
          tone="cyan"
          metric={(app) => num(app.mem)}
          formatValue={(app) => byteText(app.mem)}
        />
      )
    }
  } else if (activeKey.startsWith('disk:')) {
    const diskName = activeDisk?.name ?? ''
    const diskInfo = activeDisk?.info ?? null
    const diskSample = activeDisk?.sample ?? null
    const busy = clamp(num(diskSample?.busy), 0, 100)
    const readBps = num(diskSample?.readBps)
    const writeBps = num(diskSample?.writeBps)
    const diskValues = history.map((item) => num(item.diskBusy[diskName]))
    const diskScale = scalePercent(diskValues)
    const fsList = Array.from(
      new Set(
        asArray(stat?.volumes)
          .map((volume) => textOf(volume?.fs, ''))
          .filter((value) => Boolean(value))
      )
    )
    const fsText = fsList.length > 0 ? fsList.join(' / ') : '—'
    const diskType = [textOf(diskInfo?.type, ''), textOf(diskInfo?.interfaceType, '')]
      .filter(Boolean)
      .join(' / ')
    model = {
      title: diskName || '磁盘',
      subtitle:
        [textOf(diskInfo?.device, ''), diskType].filter(Boolean).join(' · ') || '磁盘',
      readout: diskSample ? pctText(busy) : '—',
      readoutSub: diskSample
        ? `读 ${rateText(readBps)} · 写 ${rateText(writeBps)}`
        : '采集中…',
      chart: (
        <DetailChart
          series={[{ values: diskValues, tone: 'green' }]}
          scaleMax={diskScale}
          peakLabel={`${diskScale}%`}
          label={`磁盘 ${diskName || ''} 活动时间历史曲线（最近 60 秒）`}
        />
      ),
      stats: [
        { label: '活动', value: diskSample ? pctText(busy) : '—' },
        { label: '读取速率', value: diskSample ? rateText(readBps) : '—' },
        { label: '写入速率', value: diskSample ? rateText(writeBps) : '—' },
        { label: '容量', value: diskInfo ? byteText(diskInfo.size) : '—' },
        { label: '类型与接口', value: diskType || '—' },
        { label: '文件系统', value: fsText },
        { label: '设备', value: textOf(diskInfo?.device) }
      ],
      apps: (
        <AppsList
          top={fast?.top?.disk}
          tone="green"
          metric={(app) => num(app.readBps) + num(app.writeBps)}
          formatValue={(app) => rateText(num(app.readBps) + num(app.writeBps))}
          formatSub={(app) =>
            `读 ${rateText(num(app.readBps))} · 写 ${rateText(num(app.writeBps))}`
          }
        />
      )
    }
  } else if (activeKey.startsWith('net:')) {
    const iface = activeNet?.iface ?? ''
    const netInfo = activeNet?.info ?? null
    const netSample = activeNet?.sample ?? null
    const wifiInfo = activeNet?.wifi ?? null
    const isWifi = activeNet?.isWifi ?? false
    const rxValues = history.map((item) => num(item.netRx[iface]))
    const txValues = history.map((item) => num(item.netTx[iface]))
    const netScale = scaleRate([...rxValues, ...txValues])
    const wiredSpeed = num(netInfo?.speed)
    const negRx = wifiInfo ? num(wifiInfo.rxRate) : wiredSpeed
    const negTx = wifiInfo ? num(wifiInfo.txRate) : wiredSpeed
    const channel = num(wifiInfo?.channel)
    const ipText =
      netInfo ? textOf(netInfo.ip4, '') || textOf(netInfo.ip6, '') || '—' : '—'
    const legend = (
      <div className="sys-monitor-chart-legend">
        <span className="sys-monitor-legend-item">
          <span className="sys-monitor-legend-swatch sys-monitor-tone-cyan" aria-hidden="true" />
          下行
        </span>
        <span className="sys-monitor-legend-item">
          <span
            className="sys-monitor-legend-swatch sys-monitor-tone-pink-hot"
            aria-hidden="true"
          />
          上行
        </span>
      </div>
    )
    model = {
      title: isWifi ? 'Wi-Fi' : '以太网',
      subtitle:
        `${netInfo?.ifaceName ? textOf(netInfo.ifaceName, '') : iface}${
          wifiInfo?.ssid ? ` · ${textOf(wifiInfo.ssid, '')}` : ''
        }` || '网络适配器',
      readout: netSample ? `↓ ${rateText(num(netSample.rxBps))}` : '—',
      readoutSub: netSample ? `↑ ${rateText(num(netSample.txBps))}` : '采集中…',
      chart: (
        <DetailChart
          series={[
            { values: rxValues, tone: 'cyan' },
            { values: txValues, tone: 'pink-hot' }
          ]}
          scaleMax={netScale}
          peakLabel={`${byteText(netScale)}/s`}
          label={`${iface || '网卡'} 收发速率历史曲线（最近 60 秒）`}
          legend={legend}
        />
      ),
      stats: [
        { label: 'SSID', value: wifiInfo ? textOf(wifiInfo.ssid, '未连接') : '—' },
        { label: '无线电类型', value: wifiInfo ? textOf(wifiInfo.radio) : '—' },
        { label: '信号', value: wifiInfo ? pctText(num(wifiInfo.signal)) : '—' },
        { label: '信道', value: channel > 0 ? String(Math.round(channel)) : '—' },
        { label: '接收协商速率', value: speedText(negRx, 'Mbps') },
        { label: '发送协商速率', value: speedText(negTx, 'Mbps') },
        { label: 'IP 地址', value: ipText },
        { label: '网卡类型', value: netInfo ? textOf(netInfo.type) : isWifi ? '无线' : '—' },
        { label: 'MAC 地址', value: netInfo ? textOf(netInfo.mac) : '—' },
        { label: '实时下行', value: netSample ? rateText(num(netSample.rxBps)) : '—' },
        { label: '实时上行', value: netSample ? rateText(num(netSample.txBps)) : '—' },
        { label: '累计接收', value: netSample ? byteText(num(netSample.rxTotal)) : '—' },
        { label: '累计发送', value: netSample ? byteText(num(netSample.txTotal)) : '—' }
      ],
      apps: null
    }
  } else {
    const gpuName = activeGpu?.name ?? ''
    const gpuInfo = activeGpu?.info ?? null
    const gpuSample = activeGpu?.sample ?? null
    const util = clamp(num(gpuSample?.util), 0, 100)
    const vramUsed = num(gpuSample?.vramUsed)
    const vramTotal = num(gpuSample?.vramTotal) || num(gpuInfo?.vramTotal)
    const gpuValues = history.map((item) => num(item.gpuUtil[gpuName]))
    const gpuScale = scalePercent(gpuValues)
    const temp = gpuSample?.temp
    const tempText =
      typeof temp === 'number' && Number.isFinite(temp) ? `${Math.round(temp)} °C` : '—'
    const vramText =
      vramTotal > 0
        ? `${byteText(vramUsed)} / ${byteText(vramTotal)}`
        : byteText(vramUsed)
    const gpuTop = slow?.top?.gpu
    const gpuUsesMem = num(gpuTop?.total) > 100
    model = {
      title: textOf(gpuInfo?.name, gpuName || '显卡'),
      subtitle:
        [textOf(gpuInfo?.vendor, ''), vramTotal > 0 ? `${byteText(vramTotal)} 显存` : '']
          .filter(Boolean)
          .join(' · ') || '显卡',
      readout: gpuSample ? pctText(util) : '—',
      readoutSub: gpuSample ? `显存 ${vramText}` : '采集中…',
      chart: (
        <DetailChart
          series={[{ values: gpuValues, tone: 'amber' }]}
          scaleMax={gpuScale}
          peakLabel={`${gpuScale}%`}
          label={`${gpuName || '显卡'} 利用率历史曲线（最近 60 秒）`}
        />
      ),
      stats: [
        { label: '利用率', value: gpuSample ? pctText(util) : '—' },
        {
          label: '显存',
          value: gpuSample
            ? vramTotal > 0
              ? `${vramText}（${pctText((vramUsed / vramTotal) * 100)}）`
              : vramText
            : '—'
        },
        { label: '温度', value: tempText },
        { label: '驱动版本', value: textOf(gpuInfo?.driver) },
        { label: '厂商', value: textOf(gpuInfo?.vendor) }
      ],
      apps:
        slow === null ? (
          <div className="sys-monitor-placeholder">GPU 应用占用采集中…</div>
        ) : (
          <AppsList
            top={gpuTop}
            tone="amber"
            metric={(app) => (gpuUsesMem ? num(app.gpuMem) : num(app.gpuUtil))}
            formatValue={(app) =>
              gpuUsesMem ? byteText(app.gpuMem) : pctText(num(app.gpuUtil))
            }
            formatSub={(app) =>
              gpuUsesMem
                ? `利用率 ${pctText(num(app.gpuUtil))}`
                : `显存 ${byteText(app.gpuMem)}`
            }
          />
        )
    }
  }

  const hostText = stat
    ? [textOf(stat.hostname, ''), textOf(stat.platform, ''), textOf(stat.release, '')]
        .filter(Boolean)
        .join(' · ')
    : ''

  return (
    <>
      <div className="toolbar sys-monitor-toolbar">
        <span className="sys-monitor-heading">电脑状态</span>
        <span
          className="sys-monitor-host mono dim"
          title={hostText || undefined}
        >
          {hostText || '正在采集系统信息…'}
        </span>
        <div className="spacer" />
        <span
          className="sys-monitor-stamp mono dim"
          title={fast?.ts ? formatTime(fast.ts) : undefined}
        >
          更新于 {fast?.ts ? clockText(fast.ts) : '—'}
        </span>
        <button type="button" className="ghost" onClick={refresh}>
          刷新
        </button>
      </div>

      {errorMessage && (
        <div className="banner" role="alert">
          数据读取失败：{errorMessage}
        </div>
      )}

      <div className="sys-monitor-layout">
        <aside className="sys-monitor-rail" aria-label="资源列表">
          <ResourceCard
            active={activeKey === 'cpu'}
            title="CPU"
            badge={cpuCoreCount > 0 ? `${cpuCoreCount} 核` : undefined}
            value={
              fast
                ? `${pctText(cpuLoad)} · ${speedText(cpuSpeed, 'GHz')}`
                : '采集中…'
            }
            sub={textOf(stat?.cpu?.brand, '') || undefined}
            tone="pink"
            series={[{ values: cpuValues, tone: 'pink' }]}
            scaleMax={cpuScale}
            chartLabel="CPU 占用率"
            issue={cpuIssue}
            onClick={() => setSelectedKey('cpu')}
          />

          <ResourceCard
            active={activeKey === 'mem'}
            title="内存"
            value={
              fast
                ? `${byteText(memUsed)} / ${byteText(memTotal)} · ${pctText(memPct)}`
                : '采集中…'
            }
            sub={fast ? `可用 ${byteText(memAvailable)}` : undefined}
            tone="cyan"
            series={[{ values: memValues, tone: 'cyan' }]}
            scaleMax={memScale}
            chartLabel="内存已用占比"
            issue={memIssue}
            issueTitle={memIssueTitle}
            onClick={() => setSelectedKey('mem')}
          />

          {disks.map((disk) => {
            const values = history.map((item) => num(item.diskBusy[disk.name]))
            const scale = scalePercent(values)
            const sample = disk.sample
            const busy = clamp(num(sample?.busy), 0, 100)
            const readBps = num(sample?.readBps)
            const writeBps = num(sample?.writeBps)
            return (
              <ResourceCard
                key={`disk:${disk.name}`}
                active={activeKey === `disk:${disk.name}`}
                title={disk.name}
                badge={disk.info ? textOf(disk.info.type, '') || undefined : undefined}
                value={sample ? `活动 ${pctText(busy)}` : '采集中…'}
                sub={
                  sample
                    ? `读 ${rateText(readBps)} · 写 ${rateText(writeBps)}`
                    : disk.info
                      ? textOf(disk.info.interfaceType, '') || undefined
                      : undefined
                }
                tone="green"
                series={[{ values, tone: 'green' }]}
                scaleMax={scale}
                chartLabel={`磁盘 ${disk.name} 活动时间`}
                issue={diskIssues.get(disk.name)}
                onClick={() => setSelectedKey(`disk:${disk.name}`)}
              />
            )
          })}

          {nets.map((net) => {
            const rxValues = history.map((item) => num(item.netRx[net.iface]))
            const txValues = history.map((item) => num(item.netTx[net.iface]))
            const scale = scaleRate([...rxValues, ...txValues])
            const sample = net.sample
            const label = net.isWifi ? 'Wi-Fi' : '以太网'
            const adapterName = net.info?.ifaceName ? textOf(net.info.ifaceName, '') : net.iface
            return (
              <ResourceCard
                key={`net:${net.iface}`}
                active={activeKey === `net:${net.iface}`}
                title={label}
                badge={net.wifi?.ssid ? textOf(net.wifi.ssid, '') || undefined : undefined}
                value={
                  sample
                    ? `↓ ${rateText(num(sample.rxBps))} · ↑ ${rateText(num(sample.txBps))}`
                    : '采集中…'
                }
                sub={adapterName || undefined}
                tone="cyan"
                series={[
                  { values: rxValues, tone: 'cyan' },
                  { values: txValues, tone: 'pink-hot' }
                ]}
                scaleMax={scale}
                chartLabel={`${label} 收发速率`}
                issue={netIssues.get(net.iface)}
                onClick={() => setSelectedKey(`net:${net.iface}`)}
              />
            )
          })}

          {gpus.map((gpu) => {
            const values = history.map((item) => num(item.gpuUtil[gpu.name]))
            const scale = scalePercent(values)
            const sample = gpu.sample
            const util = clamp(num(sample?.util), 0, 100)
            const vramUsed = num(sample?.vramUsed)
            const vramTotal = num(sample?.vramTotal) || num(gpu.info?.vramTotal)
            const vramText =
              vramTotal > 0
                ? `${byteText(vramUsed)} / ${byteText(vramTotal)}`
                : byteText(vramUsed)
            return (
              <ResourceCard
                key={`gpu:${gpu.name}`}
                active={activeKey === `gpu:${gpu.name}`}
                title={textOf(gpu.info?.name, gpu.name)}
                badge={gpu.info ? textOf(gpu.info.vendor, '') || undefined : undefined}
                value={sample ? `${pctText(util)} · 显存 ${vramText}` : '采集中…'}
                sub={
                  gpu.info && textOf(gpu.info.driver, '')
                    ? `驱动 ${textOf(gpu.info.driver)}`
                    : undefined
                }
                tone="amber"
                series={[{ values, tone: 'amber' }]}
                scaleMax={scale}
                chartLabel={`${gpu.name} 利用率`}
                issue={gpuIssues.get(gpu.name)}
                onClick={() => setSelectedKey(`gpu:${gpu.name}`)}
              />
            )
          })}
        </aside>

        <section className="sys-monitor-detail" aria-label="资源详情">
          <div className="sys-monitor-detail-head">
            <div className="sys-monitor-detail-titles">
              <div className="sys-monitor-detail-title">{model.title}</div>
              <div className="sys-monitor-detail-sub" title={model.subtitle}>
                {model.subtitle}
              </div>
            </div>
            <div className="sys-monitor-readout">
              <span className="sys-monitor-readout-main">{model.readout}</span>
              <span className="sys-monitor-readout-sub" title={model.readoutSub}>
                {model.readoutSub}
              </span>
            </div>
          </div>

          {activeIssue && (
            <div className="sys-monitor-detail-issue" role="status" title={activeIssue}>
              当前部件异常：{activeIssue}
            </div>
          )}

          {model.chart}

          <div className="sys-monitor-section">
            <div className="sys-monitor-section-title">统计</div>
            <div className="sys-monitor-stats">
              {model.stats.map((item) => (
                <div className="sys-monitor-stat" key={item.label}>
                  <span className="sys-monitor-stat-label">{item.label}</span>
                  <span className="sys-monitor-stat-value" title={item.value}>
                    {item.value}
                  </span>
                </div>
              ))}
            </div>
          </div>

          {model.apps !== null && (
            <div className="sys-monitor-section">
              <div className="sys-monitor-section-title">占用最高的应用</div>
              {model.apps}
            </div>
          )}
        </section>
      </div>
    </>
  )
}
