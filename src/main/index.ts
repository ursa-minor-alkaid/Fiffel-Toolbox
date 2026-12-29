import { app, BrowserWindow, ipcMain, Menu, nativeImage, shell, Tray } from 'electron'
import { promises as fs } from 'node:fs'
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
  readAppInfo
} from './app-settings'
import { exportDataBundle, previewDataImport, applyDataImport } from './data-portability'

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
    webPreferences: {
      preload: path.join(__dirname, '../preload/index.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false
    }
  })

  win.once('ready-to-show', () => win.show())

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

/** 重启：先登记新的实例，再走正常退出流程，避免托盘图标残留 */
function restartApp(): void {
  app.relaunch()
  quitApp()
}

function createTray(): void {
  if (tray) return
  tray = new Tray(resolveTrayIcon())
  tray.setToolTip(`${APP_NAME} · 左键显示，右键菜单`)
  tray.setContextMenu(
    Menu.buildFromTemplate([
      { label: '显示主界面', click: () => showMainWindow() },
      { type: 'separator' },
      { label: '重启应用', click: () => restartApp() },
      { label: `退出 ${APP_NAME}`, click: () => quitApp() }
    ])
  )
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
    if (!isTrustedRendererEvent(event)) return { maximized: false, fullscreen: false }
    const win = senderWindow(event)
    return { maximized: win?.isMaximized() ?? false, fullscreen: win?.isFullScreen() ?? false }
  })
}

/** 无参数通道：多传参数一律拒绝 */
function assertNoArgs(args: unknown[], channel: string): void {
  if (args.length > 0) throw new Error(`${channel} 不接受参数`)
}

/** 插件 ID 列表：必须是字符串数组，且每项非空 */
function isPluginIdList(value: unknown): value is string[] {
  return Array.isArray(value) && value.every((item) => typeof item === 'string' && item.length > 0)
}

/** 应用级设置与系统集成通道 */
function attachAppIpc(): void {
  ipcMain.handle('fiffel:get-app-settings', (event, ...args: unknown[]) => {
    if (!isTrustedRendererEvent(event)) throw new Error('拒绝来自非应用页面的调用')
    assertNoArgs(args, 'fiffel:get-app-settings')
    return requireAppSettings()
  })

  ipcMain.handle('fiffel:update-app-settings', (event, patch: unknown) => {
    if (!isTrustedRendererEvent(event)) throw new Error('拒绝来自非应用页面的调用')
    requireAppSettings()
    return updateAppSettings(patch)
  })

  ipcMain.handle('fiffel:get-login-item', (event, ...args: unknown[]) => {
    if (!isTrustedRendererEvent(event)) throw new Error('拒绝来自非应用页面的调用')
    assertNoArgs(args, 'fiffel:get-login-item')
    return readLoginItem()
  })

  ipcMain.handle('fiffel:set-login-item', (event, openAtLogin: unknown) => {
    if (!isTrustedRendererEvent(event)) throw new Error('拒绝来自非应用页面的调用')
    if (typeof openAtLogin !== 'boolean') throw new Error('开机自启参数必须是布尔值')
    return writeLoginItem(openAtLogin)
  })

  ipcMain.handle('fiffel:restart-app', (event, ...args: unknown[]) => {
    if (!isTrustedRendererEvent(event)) throw new Error('拒绝来自非应用页面的调用')
    assertNoArgs(args, 'fiffel:restart-app')
    restartApp()
  })

  ipcMain.handle('fiffel:open-user-data', async (event, ...args: unknown[]) => {
    if (!isTrustedRendererEvent(event)) throw new Error('拒绝来自非应用页面的调用')
    assertNoArgs(args, 'fiffel:open-user-data')
    // 不接受路径参数，只打开应用自己的用户数据目录
    const message = await shell.openPath(app.getPath('userData'))
    if (message) throw new Error(`打开用户数据目录失败: ${message}`)
  })

  ipcMain.handle('fiffel:storage-usage', (event, ...args: unknown[]) => {
    if (!isTrustedRendererEvent(event)) throw new Error('拒绝来自非应用页面的调用')
    assertNoArgs(args, 'fiffel:storage-usage')
    return measureStorageUsage()
  })

  ipcMain.handle('fiffel:app-info', (event, ...args: unknown[]) => {
    if (!isTrustedRendererEvent(event)) throw new Error('拒绝来自非应用页面的调用')
    assertNoArgs(args, 'fiffel:app-info')
    return readAppInfo()
  })

  ipcMain.handle('fiffel:data-export', (event, pluginIds: unknown) => {
    if (!isTrustedRendererEvent(event)) throw new Error('拒绝来自非应用页面的调用')
    if (!isPluginIdList(pluginIds)) throw new Error('插件 ID 列表必须是字符串数组，且元素不能为空')
    return exportDataBundle(pluginIds)
  })

  ipcMain.handle('fiffel:data-import-preview', (event, ...args: unknown[]) => {
    if (!isTrustedRendererEvent(event)) throw new Error('拒绝来自非应用页面的调用')
    assertNoArgs(args, 'fiffel:data-import-preview')
    return previewDataImport()
  })

  ipcMain.handle('fiffel:data-import-apply', (event, payload: unknown) => {
    if (!isTrustedRendererEvent(event)) throw new Error('拒绝来自非应用页面的调用')
    if (!payload || typeof payload !== 'object' || Array.isArray(payload)) {
      throw new Error('导入参数必须是对象')
    }
    const { filePath, pluginIds } = payload as { filePath?: unknown; pluginIds?: unknown }
    if (typeof filePath !== 'string' || !filePath) throw new Error('数据包路径必须是非空字符串')
    if (!isPluginIdList(pluginIds)) throw new Error('插件 ID 列表必须是字符串数组，且元素不能为空')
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
