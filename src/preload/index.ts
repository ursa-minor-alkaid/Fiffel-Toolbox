import { contextBridge, ipcRenderer, webUtils } from 'electron'
import type {
  AppInfo,
  AppSettings,
  DataExportOptions,
  DataExportResult,
  DataImportPreview,
  DataImportResult,
  LoginItemState,
  PluginListEntry,
  ResourceUsage,
  StorageEntry,
  StorageSummary,
  UpdateState
} from '../shared/types'

let windowShown = false
const windowShownListeners = new Set<() => void>()
ipcRenderer.on('fiffel:window-shown', () => {
  if (windowShown) return
  windowShown = true
  for (const listener of windowShownListeners) listener()
  windowShownListeners.clear()
})

contextBridge.exposeInMainWorld('fiffel', {
  listPlugins: (): Promise<PluginListEntry[]> => ipcRenderer.invoke('fiffel:list-plugins'),
  setPluginEnabled: (id: string, enabled: boolean): Promise<void> =>
    ipcRenderer.invoke('fiffel:set-plugin-enabled', id, enabled),
  uninstallPlugin: (id: string): Promise<void> => ipcRenderer.invoke('fiffel:uninstall-plugin', id),
  reloadPlugin: (id: string): Promise<void> => ipcRenderer.invoke('fiffel:reload-plugin', id),
  invoke: <T>(pluginId: string, method: string, args?: unknown): Promise<T> =>
    ipcRenderer.invoke('fiffel:invoke', pluginId, method, args),
  windowAction: (action: 'minimize' | 'maximize' | 'close'): Promise<void> =>
    ipcRenderer.invoke('fiffel:window', action),
  setWindowBg: (color: string): Promise<void> => ipcRenderer.invoke('fiffel:set-window-bg', color),
  windowState: (): Promise<{ maximized: boolean; fullscreen: boolean; visible: boolean }> =>
    ipcRenderer.invoke('fiffel:window-state'),
  onWindowState: (listener: (state: { maximized: boolean }) => void): (() => void) => {
    const handler = (_event: unknown, state: { maximized: boolean }): void => listener(state)
    ipcRenderer.on('fiffel:window-state-changed', handler)
    return () => ipcRenderer.removeListener('fiffel:window-state-changed', handler)
  },
  onWindowShown: (listener: () => void): (() => void) => {
    if (windowShown) {
      listener()
      return () => {}
    }
    windowShownListeners.add(listener)
    return () => {
      windowShownListeners.delete(listener)
    }
  },
  getAppSettings: (): Promise<AppSettings> => ipcRenderer.invoke('fiffel:get-app-settings'),
  updateAppSettings: (patch: Partial<AppSettings>): Promise<AppSettings> =>
    ipcRenderer.invoke('fiffel:update-app-settings', patch),
  getLoginItem: (): Promise<LoginItemState> => ipcRenderer.invoke('fiffel:get-login-item'),
  setLoginItem: (openAtLogin: boolean): Promise<LoginItemState> =>
    ipcRenderer.invoke('fiffel:set-login-item', openAtLogin),
  restartApp: (): Promise<void> => ipcRenderer.invoke('fiffel:restart-app'),
  openUserDataDir: (): Promise<void> => ipcRenderer.invoke('fiffel:open-user-data'),
  openLogs: (): Promise<void> => ipcRenderer.invoke('fiffel:open-logs'),
  storageUsage: (): Promise<StorageEntry[]> => ipcRenderer.invoke('fiffel:storage-usage'),
  storageSummary: (): Promise<StorageSummary> => ipcRenderer.invoke('fiffel:storage-summary'),
  resourceUsage: (): Promise<ResourceUsage> => ipcRenderer.invoke('fiffel:resource-usage'),
  appInfo: (): Promise<AppInfo> => ipcRenderer.invoke('fiffel:app-info'),
  getUpdateState: (): Promise<UpdateState> => ipcRenderer.invoke('fiffel:update-state'),
  checkForUpdates: (auto?: boolean): Promise<UpdateState> =>
    auto === undefined
      ? ipcRenderer.invoke('fiffel:check-update')
      : ipcRenderer.invoke('fiffel:check-update', auto),
  startUpdate: (): Promise<UpdateState> => ipcRenderer.invoke('fiffel:start-update'),
  onUpdateState: (listener: (state: UpdateState) => void): (() => void) => {
    const handler = (_event: unknown, state: UpdateState): void => listener(state)
    ipcRenderer.on('fiffel:update-state-changed', handler)
    return () => ipcRenderer.removeListener('fiffel:update-state-changed', handler)
  },
  exportData: (
    pluginIds: string[],
    options?: DataExportOptions
  ): Promise<DataExportResult | null> =>
    ipcRenderer.invoke('fiffel:data-export', pluginIds, options),
  previewDataImport: (): Promise<DataImportPreview | null> =>
    ipcRenderer.invoke('fiffel:data-import-preview'),
  applyDataImport: (filePath: string, pluginIds: string[]): Promise<DataImportResult> =>
    ipcRenderer.invoke('fiffel:data-import-apply', { filePath, pluginIds }),
  platform: process.platform,
  getPathForFile: (file: File): string => webUtils.getPathForFile(file)
})
