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
} from '../../shared/types'

declare global {
  interface Window {
    fiffel: {
      listPlugins(): Promise<PluginListEntry[]>
      setPluginEnabled(id: string, enabled: boolean): Promise<void>
      uninstallPlugin(id: string): Promise<void>
      reloadPlugin(id: string): Promise<void>
      invoke<T = unknown>(pluginId: string, method: string, args?: unknown): Promise<T>
      windowAction(action: 'minimize' | 'maximize' | 'close'): Promise<void>
      setWindowBg(color: string): Promise<void>
      windowState(): Promise<{ maximized: boolean; fullscreen: boolean; visible: boolean }>
      onWindowState(listener: (state: { maximized: boolean }) => void): () => void
      onWindowShown(listener: () => void): () => void
      getAppSettings(): Promise<AppSettings>
      updateAppSettings(patch: Partial<AppSettings>): Promise<AppSettings>
      getLoginItem(): Promise<LoginItemState>
      setLoginItem(openAtLogin: boolean): Promise<LoginItemState>
      restartApp(): Promise<void>
      openUserDataDir(): Promise<void>
      openLogs(): Promise<void>
      storageUsage(): Promise<StorageEntry[]>
      storageSummary(): Promise<StorageSummary>
      resourceUsage(): Promise<ResourceUsage>
      appInfo(): Promise<AppInfo>
      getUpdateState(): Promise<UpdateState>
      checkForUpdates(auto?: boolean): Promise<UpdateState>
      startUpdate(): Promise<UpdateState>
      onUpdateState(listener: (state: UpdateState) => void): () => void
      exportData(
        pluginIds: string[],
        options?: DataExportOptions
      ): Promise<DataExportResult | null>
      previewDataImport(): Promise<DataImportPreview | null>
      applyDataImport(filePath: string, pluginIds: string[]): Promise<DataImportResult>
      platform: NodeJS.Platform
      getPathForFile(file: File): string
    }
  }
}

/** 取拖拽文件的绝对路径，用于登记本地 HTML */
export function filePathOf(file: File): string {
  return window.fiffel.getPathForFile(file)
}

export const api = {
  invoke<T = unknown>(pluginId: string, method: string, args?: unknown): Promise<T> {
    return window.fiffel.invoke<T>(pluginId, method, args)
  },
  listPlugins(): Promise<PluginListEntry[]> {
    return window.fiffel.listPlugins()
  }
}
