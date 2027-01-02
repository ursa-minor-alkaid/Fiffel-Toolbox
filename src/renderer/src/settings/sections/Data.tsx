import { useEffect, useRef, useState } from 'react'
import { ChevronDown } from 'lucide-react'
import type {
  AppInfo,
  DataExportResult,
  DataImportPreview,
  DataImportResult,
  PluginManifest,
  StorageEntry,
  StorageSummary
} from '../../../../shared/types'
import { useI18n } from '../../i18n'
import { localizeManifest } from '../../i18n/manifest'
import { PluginIconView } from '../../plugin-icon'
import { readPortablePlugins, writePortablePlugins } from '../../prefs'
import { formatError, Switch } from '../controls'

function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B'
  if (bytes < 1024) return `${Math.round(bytes)} B`
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`
  if (bytes < 1024 * 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)} MB`
  return `${(bytes / (1024 * 1024 * 1024)).toFixed(2)} GB`
}

export interface DataSectionProps {
  plugins: PluginManifest[]
}

export default function Data({ plugins }: DataSectionProps): JSX.Element {
  const { t, locale } = useI18n()
  const [dataPath, setDataPath] = useState('')
  const [appName, setAppName] = useState('Fiffel')
  const [entries, setEntries] = useState<StorageEntry[] | null>(null)
  const [summary, setSummary] = useState<StorageSummary | null>(null)
  const [storageError, setStorageError] = useState('')
  const [scanning, setScanning] = useState(true)
  const [dirError, setDirError] = useState('')
  const [fetchedPlugins, setFetchedPlugins] = useState<PluginManifest[]>([])
  const [enabledIds, setEnabledIds] = useState<string[] | null>(null)
  const [exporting, setExporting] = useState(false)
  const [includeSecrets, setIncludeSecrets] = useState(false)
  const [exportResult, setExportResult] = useState<DataExportResult | null>(null)
  const [exportError, setExportError] = useState('')
  const [previewing, setPreviewing] = useState(false)
  const [preview, setPreview] = useState<DataImportPreview | null>(null)
  const [previewError, setPreviewError] = useState('')
  const [importing, setImporting] = useState(false)
  const [importResult, setImportResult] = useState<DataImportResult | null>(null)
  const [importError, setImportError] = useState('')
  const portableInitialized = useRef(false)
  const storageAlive = useRef(true)
  // 插件名列表的分隔符随语言变化：中文用顿号，其余用逗号加空格
  const listSeparator = locale === 'zh-CN' || locale === 'zh-TW' ? '、' : ', '

  useEffect(() => {
    let alive = true
    void window.fiffel
      .appInfo()
      .then((value: AppInfo) => {
        if (!alive) return
        setDataPath(value.dataPath)
        if (value.name) setAppName(value.name)
      })
      .catch(() => {
        /* 数据目录读取失败时保留占位符 */
      })
    return () => {
      alive = false
    }
  }, [])

  const scanStorage = (): void => {
    setScanning(true)
    setStorageError('')
    void Promise.all([window.fiffel.storageUsage(), window.fiffel.storageSummary()])
      .then(([list, value]) => {
        if (!storageAlive.current) return
        setEntries(list)
        setSummary(value)
      })
      .catch((error: unknown) => {
        if (storageAlive.current) setStorageError(formatError(error))
      })
      .finally(() => {
        if (storageAlive.current) setScanning(false)
      })
  }

  useEffect(() => {
    storageAlive.current = true
    scanStorage()
    return () => {
      storageAlive.current = false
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
      .exportData(enabledExportIds, { includeSecrets })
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

  const hostBytes = summary?.hostBytes ?? 0
  const tableRows =
    entries === null || summary === null
      ? null
      : hostBytes > 0 || entries.length > 0
        ? [{ name: t('settings.data.hostEntry'), bytes: hostBytes }, ...entries]
        : []
  const tableTotal = hostBytes + totalBytes

  const appBytes = summary?.appBytes ?? 0
  const diskTotal = summary?.diskTotal ?? 0
  const diskFree = summary?.diskFree ?? 0
  const diskUsed = Math.max(0, diskTotal - diskFree)
  const appPercent = diskTotal > 0 ? Math.min(100, (appBytes / diskTotal) * 100) : 0
  const otherUsedPercent =
    diskTotal > 0
      ? Math.min(100 - appPercent, (Math.max(0, diskUsed - appBytes) / diskTotal) * 100)
      : 0
  const appPercentText =
    appPercent <= 0 ? '0' : appPercent < 0.01 ? '<0.01' : appPercent.toFixed(2)

  return (
    <>
      {storageError && (
        <div className="banner" role="alert">
          {t('settings.data.storageError', { error: storageError })}
        </div>
      )}
      {dirError && (
        <div className="banner" role="alert">
          {t('settings.data.dirError', { error: dirError })}
        </div>
      )}

      <div className="set-group">
        <div className="set-row" data-setting="data-storage">
          <span className="set-row-text">
            <span className="set-row-title">{t('settings.data.storage.title')}</span>
            <span className="set-row-desc">{t('settings.data.storage.desc')}</span>
          </span>
          <span className="set-row-control">
            <button type="button" className="ghost" disabled={scanning} onClick={scanStorage}>
              {scanning
                ? t('settings.data.storage.scanning')
                : t('settings.data.storage.rescan')}
            </button>
          </span>
        </div>
        {storageError ? null : summary === null ? (
          <p className="set-note">{t('settings.data.loading')}</p>
        ) : (
          <div className="set-storage">
            <div className="set-storage-label">
              {t('settings.data.storage.used', { name: appName })}
            </div>
            <div className="set-storage-figure">
              <span className="set-storage-bytes">{formatBytes(appBytes)}</span>
              {diskTotal > 0 && (
                <span className="set-storage-percent">
                  {t('settings.data.storage.percent', { percent: appPercentText })}
                </span>
              )}
            </div>
            {diskTotal > 0 && (
              <>
                <div
                  className="set-storage-bar"
                  role="img"
                  aria-label={t('settings.data.storage.barAria')}
                >
                  {appBytes > 0 && (
                    <span
                      className="set-storage-bar-app"
                      style={{ width: `${appPercent}%` }}
                    />
                  )}
                  {otherUsedPercent > 0 && (
                    <span
                      className="set-storage-bar-disk"
                      style={{ width: `${otherUsedPercent}%` }}
                    />
                  )}
                </div>
                <div className="set-storage-legend">
                  <span className="set-storage-legend-item">
                    <span className="set-storage-dot is-app" aria-hidden="true" />
                    {t('settings.data.storage.used', { name: appName })}
                    <span className="set-storage-legend-value">{formatBytes(appBytes)}</span>
                  </span>
                  <span className="set-storage-legend-item">
                    <span className="set-storage-dot is-disk" aria-hidden="true" />
                    {t('settings.data.storage.diskUsed')}
                    <span className="set-storage-legend-value">
                      {formatBytes(Math.max(0, diskUsed - appBytes))}
                    </span>
                  </span>
                  <span className="set-storage-legend-item">
                    <span className="set-storage-dot is-free" aria-hidden="true" />
                    {t('settings.data.storage.diskFree')}
                    <span className="set-storage-legend-value">{formatBytes(diskFree)}</span>
                  </span>
                </div>
              </>
            )}
          </div>
        )}
      </div>

      <div className="set-group">
        <div className="set-row" data-setting="data-directory">
          <span className="set-row-text">
            <span className="set-row-title">{t('settings.data.title')}</span>
            <span className="set-path" title={dataPath}>
              {dataPath || '—'}
            </span>
          </span>
          <span className="set-row-control">
            <button type="button" className="ghost" onClick={openDataDir}>
              {t('settings.data.openDir')}
            </button>
          </span>
        </div>
        <span className="set-divider" aria-hidden="true" />
        <div className="set-table">
          {storageError ? null : tableRows === null ? (
            <p className="set-note">{t('settings.data.loading')}</p>
          ) : tableRows.length === 0 ? (
            <p className="set-empty">{t('settings.data.empty')}</p>
          ) : (
            <div className="table-wrap">
              <table aria-label={t('settings.data.tableAria')}>
                <thead>
                  <tr>
                    <th scope="col">{t('settings.data.colName')}</th>
                    <th scope="col">{t('settings.data.colSize')}</th>
                  </tr>
                </thead>
                <tbody>
                  {tableRows.map((entry) => (
                    <tr key={entry.name}>
                      <td title={entry.name}>{entry.name}</td>
                      <td>{formatBytes(entry.bytes)}</td>
                    </tr>
                  ))}
                </tbody>
                <tfoot>
                  <tr>
                    <td>{t('settings.data.total')}</td>
                    <td>{formatBytes(tableTotal)}</td>
                  </tr>
                </tfoot>
              </table>
            </div>
          )}
        </div>
        <p className="set-note">{t('settings.data.localOnly')}</p>
      </div>

      <div className="set-group">
        <div className="set-row" data-setting="data-portable">
          <span className="set-row-text">
            <span className="set-row-title">{t('settings.data.portable.title')}</span>
            <span className="set-row-desc">{t('settings.data.portable.desc')}</span>
          </span>
        </div>
        <div className="set-row" data-setting="data-portable-actions">
          <span className="set-row-control">
            <button
              type="button"
              className="ghost"
              disabled={exporting || enabledExportIds.length === 0}
              onClick={handleExport}
            >
              {t('settings.data.portable.export')}
            </button>
            <button
              type="button"
              className="ghost"
              disabled={previewing || importing}
              onClick={handlePreviewImport}
            >
              {t('settings.data.portable.import')}
            </button>
          </span>
        </div>

        {exportError && (
          <div className="banner" role="alert">
            {t('settings.data.exportError', { error: exportError })}
          </div>
        )}
        {exportResult && (
          <>
            <p className="set-note" role="status">
              {t('settings.data.exported', {
                path: exportResult.filePath,
                plugins:
                  exportResult.plugins.map((item) => item.name).join(listSeparator) ||
                  t('settings.data.none')
              })}
            </p>
            {exportResult.skipped.map((item) => (
              <p className="set-note" key={`export-skip-${item.pluginId}`}>
                {t('settings.data.skipped', { name: item.name, reason: item.reason })}
              </p>
            ))}
          </>
        )}

        {previewError && (
          <div className="banner" role="alert">
            {t('settings.data.previewError', { error: previewError })}
          </div>
        )}
        {preview && (
          <>
            <p className="set-note">
              {t('settings.data.previewFile', { path: preview.filePath })}
            </p>
            <p className="set-note">
              {t('settings.data.previewTime', { time: preview.exportedAt })}
            </p>
            {preview.plugins.length === 0 ? (
              <p className="set-empty">{t('settings.data.previewEmpty')}</p>
            ) : (
              preview.plugins.map((item) => {
                const detail = !item.importable
                  ? (item.reason ?? t('settings.data.notImportable'))
                  : isPortableEnabled(item.pluginId)
                    ? t('settings.data.importable')
                    : t('settings.data.disabled')
                return (
                  <p className="set-note" key={`preview-${item.pluginId}`}>
                    {t('settings.data.previewItem', { name: item.name, detail })}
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
                  {t('settings.common.cancel')}
                </button>
                <button
                  type="button"
                  className="ghost"
                  disabled={importing || confirmImportIds.length === 0}
                  onClick={handleApplyImport}
                >
                  {t('settings.data.confirmImport')}
                </button>
              </span>
            </div>
          </>
        )}

        {importError && (
          <div className="banner" role="alert">
            {t('settings.data.importError', { error: importError })}
          </div>
        )}
        {importResult && (
          <>
            <p className="set-note" role="status">
              {t('settings.data.importDone')}
            </p>
            {importResult.backupDir && (
              <p className="set-note">
                {t('settings.data.backupDir', { path: importResult.backupDir })}
              </p>
            )}
            {importResult.results.map((item) => (
              <p className="set-note" key={`import-${item.pluginId}`}>
                {t('settings.data.importItem', {
                  name: item.name,
                  status: item.ok
                    ? t('settings.data.importOk')
                    : t('settings.data.importFail')
                })}
                {item.message ? t('settings.data.importMessage', { message: item.message }) : ''}
              </p>
            ))}
          </>
        )}
        {importResult && importResult.results.some((item) => !item.ok) && (
          <div className="banner" role="alert">
            {t('settings.data.partialFail')}
          </div>
        )}

        <span className="set-divider" aria-hidden="true" />
        {portablePlugins.length === 0 ? (
          <p className="set-empty">{t('settings.data.noPortable')}</p>
        ) : (
          portablePlugins.map((plugin, index) => {
            const enabled = isPortableEnabled(plugin.id)
            const text = localizeManifest(plugin, locale)
            return (
              <div key={plugin.id}>
                {index > 0 && <span className="set-divider" aria-hidden="true" />}
                <div className="set-row">
                  <span className="set-row-text">
                    <span className="set-row-title">
                      <span className="set-tool-icon" aria-hidden="true">
                        {plugin.icon ? (
                          <PluginIconView icon={plugin.icon} size={14} />
                        ) : (
                          plugin.name.slice(0, 1)
                        )}
                      </span>
                      {text.name}
                    </span>
                    {text.portabilityDescription && (
                      <span className="set-row-desc">{text.portabilityDescription}</span>
                    )}
                  </span>
                  <span className="set-row-control">
                    {plugin.id === 'api-vault' && (
                      <span className="set-select-wrap">
                        <select
                          className="set-select"
                          value={includeSecrets ? 'include' : 'exclude'}
                          aria-label={t('settings.data.secretModeAria')}
                          disabled={exporting || !enabled}
                          onChange={(event) => setIncludeSecrets(event.target.value === 'include')}
                        >
                          <option value="exclude">{t('settings.data.secretMode.exclude')}</option>
                          <option value="include">{t('settings.data.secretMode.include')}</option>
                        </select>
                        <ChevronDown
                          className="set-select-arrow"
                          size={14}
                          strokeWidth={1.75}
                          aria-hidden="true"
                        />
                      </span>
                    )}
                    <Switch
                      checked={enabled}
                      onChange={(next) => togglePortablePlugin(plugin.id, next)}
                      label={t('settings.data.portableSwitchAria', { name: text.name })}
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
