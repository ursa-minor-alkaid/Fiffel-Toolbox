import { useEffect, useState } from 'react'
import type { AppInfo } from '../../../../shared/types'
import { formatError } from '../controls'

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
    return () => {
      alive = false
    }
  }, [])

  return (
    <>
      {infoError && (
        <div className="banner" role="alert">
          读取应用信息失败：{infoError}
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
    </>
  )
}
