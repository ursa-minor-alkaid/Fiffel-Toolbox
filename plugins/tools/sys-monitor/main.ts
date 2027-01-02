import { defineHandler, defineManifest, definePlugin } from '@fiffel/sdk/main'
import type { PluginContext } from '@fiffel/sdk/main'
import si from 'systeminformation'
import manifestJson from './plugin.json'
import type {
  SysApp,
  SysDiskSample,
  SysFast,
  SysGpuSample,
  SysIssues,
  SysNetSample,
  SysSlow,
  SysStatic,
  SysTop,
  SysWifi
} from './types'

const manifest = defineManifest(manifestJson)

const FAST_TTL_MS = 600
const SLOW_TTL_MS = 3000
const STATIC_TTL_MS = 60_000
const GRAPHICS_TTL_MS = 60_000
const SLOW_TIMEOUT_MS = 15000
const NVIDIA_TIMEOUT_MS = 5000
const MB = 1024 * 1024
const TOP_RATIO = 0.01
const MIN_CPU_PERCENT = 1
const OTHER_APP_NAME = '其他'
const IDLE_PROCESS_NAME = 'system idle process'

/* ---------- 模块级缓存与上次采样的累计值 ---------- */

interface CacheEntry<T> {
  ts: number
  value: T
}

let staticCache: CacheEntry<SysStatic> | null = null
let fastCache: CacheEntry<SysFast> | null = null
let slowCache: CacheEntry<SysSlow> | null = null

/** 最近一次 si.graphics() 的采样，供快档 nvidia-smi 不可用时回退 */
let lastGraphicsSamples: SysGpuSample[] = []
let lastGraphicsAt = 0
/** 逻辑核数，来自静态的 si.cpu() 或快档 currentLoad，供进程 CPU 归一化 */
let logicalCores = 0

interface ProcessCounter {
  cpuTime: number | null
  ioRead: number | null
  ioWrite: number | null
}

const diskCounters: { ts: number; values: Map<string, { rx: number | null; wx: number | null }> } = {
  ts: 0,
  values: new Map()
}
const netCounters: { ts: number; values: Map<string, { rx: number | null; tx: number | null }> } = {
  ts: 0,
  values: new Map()
}
const procCounters: { ts: number; values: Map<number, ProcessCounter> } = {
  ts: 0,
  values: new Map()
}

type DisksIoEntry = Awaited<ReturnType<typeof si.disksIO>>['disks'][number]
type NetworkStatsEntry = Awaited<ReturnType<typeof si.networkStats>>[number]
type ProcessEntry = Awaited<ReturnType<typeof si.processes>>['list'][number]
type GraphicsController = Awaited<ReturnType<typeof si.graphics>>['controllers'][number]

/* ---------- 通用小工具 ---------- */

function numberOrNull(value: unknown): number | null {
  if (typeof value === 'number') return Number.isFinite(value) ? value : null
  if (typeof value === 'string' && value.trim()) {
    const parsed = Number(value)
    return Number.isFinite(parsed) ? parsed : null
  }
  return null
}

function finiteNumber(value: unknown): number {
  return numberOrNull(value) ?? 0
}

function clamp(value: number, min: number, max: number): number {
  if (!Number.isFinite(value)) return min
  return value < min ? min : value > max ? max : value
}

function textOf(value: unknown): string {
  return typeof value === 'string' ? value : ''
}

/** 把异常压成一句给界面看的原因：去掉堆栈与绝对路径，截断到 120 字符以内 */
function shortError(error: unknown): string {
  const raw = (error instanceof Error ? error.message : String(error)).replace(/\s+/g, ' ').trim()
  const safe = raw.replace(/[A-Za-z]:\\[^\s'",;]*/g, '<路径>')
  const text = safe || '未知错误'
  return text.length > 120 ? `${text.slice(0, 119)}…` : text
}

/** 整档失败时把同一句原因填到全部部件，界面据此把各卡片标红 */
function failureIssues(reason: string): SysIssues {
  return { cpu: reason, mem: reason, disks: reason, net: reason, gpu: reason, wifi: reason }
}

/** 展示名去掉 .exe 后缀，剩余为空串时退回原名 */
function stripExe(name: string): string {
  const stripped = name.replace(/\.exe$/i, '')
  return stripped || name
}

/** 累计量差值换算速率，首次采样或计数器回退时返回 0 */
function diffRate(
  current: number | null,
  previous: number | null | undefined,
  dtSec: number
): number {
  if (current === null || previous === null || previous === undefined || dtSec <= 0) return 0
  const delta = current - previous
  if (!Number.isFinite(delta) || delta <= 0) return 0
  return delta / dtSec
}

function recordOf(value: unknown): Record<string, unknown> | null {
  if (value && typeof value === 'object' && !Array.isArray(value)) {
    return value as Record<string, unknown>
  }
  return null
}

/** ConvertTo-Json 对单元素数组可能退化成对象，这里统一包成数组 */
function recordsOf(value: unknown): Record<string, unknown>[] {
  const list = Array.isArray(value) ? value : value === null || value === undefined ? [] : [value]
  const records: Record<string, unknown>[] = []
  for (const item of list) {
    const record = recordOf(item)
    if (record) records.push(record)
  }
  return records
}

/** 从带前后噪声的文本里截取第一个 { 到最后一个 } 作为 JSON 解析 */
function extractJsonObject(text: string): Record<string, unknown> | null {
  const source = typeof text === 'string' ? text : ''
  const start = source.indexOf('{')
  const end = source.lastIndexOf('}')
  if (start < 0 || end <= start) return null
  try {
    const parsed: unknown = JSON.parse(source.slice(start, end + 1))
    return recordOf(parsed)
  } catch {
    return null
  }
}

/* ---------- 零值结构与排行 ---------- */

function emptyTop(): SysTop {
  return { total: 0, items: [], other: null }
}

function emptyStatic(): SysStatic {
  return {
    cpu: { brand: '', cores: 0, physicalCores: 0, speedMax: 0, socket: '' },
    mem: { total: 0, slots: [] },
    gpu: [],
    disks: [],
    volumes: [],
    net: [],
    hostname: '',
    platform: '',
    release: '',
    issues: {}
  }
}

function emptyFast(): SysFast {
  return {
    ts: 0,
    cpu: { load: 0, cores: [], speed: 0 },
    mem: { total: 0, used: 0, available: 0 },
    disks: [],
    net: [],
    gpu: [],
    top: { cpu: emptyTop(), mem: emptyTop(), disk: emptyTop() },
    counts: { processes: 0, threads: 0 },
    uptime: 0,
    issues: {}
  }
}

function emptySlow(): SysSlow {
  return {
    ts: 0,
    mem: {
      committed: 0,
      commitLimit: 0,
      cached: 0,
      pagedPool: 0,
      nonPagedPool: 0,
      hardwareReserved: 0
    },
    top: { gpu: emptyTop() },
    handles: 0,
    wifi: null,
    issues: {}
  }
}

function emptyApp(name: string): SysApp {
  return {
    name,
    pids: 0,
    cpu: 0,
    mem: 0,
    readBps: 0,
    writeBps: 0,
    gpuUtil: 0,
    gpuMem: 0
  }
}

/** 按阈值把应用拆成 items 与合并项 other；items 按 compare 降序，没有可合并项时 other 为 null */
function buildTop(
  apps: SysApp[],
  total: number,
  qualifies: (app: SysApp) => boolean,
  compare: (a: SysApp, b: SysApp) => number
): SysTop {
  const items: SysApp[] = []
  let other: SysApp | null = null
  for (const app of apps) {
    if (qualifies(app)) {
      items.push({ ...app })
      continue
    }
    if (!other) other = emptyApp(OTHER_APP_NAME)
    other.pids += app.pids
    other.cpu += app.cpu
    other.mem += app.mem
    other.readBps += app.readBps
    other.writeBps += app.writeBps
    other.gpuUtil += app.gpuUtil
    other.gpuMem += app.gpuMem
  }
  items.sort(compare)
  return { total, items, other }
}

/* ---------- 各类计数器采样 ---------- */

/** 把性能计数器的磁盘名（如「0 C: D:」）换成静态信息里的磁盘型号，按设备路径对应 */
function staticDiskName(device: string, fallback: string): string {
  if (!device) return fallback
  const list = staticCache?.value.disks ?? []
  const lower = device.toLowerCase()
  const hit = list.find((disk) => textOf(disk.device).toLowerCase() === lower)
  const name = hit ? textOf(hit.name) : ''
  if (!name) return fallback
  const duplicated = list.filter((disk) => textOf(disk.name) === name).length > 1
  return duplicated ? `${name} (${fallback})` : name
}

function sampleDisks(disks: DisksIoEntry[], now: number): SysDiskSample[] {
  const dtSec = diskCounters.ts > 0 ? (now - diskCounters.ts) / 1000 : 0
  const previous = diskCounters.values
  const next = new Map<string, { rx: number | null; wx: number | null }>()
  const samples: SysDiskSample[] = []
  for (const disk of disks) {
    const device = textOf(disk.device)
    const rawName = textOf(disk.name) || device
    if (!rawName) continue
    const key = device || rawName
    const name = staticDiskName(device, rawName)
    const rx = numberOrNull(disk.rx)
    const wx = numberOrNull(disk.wx)
    const prev = previous.get(key)
    samples.push({
      name,
      busy: clamp(finiteNumber(disk.busyPercent), 0, 100),
      readBps: diffRate(rx, prev?.rx, dtSec),
      writeBps: diffRate(wx, prev?.wx, dtSec)
    })
    next.set(key, { rx, wx })
  }
  diskCounters.ts = now
  diskCounters.values = next
  return samples
}

function sampleNet(stats: NetworkStatsEntry[], now: number): SysNetSample[] {
  const dtSec = netCounters.ts > 0 ? (now - netCounters.ts) / 1000 : 0
  const previous = netCounters.values
  const next = new Map<string, { rx: number | null; tx: number | null }>()
  const samples: SysNetSample[] = []
  for (const stat of stats) {
    const iface = textOf(stat.iface)
    if (!iface) continue
    const rxTotal = numberOrNull(stat.rx_bytes)
    const txTotal = numberOrNull(stat.tx_bytes)
    const prev = previous.get(iface)
    samples.push({
      iface,
      rxBps: diffRate(rxTotal, prev?.rx, dtSec),
      txBps: diffRate(txTotal, prev?.tx, dtSec),
      rxTotal: rxTotal ?? 0,
      txTotal: txTotal ?? 0
    })
    next.set(iface, { rx: rxTotal, tx: txTotal })
  }
  netCounters.ts = now
  netCounters.values = next
  return samples
}

/** 按应用名聚合进程占用：CPU 用 cpuTime 差值按整机口径归一化，磁盘用 ioRead/ioWrite 差值 */
function sampleProcessApps(list: ProcessEntry[], now: number, cores: number): SysApp[] {
  const dtSec = procCounters.ts > 0 ? (now - procCounters.ts) / 1000 : 0
  const previous = procCounters.values
  const next = new Map<number, ProcessCounter>()
  const apps = new Map<string, SysApp>()
  const logical = cores > 0 ? cores : 1
  for (const proc of list) {
    const rawName = textOf(proc.name).trim()
    if (!rawName || rawName.toLowerCase() === IDLE_PROCESS_NAME) continue
    const pid = finiteNumber(proc.pid)
    const cpuTime = numberOrNull(proc.cpuTime)
    const ioRead = numberOrNull(proc.ioRead)
    const ioWrite = numberOrNull(proc.ioWrite)
    const prev = previous.get(pid)
    const prevCpu = prev ? prev.cpuTime : null
    let cpuPercent = 0
    if (dtSec > 0 && cpuTime !== null && prevCpu !== null) {
      const delta = cpuTime - prevCpu
      if (delta > 0) cpuPercent = clamp((delta / dtSec / logical) * 100, 0, 100)
    }
    const readBps = diffRate(ioRead, prev?.ioRead, dtSec)
    const writeBps = diffRate(ioWrite, prev?.ioWrite, dtSec)
    next.set(pid, { cpuTime, ioRead, ioWrite })

    const display = stripExe(rawName)
    const key = display.toLowerCase()
    let app = apps.get(key)
    if (!app) {
      app = emptyApp(display)
      apps.set(key, app)
    }
    app.pids += 1
    app.cpu += cpuPercent
    app.mem += Math.max(0, finiteNumber(proc.memRss)) * 1024
    app.readBps += readBps
    app.writeBps += writeBps
  }
  procCounters.ts = now
  procCounters.values = next
  return [...apps.values()]
}

/* ---------- 显卡 ---------- */

/** 通过 nvidia-smi 采集显卡，不可用或输出为空时返回 null */
async function readNvidiaGpu(ctx: PluginContext): Promise<SysGpuSample[] | null> {
  try {
    const result = await ctx.exec(
      'nvidia-smi',
      [
        '--query-gpu=name,utilization.gpu,memory.used,memory.total,temperature.gpu',
        '--format=csv,noheader,nounits'
      ],
      NVIDIA_TIMEOUT_MS
    )
    if (result.code !== 0) return null
    const samples: SysGpuSample[] = []
    for (const line of textOf(result.stdout).split(/\r?\n/)) {
      const trimmed = line.trim()
      if (!trimmed) continue
      const parts = trimmed.split(',').map((part) => part.trim())
      if (parts.length < 5) continue
      const name = parts[0]
      if (!name) continue
      const util = numberOrNull(parts[1])
      const usedMb = numberOrNull(parts[2])
      const totalMb = numberOrNull(parts[3])
      const temperature = numberOrNull(parts[4])
      samples.push({
        name,
        util: clamp(util ?? 0, 0, 100),
        vramUsed: Math.max(0, usedMb ?? 0) * MB,
        vramTotal: Math.max(0, totalMb ?? 0) * MB,
        temp: temperature !== null && temperature >= 0 ? temperature : null
      })
    }
    return samples.length ? samples : null
  } catch {
    return null
  }
}

/** 记录 si.graphics() 的控制器，同时刷新快档回退用的显卡采样 */
function storeGraphics(controllers: GraphicsController[] | null | undefined): SysStatic['gpu'] {
  const gpu: SysStatic['gpu'] = []
  const samples: SysGpuSample[] = []
  for (const controller of controllers ?? []) {
    const name = textOf(controller.model) || textOf(controller.name)
    const vramTotal = Math.max(0, finiteNumber(controller.memoryTotal)) * MB
    gpu.push({
      name,
      vendor: textOf(controller.vendor),
      vramTotal,
      driver: textOf(controller.driverVersion)
    })
    const temperature = numberOrNull(controller.temperatureGpu)
    samples.push({
      name,
      util: clamp(finiteNumber(controller.utilizationGpu), 0, 100),
      vramUsed: Math.max(0, finiteNumber(controller.memoryUsed)) * MB,
      vramTotal,
      temp: temperature !== null && temperature >= 0 ? temperature : null
    })
  }
  lastGraphicsSamples = samples
  lastGraphicsAt = Date.now()
  return gpu
}

async function refreshGraphics(): Promise<void> {
  try {
    const data = await si.graphics()
    storeGraphics(data?.controllers)
  } catch {
    /* 采集失败时保留最近一次结果 */
  }
}

/** 显存总量取已知显卡里的最大值，未知时为 0 */
function currentVramTotal(): number {
  let max = 0
  for (const sample of lastGraphicsSamples) {
    if (sample.vramTotal > max) max = sample.vramTotal
  }
  for (const gpu of staticCache?.value.gpu ?? []) {
    if (gpu.vramTotal > max) max = gpu.vramTotal
  }
  for (const gpu of fastCache?.value.gpu ?? []) {
    if (gpu.vramTotal > max) max = gpu.vramTotal
  }
  return max
}

/* ---------- 静态信息 ---------- */

async function sampleStatic(): Promise<SysStatic> {
  const graphicsTask = si
    .graphics()
    .then((data) => storeGraphics(data?.controllers))
    .catch(() => null)
  const [cpu, mem, memLayout, graphics, diskLayout, fsSize, netInterfaces, osInfo] =
    await Promise.all([
      si.cpu().catch(() => null),
      si.mem().catch(() => null),
      si.memLayout().catch(() => null),
      graphicsTask,
      si.diskLayout().catch(() => null),
      si.fsSize().catch(() => null),
      si.networkInterfaces().catch(() => null),
      si.osInfo().catch(() => null)
    ])
  if (
    cpu === null &&
    mem === null &&
    memLayout === null &&
    graphics === null &&
    diskLayout === null &&
    fsSize === null &&
    netInterfaces === null &&
    osInfo === null
  ) {
    throw new Error('静态信息采集失败')
  }
  if (cpu) {
    const cores = finiteNumber(cpu.cores)
    if (cores > 0) logicalCores = cores
  }
  const issues: SysIssues = {}
  if (cpu === null) issues.cpu = 'CPU 信息读取失败'
  if (mem === null || memLayout === null) issues.mem = '内存信息读取失败'
  if (graphics === null) issues.gpu = '显卡信息读取失败'
  if (diskLayout === null || fsSize === null) issues.disks = '磁盘信息读取失败'
  if (netInterfaces === null) issues.net = '网络接口信息读取失败'
  return {
    cpu: {
      brand: textOf(cpu?.brand),
      cores: Math.max(0, finiteNumber(cpu?.cores)),
      physicalCores: Math.max(0, finiteNumber(cpu?.physicalCores)),
      speedMax: Math.max(0, finiteNumber(cpu?.speedMax)),
      socket: textOf(cpu?.socket)
    },
    mem: {
      total: Math.max(0, finiteNumber(mem?.total)),
      slots: (memLayout ?? []).map((slot) => ({
        size: Math.max(0, finiteNumber(slot.size)),
        type: textOf(slot.type),
        clockSpeed: Math.max(0, finiteNumber(slot.clockSpeed)),
        formFactor: textOf(slot.formFactor)
      }))
    },
    gpu: graphics ?? [],
    disks: (diskLayout ?? []).map((disk) => ({
      device: textOf(disk.device),
      name: textOf(disk.name),
      type: textOf(disk.type),
      size: Math.max(0, finiteNumber(disk.size)),
      interfaceType: textOf(disk.interfaceType)
    })),
    volumes: (fsSize ?? []).map((volume) => ({
      fs: textOf(volume.fs),
      type: textOf(volume.type),
      size: Math.max(0, finiteNumber(volume.size)),
      used: Math.max(0, finiteNumber(volume.used)),
      available: Math.max(0, finiteNumber(volume.available))
    })),
    net: (netInterfaces ?? [])
      .filter((item) => textOf(item.operstate) === 'up')
      .map((item) => ({
        iface: textOf(item.iface),
        ifaceName: textOf(item.ifaceName),
        type: textOf(item.type),
        ip4: textOf(item.ip4),
        ip6: textOf(item.ip6),
        speed: Math.max(0, finiteNumber(item.speed)),
        mac: textOf(item.mac)
      })),
    hostname: textOf(osInfo?.hostname),
    platform: textOf(osInfo?.platform),
    release: textOf(osInfo?.release),
    issues
  }
}

/* ---------- 快档 ---------- */

async function sampleFast(ctx: PluginContext): Promise<SysFast> {
  const [load, speed, mem, diskIo, netStats, processesData, sysTime, nvidia] =
    await Promise.all([
      si.currentLoad().catch(() => null),
      si.cpuCurrentSpeed().catch(() => null),
      si.mem().catch(() => null),
      si.disksIO().catch(() => null),
      si.networkStats().catch(() => null),
      si.processes().catch(() => null),
      si.time().catch(() => null),
      readNvidiaGpu(ctx)
    ])
  const sampledAt = Date.now()
  const cpuCores = (load?.cpus ?? []).map((core) => clamp(finiteNumber(core.load), 0, 100))
  const logical = cpuCores.length || logicalCores || 1
  const memTotal = Math.max(0, finiteNumber(mem?.total))
  const disks = sampleDisks(diskIo?.disks ?? [], sampledAt)
  const net = sampleNet(netStats ?? [], sampledAt)
  const processList = processesData?.list ?? []
  const apps = sampleProcessApps(processList, sampledAt, logical)
  const threads = processList.reduce(
    (sum, item) => sum + Math.max(0, finiteNumber(item.threads)),
    0
  )
  const gpuSource = nvidia && nvidia.length ? nvidia : lastGraphicsSamples
  const memThreshold = memTotal > 0 ? memTotal * TOP_RATIO : 1
  const diskTotal = apps.reduce((sum, app) => sum + app.readBps + app.writeBps, 0)
  const issues: SysIssues = {}
  if (load === null) issues.cpu = 'CPU 负载读取失败'
  if (mem === null) issues.mem = '内存读取失败'
  if (diskIo === null) issues.disks = '磁盘计数器读取失败'
  if (netStats === null) issues.net = '网络速率读取失败'
  if (!nvidia?.length && lastGraphicsSamples.length === 0) {
    issues.gpu = '显卡采样不可用（nvidia-smi 与回退均失败）'
  }
  return {
    ts: sampledAt,
    cpu: {
      load: clamp(finiteNumber(load?.currentLoad), 0, 100),
      cores: cpuCores,
      speed: Math.max(0, finiteNumber(speed?.avg))
    },
    mem: {
      total: memTotal,
      used: Math.max(0, finiteNumber(mem?.used)),
      available: Math.max(0, finiteNumber(mem?.available))
    },
    disks,
    net,
    gpu: gpuSource.map((item) => ({ ...item })),
    top: {
      cpu: buildTop(
        apps,
        100,
        (app) => app.cpu >= MIN_CPU_PERCENT,
        (a, b) => b.cpu - a.cpu
      ),
      mem: buildTop(
        apps,
        memTotal,
        (app) => app.mem >= memThreshold,
        (a, b) => b.mem - a.mem
      ),
      disk:
        diskTotal > 0
          ? buildTop(
              apps,
              diskTotal,
              (app) => app.readBps + app.writeBps >= diskTotal * TOP_RATIO,
              (a, b) => b.readBps + b.writeBps - (a.readBps + a.writeBps)
            )
          : { total: 0, items: [], other: null }
    },
    counts: {
      processes: finiteNumber(processesData?.all) || processList.length,
      threads
    },
    uptime: Math.max(0, finiteNumber(sysTime?.uptime)),
    issues
  }
}

/* ---------- 慢档 ---------- */

/** 一条 PowerShell 脚本取齐内存细项、GPU 引擎与进程显存、进程名、句柄数与 Wi-Fi */
const SLOW_SCRIPT = String.raw`
try {
  [Console]::OutputEncoding = [System.Text.Encoding]::UTF8
  $perfMem = $null
  $osInfo = $null
  $computerSystem = $null
  try { $perfMem = Get-CimInstance -ClassName Win32_PerfFormattedData_PerfOS_Memory -ErrorAction Stop } catch { $perfMem = $null }
  try { $osInfo = Get-CimInstance -ClassName Win32_OperatingSystem -ErrorAction Stop } catch { $osInfo = $null }
  try { $computerSystem = Get-CimInstance -ClassName Win32_ComputerSystem -ErrorAction Stop } catch { $computerSystem = $null }
  $mem = [ordered]@{
    committed = 0
    commitLimit = 0
    pagedPool = 0
    nonPagedPool = 0
    standbyCore = 0
    standbyNormal = 0
    standbyReserve = 0
    modified = 0
    systemCache = 0
    totalVisible = 0
    totalPhysical = 0
  }
  if ($perfMem) {
    $mem.committed = $perfMem.CommittedBytes
    $mem.commitLimit = $perfMem.CommitLimit
    $mem.pagedPool = $perfMem.PoolPagedBytes
    $mem.nonPagedPool = $perfMem.PoolNonpagedBytes
    $mem.standbyCore = $perfMem.StandbyCacheCoreBytes
    $mem.standbyNormal = $perfMem.StandbyCacheNormalPriorityBytes
    $mem.standbyReserve = $perfMem.StandbyCacheReserveBytes
    $mem.modified = $perfMem.ModifiedPageListBytes
    $mem.systemCache = $perfMem.SystemCacheResidentBytes
  }
  if ($osInfo) {
    $mem.totalVisible = $osInfo.TotalVisibleMemorySize
  }
  if ($computerSystem) {
    $mem.totalPhysical = [double]$computerSystem.TotalPhysicalMemory
  }
  $gpuEngine = @()
  try {
    $gpuEngine = @(
      Get-CimInstance -ClassName Win32_PerfFormattedData_GPUPerformanceCounters_GPUEngine -ErrorAction Stop | ForEach-Object {
        if ($_.Name -match 'pid_(\d+)_luid_.*?_phys_(\d+)_eng_(\d+)_engtype_(.+)$') {
          [ordered]@{
            pid = [int]$Matches[1]
            phys = [int]$Matches[2]
            engtype = [string]$Matches[4]
            util = [double]$_.UtilizationPercentage
          }
        }
      }
    )
  } catch { $gpuEngine = @() }
  $gpuProcMem = @()
  try {
    $gpuProcMem = @(
      Get-CimInstance -ClassName Win32_PerfFormattedData_GPUPerformanceCounters_GPUProcessMemory -ErrorAction Stop | ForEach-Object {
        if ($_.Name -match 'pid_(\d+)_luid_.*?_phys_(\d+)') {
          [ordered]@{
            pid = [int]$Matches[1]
            phys = [int]$Matches[2]
            local = [double]$_.LocalUsage
            nonLocal = [double]$_.NonLocalUsage
          }
        }
      }
    )
  } catch { $gpuProcMem = @() }
  $processes = @()
  try { $processes = @(Get-Process -ErrorAction SilentlyContinue) } catch { $processes = @() }
  $procNames = @(
    foreach ($item in $processes) {
      [ordered]@{ pid = [int]$item.Id; name = [string]$item.ProcessName }
    }
  )
  $handles = 0
  foreach ($item in $processes) {
    try { $handles += [int64]$item.HandleCount } catch {}
  }
  $wifi = $null
  try {
    $psi = New-Object System.Diagnostics.ProcessStartInfo
    $psi.FileName = 'netsh'
    $psi.Arguments = 'wlan show interfaces'
    $psi.UseShellExecute = $false
    $psi.RedirectStandardOutput = $true
    $psi.RedirectStandardError = $true
    $psi.CreateNoWindow = $true
    $psi.StandardOutputEncoding = [System.Text.Encoding]::Default
    $wifiProc = [System.Diagnostics.Process]::Start($psi)
    $wifiText = $wifiProc.StandardOutput.ReadToEnd()
    $wifiDone = $wifiProc.WaitForExit(5000)
    if ($wifiDone -and $wifiProc.ExitCode -eq 0 -and $wifiText) {
      $connected = $false
      $wifiData = [ordered]@{
        iface = ''
        ssid = ''
        bssid = ''
        radio = ''
        channel = 0
        signal = 0
        rxRate = 0
        txRate = 0
      }
      foreach ($line in ($wifiText -split '\r?\n')) {
        if ($line -match '^\s*(?:状态|State)\s*:\s*(.+?)\s*$') {
          if ($Matches[1] -match '^(?:已连接|connected)$') { $connected = $true }
        } elseif ($line -match '^\s*(?:名称|Name)\s*:\s*([^:]+?)\s*$') {
          $wifiData.iface = [string]$Matches[1]
        } elseif ($line -match '^\s*SSID\s*:\s*(.*?)\s*$') {
          $wifiData.ssid = [string]$Matches[1]
        } elseif ($line -match '^\s*(?:AP\s+)?BSSID\s*:\s*(.*?)\s*$') {
          $wifiData.bssid = [string]$Matches[1]
        } elseif ($line -match '^\s*(?:无线电类型|Radio type)\s*:\s*(.*?)\s*$') {
          $wifiData.radio = [string]$Matches[1]
        } elseif ($line -match '^\s*(?:信道|Channel)\s*:\s*(\d+)') {
          $wifiData.channel = [int]$Matches[1]
        } elseif ($line -match '^\s*(?:信号|Signal)\s*:\s*(\d+)') {
          $wifiData.signal = [int]$Matches[1]
        } elseif ($line -match '^\s*(?:接收速率|Receive rate)[^:]*:\s*([\d.]+)') {
          $wifiData.rxRate = [double]$Matches[1]
        } elseif ($line -match '^\s*(?:传输速率|Transmit rate)[^:]*:\s*([\d.]+)') {
          $wifiData.txRate = [double]$Matches[1]
        }
      }
      if ($connected) { $wifi = $wifiData }
    }
    $wifiProc.Dispose()
  } catch { $wifi = $null }
  [ordered]@{
    mem = $mem
    gpuEngine = $gpuEngine
    gpuProcMem = $gpuProcMem
    procNames = $procNames
    handles = $handles
    wifi = $wifi
  } | ConvertTo-Json -Compress -Depth 5
} catch {
  [ordered]@{ error = [string]$_.Exception.Message } | ConvertTo-Json -Compress
}
`

const SLOW_SCRIPT_ARGS = [
  '-NoProfile',
  '-ExecutionPolicy',
  'Bypass',
  '-EncodedCommand',
  Buffer.from(SLOW_SCRIPT, 'utf16le').toString('base64')
]

/** 用 GPU 引擎与进程显存数据按应用聚合出显卡排行 */
function buildGpuTop(raw: Record<string, unknown>): SysTop {
  const nameByPid = new Map<number, string>()
  for (const item of recordsOf(raw.procNames)) {
    const pid = finiteNumber(item.pid)
    const name = textOf(item.name).trim()
    if (pid > 0 && name) nameByPid.set(pid, name)
  }
  const utilByPid = new Map<number, number>()
  for (const item of recordsOf(raw.gpuEngine)) {
    const pid = finiteNumber(item.pid)
    if (pid <= 0) continue
    const util = clamp(finiteNumber(item.util), 0, 100)
    const previous = utilByPid.get(pid)
    if (previous === undefined || util > previous) utilByPid.set(pid, util)
  }
  const memByPid = new Map<number, number>()
  for (const item of recordsOf(raw.gpuProcMem)) {
    const pid = finiteNumber(item.pid)
    if (pid <= 0) continue
    const mem =
      Math.max(0, finiteNumber(item.local)) + Math.max(0, finiteNumber(item.nonLocal))
    memByPid.set(pid, (memByPid.get(pid) ?? 0) + mem)
  }
  const apps = new Map<string, SysApp>()
  const pids = new Set<number>([...utilByPid.keys(), ...memByPid.keys()])
  for (const pid of pids) {
    const gpuUtil = utilByPid.get(pid) ?? 0
    const gpuMem = memByPid.get(pid) ?? 0
    if (gpuUtil <= 0 && gpuMem <= 0) continue
    const rawName = nameByPid.get(pid)
    if (!rawName || rawName.toLowerCase() === IDLE_PROCESS_NAME) continue
    const display = stripExe(rawName)
    const key = display.toLowerCase()
    let app = apps.get(key)
    if (!app) {
      app = emptyApp(display)
      apps.set(key, app)
    }
    app.pids += 1
    app.gpuUtil += gpuUtil
    app.gpuMem += gpuMem
  }
  const vramTotal = currentVramTotal()
  const vramThreshold = vramTotal > 0 ? vramTotal * TOP_RATIO : 0
  return buildTop(
    [...apps.values()],
    100,
    (app) => app.gpuUtil >= 1 || (vramThreshold > 0 && app.gpuMem >= vramThreshold),
    (a, b) => b.gpuUtil - a.gpuUtil || b.gpuMem - a.gpuMem
  )
}

async function sampleSlow(ctx: PluginContext): Promise<SysSlow> {
  const needGraphics =
    lastGraphicsSamples.length === 0 || Date.now() - lastGraphicsAt >= GRAPHICS_TTL_MS
  const [result] = await Promise.all([
    ctx.exec('powershell', SLOW_SCRIPT_ARGS, SLOW_TIMEOUT_MS),
    needGraphics ? refreshGraphics() : Promise.resolve()
  ])
  const raw = extractJsonObject(textOf(result.stdout))
  if (!raw) {
    throw new Error(textOf(result.stderr).trim() || `慢档采集失败（退出码 ${result.code}）`)
  }
  const scriptError = textOf(raw.error)
  if (scriptError) throw new Error(scriptError)

  const memRaw: Record<string, unknown> = recordOf(raw.mem) ?? {}
  const visibleBytes = Math.max(0, finiteNumber(memRaw.totalVisible)) * 1024
  // 为硬件保留的内存 = 物理总内存 − 操作系统可见内存。Win32_ComputerSystem.TotalPhysicalMemory
  // 在本机已扣掉保留部分，与可见内存相等，因此优先取静态信息里各内存条容量之和
  const slotBytes = (staticCache?.value.mem.slots ?? []).reduce(
    (sum, slot) => sum + Math.max(0, finiteNumber(slot?.size)),
    0
  )
  const physicalBytes = slotBytes > 0 ? slotBytes : Math.max(0, finiteNumber(memRaw.totalPhysical))
  const hardwareReserved =
    physicalBytes > 0 && visibleBytes > 0 ? Math.max(0, physicalBytes - visibleBytes) : 0
  const cached =
    Math.max(0, finiteNumber(memRaw.standbyCore)) +
    Math.max(0, finiteNumber(memRaw.standbyNormal)) +
    Math.max(0, finiteNumber(memRaw.standbyReserve)) +
    Math.max(0, finiteNumber(memRaw.modified)) +
    Math.max(0, finiteNumber(memRaw.systemCache))
  const wifiRaw = recordOf(raw.wifi)
  const wifi: SysWifi | null = wifiRaw
    ? {
        iface: textOf(wifiRaw.iface),
        ssid: textOf(wifiRaw.ssid),
        bssid: textOf(wifiRaw.bssid),
        radio: textOf(wifiRaw.radio),
        channel: Math.max(0, finiteNumber(wifiRaw.channel)),
        signal: clamp(finiteNumber(wifiRaw.signal), 0, 100),
        rxRate: Math.max(0, finiteNumber(wifiRaw.rxRate)),
        txRate: Math.max(0, finiteNumber(wifiRaw.txRate))
      }
    : null

  return {
    ts: Date.now(),
    mem: {
      committed: Math.max(0, finiteNumber(memRaw.committed)),
      commitLimit: Math.max(0, finiteNumber(memRaw.commitLimit)),
      cached,
      pagedPool: Math.max(0, finiteNumber(memRaw.pagedPool)),
      nonPagedPool: Math.max(0, finiteNumber(memRaw.nonPagedPool)),
      hardwareReserved
    },
    top: { gpu: buildGpuTop(raw) },
    handles: Math.max(0, finiteNumber(raw.handles)),
    wifi,
    issues: {}
  }
}

/* ---------- 处理器 ---------- */

const handlers = {
  getStatic: defineHandler({
    run: async (_args: unknown): Promise<SysStatic> => {
      if (staticCache && Date.now() - staticCache.ts < STATIC_TTL_MS) return staticCache.value
      try {
        const value = await sampleStatic()
        staticCache = { ts: Date.now(), value }
        return value
      } catch {
        const cached = staticCache?.value ?? emptyStatic()
        return { ...cached, issues: failureIssues('静态信息采集失败') }
      }
    }
  }),

  getFast: defineHandler({
    run: async (_args: unknown, ctx): Promise<SysFast> => {
      if (fastCache && Date.now() - fastCache.ts < FAST_TTL_MS) return fastCache.value
      try {
        const value = await sampleFast(ctx)
        fastCache = { ts: value.ts, value }
        return value
      } catch (err) {
        const cached = fastCache?.value ?? emptyFast()
        return { ...cached, issues: failureIssues(`快档采样失败：${shortError(err)}`) }
      }
    }
  }),

  getSlow: defineHandler({
    run: async (_args: unknown, ctx): Promise<SysSlow> => {
      if (slowCache && Date.now() - slowCache.ts < SLOW_TTL_MS) return slowCache.value
      try {
        const value = await sampleSlow(ctx)
        slowCache = { ts: value.ts, value }
        return value
      } catch (err) {
        const cached = slowCache?.value ?? emptySlow()
        return { ...cached, issues: failureIssues(`慢档采样失败：${shortError(err)}`) }
      }
    }
  })
}

export default definePlugin({ manifest, handlers })
