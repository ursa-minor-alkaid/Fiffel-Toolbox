import { app } from 'electron'
import os from 'node:os'
import type { ResourceProcessEntry, ResourceProcessType, ResourceUsage } from '../shared/types'

/** 进程归类顺序固定，列表展示按此顺序 */
const PROCESS_ORDER: readonly ResourceProcessType[] = ['main', 'gpu', 'renderer', 'utility', 'other']

/** Electron 进程类型归到宿主使用的五类，未列出的按 other 统计 */
function mapProcessType(type: unknown): ResourceProcessType {
  if (typeof type !== 'string') return 'other'
  switch (type) {
    case 'Browser':
      return 'main'
    case 'GPU':
      return 'gpu'
    case 'Tab':
      return 'renderer'
    case 'Utility':
      return 'utility'
    default:
      return 'other'
  }
}

/** 百分比夹到 0 到 100 并保留一位小数 */
function clampPercent(value: number): number {
  if (!Number.isFinite(value)) return 0
  const clamped = Math.min(100, Math.max(0, value))
  return Math.round(clamped * 10) / 10
}

/** 采样本应用各进程的 CPU 与内存占用，CPU 与内存占比均为整机口径 */
export function measureResourceUsage(): ResourceUsage {
  try {
    const cores = os.cpus().length
    const systemMemoryBytes = os.totalmem()

    const buckets = new Map<ResourceProcessType, { count: number; cpu: number; memoryBytes: number }>()
    for (const type of PROCESS_ORDER) buckets.set(type, { count: 0, cpu: 0, memoryBytes: 0 })

    for (const metric of app.getAppMetrics()) {
      const bucket = buckets.get(mapProcessType(metric.type))
      if (!bucket) continue
      bucket.count += 1
      // percentCPUUsage 相对单核，workingSetSize 单位为 KiB
      const cpu = metric.cpu?.percentCPUUsage
      bucket.cpu += typeof cpu === 'number' && Number.isFinite(cpu) ? cpu : 0
      const workingSet = metric.memory?.workingSetSize
      bucket.memoryBytes +=
        (typeof workingSet === 'number' && Number.isFinite(workingSet) ? workingSet : 0) * 1024
    }

    let totalCpu = 0
    let memoryBytes = 0
    const processes: ResourceProcessEntry[] = []
    for (const type of PROCESS_ORDER) {
      const bucket = buckets.get(type)
      if (!bucket || bucket.count <= 0) continue
      totalCpu += bucket.cpu
      memoryBytes += bucket.memoryBytes
      processes.push({
        type,
        count: bucket.count,
        cpuPercent: clampPercent(cores > 0 ? bucket.cpu / cores : 0),
        memoryBytes: bucket.memoryBytes
      })
    }

    return {
      sampledAt: Date.now(),
      cpuPercent: clampPercent(cores > 0 ? totalCpu / cores : 0),
      memoryBytes,
      memoryPercent: clampPercent(systemMemoryBytes > 0 ? (memoryBytes / systemMemoryBytes) * 100 : 0),
      cores,
      systemMemoryBytes,
      processes
    }
  } catch {
    /* 采样失败时返回全 0，界面照常展示 */
    return {
      sampledAt: Date.now(),
      cpuPercent: 0,
      memoryBytes: 0,
      memoryPercent: 0,
      cores: 0,
      systemMemoryBytes: 0,
      processes: []
    }
  }
}
