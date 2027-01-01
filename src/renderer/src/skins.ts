/**
 * 皮肤运行时：皮肤是 kind 为 skin 的插件，清单来自 listPlugins()。
 * 框架只保留切换、样式注入与回退，增删皮肤不再改这里。
 */
import type { Locale, PluginListEntry } from '../../shared/types'
import { readStoredLocale, translate } from './i18n'
import { localizeManifest } from './i18n/manifest'

export type SkinId = string

export interface Skin {
  id: SkinId
  name: string
  hint: string
  /** 预览色块：底色 + 主描边 + 强调色 */
  swatch: [string, string, string]
  /** 样式文件名，相对插件产物目录 */
  style: string
  /** 窗口底色，清单未给出时回退到计算样式 */
  windowBg?: string
}

export const SKIN_KEY = 'fiffel:skin'
export const LEGACY_SKIN_KEY = 'toolbox:skin'
export const LEGACY_THEME_KEY = 'toolbox:theme'

export const DEFAULT_SKIN: SkinId = 'plain'
const DEFAULT_STYLE = 'style.css'
/** 新皮肤样式表的最长等待时间，超时按加载失败回退 */
const STYLE_LOAD_TIMEOUT = 8000
/** 清单未就绪或皮肤未给出色块时的兜底配色，与默认皮肤一致 */
const FALLBACK_SWATCH: [string, string, string] = ['#f8f8f8', '#8c8c8c', '#111111']
const FALLBACK_WINDOW_BG = '#f8f8f8'

/** 皮肤清单可携带的扩展元数据；宿主按需透传，框架按缺省值兼容 */
interface SkinManifestExtras {
  hint?: unknown
  swatch?: unknown
  windowBg?: unknown
}

function readHint(entry: PluginListEntry, locale: Locale): string {
  const extras = entry as PluginListEntry & SkinManifestExtras
  if (typeof extras.hint === 'string' && extras.hint.trim()) return extras.hint
  return localizeManifest(entry, locale).description ?? ''
}

function readSwatch(entry: PluginListEntry): [string, string, string] {
  const value = (entry as PluginListEntry & SkinManifestExtras).swatch
  if (
    Array.isArray(value) &&
    value.length === 3 &&
    value.every((item) => typeof item === 'string' && item.trim())
  ) {
    return [value[0], value[1], value[2]]
  }
  return FALLBACK_SWATCH
}

function readWindowBg(entry: PluginListEntry): string | undefined {
  const value = (entry as PluginListEntry & SkinManifestExtras).windowBg
  return typeof value === 'string' && value.trim() ? value : undefined
}

/** 清单未就绪时的兜底皮肤，保证首屏有可用的默认外观 */
export function fallbackSkins(): Skin[] {
  // 首屏清单未就绪时用镜像里的语言取兜底名称
  const locale = readStoredLocale()
  return [
    {
      id: DEFAULT_SKIN,
      name: translate(locale, 'skins.fallback.name'),
      hint: translate(locale, 'skins.fallback.hint'),
      swatch: FALLBACK_SWATCH,
      style: DEFAULT_STYLE
    }
  ]
}

/** 从插件清单生成皮肤列表：仅取已启用的皮肤插件，没有可用项时返回空数组 */
export function skinsFromPlugins(entries: PluginListEntry[], locale: Locale): Skin[] {
  const list: Skin[] = []
  for (const entry of entries) {
    if (entry.kind !== 'skin' || entry.enabled === false) continue
    list.push({
      id: entry.id,
      name: localizeManifest(entry, locale).name || entry.id,
      hint: readHint(entry, locale),
      swatch: readSwatch(entry),
      style: entry.entry?.style?.trim() || DEFAULT_STYLE,
      windowBg: readWindowBg(entry)
    })
  }
  return list
}

export function isSkinId(skins: Skin[], value: unknown): value is SkinId {
  return typeof value === 'string' && skins.some((skin) => skin.id === value)
}

export function findSkin(skins: Skin[], id: SkinId): Skin | undefined {
  return skins.find((skin) => skin.id === id)
}

/** 当前 id 不在清单里时回退到清单首项 */
export function resolveSkinId(skins: Skin[], id: SkinId): SkinId {
  if (isSkinId(skins, id)) return id
  return skins[0]?.id ?? DEFAULT_SKIN
}

/** 从 localStorage 读取皮肤，兼容改名前的键与旧版明暗主题键；未传清单时不做可用性校验 */
export function readStoredSkin(skins?: Skin[]): SkinId {
  const known = (value: unknown): value is SkinId => {
    if (typeof value !== 'string' || !value) return false
    return !skins || !skins.length || skins.some((skin) => skin.id === value)
  }
  try {
    const stored = localStorage.getItem(SKIN_KEY) ?? localStorage.getItem(LEGACY_SKIN_KEY)
    if (known(stored)) return stored
    const legacyTheme = localStorage.getItem(LEGACY_THEME_KEY)
    if (legacyTheme === 'light') return 'paper'
    if (legacyTheme === 'dark') return 'terminal'
    if (legacyTheme) return DEFAULT_SKIN
  } catch {
    /* 隐私模式下忽略读取失败 */
  }
  const attr = document.documentElement.dataset.skin
  return known(attr) ? attr : DEFAULT_SKIN
}

/** 持久化皮肤选择，并清理旧键 */
function persistSkin(id: SkinId): void {
  try {
    localStorage.setItem(SKIN_KEY, id)
    localStorage.removeItem(LEGACY_SKIN_KEY)
    localStorage.removeItem(LEGACY_THEME_KEY)
  } catch {
    /* 隐私模式下忽略持久化失败 */
  }
}

/** 新样式就绪后再提交皮肤：对齐 data-skin、移除旧样式并同步窗口底色 */
function commitSkin(id: SkinId, skin: Skin | undefined): void {
  document.documentElement.dataset.skin = id
  releaseOtherSkinLinks(id)
  persistSkin(id)
  void window.fiffel?.setWindowBg(skin?.windowBg ?? readComputedWindowBg())
}

/** 切换后移除不再使用的皮肤样式 */
function releaseOtherSkinLinks(skinId: SkinId): void {
  const links = document.head.querySelectorAll<HTMLLinkElement>('link[data-skin-style]')
  for (const link of Array.from(links)) {
    if (link.dataset.skinStyle !== skinId) link.remove()
  }
}

/** 清单未给出窗口底色时，读取当前皮肤 --void 的计算值 */
function readComputedWindowBg(): string {
  const value = window.getComputedStyle(document.documentElement).getPropertyValue('--void').trim()
  return value || FALLBACK_WINDOW_BG
}

let applyToken = 0

export function applySkin(id: SkinId, skins: Skin[]): Promise<void> {
  const token = ++applyToken
  const skin = findSkin(skins, id)
  const style = skin?.style ?? DEFAULT_STYLE
  const existing = document.head.querySelector<HTMLLinkElement>(
    `link[data-skin-style="${id}"]`
  )
  if (existing && (existing.dataset.skinLoaded === '1' || existing.sheet)) {
    commitSkin(id, skin)
    return Promise.resolve()
  }
  // 未完成的同名样式表可能与上一次切换互相干扰，丢弃后重新加载
  existing?.remove()

  const link = document.createElement('link')
  link.rel = 'stylesheet'
  link.href = `fiffel-plugin://${id}/${style}`
  link.dataset.skinStyle = id

  return new Promise<void>((resolve) => {
    let timer = 0
    function cleanup(): void {
      window.clearTimeout(timer)
      link.removeEventListener('load', onLoad)
      link.removeEventListener('error', onError)
    }
    function fail(reason: string): void {
      cleanup()
      link.remove()
      if (token === applyToken) console.error(`皮肤样式加载失败：${id}，${reason}`)
      resolve()
    }
    function onLoad(): void {
      cleanup()
      if (token !== applyToken) {
        link.remove()
        resolve()
        return
      }
      link.dataset.skinLoaded = '1'
      commitSkin(id, skin)
      resolve()
    }
    function onError(): void {
      fail('样式表触发 error')
    }
    link.addEventListener('load', onLoad)
    link.addEventListener('error', onError)
    timer = window.setTimeout(
      () => fail(`超过 ${STYLE_LOAD_TIMEOUT / 1000} 秒未加载完成`),
      STYLE_LOAD_TIMEOUT
    )
    document.head.appendChild(link)
  })
}
