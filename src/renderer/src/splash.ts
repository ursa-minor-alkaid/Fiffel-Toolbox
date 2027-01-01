/**
 * 开屏控制：开屏时长取「开屏动画完整播放一遍的时长」与「界面完全加载好的时间」的较大值。
 * 窗口以 show:false 创建，首帧绘制前窗口仍不可见；因此动画在框架样式里默认暂停，
 * 等主进程通知窗口已显示、皮肤字体就绪后再开始播放，避免动画在窗口看不见时提前流逝。
 * 从本模块执行起就让 #root 不可见（html[data-splash='1']，布局照常进行）：界面首屏的首次绘制要编译大量着色器
 * 并栅格化整个界面，会把 GPU 进程主线程占满约一秒，同期任何动画都出不了帧。
 * 动画播完后在不透明的开屏下方恢复界面绘制，等这场风暴过去、出帧平稳，再结合界面就绪信号淡出。
 * 界面就绪后收集开屏子树内所有有限循环的 CSS 动画，逐个等待 finished；无限循环动画（如光标闪烁）不参与等待。
 * 减少动效开启时全局关闭动画与过渡，此时仅在窗口显示且界面就绪后立即移除开屏。
 */

/** 等待开屏动画的超时保护，避免异常动画卡住启动流程 */
const SPLASH_WAIT_CAP = 6000
/** 显示通知迟迟未到时向主进程确认窗口状态的等待时间 */
const SHOWN_FALLBACK = 2500
/** 皮肤字体就绪的最长等待时间，避免字体异常拖慢开屏起播 */
const FONTS_WAIT_CAP = 600
/** 界面长期未就绪时的兜底移除时间 */
const SPLASH_FALLBACK = 15000
/** 退场过渡的兜底时长，需大于框架 .splash 的 opacity 过渡 */
const LEAVE_FALLBACK = 500
/** 界面恢复绘制后等出帧平稳的兜底时长，界面迟迟不落定时照常退场 */
const CALM_CAP = 2500
/** 出帧间隔超过该毫秒数视为仍被栅格化阻塞 */
const FRAME_BUDGET = 34
/** 连续这么久没有出现任何停顿，才视为出帧恢复平稳；主线程长任务之后合成器会连发几帧，按帧数计数会被误判 */
const CALM_WINDOW = 120

let settled = false
let uiReady = false

function readSplash(): HTMLElement | null {
  return document.getElementById('splash')
}

function nextFrame(): Promise<void> {
  return new Promise((resolve) => {
    let done = false
    let timer = 0
    const finish = (): void => {
      if (done) return
      done = true
      window.clearTimeout(timer)
      resolve()
    }
    window.requestAnimationFrame(finish)
    timer = window.setTimeout(finish, 250)
  })
}

/**
 * 窗口以 show:false 创建，但隐藏期间页面仍在出帧且 visibilityState 仍为 visible，
 * 动画一旦起播就会在看不见的窗口里流逝。ready-to-show 要等页面 load 结束，可能晚于本模块执行很久，
 * 所以显示通知的兜底计时器不能单独放行：到点后先向主进程确认窗口已显示，未显示就继续等通知。
 */
async function waitForWindowShown(): Promise<void> {
  const subscribe = window.fiffel?.onWindowShown
  // 没有预加载桥接（如直接在浏览器里预览）时无从确认窗口状态，直接起播
  if (!subscribe) return
  await new Promise<void>((resolve) => {
    let done = false
    let timer = 0
    let off: (() => void) | undefined
    const finish = (): void => {
      if (done) return
      done = true
      window.clearTimeout(timer)
      off?.()
      resolve()
    }
    off = subscribe(finish)
    if (done) return
    timer = window.setTimeout(() => {
      void window.fiffel
        ?.windowState?.()
        .then((state) => {
          if (state.visible) finish()
        })
        .catch(() => undefined)
    }, SHOWN_FALLBACK)
  })
}

async function waitForFonts(): Promise<void> {
  if (document.documentElement.dataset.reduceMotion === '1') return
  if (!document.fonts?.ready) return
  await Promise.race([
    document.fonts.ready.then(() => undefined),
    new Promise<void>((resolve) => {
      window.setTimeout(resolve, FONTS_WAIT_CAP)
    })
  ])
}

/** 窗口显示且字体就绪后解除暂停，让皮肤动画从 0 完整播放一遍 */
async function playSplash(): Promise<void> {
  const splash = readSplash()
  if (!splash) return
  await waitForWindowShown()
  await waitForFonts()
  // 等两帧再起播：窗口可见后先让首屏内容完成绘制，避免动画开头在首帧前流逝
  await nextFrame()
  await nextFrame()
  splash.classList.add('is-playing')
  await nextFrame()
}

/** 开屏存续期间不绘制底下的界面（html[data-splash='1']），布局照常进行 */
function concealRoot(): void {
  document.documentElement.dataset.splash = '1'
}

function revealRoot(): void {
  delete document.documentElement.dataset.splash
}

function prefersReducedMotion(): boolean {
  return document.documentElement.dataset.reduceMotion === '1'
}

const played = playSplash()

function finiteAnimations(root: HTMLElement): Animation[] {
  return root.getAnimations({ subtree: true }).filter((animation) => {
    const timing = animation.effect?.getTiming()
    return timing?.iterations !== Infinity
  })
}

async function waitForAnimations(root: HTMLElement): Promise<void> {
  const animations = finiteAnimations(root)
  if (!animations.length) return
  await Promise.all(
    animations.map((animation) => animation.finished.catch(() => undefined))
  )
}

/**
 * 等出帧恢复平稳。界面首次绘制的栅格化与着色器编译在 GPU 进程执行，期间合成器拿不到 BeginFrame，rAF 随之停摆，
 * 可能耗时近一秒；要求连续 CALM_WINDOW 内没有任何一帧停顿。窗口被隐藏或最小化时 rAF 同样停发，此时直接结束等待。
 */
function waitForCalm(): Promise<void> {
  return new Promise((resolve) => {
    const start = performance.now()
    let last = start
    let lastStall = start
    let done = false
    let cap = 0
    const onVisibilityChange = (): void => {
      if (document.visibilityState !== 'visible') finish()
    }
    const finish = (): void => {
      if (done) return
      done = true
      window.clearTimeout(cap)
      document.removeEventListener('visibilitychange', onVisibilityChange)
      resolve()
    }
    cap = window.setTimeout(finish, CALM_CAP)
    document.addEventListener('visibilitychange', onVisibilityChange)
    if (document.visibilityState !== 'visible') {
      finish()
      return
    }
    const tick = (now: number): void => {
      if (done) return
      if (now - last > FRAME_BUDGET) lastStall = now
      last = now
      if (now - lastStall >= CALM_WINDOW) finish()
      else window.requestAnimationFrame(tick)
    }
    window.requestAnimationFrame(tick)
  })
}

/** 开屏动画播完一遍后恢复界面绘制并等出帧平稳，resolve 之后才可以安全淡出 */
const revealed = (async (): Promise<void> => {
  await played
  const splash = readSplash()
  if (!splash) {
    revealRoot()
    return
  }
  const wait = waitForAnimations(splash)
  const cap = new Promise<void>((resolve) => {
    window.setTimeout(resolve, SPLASH_WAIT_CAP)
  })
  await Promise.race([wait, cap])
  // 等最后一帧关键帧绘制完成，避免动画末帧被截断
  await nextFrame()
  revealRoot()
  // 减少动效时开屏直接移除，没有淡出，不必等界面落定
  if (prefersReducedMotion()) return
  await waitForCalm()
})()

function removeSplash(splash: HTMLElement): void {
  splash.remove()
  // 任何移除路径（含兜底）都必须让界面重新可见
  revealRoot()
}

function dismissSplash(splash: HTMLElement): void {
  const style = window.getComputedStyle(splash)
  const duration = Number.parseFloat(style.transitionDuration) || 0
  if (duration <= 0) {
    removeSplash(splash)
    return
  }
  let done = false
  const finish = (): void => {
    if (done) return
    done = true
    splash.removeEventListener('transitionend', onEnd)
    removeSplash(splash)
  }
  const onEnd = (event: TransitionEvent): void => {
    if (event.target === splash && event.propertyName === 'opacity') finish()
  }
  splash.addEventListener('transitionend', onEnd)
  splash.classList.add('is-leaving')
  window.setTimeout(finish, Math.ceil(duration * 1000) + LEAVE_FALLBACK)
}

async function completeSplash(): Promise<void> {
  if (settled) return
  settled = true
  const splash = readSplash()
  if (!splash) return
  await revealed
  await nextFrame()
  dismissSplash(splash)
}

/** 界面完全加载完成后调用；与开屏动画播完一遍、界面首帧落定的时间取较大值后退场 */
export function markUiReady(): void {
  if (uiReady) return
  uiReady = true
  void completeSplash()
}

/** 主进程或渲染层启动异常时仍保证开屏不会永久停留 */
function armFallback(): void {
  if (typeof window === 'undefined') return
  window.setTimeout(() => {
    if (settled) return
    settled = true
    const splash = readSplash()
    if (splash) dismissSplash(splash)
    else revealRoot()
  }, SPLASH_FALLBACK)
}

// 本模块在 React 首次渲染之前执行，先隐藏底下的界面，首屏内容不会在开屏动画期间进入绘制与栅格化
if (readSplash()) concealRoot()
armFallback()
