/**
 * 界面层偏好：和皮肤、侧栏状态一样存 localStorage。
 * 读写失败（隐私模式、配额）时静默用默认值，不打断界面。
 */

/** 启动时侧栏的初始状态：记住上次，或固定展开 / 收起 */
export type SidebarLaunch = 'remember' | 'expanded' | 'collapsed'

/** 界面紧凑程度：紧凑 / 普通 / 宽松 */
export type Density = 'compact' | 'normal' | 'loose'

/** 界面字号档位：小 / 中 / 大，中档不缩放 */
export type FontScale = 'small' | 'medium' | 'large'

export const REDUCE_MOTION_KEY = 'fiffel:reduce-motion'
export const SIDEBAR_LAUNCH_KEY = 'fiffel:sidebar-launch'
export const HIDDEN_PLUGINS_KEY = 'fiffel:hidden-plugins'
export const DENSITY_KEY = 'fiffel:density'
export const FONT_SCALE_KEY = 'fiffel:font-scale'
export const PORTABLE_PLUGINS_KEY = 'fiffel:portable-plugins'
export const LAST_TOOL_KEY = 'fiffel:last-tool'
export const PINNED_PLUGINS_KEY = 'fiffel:pinned-plugins'
export const SIDEBAR_WIDTH_KEY = 'fiffel:sidebar-width'

const SIDEBAR_LAUNCH_VALUES: SidebarLaunch[] = ['remember', 'expanded', 'collapsed']
const DENSITY_VALUES: Density[] = ['compact', 'normal', 'loose']
const FONT_SCALE_VALUES: FontScale[] = ['small', 'medium', 'large']

function readRaw(key: string): string | null {
  try {
    return localStorage.getItem(key)
  } catch {
    return null
  }
}

function writeRaw(key: string, value: string): void {
  try {
    localStorage.setItem(key, value)
  } catch {
    /* 隐私模式下忽略持久化失败 */
  }
}

export function readReduceMotion(): boolean {
  return readRaw(REDUCE_MOTION_KEY) === '1'
}

/** 写入偏好并同步到 html 属性，样式与 JS 动画都读这个属性 */
export function setReduceMotion(enabled: boolean): void {
  writeRaw(REDUCE_MOTION_KEY, enabled ? '1' : '0')
  document.documentElement.dataset.reduceMotion = enabled ? '1' : '0'
}

/** JS 驱动的动画（条目滑动、ASCII 动效）是否应停用：用户开关或系统减少动效 */
export function prefersReducedMotion(): boolean {
  if (document.documentElement.dataset.reduceMotion === '1') return true
  try {
    return window.matchMedia('(prefers-reduced-motion: reduce)').matches
  } catch {
    return false
  }
}

export function readSidebarLaunch(): SidebarLaunch {
  const stored = readRaw(SIDEBAR_LAUNCH_KEY)
  return SIDEBAR_LAUNCH_VALUES.includes(stored as SidebarLaunch)
    ? (stored as SidebarLaunch)
    : 'remember'
}

export function writeSidebarLaunch(value: SidebarLaunch): void {
  writeRaw(SIDEBAR_LAUNCH_KEY, value)
}

export function readDensity(): Density {
  const stored = readRaw(DENSITY_KEY)
  return DENSITY_VALUES.includes(stored as Density) ? (stored as Density) : 'normal'
}

/** 写入偏好并同步到 html 属性，密度样式读这个属性 */
export function setDensity(value: Density): void {
  writeRaw(DENSITY_KEY, value)
  document.documentElement.dataset.density = value
}

export function readFontScale(): FontScale {
  const stored = readRaw(FONT_SCALE_KEY)
  return FONT_SCALE_VALUES.includes(stored as FontScale) ? (stored as FontScale) : 'medium'
}

/** 写入偏好并同步到 html 属性，字号缩放样式读这个属性；中档不缩放 */
export function setFontScale(value: FontScale): void {
  writeRaw(FONT_SCALE_KEY, value)
  document.documentElement.dataset.fontScale = value
}

export function readHiddenPlugins(): string[] {
  const raw = readRaw(HIDDEN_PLUGINS_KEY)
  if (!raw) return []
  try {
    const parsed: unknown = JSON.parse(raw)
    return Array.isArray(parsed) ? parsed.filter((item): item is string => typeof item === 'string') : []
  } catch {
    return []
  }
}

export function writeHiddenPlugins(ids: string[]): void {
  writeRaw(HIDDEN_PLUGINS_KEY, JSON.stringify(ids))
}

/** 读取可导入导出插件的开启列表；返回 null 表示该偏好尚未设置（键不存在或内容无法解析） */
export function readPortablePlugins(): string[] | null {
  const raw = readRaw(PORTABLE_PLUGINS_KEY)
  if (raw === null) return null
  try {
    const parsed: unknown = JSON.parse(raw)
    return Array.isArray(parsed) ? parsed.filter((item): item is string => typeof item === 'string') : null
  } catch {
    return null
  }
}

export function writePortablePlugins(ids: string[]): void {
  writeRaw(PORTABLE_PLUGINS_KEY, JSON.stringify(ids))
}

/** 上次停留的工具 id；未记录时返回空串 */
export function readLastTool(): string {
  return readRaw(LAST_TOOL_KEY) ?? ''
}

export function writeLastTool(id: string): void {
  writeRaw(LAST_TOOL_KEY, id)
}

export function readPinnedPlugins(): string[] {
  const raw = readRaw(PINNED_PLUGINS_KEY)
  if (!raw) return []
  try {
    const parsed: unknown = JSON.parse(raw)
    return Array.isArray(parsed) ? parsed.filter((item): item is string => typeof item === 'string') : []
  } catch {
    return []
  }
}

export function writePinnedPlugins(ids: string[]): void {
  writeRaw(PINNED_PLUGINS_KEY, JSON.stringify(ids))
}

/** 侧栏宽度的默认值与允许范围，拖动与读取共用 */
const SIDEBAR_WIDTH_DEFAULT = 232
const SIDEBAR_WIDTH_MIN = 180
const SIDEBAR_WIDTH_MAX = 360

function clampSidebarWidth(px: number): number {
  return Math.min(SIDEBAR_WIDTH_MAX, Math.max(SIDEBAR_WIDTH_MIN, Math.round(px)))
}

export function readSidebarWidth(): number {
  const raw = readRaw(SIDEBAR_WIDTH_KEY)
  const value = raw === null ? Number.NaN : Number(raw)
  return Number.isFinite(value) ? clampSidebarWidth(value) : SIDEBAR_WIDTH_DEFAULT
}

export function writeSidebarWidth(px: number): void {
  writeRaw(SIDEBAR_WIDTH_KEY, String(clampSidebarWidth(px)))
}
