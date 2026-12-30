/**
 * 清单多语言取值：按当前界面语言取插件/皮肤的名称与描述，
 * 缺失或空串时回落到清单的基准字段（简体中文）。
 */
import type { Locale, PluginManifest } from '../../../shared/types'

/** 本地化后的清单文本；name 必有值，其余字段缺省表示清单未提供 */
export interface LocalizedManifestText {
  name: string
  description?: string
  portabilityDescription?: string
}

/** 取译文，缺失或空串（含纯空白）时回落到基准值，不修改入参 */
function pick(value: string | undefined, fallback: string | undefined): string | undefined {
  return typeof value === 'string' && value.trim() ? value : fallback
}

/** 按语言取清单文本：简体中文直接使用清单基准，其余语言优先取 i18n 译文 */
export function localizeManifest(entry: PluginManifest, locale: Locale): LocalizedManifestText {
  // 简体中文即清单基准语言，不读取 i18n 条目
  const translation = locale === 'zh-CN' ? undefined : entry.i18n?.[locale]
  return {
    name: pick(translation?.name, entry.name) ?? '',
    description: pick(translation?.description, entry.description),
    portabilityDescription: pick(
      translation?.portabilityDescription,
      entry.portability?.description
    )
  }
}
