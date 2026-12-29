/**
 * 插件可用的纯函数路径助手：行为与 node:path 的对应方法在 Windows 与 POSIX 上一致。
 * 插件只能从 @fiffel/sdk/paths 导入，不得直接引用 node:path。
 */
import path from 'node:path'

export const sep = path.sep

export function joinPath(...parts: string[]): string {
  return path.join(...parts)
}

export function basename(target: string, suffix?: string): string {
  return path.basename(target, suffix)
}

export function dirname(target: string): string {
  return path.dirname(target)
}

export function extname(target: string): string {
  return path.extname(target)
}

export function isAbsolute(target: string): boolean {
  return path.isAbsolute(target)
}

export function resolvePath(...parts: string[]): string {
  return path.resolve(...parts)
}

export function relativePath(from: string, to: string): string {
  return path.relative(from, to)
}
