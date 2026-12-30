import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type PointerEvent as ReactPointerEvent
} from 'react'
import { flushSync, createPortal } from 'react-dom'
import { usePlugin, formatTime, pluginPortalRoot } from '@fiffel/sdk/renderer'
import EmojiPicker from './emoji-picker'
import type { PromptEntry, PromptVaultData } from './types'
import './prompt-vault.css'

const errorText = (err: unknown): string => (err instanceof Error ? err.message : String(err))

const today = (): string => {
  const date = new Date()
  const pad = (value: number): string => String(value).padStart(2, '0')
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`
}

const emptyPrompt = (): PromptEntry => ({
  id: '',
  title: '',
  emoji: '',
  tags: [],
  updatedDate: today(),
  version: '',
  content: '',
  updatedAt: 0
})

/** 中英文逗号都作为标签分隔符 */
const parseTags = (input: string): string[] =>
  input
    .split(/[,，]/)
    .map((tag) => tag.trim())
    .filter(Boolean)

const formatTags = (tags: string[]): string => tags.join(', ')

interface DragState {
  id: string
  startX: number
  startY: number
  pointerY: number
  moved: boolean
}

export default function PromptVaultView(): JSX.Element {
  const { invoke } = usePlugin('prompt-vault')
  const [data, setData] = useState<PromptVaultData>({ prompts: [] })
  const [promptDraft, setPromptDraft] = useState<PromptEntry>(emptyPrompt())
  const [tagsText, setTagsText] = useState('')
  const [expanded, setExpanded] = useState(false)
  const [status, setStatus] = useState('')
  const [loadError, setLoadError] = useState('')
  const [keyword, setKeyword] = useState('')
  const [dragId, setDragId] = useState('')
  const listRef = useRef<HTMLDivElement | null>(null)
  const dragRef = useRef<DragState | null>(null)
  const suppressClick = useRef(false)
  const orderRef = useRef<string[]>([])

  const apply = (next: PromptVaultData): void => {
    orderRef.current = next.prompts.map((item) => item.id)
    setData(next)
  }

  const load = useCallback(async (): Promise<void> => {
    try {
      const next = await invoke<PromptVaultData>('load')
      orderRef.current = next.prompts.map((item) => item.id)
      setData(next)
      setLoadError('')
    } catch (err) {
      setLoadError(errorText(err))
    }
  }, [invoke])

  useEffect(() => {
    void load()
  }, [load])

  const filteredPrompts = useMemo(() => {
    const k = keyword.trim().toLowerCase()
    if (!k) return data.prompts
    return data.prompts.filter(
      (item) =>
        item.title.toLowerCase().includes(k) ||
        item.content.toLowerCase().includes(k) ||
        item.tags.some((tag) => tag.toLowerCase().includes(k))
    )
  }, [data.prompts, keyword])

  /** 按给定 id 顺序重排，未出现在 ids 里的条目保持原来的相对位置追加在后 */
  const reorderByIds = (list: PromptEntry[], ids: string[]): PromptEntry[] => {
    const byId = new Map(list.map((item) => [item.id, item]))
    const next = ids
      .map((id) => byId.get(id))
      .filter((item): item is PromptEntry => Boolean(item))
    for (const item of list) {
      if (!ids.includes(item.id)) next.push(item)
    }
    return next
  }

  /** 顺序变化后，让受影响条目从旧位置滑到新位置，而不是瞬间跳变 */
  const flipList = (first: Map<string, number>): void => {
    const pane = listRef.current
    if (!pane) return
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    for (const node of pane.querySelectorAll<HTMLElement>('.list-item[data-id]')) {
      const id = node.dataset.id ?? ''
      const prev = first.get(id)
      if (prev == null) continue
      // 先取消上一段滑动动画，再量最终位置，避免动画叠加
      node.getAnimations().forEach((animation) => animation.cancel())
      const delta = prev - node.getBoundingClientRect().top
      if (reduced || Math.abs(delta) < 1) continue
      node.animate(
        [{ transform: `translateY(${delta}px)` }, { transform: 'translateY(0)' }],
        { duration: 170, easing: 'cubic-bezier(0.22, 1, 0.36, 1)' }
      )
    }
  }

  /**
   * 指针越过其他条目中点就换位。
   * 判定使用 offsetTop/offsetHeight 这类布局坐标，滑动动画产生的 transform 不会干扰命中。
   */
  const syncDragOrder = (drag: DragState): void => {
    const pane = listRef.current
    if (!pane) return
    const nodes = Array.from(pane.querySelectorAll<HTMLElement>('.list-item[data-id]'))
    if (nodes.length < 2) return

    const ids = nodes.map((node) => node.dataset.id ?? '').filter(Boolean)
    const others = nodes.filter((node) => node.dataset.id !== drag.id)
    const anchor = others[0] ?? nodes[0]
    const parent = anchor.offsetParent as HTMLElement | null
    const originTop = parent
      ? parent.getBoundingClientRect().top + parent.clientTop
      : pane.getBoundingClientRect().top
    const header = pane.querySelector<HTMLElement>('.list-pane-head')
    const headerBottom = header ? header.getBoundingClientRect().bottom : originTop
    // 指针压在吸顶栏上时直接视作拖到最前，避免命中栏后方的行
    const localY =
      drag.pointerY < headerBottom
        ? Number.NEGATIVE_INFINITY
        : drag.pointerY + pane.scrollTop - originTop

    let insertAt = others.length
    for (let index = 0; index < others.length; index += 1) {
      const mid = others[index].offsetTop + others[index].offsetHeight / 2
      if (localY < mid) {
        insertAt = index
        break
      }
    }

    const without = ids.filter((id) => id !== drag.id)
    without.splice(insertAt, 0, drag.id)
    if (without.join('|') === ids.join('|')) return

    const first = new Map<string, number>()
    for (const node of nodes) {
      first.set(node.dataset.id ?? '', node.getBoundingClientRect().top)
    }

    orderRef.current = without
    // 同步提交后再量位置，保证滑动起点就是用户当前看到的位置
    flushSync(() => {
      setData((prev) => ({ ...prev, prompts: reorderByIds(prev.prompts, without) }))
    })
    flipList(first)
  }

  /** 拖动排序：条目原位让位并滑动过渡，没有浮动副本，因此不会出现重影 */
  const beginDrag = (event: ReactPointerEvent<HTMLDivElement>, entry: PromptEntry): void => {
    if (event.button !== 0 || keyword.trim()) return
    const pane = listRef.current
    if (!pane) return

    dragRef.current = {
      id: entry.id,
      startX: event.clientX,
      startY: event.clientY,
      pointerY: event.clientY,
      moved: false
    }
    orderRef.current = data.prompts.map((item) => item.id)

    const pointerId = event.pointerId
    let frame = 0

    // 统一在每帧处理贴边滚动与换位，避免高频 pointermove 反复重排
    const tick = (): void => {
      const drag = dragRef.current
      if (!drag) return
      const box = pane.getBoundingClientRect()
      const edge = 28
      if (drag.pointerY < box.top + edge) {
        pane.scrollTop -= Math.ceil((box.top + edge - drag.pointerY) / 4)
      } else if (drag.pointerY > box.bottom - edge) {
        pane.scrollTop += Math.ceil((drag.pointerY - box.bottom + edge) / 4)
      }
      syncDragOrder(drag)
      frame = requestAnimationFrame(tick)
    }

    const onMove = (moveEvent: PointerEvent): void => {
      if (moveEvent.pointerId !== pointerId) return
      const drag = dragRef.current
      if (!drag) return
      drag.pointerY = moveEvent.clientY
      if (!drag.moved) {
        const far =
          Math.abs(moveEvent.clientY - drag.startY) >= 4 ||
          Math.abs(moveEvent.clientX - drag.startX) >= 4
        if (!far) return
        drag.moved = true
        suppressClick.current = true
        setDragId(drag.id)
        frame = requestAnimationFrame(tick)
      }
      // 阻止浏览器把拖动当成选字
      moveEvent.preventDefault()
    }

    const finish = (): void => {
      window.removeEventListener('pointermove', onMove)
      window.removeEventListener('pointerup', finish)
      window.removeEventListener('pointercancel', finish)
      window.removeEventListener('blur', finish)
      if (frame) cancelAnimationFrame(frame)
      const moved = dragRef.current?.moved ?? false
      dragRef.current = null
      setDragId('')
      if (!moved) return

      // 兜底清掉可能残留的文字选区
      window.getSelection()?.removeAllRanges()

      window.setTimeout(() => {
        suppressClick.current = false
      }, 0)

      void invoke<PromptVaultData>('reorderPrompts', { ids: orderRef.current })
        .then((next) => {
          apply(next)
          setStatus('顺序已保存')
        })
        .catch(() => {
          setStatus('顺序保存失败')
          void invoke<PromptVaultData>('load')
            .then(apply)
            .catch((err) => setStatus(errorText(err)))
        })
    }

    window.addEventListener('pointermove', onMove, { passive: false })
    window.addEventListener('pointerup', finish)
    window.addEventListener('pointercancel', finish)
    window.addEventListener('blur', finish)
  }

  const pickPrompt = (entry: PromptEntry): void => {
    setExpanded(false)
    setPromptDraft(entry)
    setTagsText(formatTags(entry.tags))
  }

  const newPrompt = (): void => {
    setExpanded(false)
    setPromptDraft(emptyPrompt())
    setTagsText('')
  }

  const savePrompt = async (): Promise<void> => {
    if (!promptDraft.title.trim()) {
      setStatus('请填写标题')
      return
    }
    const creating = !promptDraft.id
    try {
      const next = await invoke<PromptVaultData>('savePrompt', {
        ...promptDraft,
        tags: parseTags(tagsText)
      })
      apply(next)
      if (creating) {
        // 新建保存后回到空白草稿，下一次保存继续新增，不会覆盖刚保存的提示词
        setPromptDraft(emptyPrompt())
        setTagsText('')
        setStatus('已保存')
        return
      }
      const saved = next.prompts.find((item) => item.id === promptDraft.id)
      if (saved) {
        setPromptDraft(saved)
        setTagsText(formatTags(saved.tags))
      }
      setStatus('已更新')
    } catch (err) {
      setStatus(errorText(err))
    }
  }

  const removePrompt = async (): Promise<void> => {
    if (!promptDraft.id) return
    try {
      apply(await invoke<PromptVaultData>('deletePrompt', { id: promptDraft.id }))
      setExpanded(false)
      setPromptDraft(emptyPrompt())
      setTagsText('')
      setStatus('已删除')
    } catch (err) {
      setStatus(errorText(err))
    }
  }

  const copyContent = async (): Promise<void> => {
    if (!promptDraft.content) {
      setStatus('没有可复制的正文')
      return
    }
    try {
      await navigator.clipboard.writeText(promptDraft.content)
      setStatus('正文已复制')
    } catch {
      setStatus('复制失败，剪贴板不可用')
    }
  }

  const exportAll = async (format: 'md' | 'json'): Promise<void> => {
    try {
      const result = await invoke<{ savedTo: string | null; promptCount: number }>('exportAll', {
        format
      })
      setStatus(
        result.savedTo
          ? `已导出 ${result.promptCount} 条提示词 → ${result.savedTo}`
          : '已取消导出'
      )
    } catch (err) {
      setStatus(errorText(err))
    }
  }

  const subLine = (entry: PromptEntry): string => {
    const parts = [entry.tags.join(' · ') || '无标签']
    if (entry.updatedDate) parts.push(entry.updatedDate)
    if (entry.version) parts.push(entry.version)
    return parts.join(' · ')
  }

  return (
    <>
      <div className="toolbar vault-toolbar">
        <span className="vault-count">提示词 · {data.prompts.length} 条</span>
        <div className="spacer" />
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

      <div className="panes">
        <div className={`list-pane${dragId ? ' is-sorting' : ''}`} ref={listRef}>
          <div className="list-pane-head">
            <button className="ghost" onClick={newPrompt}>
              新建
            </button>
            <input
              placeholder="搜索标题或内容"
              value={keyword}
              onChange={(e) => setKeyword(e.target.value)}
            />
          </div>
          {filteredPrompts.map((entry) => (
            <div
              key={entry.id}
              data-id={entry.id}
              className={`list-item${entry.id === promptDraft.id ? ' active' : ''}${
                entry.id === dragId ? ' is-dragging' : ''
              }`}
              onPointerDown={(event) => beginDrag(event, entry)}
              onClick={() => {
                if (suppressClick.current) return
                pickPrompt(entry)
              }}
            >
              <div className="list-item-title">
                {entry.emoji && <span className="prompt-emoji">{entry.emoji}</span>}
                {entry.title}
              </div>
              <div className="list-item-sub">{subLine(entry)}</div>
            </div>
          ))}
          {!filteredPrompts.length && <div className="empty">没有匹配的提示词</div>}
        </div>

        <div className="editor">
          <div className="form-grid">
            <div className="field">
              <label>标题</label>
              <input
                value={promptDraft.title}
                onChange={(e) => setPromptDraft({ ...promptDraft, title: e.target.value })}
              />
            </div>
            <div className="field">
              <label>图标</label>
              <EmojiPicker
                value={promptDraft.emoji}
                onChange={(emoji) => setPromptDraft({ ...promptDraft, emoji })}
              />
            </div>
            <div className="vault-prompt-meta-row">
              <div className="field vault-prompt-tags-field">
                <label>标签（逗号分隔）</label>
                <input
                  value={tagsText}
                  onChange={(e) => setTagsText(e.target.value)}
                  placeholder="写作, 翻译"
                />
              </div>
              <div className="field vault-prompt-date-field">
                <label>更新日期</label>
                <input
                  type="date"
                  value={promptDraft.updatedDate}
                  onChange={(e) =>
                    setPromptDraft({ ...promptDraft, updatedDate: e.target.value })
                  }
                />
              </div>
              <div className="field vault-prompt-version-field">
                <label>版本</label>
                <input
                  value={promptDraft.version}
                  onChange={(e) => setPromptDraft({ ...promptDraft, version: e.target.value })}
                  placeholder="1.0"
                />
              </div>
            </div>
            <div className="field full">
              <label>正文（双击放大）</label>
              <textarea
                className="vault-prompt-body"
                rows={6}
                value={promptDraft.content}
                onChange={(e) => setPromptDraft({ ...promptDraft, content: e.target.value })}
                onDoubleClick={() => setExpanded(true)}
              />
            </div>
          </div>

          <div className="row vault-prompt-actions">
            <button className="primary" onClick={() => void savePrompt()}>
              保存
            </button>
            <button onClick={() => void removePrompt()} disabled={!promptDraft.id}>
              删除
            </button>
            <button
              className="ghost"
              onClick={() => void copyContent()}
              disabled={!promptDraft.content}
            >
              复制正文
            </button>
            {promptDraft.updatedAt > 0 && (
              <span className="dim">更新于 {formatTime(promptDraft.updatedAt)}</span>
            )}
            {status && <span className="dim">{status}</span>}
          </div>
        </div>
      </div>

      {expanded &&
        createPortal(
          <div className="modal-backdrop" onClick={() => setExpanded(false)}>
            <div className="modal vault-prompt-modal" onClick={(event) => event.stopPropagation()}>
              <div className="modal-title">
                正文 · {promptDraft.title.trim() || '未命名'}
              </div>
              <textarea
                className="vault-prompt-body vault-prompt-body-lg"
                autoFocus
                value={promptDraft.content}
                onChange={(e) => setPromptDraft({ ...promptDraft, content: e.target.value })}
              />
              <div className="row vault-prompt-modal-actions">
                <span className="dim">{promptDraft.content.length} 字符</span>
                <div className="spacer" />
                <button className="ghost" onClick={() => setExpanded(false)}>
                  关闭
                </button>
              </div>
            </div>
          </div>,
          pluginPortalRoot('prompt-vault')
        )}

      <div className="status">
        <span>提示词 {data.prompts.length} 条</span>
        <span className="dim">本地存储 · 无云同步</span>
      </div>
    </>
  )
}
