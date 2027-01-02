import {
  Component,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ComponentType,
  type CSSProperties,
  type ErrorInfo,
  type MouseEvent as ReactMouseEvent,
  type PointerEvent as ReactPointerEvent,
  type ReactNode
} from 'react'
import { flushSync } from 'react-dom'
import { Settings } from 'lucide-react'
import { api } from './bridge'
import ContextMenu from './ContextMenu'
import { I18nProvider, isLocale, readStoredLocale, useI18n, writeStoredLocale } from './i18n'
import { localizeManifest } from './i18n/manifest'
import { pluginIcon } from './icons'
import { PluginIconView } from './plugin-icon'
import { ensurePluginStyle, loadPluginView } from './plugin-runtime'
import { applySkin, readStoredSkin, resolveSkinId, skinsFromPlugins, type SkinId } from './skins'
import { markUiReady } from './splash'
import TitleBar, { toggleMaximize } from './TitleBar'
import SettingsPage from './settings/SettingsPage'
import { DEFAULT_SECTION, settingsSections, type SectionId } from './settings/categories'
import {
  prefersReducedMotion,
  readDensity,
  readFontScale,
  readHiddenPlugins,
  readLastTool,
  readPinnedPlugins,
  readReduceMotion,
  readSidebarLaunch,
  readSidebarWidth,
  setDensity,
  setFontScale,
  setReduceMotion,
  writeHiddenPlugins,
  writeLastTool,
  writePinnedPlugins,
  writeSidebarWidth
} from './prefs'
import type { Locale, PluginListEntry, UpdateState } from '../../shared/types'

/** 图标能否渲染：字符串与 lucide 走内置图标白名单，svg 与 dataUri 要求内容非空 */
function hasRenderableIcon(icon: PluginListEntry['icon']): boolean {
  if (!icon) return false
  if (typeof icon === 'string') return Boolean(pluginIcon(icon))
  if (icon.type === 'lucide') return Boolean(pluginIcon(icon.name))
  if (icon.type === 'svg') return Boolean(icon.svg.trim())
  if (icon.type === 'dataUri') return /^data:image\//i.test(icon.uri)
  return false
}

interface PluginBoundaryProps {
  children: ReactNode
  /** 当前语言的错误标题模板，渲染异常时使用 */
  formatTitle(message: string): string
  retryLabel: string
}

interface PluginBoundaryState {
  error: Error | null
}

/** 只包裹插件内容区，渲染异常时显示错误与重试，标题栏与侧边栏保持可用 */
class PluginBoundary extends Component<PluginBoundaryProps, PluginBoundaryState> {
  state: PluginBoundaryState = { error: null }

  static getDerivedStateFromError(error: unknown): PluginBoundaryState {
    return { error: error instanceof Error ? error : new Error(String(error)) }
  }

  componentDidCatch(error: Error, info: ErrorInfo): void {
    console.error('插件视图渲染失败', error, info)
  }

  render(): ReactNode {
    if (this.state.error) {
      return (
        <div className="empty" role="alert">
          <span className="empty-mark" aria-hidden="true" />
          <span>{this.props.formatTitle(this.state.error.message)}</span>
          <button type="button" className="ghost" onClick={() => this.setState({ error: null })}>
            {this.props.retryLabel}
          </button>
        </div>
      )
    }
    return this.props.children
  }
}

type ViewState =
  | { status: 'loading' }
  | { status: 'ready'; Component: ComponentType }
  | { status: 'error'; message: string; missing: boolean }

interface PluginViewProps {
  plugin: PluginListEntry
  /** 视图加载结束（成功、缺失或失败）后通知外壳，供开屏判断界面是否加载完成 */
  onReady: (id: string) => void
}

/** 按清单注入插件样式并动态加载视图；加载中与失败都只占内容区，不影响外壳 */
function PluginView({ plugin, onReady }: PluginViewProps): JSX.Element {
  const { t } = useI18n()
  const [state, setState] = useState<ViewState>({ status: 'loading' })

  useEffect(() => {
    let alive = true
    setState({ status: 'loading' })
    ensurePluginStyle(plugin)
    void loadPluginView(plugin)
      .then((Component) => {
        if (!alive) return
        if (!Component) {
          // 只记录缺失状态，文案在渲染时按当前语言取
          setState({ status: 'error', message: '', missing: true })
          return
        }
        setState({ status: 'ready', Component })
      })
      .catch((err: unknown) => {
        if (!alive) return
        setState({
          status: 'error',
          message: err instanceof Error ? err.message : String(err),
          missing: false
        })
      })
      .finally(() => {
        if (alive) onReady(plugin.id)
      })
    return () => {
      alive = false
    }
  }, [plugin, onReady])

  if (state.status === 'loading') {
    return (
      <div className="empty" role="status" aria-busy="true">
        <span className="empty-mark" aria-hidden="true" />
        <span>{t('app.pluginView.loading')}</span>
      </div>
    )
  }
  if (state.status === 'error') {
    return (
      <div className="empty" role="alert">
        <span className="empty-mark" aria-hidden="true" />
        <span>
          {t('app.pluginView.loadError', {
            message: state.missing ? t('app.pluginView.missingExport') : state.message
          })}
        </span>
      </div>
    )
  }
  const ActiveComponent = state.Component
  return (
    <PluginBoundary
      formatTitle={(message) => t('app.pluginBoundary.error', { message })}
      retryLabel={t('app.pluginBoundary.retry')}
    >
      <ActiveComponent />
    </PluginBoundary>
  )
}

const pad = (value: number): string => String(value).padStart(2, '0')

const SIDEBAR_KEY = 'fiffel:sidebar'
const LEGACY_SIDEBAR_KEY = 'toolbox:sidebar'
const ORDER_KEY = 'fiffel:plugin-order'

function readCollapsed(): boolean {
  try {
    return (
      (localStorage.getItem(SIDEBAR_KEY) ?? localStorage.getItem(LEGACY_SIDEBAR_KEY)) ===
      'collapsed'
    )
  } catch {
    return false
  }
}

function readOrder(): string[] {
  try {
    const raw = localStorage.getItem(ORDER_KEY)
    if (!raw) return []
    const parsed: unknown = JSON.parse(raw)
    return Array.isArray(parsed) ? parsed.filter((item): item is string => typeof item === 'string') : []
  } catch {
    return []
  }
}

/** 按保存的顺序排列，未记录的新插件排在末尾并保持原有相对顺序 */
function applyOrder(list: PluginListEntry[], order: string[]): PluginListEntry[] {
  if (!order.length) return list
  const rank = new Map(order.map((id, index) => [id, index]))
  const indexed = list.map((plugin, index) => ({ plugin, index }))
  indexed.sort((a, b) => {
    const ra = rank.get(a.plugin.id) ?? Number.MAX_SAFE_INTEGER
    const rb = rank.get(b.plugin.id) ?? Number.MAX_SAFE_INTEGER
    return ra === rb ? a.index - b.index : ra - rb
  })
  return indexed.map((entry) => entry.plugin)
}

const SIDEBAR_WIDTH_DEFAULT = 232
const SIDEBAR_WIDTH_MIN = 180
const SIDEBAR_WIDTH_MAX = 360

const clampSidebarWidth = (px: number): number =>
  Math.min(SIDEBAR_WIDTH_MAX, Math.max(SIDEBAR_WIDTH_MIN, Math.round(px)))

/** 置顶项按置顶顺序排在前面，其余保持传入顺序 */
function applyPinned(list: PluginListEntry[], pinned: string[]): PluginListEntry[] {
  if (!pinned.length) return list
  const rank = new Map(pinned.map((id, index) => [id, index]))
  const head = list
    .filter((plugin) => rank.has(plugin.id))
    .sort((a, b) => (rank.get(a.id) ?? 0) - (rank.get(b.id) ?? 0))
  const rest = list.filter((plugin) => !rank.has(plugin.id))
  return [...head, ...rest]
}

/** 这些更新阶段视为有新版本，标题栏显示角标 */
function updateBadgeVisible(phase: UpdateState['phase']): boolean {
  return (
    phase === 'available' ||
    phase === 'downloading' ||
    phase === 'downloaded' ||
    phase === 'installing'
  )
}

/** 图标底色轮换，按插件 id 计算，排序变化时配色不变 */
function toneOf(id: string): number {
  let hash = 0
  for (let i = 0; i < id.length; i += 1) {
    hash = (hash * 31 + id.charCodeAt(i)) % 9973
  }
  return hash % 4
}

/** 应用根组件：持有界面语言，首屏同步读镜像，启动后与主进程设置对齐 */
export default function App(): JSX.Element {
  const [locale, setLocale] = useState<Locale>(() => {
    // 同步读镜像作为首屏语言，避免非简体中文用户启动时先闪中文
    const stored = readStoredLocale()
    document.documentElement.lang = stored
    return stored
  })

  // 语言变化时同步 html lang 与首屏镜像
  useEffect(() => {
    document.documentElement.lang = locale
    writeStoredLocale(locale)
  }, [locale])

  // 以主进程设置为权威值对齐一次并回写镜像；读取失败时沿用本地镜像
  useEffect(() => {
    let alive = true
    void window.fiffel
      .getAppSettings()
      .then((settings) => {
        if (!alive) return
        if (isLocale(settings.locale)) setLocale(settings.locale)
      })
      .catch(() => {
        /* 读取失败时沿用本地镜像 */
      })
    return () => {
      alive = false
    }
  }, [])

  return (
    <I18nProvider locale={locale} onLocaleChange={setLocale}>
      <AppShell />
    </I18nProvider>
  )
}

function AppShell(): JSX.Element {
  const { t, locale } = useI18n()
  const [allPlugins, setAllPlugins] = useState<PluginListEntry[]>([])
  const [manifestState, setManifestState] = useState<'pending' | 'ready' | 'failed'>('pending')
  const [loadError, setLoadError] = useState('')
  const [order, setOrder] = useState<string[]>(readOrder)
  const [hidden, setHidden] = useState<string[]>(readHiddenPlugins)
  const [pinned, setPinned] = useState<string[]>(readPinnedPlugins)
  const [active, setActive] = useState('')
  const [dragId, setDragId] = useState('')
  const [sidebarWidth, setSidebarWidth] = useState<number>(readSidebarWidth)
  const [resizing, setResizing] = useState(false)
  const [menu, setMenu] = useState<{ x: number; y: number; id: string } | null>(null)
  const [updateAvailable, setUpdateAvailable] = useState(false)
  const [collapsed, setCollapsed] = useState<boolean>(() => {
    const launch = readSidebarLaunch()
    if (launch === 'expanded') return false
    if (launch === 'collapsed') return true
    return readCollapsed()
  })
  const [skin, setSkin] = useState<SkinId>(() => readStoredSkin())
  const [skinSettled, setSkinSettled] = useState(false)
  const [readyViewId, setReadyViewId] = useState('')
  const [inSettings, setInSettings] = useState(false)
  const [section, setSection] = useState<SectionId>(DEFAULT_SECTION)
  const [version, setVersion] = useState('')
  const navRef = useRef<HTMLElement | null>(null)
  const dragRef = useRef<{
    id: string
    startX: number
    startY: number
    pointerY: number
    moved: boolean
  } | null>(null)

  const suppressClick = useRef(false)

  const plugins = useMemo(() => applyOrder(allPlugins, order), [allPlugins, order])
  const visiblePlugins = useMemo(
    () =>
      applyPinned(
        plugins.filter(
          (plugin) =>
            plugin.kind !== 'skin' && plugin.enabled !== false && !hidden.includes(plugin.id)
        ),
        pinned
      ),
    [plugins, hidden, pinned]
  )
  // 皮肤清单在插件列表就绪后生成；就绪前不写入 data-skin，沿用首屏脚本的取值
  const skins = useMemo(() => skinsFromPlugins(allPlugins, locale), [allPlugins, locale])
  const skinsReady = manifestState === 'ready' && skins.length > 0
  const resolvedSkin = skinsReady ? resolveSkinId(skins, skin) : skin

  const refreshPlugins = useCallback(async (): Promise<PluginListEntry[]> => {
    const list = await api.listPlugins()
    setAllPlugins(list)
    setManifestState('ready')
    return applyOrder(list, order)
  }, [order])

  useEffect(() => {
    let alive = true
    void api
      .listPlugins()
      .then((list) => {
        if (!alive) return
        setAllPlugins(list)
        setManifestState('ready')
        // 清单首次加载成功时恢复上次工具，只认可见插件，否则回落到第一个可见插件
        setActive((current) => {
          if (current) return current
          const hiddenIds = readHiddenPlugins()
          const visible = applyPinned(
            applyOrder(list, readOrder()).filter(
              (plugin) =>
                plugin.kind !== 'skin' &&
                plugin.enabled !== false &&
                !hiddenIds.includes(plugin.id)
            ),
            readPinnedPlugins()
          )
          const last = readLastTool()
          return visible.some((plugin) => plugin.id === last)
            ? last
            : (visible[0]?.id ?? '')
        })
      })
      .catch((err: unknown) => {
        if (!alive) return
        setLoadError(err instanceof Error ? err.message : String(err))
        setManifestState('failed')
      })
    return () => {
      alive = false
    }
  }, [])

  useEffect(() => {
    try {
      localStorage.setItem(SIDEBAR_KEY, collapsed ? 'collapsed' : 'expanded')
      localStorage.removeItem(LEGACY_SIDEBAR_KEY)
    } catch {
      /* 隐私模式下忽略持久化失败 */
    }
  }, [collapsed])

  useEffect(() => {
    writeHiddenPlugins(hidden)
  }, [hidden])

  useEffect(() => {
    writePinnedPlugins(pinned)
  }, [pinned])

  // 记住上次停留的工具，启动时恢复；停在设置页时不写入工具 id
  useEffect(() => {
    if (inSettings || !active) return
    writeLastTool(active)
  }, [active, inSettings])

  // 订阅主进程更新状态，有可用更新时在标题栏显示角标
  useEffect(() => {
    let alive = true
    const apply = (state: UpdateState): void => {
      if (alive) setUpdateAvailable(updateBadgeVisible(state.phase))
    }
    const off = window.fiffel.onUpdateState(apply)
    void window.fiffel
      .getUpdateState()
      .then(apply)
      .catch(() => {
        /* 读取失败时不显示角标 */
      })
    return () => {
      alive = false
      off()
    }
  }, [])

  useEffect(() => {
    if (manifestState === 'pending') return
    if (manifestState === 'failed') {
      console.error('皮肤清单加载失败，保持当前皮肤')
      setSkinSettled(true)
      return
    }
    if (!skins.length) {
      console.error('没有可用的皮肤插件，保持当前皮肤')
      setSkinSettled(true)
      return
    }
    let alive = true
    void applySkin(resolvedSkin, skins).then(() => {
      if (alive) setSkinSettled(true)
    })
    return () => {
      alive = false
    }
  }, [manifestState, resolvedSkin, skins])

  // 记录的皮肤不可用（被禁用或已删除）时，对齐到清单里的可用项
  useEffect(() => {
    if (skinsReady && resolvedSkin !== skin) setSkin(resolvedSkin)
  }, [skinsReady, resolvedSkin, skin])

  useEffect(() => {
    setReduceMotion(readReduceMotion())
    setDensity(readDensity())
    setFontScale(readFontScale())
  }, [])

  useEffect(() => {
    let alive = true
    void window.fiffel
      .appInfo()
      .then((info) => {
        if (alive) setVersion(info.version)
      })
      .catch(() => {
        /* 版本读取失败时保留占位符 */
      })
    return () => {
      alive = false
    }
  }, [])

  // 隐藏状态变化或插件加载完成后，保证 active 始终落在可见插件上
  useEffect(() => {
    if (!allPlugins.length) return
    if (visiblePlugins.some((plugin) => plugin.id === active)) return
    setActive(visiblePlugins[0]?.id ?? '')
  }, [active, allPlugins.length, visiblePlugins])

  const activeIndex = Math.max(
    0,
    visiblePlugins.findIndex((plugin) => plugin.id === active)
  )
  const activePlugin = visiblePlugins[activeIndex]
  const activeText = activePlugin ? localizeManifest(activePlugin, locale) : null

  const handleViewReady = useCallback((id: string): void => {
    setReadyViewId(id)
  }, [])

  // 开屏退场时机：动画播完一遍与界面完全加载完成取较大值，界面就绪包含清单、皮肤样式与首个插件视图
  const activeViewReady =
    inSettings || !activePlugin || readyViewId === activePlugin.id
  const uiReady = manifestState !== 'pending' && skinSettled && activeViewReady
  useEffect(() => {
    if (uiReady) markUiReady()
  }, [uiReady])

  const sectionLabel =
    settingsSections(t).find((item) => item.id === section)?.label ?? ''
  const currentTitle = inSettings
    ? t('app.title.settings', { section: sectionLabel })
    : (activeText?.name ?? 'Fiffel')
  const title = collapsed ? `Fiffel · ${currentTitle}` : currentTitle

  const commitOrder = (next: string[]): void => {
    setOrder(next)
    try {
      localStorage.setItem(ORDER_KEY, JSON.stringify(next))
    } catch {
      /* 隐私模式下忽略持久化失败 */
    }
  }

  /** 拖拽提交新顺序后只保留「置顶在前」：被拖到首个非置顶项之后的原置顶项取消置顶 */
  const reconcilePinned = (visibleIds: string[]): void => {
    setPinned((current) => {
      if (!current.length) return current
      const pinnedSet = new Set(current)
      const firstOther = visibleIds.findIndex((id) => !pinnedSet.has(id))
      const kept = current.filter((id) => {
        if (firstOther < 0) return true
        const index = visibleIds.indexOf(id)
        // 隐藏或已不存在的置顶项不在可见列表里，保留原状
        return index < 0 || index < firstOther
      })
      const keptSet = new Set(kept)
      // 可见的置顶项按拖拽后的先后重排，隐藏的置顶项保持相对顺序排在后面
      const ordered = visibleIds.filter((id) => keptSet.has(id))
      const missing = kept.filter((id) => !visibleIds.includes(id))
      const next = [...ordered, ...missing]
      const same =
        next.length === current.length && next.every((id, index) => id === current[index])
      return same ? current : next
    })
  }

  const closeMenu = useCallback((): void => setMenu(null), [])

  /** 右键菜单：阻止默认菜单，并吞掉紧随其后的 click，避免误切换工具 */
  const openMenu = (event: ReactMouseEvent<HTMLButtonElement>, id: string): void => {
    event.preventDefault()
    suppressClick.current = true
    window.setTimeout(() => {
      suppressClick.current = false
    }, 0)
    setMenu({ x: event.clientX, y: event.clientY, id })
  }

  /** 拖动侧栏右缘调整宽度，拖动中只更新状态，松手时才写偏好 */
  const beginResize = (event: ReactPointerEvent<HTMLDivElement>): void => {
    if (event.button !== 0) return
    event.preventDefault()
    const startX = event.clientX
    const startWidth = sidebarWidth
    const pointerId = event.pointerId
    let latest = startWidth
    setResizing(true)

    const onMove = (moveEvent: PointerEvent): void => {
      if (moveEvent.pointerId !== pointerId) return
      const next = clampSidebarWidth(startWidth + moveEvent.clientX - startX)
      latest = next
      setSidebarWidth(next)
    }

    const finish = (): void => {
      window.removeEventListener('pointermove', onMove)
      window.removeEventListener('pointerup', finish)
      window.removeEventListener('pointercancel', finish)
      window.removeEventListener('blur', finish)
      setResizing(false)
      writeSidebarWidth(latest)
    }

    window.addEventListener('pointermove', onMove)
    window.addEventListener('pointerup', finish)
    window.addEventListener('pointercancel', finish)
    window.addEventListener('blur', finish)
  }

  /** 顺序变化后让受影响的条目滑到新位置，和提示词列表保持同一手感 */
  const flipNavItems = (first: Map<string, number>): void => {
    const nav = navRef.current
    if (!nav) return
    const reduced = prefersReducedMotion()
    for (const node of nav.querySelectorAll<HTMLElement>('.nav-item[data-id]')) {
      const id = node.dataset.id ?? ''
      const prev = first.get(id)
      if (prev == null) continue
      // 先取消上一段滑动动画，再量最终位置，避免动画叠加
      node.getAnimations().forEach((animation) => animation.cancel())
      const delta = prev - node.getBoundingClientRect().top
      if (reduced || Math.abs(delta) < 1) continue
      node.animate(
        [{ transform: `translateY(${delta}px)` }, { transform: 'translateY(0)' }],
        { duration: 170, easing: 'cubic-bezier(0.22, 1, 0.36, 1)' }
      )
    }
  }

  /**
   * 指针越过其他条目中点就换位。
   * 判定使用 offsetTop/offsetHeight 这类布局坐标，滑动动画产生的 transform 不会干扰命中。
   */
  const moveDrag = (pointerY: number): void => {
    const nav = navRef.current
    const drag = dragRef.current
    if (!nav || !drag) return

    const nodes = Array.from(nav.querySelectorAll<HTMLElement>('.nav-item[data-id]'))
    const ids = nodes.map((node) => node.dataset.id ?? '').filter(Boolean)
    if (ids.length < 2) return

    const others = nodes.filter((node) => node.dataset.id !== drag.id)
    const anchor = others[0] ?? nodes[0]
    const parent = anchor.offsetParent as HTMLElement | null
    const originTop = parent
      ? parent.getBoundingClientRect().top + parent.clientTop
      : nav.getBoundingClientRect().top
    const localY = pointerY + nav.scrollTop - originTop

    let insertAt = others.length
    for (let index = 0; index < others.length; index += 1) {
      const mid = others[index].offsetTop + others[index].offsetHeight / 2
      if (localY < mid) {
        insertAt = index
        break
      }
    }

    const without = ids.filter((id) => id !== drag.id)
    without.splice(insertAt, 0, drag.id)
    if (without.join('|') === ids.join('|')) return

    const first = new Map<string, number>()
    for (const node of nodes) {
      first.set(node.dataset.id ?? '', node.getBoundingClientRect().top)
    }

    // 隐藏插件不在可见列表里，按原相对顺序追加到末尾，避免被挤出持久化顺序
    const visibleIds = new Set(without)
    const tail = plugins
      .map((plugin) => plugin.id)
      .filter((id) => !visibleIds.has(id))

    // 同步提交后再量位置，保证滑动起点就是用户当前看到的位置
    flushSync(() => {
      commitOrder([...without, ...tail])
      reconcilePinned(without)
    })
    flipNavItems(first)
  }

  const beginDrag = (event: ReactPointerEvent<HTMLButtonElement>, id: string): void => {
    if (event.button !== 0) return
    dragRef.current = {
      id,
      startX: event.clientX,
      startY: event.clientY,
      pointerY: event.clientY,
      moved: false
    }
    const pointerId = event.pointerId
    let frame = 0

    // 统一在每帧处理贴边滚动与换位，避免高频 pointermove 反复重排
    const tick = (): void => {
      const drag = dragRef.current
      const nav = navRef.current
      if (!drag || !nav) return
      const box = nav.getBoundingClientRect()
      const edge = 32
      if (drag.pointerY < box.top + edge) {
        nav.scrollTop -= Math.ceil((box.top + edge - drag.pointerY) / 4)
      } else if (drag.pointerY > box.bottom - edge) {
        nav.scrollTop += Math.ceil((drag.pointerY - box.bottom + edge) / 4)
      }
      moveDrag(drag.pointerY)
      frame = requestAnimationFrame(tick)
    }

    const onMove = (moveEvent: PointerEvent): void => {
      if (moveEvent.pointerId !== pointerId) return
      const drag = dragRef.current
      if (!drag) return
      drag.pointerY = moveEvent.clientY
      if (!drag.moved) {
        const far =
          Math.abs(moveEvent.clientY - drag.startY) >= 4 ||
          Math.abs(moveEvent.clientX - drag.startX) >= 4
        if (!far) return
        drag.moved = true
        suppressClick.current = true
        setDragId(id)
        frame = requestAnimationFrame(tick)
      }
      moveEvent.preventDefault()
    }

    const finish = (): void => {
      window.removeEventListener('pointermove', onMove)
      window.removeEventListener('pointerup', finish)
      window.removeEventListener('pointercancel', finish)
      window.removeEventListener('blur', finish)
      if (frame) cancelAnimationFrame(frame)
      const moved = dragRef.current?.moved ?? false
      dragRef.current = null
      setDragId('')
      if (moved) {
        window.setTimeout(() => {
          suppressClick.current = false
        }, 0)
      }
    }

    window.addEventListener('pointermove', onMove, { passive: false })
    window.addEventListener('pointerup', finish)
    window.addEventListener('pointercancel', finish)
    window.addEventListener('blur', finish)
  }

  return (
    <div className="shell">
      <div
        className={`app${collapsed ? ' is-collapsed' : ''}${resizing ? ' is-resizing' : ''}`}
        style={{ '--sidebar-w': `${sidebarWidth}px` } as CSSProperties}
      >
        <aside className="sidebar">
          <div className="side-head" onDoubleClick={toggleMaximize}>
            <div className="brand-row">
              <div className="brand-word" data-text="Fiffel">
                Fiffel
              </div>
              <button
                className="sidebar-toggle"
                onClick={() => setCollapsed((value) => !value)}
                title={collapsed ? t('app.sidebar.expand') : t('app.sidebar.collapse')}
                aria-label={collapsed ? t('app.sidebar.expand') : t('app.sidebar.collapse')}
                aria-expanded={!collapsed}
              >
                {collapsed ? '»' : '«'}
              </button>
            </div>
          </div>
          <div className="brand">
            <div className="brand-rule" />
            <div className="brand-meta">FIFFEL / LOCAL</div>
          </div>

          <div className="nav-group-label">{t('app.nav.tools')}</div>
          <nav
            className={`nav${dragId ? ' is-sorting' : ''}`}
            aria-label={t('app.nav.pluginsAria')}
            ref={navRef}
          >
            {visiblePlugins.map((plugin, index) => {
              const text = localizeManifest(plugin, locale)
              return (
                <button
                  key={plugin.id}
                  type="button"
                  data-id={plugin.id}
                  data-tone={toneOf(plugin.id)}
                  className={[
                    'nav-item',
                    plugin.id === active && !inSettings ? 'active' : '',
                    plugin.id === dragId ? 'is-dragging' : ''
                  ]
                    .filter(Boolean)
                    .join(' ')}
                  style={{
                    animationDelay: `${60 + index * 45}ms`,
                    // 拖动时用不透明底色垫底，避免换位重叠时透出下方文字；行内样式才能压过皮肤
                    ...(plugin.id === dragId
                      ? {
                          backgroundColor: 'var(--nav-drag-bg, var(--panel-2))',
                          backgroundImage:
                            'linear-gradient(var(--nav-hover-bg), var(--nav-hover-bg))'
                        }
                      : {})
                  }}
                  onPointerDown={(event) => beginDrag(event, plugin.id)}
                  onContextMenu={(event) => openMenu(event, plugin.id)}
                  onClick={() => {
                    if (suppressClick.current) return
                    setInSettings(false)
                    setActive(plugin.id)
                  }}
                  title={collapsed ? text.name : (text.description ?? text.name)}
                >
                  <span className="nav-tile" aria-hidden="true">
                    {hasRenderableIcon(plugin.icon) ? (
                      <PluginIconView icon={plugin.icon} size={15} />
                    ) : (
                      plugin.name.slice(0, 1)
                    )}
                  </span>
                  <span className="nav-text">
                    <span className="nav-label">{text.name}</span>
                    <span className="nav-desc">
                      {text.description ?? t('app.nav.localTool')}
                    </span>
                  </span>
                  <span className="nav-grip" aria-hidden="true" />
                </button>
              )
            })}
            {!visiblePlugins.length && (
              <p className="nav-empty">
                {loadError
                  ? t('app.nav.loadFailed', { error: loadError })
                  : t('app.nav.empty')}
              </p>
            )}
          </nav>

          <div className="sidebar-foot">
            <button
              type="button"
              className={`foot-settings${inSettings ? ' active' : ''}`}
              onClick={() => setInSettings(true)}
              title={t('app.sidebar.settings')}
              aria-current={inSettings ? 'page' : undefined}
            >
              <Settings size={16} strokeWidth={1.7} aria-hidden="true" />
              <span className="foot-settings-text">{t('app.sidebar.settings')}</span>
            </button>
            <span className="foot-version">
              {t('app.footer.version', { version: version || '—' })}
            </span>
          </div>
          {!collapsed && (
            <div
              className="sidebar-resizer"
              role="separator"
              aria-orientation="vertical"
              onPointerDown={beginResize}
              onDoubleClick={() => {
                setSidebarWidth(SIDEBAR_WIDTH_DEFAULT)
                writeSidebarWidth(SIDEBAR_WIDTH_DEFAULT)
              }}
            />
          )}
        </aside>

        <TitleBar
          title={title}
          updateAvailable={updateAvailable}
          onUpdateClick={() => {
            setInSettings(true)
            setSection('about')
          }}
        />

        <main className="main">
          <div className="sky-stars" aria-hidden="true">
            <i />
            <i />
            <i />
            <i />
            <i />
          </div>
          {inSettings ? (
            <SettingsPage
              section={section}
              onSectionChange={setSection}
              skin={resolvedSkin}
              skins={skins}
              onSkinChange={setSkin}
              plugins={plugins}
              onRefreshPlugins={refreshPlugins}
              hiddenPlugins={hidden}
              onToggleHidden={(id, next) => {
                setHidden((list) => {
                  if (next) return list.includes(id) ? list : [...list, id]
                  return list.filter((item) => item !== id)
                })
              }}
            />
          ) : (
            <>
              <header className="plate">
                <div className="plate-row">
                  <span className="plate-kicker">
                    Section {pad(activeIndex + 1)} / {pad(visiblePlugins.length)}
                  </span>
                  {activePlugin?.version && (
                    <span className="plate-version">v{activePlugin.version}</span>
                  )}
                </div>
                <h1>{activeText?.name ?? 'Fiffel'}</h1>
                <p>{activeText?.description ?? t('app.pluginFallback')}</p>
                <span className="plate-rule" />
              </header>

              <div className="page" key={active || 'empty'} data-plugin={activePlugin?.id}>
                {activePlugin ? (
                  <PluginView plugin={activePlugin} onReady={handleViewReady} />
                ) : (
                  <div className="empty">
                    <span className="empty-mark" aria-hidden="true" />
                    <span>{t('app.pluginFallback')}</span>
                  </div>
                )}
              </div>
            </>
          )}
        </main>
      </div>

      {menu && (
        <ContextMenu
          x={menu.x}
          y={menu.y}
          onClose={closeMenu}
          items={[
            {
              id: 'hide',
              label: t('app.nav.menu.hide'),
              onSelect: () =>
                setHidden((list) => (list.includes(menu.id) ? list : [...list, menu.id]))
            },
            {
              id: 'manage',
              label: t('app.nav.menu.manage'),
              onSelect: () => {
                setInSettings(true)
                setSection('plugins')
              }
            },
            {
              id: 'pin',
              label: pinned.includes(menu.id) ? t('app.nav.menu.unpin') : t('app.nav.menu.pin'),
              onSelect: () =>
                setPinned((list) =>
                  list.includes(menu.id)
                    ? list.filter((item) => item !== menu.id)
                    : [menu.id, ...list.filter((item) => item !== menu.id)]
                )
            }
          ]}
        />
      )}
    </div>
  )
}
