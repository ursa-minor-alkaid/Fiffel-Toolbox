import { useEffect, useRef, useState } from 'react'
import type {
  AppInfo,
  DataExportResult,
  DataImportPreview,
  DataImportResult,
  PluginManifest,
  StorageEntry
} from '../../../../shared/types'
import { pluginIcon } from '../../icons'
import { readPortablePlugins, writePortablePlugins } from '../../prefs'
import { formatError, Switch } from '../controls'

function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B'
  if (bytes < 1024) return `${Math.round(bytes)} B`
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`
}

export interface DataSectionProps {
  plugins: PluginManifest[]
}

export default function Data({ plugins }: DataSectionProps): JSX.Element {
  const [dataPath, setDataPath] = useState('')
  const [entries, setEntries] = useState<StorageEntry[] | null>(null)
  const [storageError, setStorageError] = useState('')
  const [dirError, setDirError] = useState('')
  const [fetchedPlugins, setFetchedPlugins] = useState<PluginManifest[]>([])
  const [enabledIds, setEnabledIds] = useState<string[] | null>(null)
  const [exporting, setExporting] = useState(false)
  const [exportResult, setExportResult] = useState<DataExportResult | null>(null)
  const [exportError, setExportError] = useState('')
  const [previewing, setPreviewing] = useState(false)
  const [preview, setPreview] = useState<DataImportPreview | null>(null)
  const [previewError, setPreviewError] = useState('')
  const [importing, setImporting] = useState(false)
  const [importResult, setImportResult] = useState<DataImportResult | null>(null)
  const [importError, setImportError] = useState('')
  const portableInitialized = useRef(false)

  useEffect(() => {
    let alive = true
    void window.fiffel
      .appInfo()
      .then((value: AppInfo) => {
        if (alive) setDataPath(value.dataPath)
      })
      .catch(() => {
        /* 数据目录读取失败时保留占位符 */
      })
    void window.fiffel
      .storageUsage()
      .then((list) => {
        if (alive) setEntries(list)
      })
      .catch((error: unknown) => {
        if (alive) setStorageError(formatError(error))
      })
    return () => {
      alive = false
    }
  }, [])

  useEffect(() => {
    if (plugins.length > 0) return
    let alive = true
    void window.fiffel
      .listPlugins()
      .then((list: PluginManifest[]) => {
        if (alive) setFetchedPlugins(list)
      })
      .catch(() => {
        /* 插件清单读取失败时按空列表处理 */
      })
    return () => {
      alive = false
    }
  }, [plugins])

  const allPlugins = plugins.length > 0 ? plugins : fetchedPlugins
  const portablePlugins = allPlugins.filter((plugin) => Boolean(plugin.portability))

  useEffect(() => {
    if (portableInitialized.current) return
    const ids = allPlugins
      .filter((plugin) => Boolean(plugin.portability))
      .map((plugin) => plugin.id)
    if (ids.length === 0) return
    portableInitialized.current = true
    const stored = readPortablePlugins()
    const next = stored === null ? ids : ids.filter((id) => stored.includes(id))
    if (stored === null) writePortablePlugins(next)
    setEnabledIds(next)
  }, [allPlugins])

  const isPortableEnabled = (id: string): boolean => {
    if (!portablePlugins.some((plugin) => plugin.id === id)) return true
    if (enabledIds === null) return true
    return enabledIds.includes(id)
  }

  const enabledExportIds = portablePlugins
    .filter((plugin) => isPortableEnabled(plugin.id))
    .map((plugin) => plugin.id)

  const confirmImportIds = preview
    ? preview.plugins
        .filter((item) => item.importable && isPortableEnabled(item.pluginId))
        .map((item) => item.pluginId)
    : []

  const openDataDir = (): void => {
    setDirError('')
    void window.fiffel.openUserDataDir().catch((error: unknown) => {
      setDirError(formatError(error))
    })
  }

  const togglePortablePlugin = (id: string, enabled: boolean): void => {
    const current = enabledIds ?? portablePlugins.map((plugin) => plugin.id)
    const next = enabled
      ? current.includes(id)
        ? current
        : [...current, id]
      : current.filter((item) => item !== id)
    setEnabledIds(next)
    writePortablePlugins(next)
  }

  const handleExport = (): void => {
    if (exporting || enabledExportIds.length === 0) return
    setExporting(true)
    setExportError('')
    setExportResult(null)
    void window.fiffel
      .exportData(enabledExportIds)
      .then((result: DataExportResult | null) => {
        if (result) setExportResult(result)
      })
      .catch((error: unknown) => {
        setExportError(formatError(error))
      })
      .finally(() => {
        setExporting(false)
      })
  }

  const handlePreviewImport = (): void => {
    if (previewing || importing) return
    setPreviewing(true)
    setPreviewError('')
    setPreview(null)
    setImportError('')
    setImportResult(null)
    void window.fiffel
      .previewDataImport()
      .then((value: DataImportPreview | null) => {
        if (value) setPreview(value)
      })
      .catch((error: unknown) => {
        setPreviewError(formatError(error))
      })
      .finally(() => {
        setPreviewing(false)
      })
  }

  const handleCancelPreview = (): void => {
    setPreview(null)
    setPreviewError('')
  }

  const handleApplyImport = (): void => {
    if (!preview || importing || confirmImportIds.length === 0) return
    setImporting(true)
    setImportError('')
    setImportResult(null)
    void window.fiffel
      .applyDataImport(preview.filePath, confirmImportIds)
      .then((result: DataImportResult) => {
        setImportResult(result)
        setPreview(null)
      })
      .catch((error: unknown) => {
        setImportError(formatError(error))
      })
      .finally(() => {
        setImporting(false)
      })
  }

  const totalBytes = entries
    ? entries.reduce((sum, entry) => sum + entry.bytes, 0)
    : 0

  return (
    <>
      {storageError && (
        <div className="banner" role="alert">
          读取存储占用失败：{storageError}
        </div>
      )}
      {dirError && (
        <div className="banner" role="alert">
          打开数据目录失败：{dirError}
        </div>
      )}

      <div className="set-group">
        <div className="set-row">
          <span className="set-row-text">
            <span className="set-row-title">数据目录</span>
            <span className="set-path" title={dataPath}>
              {dataPath || '—'}
            </span>
          </span>
          <span className="set-row-control">
            <button type="button" className="ghost" onClick={openDataDir}>
              打开数据目录
            </button>
          </span>
        </div>
        <span className="set-divider" aria-hidden="true" />
        <div className="set-table">
          {storageError ? null : entries === null ? (
            <p className="set-note">正在统计存储占用…</p>
          ) : entries.length === 0 ? (
            <p className="set-empty">暂无本地存储数据</p>
          ) : (
            <div className="table-wrap">
              <table aria-label="本地存储占用">
                <thead>
                  <tr>
                    <th scope="col">名称</th>
                    <th scope="col">占用</th>
                  </tr>
                </thead>
                <tbody>
                  {entries.map((entry) => (
                    <tr key={entry.name}>
                      <td title={entry.name}>{entry.name}</td>
                      <td>{formatBytes(entry.bytes)}</td>
                    </tr>
                  ))}
                </tbody>
                <tfoot>
                  <tr>
                    <td>合计</td>
                    <td>{formatBytes(totalBytes)}</td>
                  </tr>
                </tfoot>
              </table>
            </div>
          )}
        </div>
        <p className="set-note">本地存储 · 无云同步</p>
      </div>

      <div className="set-group">
        <div className="set-row">
          <span className="set-row-text">
            <span className="set-row-title">数据导入导出</span>
            <span className="set-row-desc">
              只导出插件数据，不含只存在于本机的文件；导入会先自动备份，再整库覆盖所选插件的数据。
            </span>
          </span>
        </div>
        <div className="set-row">
          <span className="set-row-control">
            <button
              type="button"
              className="ghost"
              disabled={exporting || enabledExportIds.length === 0}
              onClick={handleExport}
            >
              导出所选插件数据
            </button>
            <button
              type="button"
              className="ghost"
              disabled={previewing || importing}
              onClick={handlePreviewImport}
            >
              导入数据…
            </button>
          </span>
        </div>

        {exportError && (
          <div className="banner" role="alert">
            导出失败：{exportError}
          </div>
        )}
        {exportResult && (
          <>
            <p className="set-note" role="status">
              已导出到 {exportResult.filePath}，包含插件：
              {exportResult.plugins.map((item) => item.name).join('、') || '无'}
            </p>
            {exportResult.skipped.map((item) => (
              <p className="set-note" key={`export-skip-${item.pluginId}`}>
                已跳过 {item.name}：{item.reason}
              </p>
            ))}
          </>
        )}

        {previewError && (
          <div className="banner" role="alert">
            读取导入文件失败：{previewError}
          </div>
        )}
        {preview && (
          <>
            <p className="set-note">导入文件：{preview.filePath}</p>
            <p className="set-note">导出时间：{preview.exportedAt}</p>
            {preview.plugins.length === 0 ? (
              <p className="set-empty">导入文件中没有插件数据</p>
            ) : (
              preview.plugins.map((item) => {
                const detail = !item.importable
                  ? (item.reason ?? '此插件数据不可导入')
                  : isPortableEnabled(item.pluginId)
                    ? '可导入'
                    : '插件开关未打开，不参与导入'
                return (
                  <p className="set-note" key={`preview-${item.pluginId}`}>
                    {item.name}：{detail}
                  </p>
                )
              })
            )}
            <div className="set-row">
              <span className="set-row-control">
                <button
                  type="button"
                  className="ghost"
                  disabled={importing}
                  onClick={handleCancelPreview}
                >
                  取消
                </button>
                <button
                  type="button"
                  className="ghost"
                  disabled={importing || confirmImportIds.length === 0}
                  onClick={handleApplyImport}
                >
                  确认导入
                </button>
              </span>
            </div>
          </>
        )}

        {importError && (
          <div className="banner" role="alert">
            导入失败：{importError}
          </div>
        )}
        {importResult && (
          <>
            <p className="set-note" role="status">
              导入完成
            </p>
            {importResult.backupDir && (
              <p className="set-note">导入前备份目录：{importResult.backupDir}</p>
            )}
            {importResult.results.map((item) => (
              <p className="set-note" key={`import-${item.pluginId}`}>
                {item.name}：{item.ok ? '导入成功' : '导入失败'}
                {item.message ? `（${item.message}）` : ''}
              </p>
            ))}
          </>
        )}
        {importResult && importResult.results.some((item) => !item.ok) && (
          <div className="banner" role="alert">
            部分插件导入失败，请查看上方结果
          </div>
        )}

        <span className="set-divider" aria-hidden="true" />
        {portablePlugins.length === 0 ? (
          <p className="set-empty">当前没有可导入导出的插件</p>
        ) : (
          portablePlugins.map((plugin, index) => {
            const Icon = pluginIcon(plugin.icon)
            const enabled = isPortableEnabled(plugin.id)
            return (
              <div key={plugin.id}>
                {index > 0 && <span className="set-divider" aria-hidden="true" />}
                <div className="set-row">
                  <span className="set-row-text">
                    <span className="set-row-title">
                      <span className="set-tool-icon" aria-hidden="true">
                        {Icon ? (
                          <Icon size={14} strokeWidth={1.75} />
                        ) : (
                          plugin.name.slice(0, 1)
                        )}
                      </span>
                      {plugin.name}
                    </span>
                    {plugin.portability?.description && (
                      <span className="set-row-desc">{plugin.portability.description}</span>
                    )}
                  </span>
                  <span className="set-row-control">
                    <Switch
                      checked={enabled}
                      onChange={(next) => togglePortablePlugin(plugin.id, next)}
                      label={`${plugin.name} 导入导出`}
                    />
                  </span>
                </div>
              </div>
            )
          })
        )}
      </div>
    </>
  )
}
