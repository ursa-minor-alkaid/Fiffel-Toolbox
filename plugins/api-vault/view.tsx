import { useCallback, useEffect, useState } from 'react'
import { usePlugin, formatTime } from '../../src/renderer/src/utils'
import type { ApiEntry, ApiVaultData } from './types'
import './api-vault.css'

const errorText = (err: unknown): string => (err instanceof Error ? err.message : String(err))

const emptyApi = (): ApiEntry => ({
  id: '',
  name: '',
  provider: '',
  baseUrl: '',
  models: [],
  keyCipher: '',
  note: '',
  updatedAt: 0
})

const MODEL_SLOTS = 5
/** 已保存密钥的占位遮罩，仅作展示，不代表真实长度 */
const KEY_MASK = '••••••••••••'

export default function ApiVaultView(): JSX.Element {
  const { invoke } = usePlugin('api-vault')
  const [data, setData] = useState<ApiVaultData>({ apis: [], encryptionAvailable: false })
  const [apiDraft, setApiDraft] = useState<ApiEntry>(emptyApi())
  const [plainKey, setPlainKey] = useState('')
  const [showKey, setShowKey] = useState(false)
  /** plainKey 是否来自解密回填，用户一输入就不再算回填 */
  const [keyRevealed, setKeyRevealed] = useState(false)
  const [status, setStatus] = useState('')
  const [loadError, setLoadError] = useState('')
  const [includeSecrets, setIncludeSecrets] = useState(false)

  const apply = (next: ApiVaultData): void => {
    setData(next)
  }

  const load = useCallback(async (): Promise<void> => {
    try {
      setData(await invoke<ApiVaultData>('load'))
      setLoadError('')
    } catch (err) {
      setLoadError(errorText(err))
    }
  }, [invoke])

  useEffect(() => {
    void load()
  }, [load])

  const pickApi = (entry: ApiEntry): void => {
    setApiDraft(entry)
    setPlainKey('')
    setShowKey(false)
    setKeyRevealed(false)
  }

  const saveApi = async (): Promise<void> => {
    if (!apiDraft.name.trim()) {
      setStatus('请填写名称')
      return
    }
    try {
      const next = await invoke<ApiVaultData>('saveApi', {
        ...apiDraft,
        plainKey: plainKey || undefined
      })
      apply(next)
      setPlainKey('')
      setShowKey(false)
      setKeyRevealed(false)
      const saved = apiDraft.id
        ? next.apis.find((item) => item.id === apiDraft.id)
        : next.apis.find((item) => item.name === apiDraft.name)
      if (saved) setApiDraft(saved)
      setStatus('已保存')
    } catch (err) {
      setStatus(errorText(err))
    }
  }

  const removeApi = async (): Promise<void> => {
    if (!apiDraft.id) return
    try {
      apply(await invoke<ApiVaultData>('deleteApi', { id: apiDraft.id }))
      setApiDraft(emptyApi())
      setPlainKey('')
      setShowKey(false)
      setKeyRevealed(false)
      setStatus('已删除')
    } catch (err) {
      setStatus(errorText(err))
    }
  }

  const copyText = async (text: string, label: string): Promise<void> => {
    if (!text) {
      setStatus(`没有可复制的${label}`)
      return
    }
    try {
      await navigator.clipboard.writeText(text)
      setStatus(`${label}已复制`)
    } catch {
      setStatus('复制失败，剪贴板不可用')
    }
  }

  const toggleKeyVisible = async (): Promise<void> => {
    if (showKey) {
      setShowKey(false)
      // 明文由存档解密而来且未被编辑，隐藏时收回，恢复统一的点遮罩
      if (keyRevealed) {
        setPlainKey('')
        setKeyRevealed(false)
      }
      return
    }
    if (!plainKey && apiDraft.id) {
      try {
        const result = await invoke<{ ok: boolean; value: string; error?: string }>(
          'revealApiKey',
          { id: apiDraft.id }
        )
        if (!result.ok) {
          setStatus(result.error ?? '保存的密钥无法解密，请重新输入后保存')
          return
        }
        setPlainKey(result.value)
        setKeyRevealed(true)
      } catch (err) {
        setStatus(errorText(err))
        return
      }
    }
    setShowKey(true)
  }

  const copyApiKey = async (): Promise<void> => {
    let value = plainKey
    if (!value && apiDraft.id) {
      try {
        const result = await invoke<{ ok: boolean; value: string; error?: string }>(
          'revealApiKey',
          { id: apiDraft.id }
        )
        if (!result.ok) {
          setStatus(result.error ?? '保存的密钥无法解密，请重新输入后保存')
          return
        }
        value = result.value
      } catch (err) {
        setStatus(errorText(err))
        return
      }
    }
    await copyText(value, 'API Key')
  }

  const modelSlots = Array.from(
    { length: MODEL_SLOTS },
    (_, index) => apiDraft.models[index] ?? ''
  )

  // 已保存且输入框为空时，用固定长度的点作占位，点击不改变显示内容
  const keyPlaceholder = apiDraft.keyCipher ? KEY_MASK : 'sk-...'

  const setModelAt = (index: number, value: string): void => {
    const next = modelSlots.slice()
    next[index] = value
    setApiDraft({ ...apiDraft, models: next })
  }

  const exportAll = async (format: 'md' | 'json'): Promise<void> => {
    try {
      const result = await invoke<{
        savedTo: string | null
        apiCount: number
        decryptFailed?: number
      }>('exportAll', {
        format,
        includeSecrets
      })
      if (!result.savedTo) {
        setStatus('已取消导出')
        return
      }
      const failed = result.decryptFailed ?? 0
      setStatus(
        `已导出 ${result.apiCount} 条 API → ${result.savedTo}${
          failed ? `；${failed} 条密钥解密失败，密文已原样保留` : ''
        }`
      )
    } catch (err) {
      setStatus(errorText(err))
    }
  }

  return (
    <>
      <div className="toolbar vault-toolbar">
        <span className="vault-count">API 配置 · {data.apis.length} 条</span>
        <div className="spacer" />
        <label className="row" style={{ gap: 6 }}>
          <input
            type="checkbox"
            style={{ width: 'auto' }}
            checked={includeSecrets}
            onChange={(e) => setIncludeSecrets(e.target.checked)}
          />
          <span className="dim">导出含密钥明文</span>
        </label>
        <button onClick={() => void exportAll('md')}>导出 Markdown</button>
        <button onClick={() => void exportAll('json')}>导出 JSON</button>
      </div>

      {loadError && (
        <div className="banner row">
          <span>{loadError}</span>
          <button className="ghost" onClick={() => void load()}>
            重试
          </button>
        </div>
      )}

      {!data.encryptionAvailable && (
        <div className="banner">
          系统密钥保护不可用，无法保存或修改 API Key；已有密文会原样保留。
        </div>
      )}

      <div className="panes">
        <div className="list-pane">
          <div className="list-pane-head">
            <button
              className="ghost"
              onClick={() => {
                setApiDraft(emptyApi())
                setPlainKey('')
                setShowKey(false)
                setKeyRevealed(false)
              }}
            >
              新建
            </button>
          </div>
          {data.apis.map((entry) => (
            <div
              key={entry.id}
              className={`list-item${entry.id === apiDraft.id ? ' active' : ''}`}
              onClick={() => pickApi(entry)}
            >
              <div className="list-item-title">{entry.name}</div>
              <div className="list-item-sub">
                {entry.provider || '未指定服务商'} ·{' '}
                {entry.models.filter(Boolean).join(' / ') || '未指定模型'}
              </div>
            </div>
          ))}
          {!data.apis.length && <div className="empty">还没有 API 记录</div>}
        </div>

        <div className="editor">
          <div className="form-grid">
            <div className="field">
              <label>名称</label>
              <input
                value={apiDraft.name}
                onChange={(e) => setApiDraft({ ...apiDraft, name: e.target.value })}
                placeholder="如 DeepSeek 官方"
              />
            </div>
            <div className="field">
              <label>服务商</label>
              <input
                value={apiDraft.provider}
                onChange={(e) => setApiDraft({ ...apiDraft, provider: e.target.value })}
                placeholder="OpenAI / Anthropic / 自建"
              />
            </div>
            <div className="field full">
              <label>Base URL</label>
              <div className="input-actions">
                <input
                  value={apiDraft.baseUrl}
                  onChange={(e) => setApiDraft({ ...apiDraft, baseUrl: e.target.value })}
                  placeholder="https://api.example.com/v1"
                  spellCheck={false}
                />
                <button
                  className="ghost"
                  onClick={() => void copyText(apiDraft.baseUrl, 'Base URL')}
                  disabled={!apiDraft.baseUrl}
                >
                  复制
                </button>
              </div>
            </div>
            <div className="field full">
              <label>模型名称（最多 {MODEL_SLOTS} 个）</label>
              <div className="model-grid vault-model-grid">
                {modelSlots.map((value, index) => (
                  <input
                    key={index}
                    value={value}
                    onChange={(e) => setModelAt(index, e.target.value)}
                    placeholder={`模型 ${index + 1}`}
                    spellCheck={false}
                  />
                ))}
              </div>
            </div>
            <div className="field full">
              <label>API Key（保存后加密，留空表示不修改）</label>
              <div className="input-actions vault-secret-row">
                <input
                  value={plainKey}
                  onChange={(e) => {
                    setPlainKey(e.target.value)
                    setKeyRevealed(false)
                  }}
                  placeholder={keyPlaceholder}
                  type={showKey ? 'text' : 'password'}
                  autoComplete="off"
                  spellCheck={false}
                />
                <button className="ghost" onClick={() => void toggleKeyVisible()}>
                  {showKey ? '隐藏' : '显示'}
                </button>
                <button
                  className="ghost"
                  onClick={() => void copyApiKey()}
                  disabled={!plainKey && !apiDraft.keyCipher}
                >
                  复制
                </button>
              </div>
            </div>
            <div className="field full">
              <label>备注</label>
              <input
                value={apiDraft.note}
                onChange={(e) => setApiDraft({ ...apiDraft, note: e.target.value })}
              />
            </div>
          </div>

          <div className="row">
            <button className="primary" onClick={() => void saveApi()}>
              保存
            </button>
            <button onClick={() => void removeApi()} disabled={!apiDraft.id}>
              删除
            </button>
            {apiDraft.updatedAt > 0 && (
              <span className="dim">更新于 {formatTime(apiDraft.updatedAt)}</span>
            )}
            {status && <span className="dim">{status}</span>}
          </div>
        </div>
      </div>

      <div className="status">
        <span>API {data.apis.length} 条</span>
        <span className="dim">
          密钥 {data.encryptionAvailable ? '已使用系统密钥保护' : '未加密'}
        </span>
      </div>
    </>
  )
}
