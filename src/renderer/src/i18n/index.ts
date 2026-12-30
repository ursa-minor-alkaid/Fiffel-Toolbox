/**
 * 渲染层 i18n：四份字典、语言标签与 React 上下文。
 * 宿主界面语言存放在主进程 AppSettings.locale；localStorage 的 fiffel:locale 只是
 * 只读镜像，用于首屏同步读取，避免非简体中文用户启动时闪一下中文。
 */
import { createContext, createElement, useContext, useMemo, type ReactNode } from 'react'
import { LOCALES, type Locale } from '../../../shared/types'
import zhCN, { type MessageKey } from './zh-CN'
import zhTW from './zh-TW'
import en from './en'
import fr from './fr'

/** 以 zh-CN 字典的键集合作为全局文案键类型，其余字典必须逐键对应 */
export type { MessageKey }

/** 文案插值参数，模板中的 {name} 会被同名参数替换 */
export type TranslateParams = Record<string, string | number>

export type Translate = (key: MessageKey, params?: TranslateParams) => string

const DICTIONARIES: Record<Locale, Record<MessageKey, string>> = {
  'zh-CN': zhCN,
  'zh-TW': zhTW,
  en,
  fr
}

/** 各语言在设置项里的显示名，按 LOCALES 顺序展示 */
export const LOCALE_LABELS: Record<Locale, string> = {
  'zh-CN': '简体中文',
  'zh-TW': '繁體中文',
  en: 'English',
  fr: 'Français'
}

/** localStorage 中的语言镜像键，只作首屏同步读取，写入以主进程返回值为准 */
export const LOCALE_MIRROR_KEY = 'fiffel:locale'

export function isLocale(value: unknown): value is Locale {
  return typeof value === 'string' && (LOCALES as readonly string[]).includes(value)
}

/** 同步读取首屏语言镜像；缺省或非法值回落简体中文 */
export function readStoredLocale(): Locale {
  try {
    const raw = localStorage.getItem(LOCALE_MIRROR_KEY)
    return isLocale(raw) ? raw : 'zh-CN'
  } catch {
    return 'zh-CN'
  }
}

/** 写入语言镜像，供下次启动首屏同步读取 */
export function writeStoredLocale(locale: Locale): void {
  try {
    localStorage.setItem(LOCALE_MIRROR_KEY, locale)
  } catch {
    /* 隐私模式下忽略持久化失败 */
  }
}

/** 纯函数翻译：缺键回落 zh-CN，参数缺失时保留占位符原样 */
export function translate(locale: Locale, key: MessageKey, params?: TranslateParams): string {
  const dictionary = DICTIONARIES[locale] ?? zhCN
  const template = dictionary[key] ?? zhCN[key] ?? key
  if (!params) return template
  return template.replace(/\{(\w+)\}/g, (match, name: string) =>
    Object.hasOwn(params, name) ? String(params[name]) : match
  )
}

export interface I18nContextValue {
  locale: Locale
  t: Translate
  setLocale(locale: Locale): void
}

const I18nContext = createContext<I18nContextValue>({
  locale: 'zh-CN',
  t: (key, params) => translate('zh-CN', key, params),
  setLocale: () => undefined
})

export interface I18nProviderProps {
  locale: Locale
  onLocaleChange(locale: Locale): void
  children: ReactNode
}

/** 语言上下文提供者：locale 由 App 持有，setLocale 只通知上层更新，不直接写主进程 */
export function I18nProvider({
  locale,
  onLocaleChange,
  children
}: I18nProviderProps): JSX.Element {
  const value = useMemo<I18nContextValue>(
    () => ({
      locale,
      t: (key, params) => translate(locale, key, params),
      setLocale: onLocaleChange
    }),
    [locale, onLocaleChange]
  )
  return createElement(I18nContext.Provider, { value }, children)
}

export function useI18n(): I18nContextValue {
  return useContext(I18nContext)
}
