import { useEffect, useState } from 'react'
import type { AppInfo, StorageEntry } from '../../../../shared/types'
import { formatError } from '../controls'

function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B'
  if (bytes < 1024) return `${Math.round(bytes)} B`
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`
}

function platformLabel(platform: string): string {
  switch (platform) {
    case 'win32':
      return 'Windows'
    case 'darwin':
      return 'macOS'
    case 'linux':
      return 'Linux'
    default:
      return platform
  }
}

export default function About(): JSX.Element {
  const [info, setInfo] = useState<AppInfo | null>(null)
  const [infoError, setInfoError] = useState('')
  const [entries, setEntries] = useState<StorageEntry[] | null>(null)
  const [storageError, setStorageError] = useState('')
  const [dirError, setDirError] = useState('')

  useEffect(() => {
    let alive = true
    void window.fiffel
      .appInfo()
      .then((value) => {
        if (alive) setInfo(value)
      })
      .catch((error: unknown) => {
        if (alive) setInfoError(formatError(error))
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

  const openDataDir = (): void => {
    setDirError('')
    void window.fiffel.openUserDataDir().catch((error: unknown) => {
      setDirError(formatError(error))
    })
  }

  const totalBytes = entries
    ? entries.reduce((sum, entry) => sum + entry.bytes, 0)
    : 0

  return (
    <>
      {infoError && (
        <div className="banner" role="alert">
          读取应用信息失败：{infoError}
        </div>
      )}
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
            <span className="set-row-title">{info?.name ?? 'Fiffel'}</span>
            <span className="set-row-desc">
              {info
                ? `版本 ${info.version}`
                : infoError
                  ? '版本未知'
                  : '正在读取应用信息…'}
            </span>
          </span>
        </div>
        <span className="set-divider" aria-hidden="true" />
        <div className="set-row">
          <span className="set-row-text">
            <span className="set-row-title">运行环境</span>
            <span className="set-row-desc">
              {info
                ? `Electron ${info.electron} · Chromium ${info.chrome} · Node ${info.node} · 平台 ${platformLabel(info.platform)}`
                : '—'}
            </span>
          </span>
        </div>
        {info?.license ? (
          <>
            <span className="set-divider" aria-hidden="true" />
            <details className="set-license">
              <summary>许可证</summary>
              <pre className="set-license-text">{info.license}</pre>
            </details>
          </>
        ) : null}
      </div>

      <div className="set-group">
        <div className="set-row">
          <span className="set-row-text">
            <span className="set-row-title">数据目录</span>
            <span className="set-path" title={info?.dataPath ?? ''}>
              {info?.dataPath ?? '—'}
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
    </>
  )
}
