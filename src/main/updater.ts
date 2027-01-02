import { app, BrowserWindow, session } from 'electron'
import { autoUpdater } from 'electron-updater'
import type { ProgressInfo, UpdateInfo } from 'electron-updater'
import type { UpdateState } from '../shared/types'
import { getAppSettings } from './app-settings'
import { t } from './i18n'

/** 更新检查、下载与自动安装的状态机，供关于页通过 IPC 读取与订阅 */

const DEFAULT_STATE: UpdateState = {
  phase: 'idle',
  version: null,
  error: null,
  failedAt: null,
  percent: 0,
  transferred: 0,
  total: 0,
  auto: false
}

let state: UpdateState = { ...DEFAULT_STATE }
let initialized = false
let checking = false
let downloading = false
let installTimer: NodeJS.Timeout | null = null

function isSupported(): boolean {
  return process.platform === 'win32'
}

function cloneState(): UpdateState {
  return { ...state }
}

function broadcast(): void {
  for (const win of BrowserWindow.getAllWindows()) {
    if (!win.isDestroyed()) win.webContents.send('fiffel:update-state-changed', cloneState())
  }
}

function setState(patch: Partial<UpdateState>): UpdateState {
  state = { ...state, ...patch }
  broadcast()
  return cloneState()
}

function errorMessage(error: unknown): string {
  const raw = error instanceof Error && error.message ? error.message : String(error)
  console.error('更新失败', error)
  if (/latest\.yml/i.test(raw) && /404/.test(raw)) {
    return t('update.missingLatestYml')
  }
  let text = raw
  const headerIndex = text.search(/\nHeaders:|\sHeaders:\s*\{/)
  if (headerIndex > 0) text = text.slice(0, headerIndex)
  text = text
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line && !/^at\s/.test(line))
    .join(' ')
    .replace(/\s+/g, ' ')
  if (!text) return t('update.unknownError')
  return text.length > 260 ? `${text.slice(0, 260)}…` : text
}

function clampPercent(value: number): number {
  if (!Number.isFinite(value)) return 0
  return Math.min(100, Math.max(0, value))
}

function handleUpdaterError(error: unknown): void {
  const phase = state.phase
  const failedAt: UpdateState['failedAt'] =
    phase === 'downloading' ? 'download' : phase === 'installing' ? 'install' : 'check'
  setState({
    phase: 'error',
    error: errorMessage(error),
    failedAt,
    percent: failedAt === 'download' ? state.percent : 0,
    transferred: failedAt === 'download' ? state.transferred : 0,
    total: failedAt === 'download' ? state.total : 0
  })
}

/** 在检查与下载前把设置里的代理模式应用到 electron-updater 专用会话 */
async function applyUpdateProxy(): Promise<void> {
  const { updateProxyMode, updateProxyUrl } = getAppSettings()
  const target = session.fromPartition('electron-updater', { cache: false })
  if (updateProxyMode === 'direct') {
    await target.setProxy({ mode: 'direct' })
  } else if (updateProxyMode === 'manual') {
    const proxyRules = updateProxyUrl.trim()
    if (!proxyRules) throw new Error(t('update.proxyUrlEmpty'))
    await target.setProxy({ mode: 'fixed_servers', proxyRules })
  } else {
    await target.setProxy({ mode: 'system' })
  }
  await target.closeAllConnections()
}

function triggerInstall(): void {
  if (state.phase !== 'downloaded' && state.phase !== 'installing') return
  if (installTimer) clearTimeout(installTimer)
  setState({ phase: 'installing', error: null, failedAt: null })
  // 延迟触发退出，让渲染层收到 installing 状态并完成界面更新
  installTimer = setTimeout(() => {
    installTimer = null
    try {
      autoUpdater.quitAndInstall(true, true)
    } catch (error) {
      handleUpdaterError(error)
    }
  }, 200)
}

/** 在 app ready 后调用一次；非 Windows 平台只返回不支持状态 */
export function initUpdater(): void {
  if (initialized) return
  initialized = true

  if (!isSupported()) {
    state = {
      ...DEFAULT_STATE,
      phase: 'unsupported',
      error: t('update.unsupportedPlatform')
    }
    return
  }

  autoUpdater.autoDownload = false
  autoUpdater.autoInstallOnAppQuit = false
  autoUpdater.disableWebInstaller = true
  // NSIS 安装包是整包压缩文件，blockmap 差分收益不稳定，统一走完整安装包下载
  autoUpdater.disableDifferentialDownload = true
  autoUpdater.logger = console
  // 源码模式下读取项目根目录的 dev-app-update.yml，与安装版的 app-update.yml 行为一致
  if (!app.isPackaged) autoUpdater.forceDevUpdateConfig = true

  autoUpdater.on('checking-for-update', () => {
    if (state.phase === 'downloading' || state.phase === 'downloaded' || state.phase === 'installing') {
      return
    }
    setState({
      phase: 'checking',
      version: null,
      error: null,
      failedAt: null,
      percent: 0,
      transferred: 0,
      total: 0
    })
  })

  autoUpdater.on('update-available', (info: UpdateInfo) => {
    setState({
      phase: 'available',
      version: info.version,
      error: null,
      failedAt: null,
      percent: 0,
      transferred: 0,
      total: 0
    })
  })

  autoUpdater.on('update-not-available', () => {
    setState({
      phase: 'up-to-date',
      version: null,
      error: null,
      failedAt: null,
      percent: 0,
      transferred: 0,
      total: 0
    })
  })

  autoUpdater.on('download-progress', (progress: ProgressInfo) => {
    setState({
      phase: 'downloading',
      error: null,
      failedAt: null,
      percent: clampPercent(progress.percent),
      transferred: progress.transferred,
      total: progress.total
    })
  })

  autoUpdater.on('update-downloaded', (info: UpdateInfo) => {
    setState({
      phase: 'downloaded',
      version: info.version,
      error: null,
      failedAt: null,
      percent: 100
    })
    // 下载完成后自动进入安装流程，无需再次确认
    setTimeout(() => triggerInstall(), 300)
  })

  autoUpdater.on('error', (error: Error) => {
    handleUpdaterError(error)
  })
}

export function getUpdateState(): UpdateState {
  return cloneState()
}

export async function checkForUpdate(options?: { auto?: boolean }): Promise<UpdateState> {
  const auto = options?.auto === true
  if (!isSupported()) {
    if (state.auto !== auto) setState({ auto })
    return cloneState()
  }
  if (checking) return cloneState()
  // 已有待安装或正在处理的更新时保持原状态，不重新检查覆盖
  if (
    state.phase === 'available' ||
    state.phase === 'downloading' ||
    state.phase === 'downloaded' ||
    state.phase === 'installing'
  ) {
    // 只同步本次检查来源，便于渲染层区分手动检查与启动自动检查
    if (state.auto !== auto) setState({ auto })
    return cloneState()
  }

  checking = true
  setState({
    phase: 'checking',
    version: null,
    error: null,
    failedAt: null,
    percent: 0,
    transferred: 0,
    total: 0,
    auto
  })
  try {
    await applyUpdateProxy()
    const result = await autoUpdater.checkForUpdates()
    if (!result && state.phase === 'checking') {
      setState({ phase: 'error', error: t('update.serviceUnavailable'), failedAt: 'check' })
    }
  } catch (error) {
    if (state.phase === 'checking') {
      setState({ phase: 'error', error: errorMessage(error), failedAt: 'check' })
    }
  } finally {
    checking = false
  }
  return cloneState()
}

/** 开始下载更新，下载完成后自动静默安装并重启 */
export async function startUpdate(): Promise<UpdateState> {
  if (!isSupported()) return cloneState()
  if (downloading) return cloneState()
  const canStart =
    state.phase === 'available' || (state.phase === 'error' && state.version != null)
  if (!canStart) return cloneState()

  if (installTimer) {
    clearTimeout(installTimer)
    installTimer = null
  }
  downloading = true
  setState({
    phase: 'downloading',
    error: null,
    failedAt: null,
    percent: 0,
    transferred: 0,
    total: 0
  })
  try {
    await applyUpdateProxy()
    await autoUpdater.downloadUpdate()
  } catch (error) {
    if (state.phase === 'downloading') {
      setState({
        phase: 'error',
        error: errorMessage(error),
        failedAt: 'download'
      })
    }
  } finally {
    downloading = false
  }
  return cloneState()
}
