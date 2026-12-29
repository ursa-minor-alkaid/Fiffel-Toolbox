import { useState } from 'react'
import { usePlugin, formatTime } from '@fiffel/sdk/renderer'
import './style.css'

interface PingResult {
  ok: boolean
  at: number
}

interface InfoResult {
  id: string
  name: string
  version: string
  description: string
  permissions: string[]
}

const errorText = (err: unknown): string => (err instanceof Error ? err.message : String(err))

export default function TemplateDemoView(): JSX.Element {
  const { invoke } = usePlugin('template-demo')
  const [ping, setPing] = useState<PingResult | null>(null)
  const [info, setInfo] = useState<InfoResult | null>(null)
  const [error, setError] = useState('')

  const runPing = async (): Promise<void> => {
    try {
      const result = await invoke<PingResult>('ping')
      setPing(result)
      setError('')
    } catch (err) {
      setError(errorText(err))
    }
  }

  const loadInfo = async (): Promise<void> => {
    try {
      const result = await invoke<InfoResult>('info')
      setInfo(result)
      setError('')
    } catch (err) {
      setError(errorText(err))
    }
  }

  return (
    <>
      <div className="toolbar">
        <span>插件模板</span>
        <div className="spacer" />
        <button onClick={() => void runPing()}>Ping</button>
        <button className="ghost" onClick={() => void loadInfo()}>
          查看清单
        </button>
      </div>

      {error && <div className="banner row">{error}</div>}

      <div className="content">
        <div className="template-demo-card">
          <div className="template-demo-line">
            <span className="template-demo-label">id</span>
            <span className="template-demo-value mono">{info?.id ?? '-'}</span>
          </div>
          <div className="template-demo-line">
            <span className="template-demo-label">名称</span>
            <span className="template-demo-value">{info?.name ?? '-'}</span>
          </div>
          <div className="template-demo-line">
            <span className="template-demo-label">版本</span>
            <span className="template-demo-value mono">{info?.version || '-'}</span>
          </div>
          <div className="template-demo-line">
            <span className="template-demo-label">说明</span>
            <span className="template-demo-value">{info?.description || '-'}</span>
          </div>
          <div className="template-demo-line">
            <span className="template-demo-label">权限</span>
            <span className="template-demo-value mono">
              {info ? info.permissions.join(', ') || '（无）' : '-'}
            </span>
          </div>
          <div className="template-demo-result">
            {ping ? `pong · ok=${String(ping.ok)} · ${formatTime(ping.at)}` : '尚未调用 ping'}
          </div>
        </div>
      </div>

      <div className="status">
        <span>插件模板</span>
        <span className="dim">复制为新的 id 目录后修改 plugin.json 与样式前缀</span>
      </div>
    </>
  )
}
