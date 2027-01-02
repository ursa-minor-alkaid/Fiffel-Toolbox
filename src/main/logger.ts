import { app } from 'electron'
import { appendFileSync, mkdirSync, renameSync, statSync, unlinkSync } from 'node:fs'
import path from 'node:path'
import { format } from 'node:util'

/** 主进程文件日志：包装 console 输出写入 userData/logs/main.log，失败时静默降级 */

const LOG_FILE = 'main.log'
/** 单个日志文件上限，超过后轮转 */
const MAX_BYTES = 2 * 1024 * 1024
/** 最多保留的历史日志数量 */
const MAX_HISTORY = 3

let initialized = false
/** 当前日志文件已写入的字节数，避免每次写入都读取文件属性 */
let currentSize = 0
let writing = false

export function logsDir(): string {
  return path.join(app.getPath('userData'), 'logs')
}

export function logFilePath(): string {
  return path.join(logsDir(), LOG_FILE)
}

function historyFile(index: number): string {
  return path.join(logsDir(), `main.${index}.log`)
}

function timestamp(): string {
  const now = new Date()
  const pad = (value: number, width = 2): string => String(value).padStart(width, '0')
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())} ${pad(now.getHours())}:${pad(now.getMinutes())}:${pad(now.getSeconds())}.${pad(now.getMilliseconds(), 3)}`
}

/** 依次后移历史文件，丢弃最旧一份，再把当前文件改名为 main.1.log */
function rotate(): void {
  try {
    unlinkSync(historyFile(MAX_HISTORY))
  } catch {
    /* 最旧历史文件不存在时忽略 */
  }
  for (let index = MAX_HISTORY - 1; index >= 1; index--) {
    try {
      renameSync(historyFile(index), historyFile(index + 1))
    } catch {
      /* 当前序号历史文件不存在时忽略 */
    }
  }
  try {
    renameSync(logFilePath(), historyFile(1))
  } catch {
    /* 当前日志文件不存在时忽略 */
  }
}

function formatArgs(args: unknown[]): string {
  try {
    return format(...args)
  } catch {
    return args
      .map((item) => {
        try {
          return String(item)
        } catch {
          return '[unprintable]'
        }
      })
      .join(' ')
  }
}

function writeLine(level: string, text: string): void {
  if (writing) return
  writing = true
  try {
    const line = `${timestamp()} [${level}] ${text}\n`
    const bytes = Buffer.byteLength(line)
    if (currentSize > 0 && currentSize + bytes > MAX_BYTES) {
      rotate()
      currentSize = 0
    }
    appendFileSync(logFilePath(), line, 'utf-8')
    currentSize += bytes
  } catch {
    /* 写入失败时静默降级，不影响主流程 */
  } finally {
    writing = false
  }
}

function wrapConsole(
  original: (...args: unknown[]) => void,
  level: string
): (...args: unknown[]) => void {
  return (...args: unknown[]): void => {
    try {
      original(...args)
    } catch {
      /* 原终端输出失败时继续写文件 */
    }
    writeLine(level, formatArgs(args))
  }
}

function patchConsole(): void {
  console.log = wrapConsole(console.log.bind(console), 'LOG')
  console.info = wrapConsole(console.info.bind(console), 'INFO')
  console.warn = wrapConsole(console.warn.bind(console), 'WARN')
  console.error = wrapConsole(console.error.bind(console), 'ERROR')
}

/** 在 app ready 之前调用：创建日志目录并接管 console，任何失败都只降级不抛出 */
export function initLogger(): void {
  if (initialized) return
  initialized = true
  try {
    mkdirSync(logsDir(), { recursive: true })
  } catch {
    /* 目录创建失败时后续写入会静默跳过 */
  }
  try {
    currentSize = statSync(logFilePath()).size
  } catch {
    currentSize = 0
  }
  if (currentSize > MAX_BYTES) {
    rotate()
    currentSize = 0
  }
  patchConsole()
}
