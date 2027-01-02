import { app, BrowserWindow, dialog, ipcMain, Menu, nativeImage, shell, Tray } from 'electron'
import { execFileSync, spawn } from 'node:child_process'
import { existsSync, promises as fs, readFileSync, realpathSync } from 'node:fs'
import path from 'node:path'
import {
  attachIpc,
  attachProtocols,
  isTrustedRendererUrl,
  isTrustedRendererEvent,
  listManifests
} from './plugin-host'
import { activateAll, notifyWindowClose, shutdownAllPlugins } from './plugin-host'
import {
  attachPluginManagementIpc,
  loadPlugins,
  registerSchemePrivilegesFromScan,
  scanPlugins
} from './plugin-loader'
import { attachPluginProtocol, registerPluginProtocolSchemes } from './plugin-protocol'
import {
  loadAppSettings,
  getAppSettings,
  requireAppSettings,
  updateAppSettings,
  readLoginItem,
  writeLoginItem,
  measureStorageUsage,
  measureStorageSummary,
  readAppInfo
} from './app-settings'
import { measureResourceUsage } from './resource-usage'
import { exportDataBundle, previewDataImport, applyDataImport } from './data-portability'
import { checkForUpdate, getUpdateState, initUpdater, startUpdate } from './updater'
import { initLogger, logsDir } from './logger'
import { t } from './i18n'

const WINDOW_BG = '#f8f8f8'
const APP_NAME = 'Fiffel'
const ICON_FILE = 'fiffel.ico'
const TRAY_ICON_FILE = 'icon.png'

/** 改名前的用户数据目录，用于一次性迁移 */
const LEGACY_USER_DATA = 'toolbox'

/** 主窗口与托盘常驻引用，避免被垃圾回收 */
let mainWindow: BrowserWindow | null = null
let tray: Tray | null = null
/** 只有从托盘菜单退出时才真正关闭窗口 */
let quitting = false
/** 插件子进程关闭只执行一次，避免 before-quit 重入 */
let pluginsShutdown = false
let pluginsShutdownDone = false

app.setName(APP_NAME)
initLogger()

/**
 * 硬件加速开关必须在 app ready 与任何窗口创建之前生效。
 * 直接读取持久化设置文件；读不到或解析失败时按开启硬件加速处理。
 */
function applyHardwareAcceleration(): void {
  try {
    const file = path.join(app.getPath('userData'), 'data', 'app.settings.json')
    const parsed = JSON.parse(readFileSync(file, 'utf-8')) as unknown
    if (
      typeof parsed === 'object' &&
      parsed !== null &&
      (parsed as { hardwareAcceleration?: unknown }).hardwareAcceleration === false
    ) {
      app.disableHardwareAcceleration()
    }
  } catch {
    /* 读取或解析失败时保持默认的硬件加速 */
  }
}

applyHardwareAcceleration()

/**
 * 改名后 userData 目录会变成 Fiffel。首次启动时把旧目录里真正有用的数据复制过来：
 * 插件存储 data、HTML 应用数据 webapp-data、渲染层 localStorage。
 * Electron 启动时可能已经建好空目录，因此用标记文件判断是否迁移过。
 */
async function migrateUserData(): Promise<void> {
  const target = app.getPath('userData')
  const legacy = path.join(app.getPath('appData'), LEGACY_USER_DATA)
  const marker = path.join(target, '.migrated-from-toolbox')
  if (target.toLowerCase() === legacy.toLowerCase()) return

  try {
    await fs.access(marker)
    return
  } catch {
    /* 尚未迁移，继续 */
  }

  await fs.mkdir(target, { recursive: true })

  let allOk = true

  // safeStorage 的主密钥存在 Local State，必须一并迁移，否则旧密文无法解密
  // 目标已存在时保留本地文件，避免覆盖新目录生成的密文状态
  const legacyLocalState = path.join(legacy, 'Local State')
  const targetLocalState = path.join(target, 'Local State')
  try {
    await fs.access(legacyLocalState)
    let targetExists = true
    try {
      await fs.access(targetLocalState)
    } catch {
      targetExists = false
    }
    if (!targetExists) await fs.copyFile(legacyLocalState, targetLocalState)
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code !== 'ENOENT') {
      allOk = false
      console.error('迁移 Local State 失败', err)
    }
  }

  const items = ['data', 'webapp-data', 'Local Storage']
  let copied = false
  for (const item of items) {
    const from = path.join(legacy, item)
    try {
      await fs.access(from)
    } catch (err) {
      if ((err as NodeJS.ErrnoException).code !== 'ENOENT') {
        allOk = false
        console.error(`检查迁移项 ${item} 失败`, err)
      }
      continue
    }
    try {
      await fs.cp(from, path.join(target, item), {
        recursive: true,
        force: false,
        errorOnExist: false
      })
      copied = true
    } catch (err) {
      allOk = false
      console.error(`迁移 ${item} 失败`, err)
    }
  }

  if (!allOk) return

  try {
    await fs.writeFile(marker, copied ? 'copied' : 'empty', 'utf-8')
  } catch {
    /* 标记写入失败不影响运行 */
  }
}

// 协议特权必须在 app ready 之前声明：模块顶层只扫描清单，不执行插件代码
scanPlugins()
registerSchemePrivilegesFromScan()
registerPluginProtocolSchemes()

/**
 * 子框架只允许已注册插件声明的自定义协议、空白页，以及页面自身生成的 data: / blob: 内容。
 * 后两者不会削弱安全边界：它们拿不到应用页面的来源（IPC 仍被拒绝），也无法导航顶层；
 * 放行是为了不弄坏用 blob:/data: 打开生成内容的既有 HTML 应用。
 */
function isAllowedSubframeUrl(rawUrl: string): boolean {
  if (rawUrl === 'about:blank') return true
  try {
    const protocol = new URL(rawUrl).protocol
    if (protocol === 'data:' || protocol === 'blob:') return true
    for (const manifest of listManifests()) {
      // 皮肤不注册自定义协议
      if (manifest.kind === 'skin') continue
      for (const item of manifest.protocols ?? []) {
        if (`${item.scheme}:` === protocol) return true
      }
    }
    return false
  } catch {
    return false
  }
}

function createWindow(): BrowserWindow {
  const iconPath = path.join(app.getAppPath(), ICON_FILE)
  const win = new BrowserWindow({
    width: 1180,
    height: 760,
    minWidth: 900,
    minHeight: 560,
    show: false,
    backgroundColor: WINDOW_BG,
    title: APP_NAME,
    icon: iconPath,
    autoHideMenuBar: true,
    frame: false,
    alwaysOnTop: getAppSettings().alwaysOnTop,
    webPreferences: {
      preload: path.join(__dirname, '../preload/index.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false
    }
  })

  const notifyShown = (): void => {
    if (!win.isDestroyed() && win.isVisible()) win.webContents.send('fiffel:window-shown')
  }
  win.once('ready-to-show', () => {
    win.show()
    notifyShown()
  })
  // 刷新或热重载时窗口已经可见，重新通知一次，保证开屏动画从窗口可见时起播
  win.webContents.on('did-finish-load', notifyShown)

  // 关闭按钮默认收进托盘，用户设为直接退出时走正常退出流程
  win.on('close', (event) => {
    // 通知插件窗口关闭；钩子只做通知，异常由宿主记录日志，不阻塞关闭
    notifyWindowClose()
    if (quitting) return
    if (getAppSettings().closeAction === 'quit') {
      quitApp()
      return
    }
    event.preventDefault()
    win.hide()
  })

  const pushState = (): void => {
    win.webContents.send('fiffel:window-state-changed', { maximized: win.isMaximized() })
  }
  win.on('maximize', pushState)
  win.on('unmaximize', pushState)

  win.webContents.setWindowOpenHandler(({ url }) => {
    let protocol = ''
    try {
      protocol = new URL(url).protocol
    } catch {
      /* 非法 URL 直接拒绝 */
    }
    if (protocol === 'http:' || protocol === 'https:' || protocol === 'mailto:') {
      void shell.openExternal(url)
    }
    return { action: 'deny' }
  })

  win.webContents.on('will-navigate', (event) => {
    if (!isTrustedRendererUrl(event.url)) event.preventDefault()
  })

  win.webContents.on('will-frame-navigate', (event) => {
    if (event.isMainFrame) {
      if (!isTrustedRendererUrl(event.url)) event.preventDefault()
      return
    }
    if (!isAllowedSubframeUrl(event.url)) event.preventDefault()
  })

  if (process.env.ELECTRON_RENDERER_URL) {
    void win.loadURL(process.env.ELECTRON_RENDERER_URL)
  } else {
    void win.loadFile(path.join(__dirname, '../renderer/index.html'))
  }

  mainWindow = win
  return win
}

/** 托盘图标优先用 ico 取清晰的多尺寸图，缺失时退回 png */
function resolveTrayIcon(): Electron.NativeImage {
  for (const name of [ICON_FILE, TRAY_ICON_FILE]) {
    const image = nativeImage.createFromPath(path.join(app.getAppPath(), name))
    if (!image.isEmpty()) return image
  }
  return nativeImage.createEmpty()
}

function showMainWindow(): void {
  if (!mainWindow || mainWindow.isDestroyed()) {
    createWindow()
    return
  }
  if (mainWindow.isMinimized()) mainWindow.restore()
  mainWindow.show()
  mainWindow.focus()
}

/** 彻底退出：关闭窗口、销毁托盘，插件占用的进程随主进程一起结束 */
function quitApp(): void {
  quitting = true
  tray?.destroy()
  tray = null
  app.quit()
}

let restartStarted = false

/** 仓库路径含 # 或中文时，优先复用或新建一个不含特殊字符的 subst 盘符供 Vite 构建 */
function findCleanBuildRoot(appDir: string): string | null {
  const letters = [
    'W', 'V', 'U', 'T', 'S', 'R', 'Q', 'P', 'O', 'N',
    'M', 'L', 'K', 'J', 'I', 'H', 'G', 'F', 'E'
  ]
  try {
    if (!appDir.includes('#') && /^[\x20-\x7e]+$/.test(appDir)) return appDir
    const realRoot = realpathSync(appDir)
    for (const letter of letters) {
      try {
        const driveRoot = `${letter}:\\`
        if (
          existsSync(path.join(driveRoot, 'package.json')) &&
          realpathSync(driveRoot) === realRoot
        ) {
          return driveRoot
        }
      } catch {
        /* 盘符未映射时忽略 */
      }
    }
    for (const letter of letters) {
      try {
        const driveRoot = `${letter}:\\`
        if (!existsSync(driveRoot)) {
          execFileSync('subst', [`${letter}:`, realRoot], { windowsHide: true })
          if (existsSync(path.join(driveRoot, 'package.json'))) return driveRoot
        }
      } catch {
        /* 换下一个盘符 */
      }
    }
  } catch (err) {
    console.error('查找无 # 构建盘符失败', err)
  }
  return null
}

function runSourceRebuild(cleanRoot: string): Promise<void> {
  return new Promise((resolve, reject) => {
    const script = path.join(cleanRoot, 'scripts', 'rebuild-source.mjs')
    const child = spawn(process.execPath, [script, '--root', cleanRoot], {
      env: { ...process.env, ELECTRON_RUN_AS_NODE: '1' },
      windowsHide: true,
      stdio: ['ignore', 'pipe', 'pipe']
    })
    let output = ''
    const append = (chunk: Buffer): void => {
      output = (output + chunk.toString('utf8')).slice(-6000)
    }
    child.stdout?.on('data', append)
    child.stderr?.on('data', append)
    child.on('error', reject)
    child.on('close', (code) => {
      if (code === 0) resolve()
      else reject(new Error(output.trim() || t('error.buildExitCode', { code: String(code) })))
    })
  })
}

/**
 * 重启：源码目录从 out 运行时先静默重新构建 out，成功后再重开并退出当前实例；
 * 构建失败只弹出错误提示并保留当前应用，不闪退。
 * 打包版与 electron-vite dev 模式仍走 Electron 自带的重开流程。
 */
function restartApp(): void {
  if (restartStarted) return
  restartStarted = true

  if (!app.isPackaged && !process.env.ELECTRON_RENDERER_URL) {
    void (async () => {
      const cleanRoot = findCleanBuildRoot(app.getAppPath())
      try {
        if (!cleanRoot) throw new Error(t('error.noCleanBuildRoot'))
        await runSourceRebuild(cleanRoot)
      } catch (err) {
        restartStarted = false
        const message = err instanceof Error ? err.message : String(err)
        console.error('重启前重新构建失败', err)
        dialog.showErrorBox(t('dialog.restartFailedTitle'), message)
        return
      }
      app.relaunch({ execPath: process.execPath, args: [cleanRoot.replace(/\\/g, '/')] })
      quitApp()
    })()
    return
  }

  app.relaunch()
  quitApp()
}

/** 按当前语言刷新托盘提示与菜单；托盘尚未创建时直接返回 */
function refreshTray(): void {
  if (!tray) return
  tray.setToolTip(t('tray.tooltip', { app: APP_NAME }))
  tray.setContextMenu(
    Menu.buildFromTemplate([
      { label: t('tray.show'), click: () => showMainWindow() },
      { type: 'separator' },
      { label: t('tray.restart'), click: () => restartApp() },
      { label: t('tray.quit', { app: APP_NAME }), click: () => quitApp() }
    ])
  )
}

function createTray(): void {
  if (tray) return
  tray = new Tray(resolveTrayIcon())
  refreshTray()
  tray.on('click', () => showMainWindow())
  tray.on('double-click', () => showMainWindow())
}

/** 自绘标题栏：窗口控制与底色同步，使皮肤可以完整覆盖整个窗口 */
function attachWindowControls(): void {
  const senderWindow = (event: Electron.IpcMainInvokeEvent): BrowserWindow | null =>
    BrowserWindow.fromWebContents(event.sender)

  ipcMain.handle('fiffel:window', (event, action: unknown) => {
    if (!isTrustedRendererEvent(event)) return
    if (typeof action !== 'string') return
    const win = senderWindow(event)
    if (!win) return
    if (action === 'minimize') win.minimize()
    else if (action === 'maximize') {
      if (win.isMaximized()) win.unmaximize()
      else win.maximize()
    } else if (action === 'close') win.close()
  })

  ipcMain.handle('fiffel:set-window-bg', (event, color: unknown) => {
    if (!isTrustedRendererEvent(event)) return
    const win = senderWindow(event)
    if (!win) return
    if (typeof color === 'string' && /^#[0-9a-f]{6}$/i.test(color)) win.setBackgroundColor(color)
  })

  ipcMain.handle('fiffel:window-state', (event) => {
    if (!isTrustedRendererEvent(event)) return { maximized: false, fullscreen: false, visible: false }
    const win = senderWindow(event)
    return {
      maximized: win?.isMaximized() ?? false,
      fullscreen: win?.isFullScreen() ?? false,
      visible: win?.isVisible() ?? false
    }
  })
}

/** 无参数通道：多传参数一律拒绝 */
function assertNoArgs(args: unknown[], channel: string): void {
  if (args.length > 0) throw new Error(t('error.noArgsAllowed', { channel }))
}

/** 插件 ID 列表：必须是字符串数组，且每项非空 */
function isPluginIdList(value: unknown): value is string[] {
  return Array.isArray(value) && value.every((item) => typeof item === 'string' && item.length > 0)
}

/** 应用级设置与系统集成通道 */
function attachAppIpc(): void {
  ipcMain.handle('fiffel:get-app-settings', (event, ...args: unknown[]) => {
    if (!isTrustedRendererEvent(event)) throw new Error(t('error.untrustedRenderer'))
    assertNoArgs(args, 'fiffel:get-app-settings')
    return requireAppSettings()
  })

  ipcMain.handle('fiffel:update-app-settings', async (event, patch: unknown) => {
    if (!isTrustedRendererEvent(event)) throw new Error(t('error.untrustedRenderer'))
    requireAppSettings()
    const previous = getAppSettings()
    const updated = await updateAppSettings(patch)
    // 语言变化后立即重建托盘菜单，无需重启应用
    if (updated.locale !== previous.locale) refreshTray()
    // 置顶变化立即应用到主窗口
    if (updated.alwaysOnTop !== previous.alwaysOnTop) {
      const win = mainWindow
      if (win && !win.isDestroyed()) win.setAlwaysOnTop(updated.alwaysOnTop)
    }
    return updated
  })

  ipcMain.handle('fiffel:get-login-item', (event, ...args: unknown[]) => {
    if (!isTrustedRendererEvent(event)) throw new Error(t('error.untrustedRenderer'))
    assertNoArgs(args, 'fiffel:get-login-item')
    return readLoginItem()
  })

  ipcMain.handle('fiffel:set-login-item', (event, openAtLogin: unknown) => {
    if (!isTrustedRendererEvent(event)) throw new Error(t('error.untrustedRenderer'))
    if (typeof openAtLogin !== 'boolean') throw new Error(t('error.invalidLoginItem'))
    return writeLoginItem(openAtLogin)
  })

  ipcMain.handle('fiffel:restart-app', (event, ...args: unknown[]) => {
    if (!isTrustedRendererEvent(event)) throw new Error(t('error.untrustedRenderer'))
    assertNoArgs(args, 'fiffel:restart-app')
    restartApp()
  })

  ipcMain.handle('fiffel:open-user-data', async (event, ...args: unknown[]) => {
    if (!isTrustedRendererEvent(event)) throw new Error(t('error.untrustedRenderer'))
    assertNoArgs(args, 'fiffel:open-user-data')
    // 不接受路径参数，只打开应用自己的用户数据目录
    const message = await shell.openPath(app.getPath('userData'))
    if (message) throw new Error(t('error.openUserDataFailed', { message }))
  })

  ipcMain.handle('fiffel:open-logs', async (event, ...args: unknown[]) => {
    if (!isTrustedRendererEvent(event)) throw new Error(t('error.untrustedRenderer'))
    assertNoArgs(args, 'fiffel:open-logs')
    // 不接受路径参数，只打开应用自己的日志目录
    const message = await shell.openPath(logsDir())
    if (message) throw new Error(t('error.openLogsFailed', { message }))
  })

  ipcMain.handle('fiffel:storage-usage', (event, ...args: unknown[]) => {
    if (!isTrustedRendererEvent(event)) throw new Error(t('error.untrustedRenderer'))
    assertNoArgs(args, 'fiffel:storage-usage')
    return measureStorageUsage()
  })

  ipcMain.handle('fiffel:storage-summary', (event, ...args: unknown[]) => {
    if (!isTrustedRendererEvent(event)) throw new Error(t('error.untrustedRenderer'))
    assertNoArgs(args, 'fiffel:storage-summary')
    return measureStorageSummary()
  })

  ipcMain.handle('fiffel:resource-usage', (event, ...args: unknown[]) => {
    if (!isTrustedRendererEvent(event)) throw new Error(t('error.untrustedRenderer'))
    assertNoArgs(args, 'fiffel:resource-usage')
    return measureResourceUsage()
  })

  ipcMain.handle('fiffel:app-info', (event, ...args: unknown[]) => {
    if (!isTrustedRendererEvent(event)) throw new Error(t('error.untrustedRenderer'))
    assertNoArgs(args, 'fiffel:app-info')
    return readAppInfo()
  })

  ipcMain.handle('fiffel:update-state', (event, ...args: unknown[]) => {
    if (!isTrustedRendererEvent(event)) throw new Error(t('error.untrustedRenderer'))
    assertNoArgs(args, 'fiffel:update-state')
    return getUpdateState()
  })

  ipcMain.handle('fiffel:check-update', (event, ...args: unknown[]) => {
    if (!isTrustedRendererEvent(event)) throw new Error(t('error.untrustedRenderer'))
    // 接受 0 或 1 个布尔参数：true 表示启动自动检查，多传或非布尔一律拒绝
    if (args.length > 1 || (args.length === 1 && typeof args[0] !== 'boolean')) {
      throw new Error(t('error.noArgsAllowed', { channel: 'fiffel:check-update' }))
    }
    const auto = args.length === 1 ? (args[0] as boolean) : undefined
    return checkForUpdate(auto === undefined ? undefined : { auto })
  })

  ipcMain.handle('fiffel:start-update', (event, ...args: unknown[]) => {
    if (!isTrustedRendererEvent(event)) throw new Error(t('error.untrustedRenderer'))
    assertNoArgs(args, 'fiffel:start-update')
    return startUpdate()
  })

  ipcMain.handle('fiffel:data-export', (event, pluginIds: unknown, options: unknown) => {
    if (!isTrustedRendererEvent(event)) throw new Error(t('error.untrustedRenderer'))
    if (!isPluginIdList(pluginIds)) throw new Error(t('error.invalidPluginIdList'))
    let includeSecrets = false
    if (options !== undefined && options !== null) {
      if (typeof options !== 'object' || Array.isArray(options)) {
        throw new Error(t('error.invalidDataExportOptions'))
      }
      const value = (options as { includeSecrets?: unknown }).includeSecrets
      if (value !== undefined) {
        if (typeof value !== 'boolean') throw new Error(t('error.invalidDataExportOptions'))
        includeSecrets = value
      }
    }
    return exportDataBundle(pluginIds, { includeSecrets })
  })

  ipcMain.handle('fiffel:data-import-preview', (event, ...args: unknown[]) => {
    if (!isTrustedRendererEvent(event)) throw new Error(t('error.untrustedRenderer'))
    assertNoArgs(args, 'fiffel:data-import-preview')
    return previewDataImport()
  })

  ipcMain.handle('fiffel:data-import-apply', (event, payload: unknown) => {
    if (!isTrustedRendererEvent(event)) throw new Error(t('error.untrustedRenderer'))
    if (!payload || typeof payload !== 'object' || Array.isArray(payload)) {
      throw new Error(t('error.importPayloadNotObject'))
    }
    const { filePath, pluginIds } = payload as { filePath?: unknown; pluginIds?: unknown }
    if (typeof filePath !== 'string' || !filePath) throw new Error(t('error.invalidBundlePath'))
    if (!isPluginIdList(pluginIds)) throw new Error(t('error.invalidPluginIdList'))
    return applyDataImport(filePath, pluginIds)
  })
}

// 快捷方式可能被重复点击，只保留一个实例并聚焦已有窗口
const hasLock = app.requestSingleInstanceLock()

if (!hasLock) {
  app.quit()
} else {
  // 迁移必须在 Chromium 初始化加密密钥之前开始，否则 Local State 的覆盖不会生效
  const migration = migrateUserData()

  app.on('second-instance', () => {
    showMainWindow()
  })

  app.whenReady().then(async () => {
    await migration
    // 设置必须在建窗前加载：关闭行为需要在渲染层参与前就生效
    try {
      await loadAppSettings()
    } catch (err) {
      console.error('加载应用设置失败，使用默认设置', err)
    }
    await loadPlugins()
    attachProtocols()
    attachPluginProtocol()
    // 协议就绪后、建窗前激活插件生命周期钩子
    try {
      await activateAll()
    } catch (err) {
      console.error('激活插件失败', err)
    }
    initUpdater()
    // 启动后延迟约 5 秒自动检查更新，失败静默处理，不打扰用户
    if (getAppSettings().updateAutoCheck) {
      setTimeout(() => {
        void checkForUpdate({ auto: true }).catch(() => {
          /* 自动检查失败不弹任何提示 */
        })
      }, 5000)
    }
    attachIpc()
    attachPluginManagementIpc()
    attachWindowControls()
    attachAppIpc()
    createWindow()
    createTray()

    app.on('activate', () => {
      if (BrowserWindow.getAllWindows().length === 0) createWindow()
      else showMainWindow()
    })
  })
}

// 系统层面的退出（关机、任务管理器、Cmd+Q）与托盘退出同等对待
app.on('before-quit', (event) => {
  quitting = true
  if (pluginsShutdownDone) return
  event.preventDefault()
  if (pluginsShutdown) return
  pluginsShutdown = true
  void shutdownAllPlugins()
    .catch((err) => {
      console.error('关闭插件进程失败', err)
    })
    .finally(() => {
      pluginsShutdownDone = true
      app.quit()
    })
})

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit()
})
