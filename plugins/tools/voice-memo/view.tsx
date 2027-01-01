import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type PointerEvent as ReactPointerEvent,
  type ReactNode
} from 'react'
import { createPortal, flushSync } from 'react-dom'
import { formatTime, pluginPortalRoot, usePlugin } from '@fiffel/sdk/renderer'
import { MAX_RECORD_SECONDS, WARN_RECORD_SECONDS } from './types'
import type {
  DeleteFolderPreview,
  ExportItem,
  ExportResult,
  FolderNode,
  KeyCheckResult,
  KeyStatus,
  MemoDetail,
  MemoNode,
  MutationResult,
  NodeKind,
  StateSnapshot,
  TranscribeResult,
  UpdateMemoResult
} from './types'
import { recordingUnavailableReason, startRecording, type RecorderSession } from './recorder'
import './voice-memo.css'

/** 宿主 IPC 会给插件错误套一层 "Error invoking remote method 'fiffel:invoke': Error: " 前缀，剥掉后只留可读文案 */
const errorText = (err: unknown): string => {
  const raw = err instanceof Error ? err.message : String(err)
  const stripped = raw.replace(/^Error invoking remote method '[^']*':\s*(?:Error:\s*)?/, '').trim()
  return stripped || raw
}

const ROOT_LABEL = '根目录'

interface OpenMemo {
  id: string
  title: string
  content: string
  mtimeMs: number
}

interface SavedBaseline {
  id: string
  title: string
  content: string
}

interface TreeRowData {
  key: string
  kind: NodeKind
  id: string
  name: string
  depth: number
  parentId: string | null
  hasChildren: boolean
}

interface DropPlacement {
  targetKey: string
  mode: 'before' | 'after' | 'into'
  /** 目标父容器；before/after 为目标行所在容器，into 为被拖入的文件夹（null 表示根目录） */
  parentId: string | null
  /** before/after 时为目标行同类型兄弟列表中的插入位置；into 时为 -1 */
  rowIndex: number
  label: string
  /** 仅 mode 为 into：给定目标文件夹内的插入位置（缺省为末尾） */
  intoIndex?: number
  /** 仅 mode 为 into：落在文件夹行边缘时用插入线而不是整行高亮提示落点 */
  highlight?: 'before' | 'after'
}

interface RowMenuState {
  row: TreeRowData
  x: number
  y: number
}

interface DragState {
  key: string
  kind: NodeKind
  id: string
  parentId: string | null
  label: string
  startX: number
  startY: number
  pointerX: number
  pointerY: number
  moved: boolean
  frame: number
}

interface InputDialog {
  title: string
  label: string
  value: string
  placeholder: string
  note: string
  confirmLabel: string
  run: (value: string) => Promise<void>
}

interface ConfirmDialog {
  title: string
  message: string
  confirmLabel: string
  run: () => Promise<void>
}

interface ConflictState {
  memoId: string
  diskTitle: string
  diskContent: string
  mtimeMs: number
  draft: OpenMemo
}

interface MoveDialog {
  kind: NodeKind
  id: string
  label: string
}

interface InsertAnchor {
  memoId: string
  start: number
  end: number
}

type RecPhase = 'idle' | 'recording' | 'transcribing' | 'error'

const prefersReducedMotion = (): boolean => {
  if (document.documentElement.dataset.reduceMotion === '1') return true
  try {
    return window.matchMedia('(prefers-reduced-motion: reduce)').matches
  } catch {
    return false
  }
}

const middleEllipsis = (value: string, max: number): string => {
  if (value.length <= max) return value
  const keep = Math.max(4, Math.floor((max - 1) / 2))
  return `${value.slice(0, keep)}…${value.slice(value.length - keep)}`
}

const formatDuration = (ms: number): string => {
  const total = Math.max(0, Math.floor(ms / 1000))
  const minutes = Math.floor(total / 60)
  const seconds = total % 60
  return `${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`
}

const checkKeyOf = (kind: NodeKind, id: string): string => `${kind}:${id}`

const parseCheckKey = (key: string): { kind: NodeKind; id: string } | null => {
  const index = key.indexOf(':')
  if (index <= 0) return null
  const kind = key.slice(0, index)
  if (kind !== 'memo' && kind !== 'folder') return null
  return { kind, id: key.slice(index + 1) }
}

const nodeExists = (snapshot: StateSnapshot, node: { kind: NodeKind; id: string }): boolean =>
  node.kind === 'memo'
    ? snapshot.memos.some((memo) => memo.id === node.id)
    : snapshot.folders.some((folder) => folder.id === node.id)

const mapPath = (value: string, from: string, to: string): string => {
  if (!from || !to || from === to) return value
  if (value === from) return to
  if (value.startsWith(`${from}/`)) return `${to}${value.slice(from.length)}`
  return value
}

interface SiblingRef {
  id: string
  order: number
  name: string
}

const siblingsOfKind = (snapshot: StateSnapshot, kind: NodeKind, parentId: string | null): SiblingRef[] => {
  if (kind === 'memo') {
    return snapshot.memos
      .filter((memo) => memo.folderId === parentId)
      .slice()
      .sort((a, b) => a.order - b.order || a.title.localeCompare(b.title))
      .map((memo) => ({ id: memo.id, order: memo.order, name: memo.title }))
  }
  return snapshot.folders
    .filter((folder) => folder.parentId === parentId)
    .slice()
    .sort((a, b) => a.order - b.order || a.name.localeCompare(b.name))
    .map((folder) => ({ id: folder.id, order: folder.order, name: folder.name }))
}

/** 计算 before/after 落点在目标容器同类型兄弟列表中的插入位置（先移除被拖条目） */
const insertIndexFor = (
  snapshot: StateSnapshot,
  kind: NodeKind,
  drag: { id: string; parentId: string | null },
  targetParentId: string | null,
  targetId: string,
  side: 'before' | 'after'
): number => {
  const list = siblingsOfKind(snapshot, kind, targetParentId).map((item) => item.id)
  if (!list.includes(targetId)) return list.length
  const without = drag.parentId === targetParentId ? list.filter((id) => id !== drag.id) : list
  const targetPos = without.indexOf(targetId)
  if (targetPos < 0) return without.length
  return targetPos + (side === 'after' ? 1 : 0)
}

const buildTreeRows = (snapshot: StateSnapshot, collapsed: Set<string>): TreeRowData[] => {
  const foldersByParent = new Map<string | null, FolderNode[]>()
  const memosByParent = new Map<string | null, MemoNode[]>()
  for (const folder of snapshot.folders) {
    const list = foldersByParent.get(folder.parentId)
    if (list) list.push(folder)
    else foldersByParent.set(folder.parentId, [folder])
  }
  for (const memo of snapshot.memos) {
    const list = memosByParent.get(memo.folderId)
    if (list) list.push(memo)
    else memosByParent.set(memo.folderId, [memo])
  }

  const rows: TreeRowData[] = []
  const walk = (parentId: string | null, depth: number): void => {
    const folders = (foldersByParent.get(parentId) ?? [])
      .slice()
      .sort((a, b) => a.order - b.order || a.name.localeCompare(b.name))
    const memos = (memosByParent.get(parentId) ?? [])
      .slice()
      .sort((a, b) => a.order - b.order || a.title.localeCompare(b.title))
    for (const folder of folders) {
      const hasChildren =
        (foldersByParent.get(folder.id)?.length ?? 0) > 0 || (memosByParent.get(folder.id)?.length ?? 0) > 0
      rows.push({
        key: checkKeyOf('folder', folder.id),
        kind: 'folder',
        id: folder.id,
        name: folder.name,
        depth,
        parentId,
        hasChildren
      })
      if (!collapsed.has(folder.id)) walk(folder.id, depth + 1)
    }
    for (const memo of memos) {
      rows.push({
        key: checkKeyOf('memo', memo.id),
        kind: 'memo',
        id: memo.id,
        name: memo.title || memo.id,
        depth,
        parentId,
        hasChildren: false
      })
    }
  }
  walk(null, 0)
  return rows
}

const normalizeTranscript = (raw: string): string =>
  raw
    .replace(/\r\n?/g, '\n')
    .replace(/[ \t]+\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim()

/** 组装要插入的纯文本：段间用换行，并与前后文之间补换行避免黏连 */
const buildInsertedText = (raw: string, content: string, start: number, end: number): string => {
  let text = normalizeTranscript(raw)
  if (!text) return ''
  const before = content.slice(0, start)
  const after = content.slice(end)
  if (before && !before.endsWith('\n')) text = `\n${text}`
  if (after && !after.startsWith('\n') && !after.startsWith(' ')) text = `${text}\n`
  return text
}

const currentParentOf = (snapshot: StateSnapshot, node: { kind: NodeKind; id: string }): string | null => {
  if (node.kind === 'memo') {
    return snapshot.memos.find((memo) => memo.id === node.id)?.folderId ?? null
  }
  return snapshot.folders.find((folder) => folder.id === node.id)?.parentId ?? null
}

function FolderIcon(): JSX.Element {
  return (
    <svg viewBox="0 0 16 16" width="13" height="13" aria-hidden="true">
      <path
        d="M1.5 4.2c0-.6.5-1.1 1.1-1.1h3.1l1.3 1.4h5.4c.6 0 1.1.5 1.1 1.1v6.3c0 .6-.5 1.1-1.1 1.1H2.6c-.6 0-1.1-.5-1.1-1.1V4.2Z"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.3"
        strokeLinejoin="round"
      />
    </svg>
  )
}

function MemoIcon(): JSX.Element {
  return (
    <svg viewBox="0 0 16 16" width="13" height="13" aria-hidden="true">
      <path
        d="M4 1.8h5.3l2.7 2.7v9.7H4V1.8Z"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.3"
        strokeLinejoin="round"
      />
      <path d="M9.2 1.8v2.8H12" fill="none" stroke="currentColor" strokeWidth="1.3" strokeLinejoin="round" />
      <path d="M5.8 8h4.4M5.8 10.4h4.4" fill="none" stroke="currentColor" strokeWidth="1.2" strokeLinecap="round" />
    </svg>
  )
}

export default function VoiceMemoView(): JSX.Element {
  const { invoke } = usePlugin('voice-memo')

  const [snapshot, setSnapshot] = useState<StateSnapshot | null>(null)
  const [loadError, setLoadError] = useState('')
  const [status, setStatus] = useState('')
  const [loading, setLoading] = useState(false)
  const [collapsed, setCollapsed] = useState<Set<string>>(() => new Set())
  const [checked, setChecked] = useState<Record<string, true>>({})
  const [selected, setSelected] = useState<{ kind: NodeKind; id: string } | null>(null)
  const [openMemo, setOpenMemo] = useState<OpenMemo | null>(null)

  const [recPhase, setRecPhase] = useState<RecPhase>('idle')
  const [elapsedMs, setElapsedMs] = useState(0)
  const [recError, setRecError] = useState('')
  const [recDone, setRecDone] = useState('')
  const [pendingWav, setPendingWav] = useState<string | null>(null)

  const [conflict, setConflict] = useState<ConflictState | null>(null)
  const [inputDialog, setInputDialog] = useState<InputDialog | null>(null)
  const [inputValue, setInputValue] = useState('')
  const [confirmDialog, setConfirmDialog] = useState<ConfirmDialog | null>(null)
  const [dialogBusy, setDialogBusy] = useState(false)
  const [moveDialog, setMoveDialog] = useState<MoveDialog | null>(null)
  const [showSettings, setShowSettings] = useState(false)
  const [exporting, setExporting] = useState(false)
  const [exportResult, setExportResult] = useState<ExportResult | null>(null)

  const [dragKey, setDragKey] = useState('')
  const [dragLabel, setDragLabel] = useState('')
  const [dropHint, setDropHint] = useState<DropPlacement | null>(null)
  const [rowMenu, setRowMenu] = useState<RowMenuState | null>(null)

  const listRef = useRef<HTMLDivElement | null>(null)
  const textareaRef = useRef<HTMLTextAreaElement | null>(null)
  const ghostRef = useRef<HTMLDivElement | null>(null)
  const rowMenuRef = useRef<HTMLDivElement | null>(null)
  const dragRef = useRef<DragState | null>(null)
  const dropRef = useRef<DropPlacement | null>(null)
  const suppressClick = useRef(false)
  const caretRef = useRef(0)
  const pendingCaretRef = useRef<{ id: string; pos: number } | null>(null)
  const openMemoRef = useRef<OpenMemo | null>(null)
  const savedRef = useRef<SavedBaseline>({ id: '', title: '', content: '' })
  const saveChainRef = useRef<Promise<void>>(Promise.resolve())
  const conflictRef = useRef<ConflictState | null>(null)
  const recorderRef = useRef<RecorderSession | null>(null)
  const recTimerRef = useRef<number | null>(null)
  const startedAtRef = useRef(0)
  const stoppingRef = useRef(false)
  const insertAnchorRef = useRef<InsertAnchor | null>(null)
  const mountedRef = useRef(true)

  openMemoRef.current = openMemo

  const rows = useMemo(() => (snapshot ? buildTreeRows(snapshot, collapsed) : []), [snapshot, collapsed])
  const rowsByKey = useMemo(() => new Map(rows.map((row) => [row.key, row])), [rows])
  const rowsByKeyRef = useRef<Map<string, TreeRowData>>(rowsByKey)
  rowsByKeyRef.current = rowsByKey
  const snapshotRef = useRef<StateSnapshot | null>(snapshot)
  snapshotRef.current = snapshot

  const maxRecordSeconds = snapshot?.maxRecordSeconds ?? MAX_RECORD_SECONDS
  const warnRecordSeconds = snapshot?.warnRecordSeconds ?? WARN_RECORD_SECONDS
  const locked = recPhase === 'recording' || recPhase === 'transcribing'
  const recording = recPhase === 'recording'
  const transcribing = recPhase === 'transcribing'

  const targetFolderId: string | null = useMemo(() => {
    if (!snapshot || !selected) return null
    if (selected.kind === 'folder') {
      return snapshot.folders.some((folder) => folder.id === selected.id) ? selected.id : null
    }
    return snapshot.memos.find((memo) => memo.id === selected.id)?.folderId ?? null
  }, [snapshot, selected])

  const checkedItems = useMemo<ExportItem[]>(() => {
    if (!snapshot) return []
    const items: ExportItem[] = []
    for (const key of Object.keys(checked)) {
      const parsed = parseCheckKey(key)
      if (!parsed || !nodeExists(snapshot, parsed)) continue
      items.push({ kind: parsed.kind, id: parsed.id })
    }
    return items
  }, [checked, snapshot])

  const exportKind: 'markdown' | 'zip' =
    checkedItems.length === 1 && checkedItems[0].kind === 'memo' ? 'markdown' : 'zip'
  const exportLabel =
    checkedItems.length === 0 ? '导出' : exportKind === 'markdown' ? '导出为 Markdown' : '导出为压缩包'
  const exportDisabled = checkedItems.length === 0 || exporting

  const diskMemo =
    openMemo && snapshot ? snapshot.memos.find((memo) => memo.id === openMemo.id) : undefined
  const diskChanged = Boolean(
    openMemo && diskMemo && Math.abs(diskMemo.mtimeMs - openMemo.mtimeMs) > 1
  )

  const moveDialogParent = useMemo(() => {
    if (!snapshot || !moveDialog) return null
    return currentParentOf(snapshot, { kind: moveDialog.kind, id: moveDialog.id })
  }, [moveDialog, snapshot])

  const moveFolderOptions = useMemo(() => {
    if (!snapshot || !moveDialog) return []
    const invalid = (folderId: string): boolean => {
      if (moveDialog.kind !== 'folder') return false
      return folderId === moveDialog.id || folderId.startsWith(`${moveDialog.id}/`)
    }
    return snapshot.folders
      .slice()
      .sort((a, b) => a.id.localeCompare(b.id))
      .map((folder) => ({
        id: folder.id,
        depth: folder.id.split('/').length,
        disabled: invalid(folder.id) || folder.id === moveDialogParent
      }))
  }, [moveDialog, moveDialogParent, snapshot])

  // ---------- 基础工具 ----------

  const setConflictSafe = (value: ConflictState | null): void => {
    conflictRef.current = value
    setConflict(value)
  }

  const stopTimer = (): void => {
    if (recTimerRef.current !== null) {
      window.clearInterval(recTimerRef.current)
      recTimerRef.current = null
    }
  }

  const expandFolder = (folderId: string | null): void => {
    if (!folderId) return
    setCollapsed((prev) => {
      if (!prev.has(folderId)) return prev
      const next = new Set(prev)
      next.delete(folderId)
      return next
    })
  }

  /** 用新快照刷新树，并让受影响的行从旧位置滑到新位置 */
  const applySnapshot = (next: StateSnapshot): void => {
    setRowMenu(null)
    const pane = listRef.current
    const reduced = prefersReducedMotion()
    const first = new Map<string, number>()
    if (pane && !reduced) {
      for (const node of pane.querySelectorAll<HTMLElement>('[data-row-key]')) {
        const key = node.dataset.rowKey ?? ''
        if (key) first.set(key, node.getBoundingClientRect().top)
      }
    }
    flushSync(() => setSnapshot(next))
    if (!pane || reduced || first.size === 0) return
    for (const node of pane.querySelectorAll<HTMLElement>('[data-row-key]')) {
      const key = node.dataset.rowKey ?? ''
      const prev = first.get(key)
      if (prev == null) continue
      node.getAnimations().forEach((animation) => animation.cancel())
      const delta = prev - node.getBoundingClientRect().top
      if (Math.abs(delta) < 1) continue
      node.animate(
        [{ transform: `translateY(${delta}px)` }, { transform: 'translateY(0)' }],
        { duration: 170, easing: 'cubic-bezier(0.22, 1, 0.36, 1)' }
      )
    }
  }

  /** 结构操作或移动改名导致 id 变化时，同步打开的备忘录、选中项、勾选与折叠集合 */
  const remapIds = (from: string, to: string): void => {
    if (!from || !to || from === to) return
    if (openMemoRef.current) {
      const nextId = mapPath(openMemoRef.current.id, from, to)
      if (nextId !== openMemoRef.current.id) {
        const nextDraft = { ...openMemoRef.current, id: nextId }
        openMemoRef.current = nextDraft
        setOpenMemo(nextDraft)
      }
    }
    if (savedRef.current.id) {
      savedRef.current = { ...savedRef.current, id: mapPath(savedRef.current.id, from, to) }
    }
    if (insertAnchorRef.current) {
      insertAnchorRef.current = {
        ...insertAnchorRef.current,
        memoId: mapPath(insertAnchorRef.current.memoId, from, to)
      }
    }
    setSelected((prev) => (prev ? { ...prev, id: mapPath(prev.id, from, to) } : prev))
    setChecked((prev) => {
      let changed = false
      const next: Record<string, true> = {}
      for (const [key, value] of Object.entries(prev)) {
        const parsed = parseCheckKey(key)
        if (!parsed) {
          changed = true
          continue
        }
        const mapped = mapPath(parsed.id, from, to)
        if (mapped !== parsed.id) changed = true
        next[checkKeyOf(parsed.kind, mapped)] = value
      }
      return changed ? next : prev
    })
    setCollapsed((prev) => {
      let changed = false
      const next = new Set<string>()
      for (const id of prev) {
        const mapped = mapPath(id, from, to)
        if (mapped !== id) changed = true
        next.add(mapped)
      }
      return changed ? next : prev
    })
  }

  const applyMoveResult = (oldId: string, result: MutationResult): void => {
    // 先改本地 id 再应用快照，避免快照清理把还没改名的打开条目判为已删除
    if (result.id && result.id !== oldId) remapIds(oldId, result.id)
    applySnapshot(result.snapshot)
  }

  // ---------- 启动、清理与快照清理 ----------

  useEffect(() => {
    let alive = true
    const boot = async (): Promise<void> => {
      try {
        const next = await invoke<StateSnapshot>('getState')
        if (!alive) return
        setSnapshot(next)
        setLoadError('')
      } catch (err) {
        if (!alive) return
        setLoadError(errorText(err))
      }
    }
    void boot()
    return () => {
      alive = false
    }
  }, [invoke])

  useEffect(() => {
    return () => {
      mountedRef.current = false
      if (recTimerRef.current !== null) {
        window.clearInterval(recTimerRef.current)
        recTimerRef.current = null
      }
      const recorder = recorderRef.current
      if (recorder) {
        recorder.cancel()
        recorderRef.current = null
      }
    }
  }, [])

  useEffect(() => {
    if (!snapshot) return
    const open = openMemoRef.current
    if (open && !snapshot.memos.some((memo) => memo.id === open.id)) {
      openMemoRef.current = null
      savedRef.current = { id: '', title: '', content: '' }
      insertAnchorRef.current = null
      setOpenMemo(null)
      setRecDone('')
      setRecError('')
      setPendingWav(null)
      const recorder = recorderRef.current
      if (recorder) {
        recorder.cancel()
        recorderRef.current = null
        stopTimer()
        setRecPhase('idle')
      }
      setStatus('当前打开的备忘录已不存在（可能已被删除或外部改名）')
    }
    setSelected((prev) => (prev && !nodeExists(snapshot, prev) ? null : prev))
    setChecked((prev) => {
      const keys = Object.keys(prev)
      const kept = keys.filter((key) => {
        const parsed = parseCheckKey(key)
        return parsed !== null && nodeExists(snapshot, parsed)
      })
      if (kept.length === keys.length) return prev
      const next: Record<string, true> = {}
      for (const key of kept) next[key] = true
      return next
    })
    setCollapsed((prev) => {
      let changed = false
      const next = new Set<string>()
      for (const id of prev) {
        if (snapshot.folders.some((folder) => folder.id === id)) next.add(id)
        else changed = true
      }
      return changed ? next : prev
    })
    // stopTimer 只读 ref，不需要进入依赖
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [snapshot])

  useLayoutEffect(() => {
    const pending = pendingCaretRef.current
    if (!pending) return
    const el = textareaRef.current
    if (!el || !openMemo || openMemo.id !== pending.id) return
    pendingCaretRef.current = null
    const pos = Math.min(Math.max(0, pending.pos), openMemo.content.length)
    el.focus()
    el.setSelectionRange(pos, pos)
    caretRef.current = pos
  }, [openMemo])

  // 右键菜单：按 Esc 关闭，并在渲染后把菜单收进视口内
  useEffect(() => {
    if (!rowMenu) return
    const onKeyDown = (event: KeyboardEvent): void => {
      if (event.key === 'Escape') {
        event.preventDefault()
        setRowMenu(null)
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [rowMenu])

  useLayoutEffect(() => {
    if (!rowMenu) return
    const el = rowMenuRef.current
    if (!el) return
    const rect = el.getBoundingClientRect()
    const pad = 8
    const left = Math.min(Math.max(pad, rowMenu.x), Math.max(pad, window.innerWidth - rect.width - pad))
    const top = Math.min(Math.max(pad, rowMenu.y), Math.max(pad, window.innerHeight - rect.height - pad))
    el.style.left = `${left}px`
    el.style.top = `${top}px`
  }, [rowMenu])

  // ---------- 保存与外部修改保护 ----------

  const isSaved = (draft: OpenMemo): boolean =>
    savedRef.current.id === draft.id &&
    savedRef.current.title === draft.title &&
    savedRef.current.content === draft.content

  const writeMemo = async (draft: OpenMemo, force: boolean): Promise<void> => {
    const title = draft.title.trim() || '未命名'
    try {
      const result = await invoke<UpdateMemoResult>('updateMemo', {
        id: draft.id,
        title,
        content: draft.content,
        baseMtimeMs: draft.mtimeMs,
        force
      })
      if (result.conflict) {
        setConflictSafe({
          memoId: draft.id,
          diskTitle: result.diskTitle ?? title,
          diskContent: result.diskContent ?? '',
          mtimeMs: result.mtimeMs,
          draft: { ...draft, title }
        })
        setStatus('磁盘上的文件已被外部修改，请在弹窗中选择处理方式')
        return
      }
      if (savedRef.current.id === draft.id) {
        savedRef.current = { id: draft.id, title, content: draft.content }
      }
      if (openMemoRef.current && openMemoRef.current.id === draft.id) {
        const keepTitle = openMemoRef.current.title.trim() ? openMemoRef.current.title : title
        openMemoRef.current = { ...openMemoRef.current, title: keepTitle, mtimeMs: result.mtimeMs }
      }
      setOpenMemo((prev) =>
        prev && prev.id === draft.id
          ? { ...prev, title: prev.title.trim() ? prev.title : title, mtimeMs: result.mtimeMs }
          : prev
      )
      setSnapshot((prev) =>
        prev
          ? {
              ...prev,
              memos: prev.memos.map((memo) =>
                memo.id === draft.id
                  ? {
                      ...memo,
                      title,
                      mtimeMs: result.mtimeMs,
                      updatedAt: result.updatedAt || memo.updatedAt
                    }
                  : memo
              )
            }
          : prev
      )
      setStatus('已保存')
    } catch (err) {
      setStatus(`保存失败：${errorText(err)}`)
    }
  }

  /** 串行化保存：连续失焦不会用同一个 baseMtimeMs 触发假冲突 */
  const saveOpenMemo = (opts: { force?: boolean } = {}): Promise<void> => {
    const draft = openMemoRef.current
    if (!draft) return Promise.resolve()
    const task = async (): Promise<void> => {
      const latest =
        openMemoRef.current && openMemoRef.current.id === draft.id ? openMemoRef.current : draft
      if (!opts.force && isSaved(latest)) return
      await writeMemo(latest, opts.force === true)
    }
    const next = saveChainRef.current.then(task, task)
    saveChainRef.current = next.catch(() => undefined)
    return next
  }

  const handleManualSave = (): void => {
    const draft = openMemoRef.current
    if (!draft) return
    if (isSaved(draft)) {
      setStatus('没有需要保存的修改')
      return
    }
    void saveOpenMemo()
  }

  const reloadFromDisk = async (): Promise<void> => {
    const pending = conflict
    if (!pending) return
    setConflictSafe(null)
    try {
      const detail = await invoke<MemoDetail>('readMemo', { id: pending.memoId })
      const draft: OpenMemo = {
        id: detail.id,
        title: detail.title,
        content: detail.content,
        mtimeMs: detail.mtimeMs
      }
      if (openMemoRef.current && openMemoRef.current.id === pending.memoId) {
        savedRef.current = { id: detail.id, title: detail.title, content: detail.content }
        openMemoRef.current = draft
        setOpenMemo(draft)
        caretRef.current = detail.content.length
        pendingCaretRef.current = { id: detail.id, pos: detail.content.length }
      }
      setStatus('已重新载入磁盘内容，本地修改已放弃')
    } catch (err) {
      setStatus(`重新载入失败：${errorText(err)}`)
    }
  }

  const forceOverwrite = async (): Promise<void> => {
    const pending = conflict
    if (!pending) return
    setConflictSafe(null)
    const draft: OpenMemo =
      openMemoRef.current && openMemoRef.current.id === pending.memoId
        ? { ...openMemoRef.current, mtimeMs: pending.mtimeMs }
        : { ...pending.draft, mtimeMs: pending.mtimeMs }
    const task = async (): Promise<void> => {
      await writeMemo(draft, true)
    }
    const next = saveChainRef.current.then(task, task)
    saveChainRef.current = next.catch(() => undefined)
    await next
  }

  // ---------- 打开与编辑 ----------

  const openMemoById = async (id: string): Promise<void> => {
    if (locked) {
      setStatus('录音或识别进行中，已锁定当前备忘录')
      return
    }
    if (conflictRef.current) {
      setStatus('请先处理保存冲突')
      return
    }
    await saveOpenMemo()
    if (conflictRef.current) return
    try {
      const detail = await invoke<MemoDetail>('readMemo', { id })
      const draft: OpenMemo = {
        id: detail.id,
        title: detail.title,
        content: detail.content,
        mtimeMs: detail.mtimeMs
      }
      savedRef.current = { id: detail.id, title: detail.title, content: detail.content }
      openMemoRef.current = draft
      setOpenMemo(draft)
      caretRef.current = detail.content.length
      pendingCaretRef.current = { id: detail.id, pos: detail.content.length }
      setRecPhase('idle')
      setRecError('')
      setRecDone('')
      setElapsedMs(0)
      setPendingWav(null)
      insertAnchorRef.current = null
      setStatus(`已打开「${detail.title || detail.id}」`)
    } catch (err) {
      setStatus(`打开备忘录失败：${errorText(err)}`)
    }
  }

  const updateDraft = (patch: Partial<Pick<OpenMemo, 'title' | 'content'>>): void => {
    const current = openMemoRef.current
    if (!current) return
    const next = { ...current, ...patch }
    openMemoRef.current = next
    setOpenMemo(next)
  }

  // ---------- 刷新 ----------

  const refresh = async (): Promise<void> => {
    if (locked) {
      setStatus('录音或识别进行中，暂不能刷新')
      return
    }
    if (conflictRef.current) {
      setStatus('请先处理保存冲突')
      return
    }
    setLoading(true)
    try {
      const next = await invoke<StateSnapshot>('getState')
      applySnapshot(next)
      setLoadError('')
      setStatus('已刷新，外部改动已生效')
    } catch (err) {
      const message = errorText(err)
      setLoadError(message)
      setStatus(`刷新失败：${message}`)
    } finally {
      setLoading(false)
    }
  }

  // ---------- 回退横幅（存储位置不可用） ----------

  const retryDataDirFromBanner = async (): Promise<void> => {
    if (locked) return
    try {
      const result = await invoke<MutationResult>('retryDataDir')
      applySnapshot(result.snapshot)
      setStatus('已重新检测存储位置')
    } catch (err) {
      setStatus(`重试存储位置失败：${errorText(err)}`)
    }
  }

  const chooseDataDirFromBanner = async (): Promise<void> => {
    if (locked) return
    try {
      const picked = await invoke<string | null>('pickDataDir')
      if (!picked) {
        setStatus('已取消选择目录')
        return
      }
      setConfirmDialog({
        title: '更改存储位置',
        message: `将迁移全部数据并删除旧的数据存储文件夹。新位置：${picked}`,
        confirmLabel: '确认迁移',
        run: async () => {
          try {
            const result = await invoke<MutationResult>('setDataDir', { dir: picked })
            applySnapshot(result.snapshot)
            setStatus('已切换存储位置并迁移全部数据')
          } catch (err) {
            setStatus(`切换存储位置失败：${errorText(err)}`)
          }
        }
      })
    } catch (err) {
      setStatus(`选择目录失败：${errorText(err)}`)
    }
  }

  // ---------- 录音与识别 ----------

  const transcribeAudio = async (audioBase64: string, autoStopped: boolean): Promise<void> => {
    setRecPhase('transcribing')
    setRecError('')
    setRecDone('')
    try {
      const fileName = `voice-memo-${Date.now()}.wav`
      const result = await invoke<TranscribeResult>('transcribe', { audioBase64, fileName })
      const anchor = insertAnchorRef.current
      const current = openMemoRef.current
      if (!anchor || !current || current.id !== anchor.memoId) {
        throw new Error('插入位置已失效：原备忘录已关闭或被移动，请重新打开后再次识别')
      }
      const length = current.content.length
      const start = Math.min(Math.max(0, anchor.start), length)
      const end = Math.min(Math.max(start, anchor.end), length)
      const inserted = buildInsertedText(result.text ?? '', current.content, start, end)
      if (!inserted) throw new Error('识别结果为空，没有可插入的文字')
      const content = current.content.slice(0, start) + inserted + current.content.slice(end)
      const nextDraft: OpenMemo = { ...current, content }
      openMemoRef.current = nextDraft
      setOpenMemo(nextDraft)
      const caret = start + inserted.length
      caretRef.current = caret
      pendingCaretRef.current = { id: nextDraft.id, pos: caret }
      insertAnchorRef.current = null
      setPendingWav(null)
      setRecPhase('idle')
      setElapsedMs(0)
      setRecDone(
        autoStopped
          ? `已达 ${maxRecordSeconds} 秒上限，已自动停止并插入 ${inserted.length} 字`
          : `识别完成，已插入 ${inserted.length} 字`
      )
      await saveOpenMemo()
    } catch (err) {
      const message = errorText(err)
      setRecPhase('error')
      setRecError(message)
      setRecDone('')
      setStatus(`语音识别失败：${message}`)
    }
  }

  const stopRecording = async (auto = false): Promise<void> => {
    const session = recorderRef.current
    if (!session || stoppingRef.current) return
    stoppingRef.current = true
    recorderRef.current = null
    stopTimer()
    setRecPhase('transcribing')
    try {
      const wav = await session.stop()
      setPendingWav(wav)
      await transcribeAudio(wav, auto)
    } catch (err) {
      const message = errorText(err)
      setRecPhase('error')
      setRecError(message)
      setRecDone('')
      setStatus(`录音处理失败：${message}`)
    } finally {
      stoppingRef.current = false
    }
  }

  const retryTranscribe = async (): Promise<void> => {
    const wav = pendingWav
    if (!wav || recPhase === 'transcribing') return
    await transcribeAudio(wav, false)
  }

  const beginRecording = async (): Promise<void> => {
    const current = openMemoRef.current
    if (!current) {
      setStatus('先打开一条备忘录再录音')
      return
    }
    if (recPhase !== 'idle' && recPhase !== 'error') return
    if (conflictRef.current) {
      setStatus('请先处理保存冲突后再录音')
      return
    }
    const unavailable = recordingUnavailableReason()
    if (unavailable) {
      setRecPhase('error')
      setRecError(unavailable)
      setStatus(`无法录音：${unavailable}`)
      return
    }
    const textarea = textareaRef.current
    const fallback = caretRef.current
    const rawStart = textarea ? textarea.selectionStart : fallback
    const rawEnd = textarea ? textarea.selectionEnd : fallback
    const anchor: InsertAnchor = {
      memoId: current.id,
      start: Math.min(rawStart, rawEnd),
      end: Math.max(rawStart, rawEnd)
    }
    // 先把编辑内容落盘，避免录音期间与磁盘冲突
    await saveOpenMemo()
    if (conflictRef.current) return
    if (!openMemoRef.current || openMemoRef.current.id !== anchor.memoId) return
    insertAnchorRef.current = anchor
    setRecError('')
    setRecDone('')
    setPendingWav(null)
    setElapsedMs(0)
    try {
      const session = await startRecording()
      if (!mountedRef.current) {
        session.cancel()
        return
      }
      recorderRef.current = session
      startedAtRef.current = Date.now()
      setRecPhase('recording')
      stopTimer()
      recTimerRef.current = window.setInterval(() => {
        const elapsed = Date.now() - startedAtRef.current
        setElapsedMs(elapsed)
        if (elapsed >= maxRecordSeconds * 1000) {
          void stopRecording(true)
        }
      }, 200)
    } catch (err) {
      const message = errorText(err)
      recorderRef.current = null
      setRecPhase('error')
      setRecError(message)
      setStatus(`录音启动失败：${message}`)
    }
  }

  // ---------- 树操作 ----------

  const toggleCollapse = (folderId: string): void => {
    setCollapsed((prev) => {
      const next = new Set(prev)
      if (next.has(folderId)) next.delete(folderId)
      else next.add(folderId)
      return next
    })
  }

  const toggleCheck = (row: TreeRowData): void => {
    if (locked) return
    setChecked((prev) => {
      if (prev[row.key]) {
        const next = { ...prev }
        delete next[row.key]
        return next
      }
      return { ...prev, [row.key]: true }
    })
  }

  const handleRowClick = (row: TreeRowData): void => {
    if (suppressClick.current) return
    if (locked) {
      setStatus('录音或识别进行中，已锁定当前备忘录')
      return
    }
    setSelected({ kind: row.kind, id: row.id })
    if (row.kind === 'memo') void openMemoById(row.id)
  }

  const openInputDialog = (dialog: InputDialog): void => {
    setInputValue(dialog.value)
    setInputDialog(dialog)
  }

  const openNewMemo = (): void => {
    if (locked) return
    const folderId = targetFolderId
    openInputDialog({
      title: '新建备忘录',
      label: '标题',
      value: '',
      placeholder: '未命名',
      note: `新建位置：${folderId ?? ROOT_LABEL}`,
      confirmLabel: '新建',
      run: async (value) => {
        const title = value.trim() || '未命名'
        try {
          const result = await invoke<MutationResult>('createMemo', { folderId, title })
          applySnapshot(result.snapshot)
          expandFolder(folderId)
          const newId = result.id
          if (newId) {
            setSelected({ kind: 'memo', id: newId })
            await openMemoById(newId)
          }
          setStatus(`已新建备忘录「${title}」`)
        } catch (err) {
          setStatus(`新建备忘录失败：${errorText(err)}`)
        }
      }
    })
  }

  const openNewFolder = (): void => {
    if (locked) return
    const parentId = targetFolderId
    openInputDialog({
      title: '新建文件夹',
      label: '文件夹名称',
      value: '',
      placeholder: '工作',
      note: `新建位置：${parentId ?? ROOT_LABEL}`,
      confirmLabel: '新建',
      run: async (value) => {
        const name = value.trim()
        if (!name) {
          setStatus('文件夹名称不能为空')
          return
        }
        try {
          const result = await invoke<MutationResult>('createFolder', { parentId, name })
          applySnapshot(result.snapshot)
          expandFolder(parentId)
          if (result.id) setSelected({ kind: 'folder', id: result.id })
          setStatus(`已新建文件夹「${name}」`)
        } catch (err) {
          setStatus(`新建文件夹失败：${errorText(err)}`)
        }
      }
    })
  }

  const openRename = (target?: { kind: NodeKind; id: string } | null): void => {
    const current = target ?? selected
    if (locked || !current || !snapshot) return
    if (current.kind === 'memo') {
      const memo = snapshot.memos.find((item) => item.id === current.id)
      openInputDialog({
        title: '重命名备忘录',
        label: '标题',
        value: memo?.title ?? '',
        placeholder: '未命名',
        note: `当前路径：${current.id}`,
        confirmLabel: '重命名',
        run: async (value) => {
          const title = value.trim()
          if (!title) {
            setStatus('标题不能为空')
            return
          }
          try {
            const result = await invoke<MutationResult>('renameMemo', { id: current.id, title })
            const newId = result.id ?? current.id
            if (newId !== current.id) remapIds(current.id, newId)
            // 改名后同步打开的备忘录标题与基线，避免下一次保存把旧标题写回去
            if (openMemoRef.current && openMemoRef.current.id === newId) {
              const nextDraft = { ...openMemoRef.current, title }
              openMemoRef.current = nextDraft
              setOpenMemo(nextDraft)
              if (savedRef.current.id === newId) savedRef.current = { ...savedRef.current, title }
            }
            applySnapshot(result.snapshot)
            setStatus(`已重命名为「${title}」`)
          } catch (err) {
            setStatus(`重命名失败：${errorText(err)}`)
          }
        }
      })
      return
    }
    const folder = snapshot.folders.find((item) => item.id === current.id)
    openInputDialog({
      title: '重命名文件夹',
      label: '文件夹名称',
      value: folder?.name ?? '',
      placeholder: '工作',
      note: `当前路径：${current.id}`,
      confirmLabel: '重命名',
      run: async (value) => {
        const name = value.trim()
        if (!name) {
          setStatus('文件夹名称不能为空')
          return
        }
        try {
          const result = await invoke<MutationResult>('renameFolder', { id: current.id, name })
          if (result.id && result.id !== current.id) remapIds(current.id, result.id)
          applySnapshot(result.snapshot)
          setStatus(`已重命名为「${name}」`)
        } catch (err) {
          setStatus(`重命名失败：${errorText(err)}`)
        }
      }
    })
  }

  const removeSelected = async (target?: { kind: NodeKind; id: string } | null): Promise<void> => {
    const current = target ?? selected
    if (locked || !current || !snapshot) return
    if (current.kind === 'memo') {
      const memo = snapshot.memos.find((item) => item.id === current.id)
      const label = memo?.title || current.id
      setConfirmDialog({
        title: '删除备忘录',
        message: `确定删除备忘录「${label}」？删除后不可恢复。`,
        confirmLabel: '删除',
        run: async () => {
          try {
            const result = await invoke<MutationResult>('deleteMemo', { id: current.id })
            if (openMemoRef.current && openMemoRef.current.id === current.id) {
              openMemoRef.current = null
              savedRef.current = { id: '', title: '', content: '' }
              insertAnchorRef.current = null
              setOpenMemo(null)
            }
            applySnapshot(result.snapshot)
            setStatus(`已删除「${label}」`)
          } catch (err) {
            setStatus(`删除失败：${errorText(err)}`)
          }
        }
      })
      return
    }
    try {
      const preview = await invoke<DeleteFolderPreview>('previewDeleteFolder', { id: current.id })
      const folder = snapshot.folders.find((item) => item.id === current.id)
      setConfirmDialog({
        title: '删除文件夹',
        message: `确定删除文件夹「${folder?.name ?? current.id}」？其中包含 ${preview.memos} 条备忘录与 ${preview.folders} 个子文件夹，删除后不可恢复。`,
        confirmLabel: '删除',
        run: async () => {
          try {
            const result = await invoke<MutationResult>('deleteFolder', { id: current.id })
            const openId = openMemoRef.current?.id ?? ''
            if (openId === current.id || openId.startsWith(`${current.id}/`)) {
              openMemoRef.current = null
              savedRef.current = { id: '', title: '', content: '' }
              insertAnchorRef.current = null
              setOpenMemo(null)
            }
            applySnapshot(result.snapshot)
            setStatus('已删除文件夹')
          } catch (err) {
            setStatus(`删除文件夹失败：${errorText(err)}`)
          }
        }
      })
    } catch (err) {
      setStatus(`读取删除范围失败：${errorText(err)}`)
    }
  }

  const moveTo = async (folderId: string | null): Promise<void> => {
    const dialog = moveDialog
    if (!dialog) return
    setMoveDialog(null)
    try {
      const result =
        dialog.kind === 'memo'
          ? await invoke<MutationResult>('moveMemo', { id: dialog.id, folderId })
          : await invoke<MutationResult>('moveFolder', { id: dialog.id, parentId: folderId })
      applyMoveResult(dialog.id, result)
      expandFolder(folderId)
      setStatus(`已移动到「${folderId ?? ROOT_LABEL}」`)
    } catch (err) {
      setStatus(`移动失败：${errorText(err)}`)
    }
  }

  // ---------- 拖拽 ----------

  const computePlacement = (drag: DragState, pointerY: number): DropPlacement | null => {
    const pane = listRef.current
    const byKey = rowsByKeyRef.current
    const snap = snapshotRef.current
    if (!pane || !snap) return null

    const withinDraggedFolder = (value: string | null): boolean => {
      if (drag.kind !== 'folder' || !value) return false
      return value === drag.id || value.startsWith(`${drag.id}/`)
    }

    let hitRow: TreeRowData | null = null
    let hitRect: DOMRect | null = null
    for (const node of pane.querySelectorAll<HTMLElement>('[data-row-key]')) {
      const key = node.dataset.rowKey ?? ''
      const row = byKey.get(key)
      if (!row) continue
      const rect = node.getBoundingClientRect()
      if (pointerY >= rect.top && pointerY <= rect.bottom) {
        hitRow = row
        hitRect = rect
        break
      }
    }
    if (!hitRow || !hitRect) return null

    const row = hitRow
    if (row.key === drag.key) return null
    if (withinDraggedFolder(row.parentId)) return null
    if (drag.kind === 'folder' && row.kind === 'folder' && withinDraggedFolder(row.id)) return null

    const ratio = (pointerY - hitRect.top) / Math.max(1, hitRect.height)

    if (drag.kind === 'memo') {
      if (row.kind === 'folder') {
        if (ratio < 0.25) {
          return {
            targetKey: row.key,
            mode: 'into',
            parentId: row.id,
            rowIndex: -1,
            intoIndex: 0,
            highlight: 'before',
            label: `排入文件夹「${row.name}」最前`
          }
        }
        if (ratio > 0.75) {
          return {
            targetKey: row.key,
            mode: 'into',
            parentId: row.id,
            rowIndex: -1,
            highlight: 'after',
            label: `排入文件夹「${row.name}」末尾`
          }
        }
        // 备忘录已经在这个文件夹里：落在中部没有意义，只有上缘（排到最前）与下缘（排到末尾）可用
        if (row.id === drag.parentId) return null
        return {
          targetKey: row.key,
          mode: 'into',
          parentId: row.id,
          rowIndex: -1,
          label: `移入文件夹「${row.name}」`
        }
      }
      const side: 'before' | 'after' = ratio < 0.5 ? 'before' : 'after'
      return {
        targetKey: row.key,
        mode: side,
        parentId: row.parentId,
        rowIndex: insertIndexFor(snap, 'memo', drag, row.parentId, row.id, side),
        label: `排在「${row.name}」${side === 'before' ? '前' : '后'}`
      }
    }

    if (row.kind === 'memo') return null
    if (ratio < 0.28) {
      return {
        targetKey: row.key,
        mode: 'before',
        parentId: row.parentId,
        rowIndex: insertIndexFor(snap, 'folder', drag, row.parentId, row.id, 'before'),
        label: `排在文件夹「${row.name}」前`
      }
    }
    if (ratio > 0.72) {
      return {
        targetKey: row.key,
        mode: 'after',
        parentId: row.parentId,
        rowIndex: insertIndexFor(snap, 'folder', drag, row.parentId, row.id, 'after'),
        label: `排在文件夹「${row.name}」后`
      }
    }
    if (row.id === drag.parentId) return null
    return {
      targetKey: row.key,
      mode: 'into',
      parentId: row.id,
      rowIndex: -1,
      label: `移入文件夹「${row.name}」`
    }
  }

  const applyDrop = async (drag: DragState, placement: DropPlacement): Promise<void> => {
    const destLabel = placement.parentId ?? ROOT_LABEL
    try {
      if (placement.mode === 'into') {
        const index = placement.intoIndex
        const result =
          drag.kind === 'memo'
            ? await invoke<MutationResult>(
                'moveMemo',
                index === undefined
                  ? { id: drag.id, folderId: placement.parentId }
                  : { id: drag.id, folderId: placement.parentId, index }
              )
            : await invoke<MutationResult>(
                'moveFolder',
                index === undefined
                  ? { id: drag.id, parentId: placement.parentId }
                  : { id: drag.id, parentId: placement.parentId, index }
              )
        applyMoveResult(drag.id, result)
        expandFolder(placement.parentId)
        setStatus(`已移动到「${destLabel}」`)
        return
      }
      if (drag.parentId === placement.parentId) {
        const result =
          drag.kind === 'memo'
            ? await invoke<MutationResult>('reorderMemo', { id: drag.id, index: placement.rowIndex })
            : await invoke<MutationResult>('reorderFolder', { id: drag.id, index: placement.rowIndex })
        applyMoveResult(drag.id, result)
        setStatus('顺序已更新')
        return
      }
      const result =
        drag.kind === 'memo'
          ? await invoke<MutationResult>('moveMemo', {
              id: drag.id,
              folderId: placement.parentId,
              index: placement.rowIndex
            })
          : await invoke<MutationResult>('moveFolder', {
              id: drag.id,
              parentId: placement.parentId,
              index: placement.rowIndex
            })
      applyMoveResult(drag.id, result)
      expandFolder(placement.parentId)
      setStatus(`已移动到「${destLabel}」`)
    } catch (err) {
      setStatus(`移动失败：${errorText(err)}`)
    }
  }

  const beginDrag = (event: ReactPointerEvent<HTMLDivElement>, row: TreeRowData): void => {
    if (event.button !== 0 || locked) return
    if (conflict || inputDialog || confirmDialog || moveDialog || showSettings || rowMenu) return
    const target = event.target as HTMLElement | null
    if (target && target.closest('button, input, textarea, select, a')) return

    dragRef.current = {
      key: row.key,
      kind: row.kind,
      id: row.id,
      parentId: row.parentId,
      label: row.name,
      startX: event.clientX,
      startY: event.clientY,
      pointerX: event.clientX,
      pointerY: event.clientY,
      moved: false,
      frame: 0
    }
    dropRef.current = null
    const pointerId = event.pointerId

    const tick = (): void => {
      const drag = dragRef.current
      if (!drag) return
      const ghost = ghostRef.current
      if (ghost) {
        ghost.style.transform = `translate3d(${drag.pointerX + 12}px, ${drag.pointerY + 12}px, 0)`
      }
      const pane = listRef.current
      if (pane) {
        const box = pane.getBoundingClientRect()
        const edge = 28
        if (drag.pointerY < box.top + edge) {
          pane.scrollTop -= Math.ceil((box.top + edge - drag.pointerY) / 4)
        } else if (drag.pointerY > box.bottom - edge) {
          pane.scrollTop += Math.ceil((drag.pointerY - box.bottom + edge) / 4)
        }
      }
      const next = computePlacement(drag, drag.pointerY)
      const prev = dropRef.current
      const same =
        (prev === null && next === null) ||
        (prev !== null &&
          next !== null &&
          prev.targetKey === next.targetKey &&
          prev.mode === next.mode &&
          prev.parentId === next.parentId &&
          prev.rowIndex === next.rowIndex &&
          prev.intoIndex === next.intoIndex &&
          prev.highlight === next.highlight)
      if (!same) {
        dropRef.current = next
        setDropHint(next)
      }
      drag.frame = requestAnimationFrame(tick)
    }

    const onMove = (moveEvent: PointerEvent): void => {
      if (moveEvent.pointerId !== pointerId) return
      const drag = dragRef.current
      if (!drag) return
      drag.pointerX = moveEvent.clientX
      drag.pointerY = moveEvent.clientY
      if (!drag.moved) {
        const far =
          Math.abs(moveEvent.clientY - drag.startY) >= 4 ||
          Math.abs(moveEvent.clientX - drag.startX) >= 4
        if (!far) return
        drag.moved = true
        suppressClick.current = true
        setDragKey(drag.key)
        setDragLabel(drag.label)
        drag.frame = requestAnimationFrame(tick)
      }
      moveEvent.preventDefault()
    }

    const preventSelect = (selectEvent: Event): void => {
      selectEvent.preventDefault()
    }

    const finish = (): void => {
      window.removeEventListener('pointermove', onMove)
      window.removeEventListener('pointerup', finish)
      window.removeEventListener('pointercancel', finish)
      window.removeEventListener('blur', finish)
      document.removeEventListener('selectstart', preventSelect)
      const drag = dragRef.current
      if (drag && drag.frame) cancelAnimationFrame(drag.frame)
      const placement = dropRef.current
      dragRef.current = null
      dropRef.current = null
      setDragKey('')
      setDragLabel('')
      setDropHint(null)
      if (!drag || !drag.moved) return
      window.getSelection()?.removeAllRanges()
      window.setTimeout(() => {
        suppressClick.current = false
      }, 0)
      if (!placement) {
        setStatus('未在可放置的位置松开，已取消拖拽')
        return
      }
      void applyDrop(drag, placement)
    }

    window.addEventListener('pointermove', onMove, { passive: false })
    window.addEventListener('pointerup', finish)
    window.addEventListener('pointercancel', finish)
    window.addEventListener('blur', finish)
    document.addEventListener('selectstart', preventSelect)
  }

  // ---------- 导出 ----------

  const exportChecked = async (): Promise<void> => {
    const items = checkedItems
    if (items.length === 0) {
      setStatus('请先在左侧勾选要导出的备忘录或文件夹')
      return
    }
    setExporting(true)
    try {
      let dir: string | null = snapshot?.exportDir ?? null
      if (!dir) {
        const picked = await invoke<string | null>('pickExportDir')
        if (!picked) {
          setStatus('已取消选择导出目录')
          return
        }
        const saved = await invoke<{ exportDir: string | null }>('setExportDir', { dir: picked })
        dir = saved.exportDir ?? picked
        setSnapshot((prev) => (prev ? { ...prev, exportDir: dir } : prev))
      }
      const result = await invoke<ExportResult>('exportItems', { items, dir })
      setExportResult(result)
      setStatus(`已导出 ${result.memoCount} 条备忘录、${result.folderCount} 个文件夹`)
    } catch (err) {
      setStatus(`导出失败：${errorText(err)}`)
    } finally {
      setExporting(false)
    }
  }

  // ---------- 弹窗提交 ----------

  const submitInputDialog = async (): Promise<void> => {
    const dialog = inputDialog
    if (!dialog || dialogBusy) return
    setDialogBusy(true)
    try {
      await dialog.run(inputValue)
      setInputDialog(null)
    } finally {
      setDialogBusy(false)
    }
  }

  const submitConfirm = async (): Promise<void> => {
    const dialog = confirmDialog
    if (!dialog || dialogBusy) return
    setDialogBusy(true)
    try {
      await dialog.run()
      setConfirmDialog(null)
    } finally {
      setDialogBusy(false)
    }
  }

  const renderModal = (
    title: string,
    body: ReactNode,
    onClose: () => void,
    extraClass = ''
  ): JSX.Element =>
    createPortal(
      <div className="modal-backdrop" onClick={onClose}>
        <div
          className={`modal voice-memo-modal${extraClass ? ` ${extraClass}` : ''}`}
          onClick={(event) => event.stopPropagation()}
        >
          <div className="modal-title">{title}</div>
          {body}
        </div>
      </div>,
      pluginPortalRoot('voice-memo')
    )

  const rowClassName = (row: TreeRowData): string => {
    const parts = ['list-item', 'voice-memo-row']
    if (row.kind === 'folder') parts.push('voice-memo-row-folder')
    if (row.kind === 'memo' && openMemo?.id === row.id) parts.push('active')
    if (selected && selected.kind === row.kind && selected.id === row.id) parts.push('voice-memo-row-selected')
    if (dragKey === row.key) parts.push('is-dragging')
    if (locked) parts.push('voice-memo-row-locked')
    if (dropHint && dropHint.targetKey === row.key) {
      if (dropHint.mode === 'into' && !dropHint.highlight) {
        parts.push('voice-memo-drop-into')
      } else {
        const side =
          dropHint.mode === 'into' ? dropHint.highlight : dropHint.mode
        parts.push(side === 'before' ? 'voice-memo-drop-before' : 'voice-memo-drop-after')
      }
    }
    return parts.join(' ')
  }

  const elapsedSeconds = Math.floor(elapsedMs / 1000)
  const warnReached = elapsedSeconds >= warnRecordSeconds
  const remainingSeconds = Math.max(0, maxRecordSeconds - elapsedSeconds)
  const unparsedList = (snapshot?.unparsed ?? [])
    .map((item) => `${item.path}：${item.reason}`)
    .join('\n')
  const recHint = recording
    ? warnReached
      ? '即将达到 2 分钟上限'
      : `剩余 ${remainingSeconds} 秒`
    : openMemo
      ? pendingWav && recPhase === 'error'
        ? '录音已保留在内存中，可重试识别'
        : `单次最长 ${maxRecordSeconds} 秒`
      : '先打开一条备忘录再录音'

  return (
    <>
      <div className="toolbar voice-memo-toolbar">
        <span className="voice-memo-heading">语音备忘录</span>
        <div className="spacer" />
        <button type="button" className="ghost" onClick={() => void refresh()} disabled={loading || locked}>
          {loading ? '刷新中…' : '刷新'}
        </button>
        <button
          type="button"
          className="ghost"
          onClick={() => void exportChecked()}
          disabled={exportDisabled}
          title={checkedItems.length === 0 ? '先在左侧勾选要导出的备忘录或文件夹' : undefined}
        >
          {exporting ? '导出中…' : exportLabel}
        </button>
        <button type="button" className="ghost" onClick={() => setShowSettings(true)} disabled={locked}>
          设置
        </button>
        <span
          className="voice-memo-datadir mono"
          title={snapshot?.dataDir ?? '数据目录'}
        >
          {snapshot ? middleEllipsis(snapshot.dataDir, 44) : '—'}
        </span>
      </div>

      {snapshot?.dataDirFallbackFrom && (
        <div className="banner row voice-memo-fallback">
          <span className="voice-memo-fallback-text">
            自定义存储位置不可用，已临时使用默认位置。原数据仍在：
            <span className="mono voice-memo-fallback-path">{snapshot.dataDirFallbackFrom}</span>
          </span>
          <button
            type="button"
            className="ghost small"
            onClick={() => void chooseDataDirFromBanner()}
            disabled={locked}
          >
            重新选择目录
          </button>
          <button
            type="button"
            className="ghost small"
            onClick={() => void retryDataDirFromBanner()}
            disabled={locked}
          >
            重试
          </button>
        </div>
      )}

      {loadError && (
        <div className="banner row">
          <span>读取失败：{loadError}</span>
          <button type="button" className="ghost small" onClick={() => void refresh()}>
            重试
          </button>
        </div>
      )}

      <div className="panes">
        <div
          className={`list-pane voice-memo-tree${dragKey ? ' voice-memo-tree-sorting' : ''}`}
          ref={listRef}
        >
          <div className="list-pane-head voice-memo-tree-head">
            <div className="voice-memo-tree-tools">
              <button type="button" className="ghost small" onClick={openNewMemo} disabled={locked}>
                新建备忘录
              </button>
              <button type="button" className="ghost small" onClick={openNewFolder} disabled={locked}>
                新建文件夹
              </button>
            </div>
            <div className="voice-memo-tree-summary">
              <span
                className="voice-memo-tree-summary-path dim"
                title={targetFolderId ?? ROOT_LABEL}
              >
                新建位置：{targetFolderId ?? ROOT_LABEL}
              </span>
              {locked && <span className="voice-memo-lock-hint">已锁定当前备忘录</span>}
            </div>
          </div>

          {rows.map((row) => (
            <div
              key={row.key}
              data-row-key={row.key}
              data-kind={row.kind}
              className={rowClassName(row)}
              style={{ paddingLeft: 10 + row.depth * 14 }}
              title={row.kind === 'memo' ? row.id : row.name}
              onPointerDown={(event) => beginDrag(event, row)}
              onClick={() => handleRowClick(row)}
              onContextMenu={(event) => {
                event.preventDefault()
                if (locked || conflict || inputDialog || confirmDialog || moveDialog || showSettings) return
                setSelected({ kind: row.kind, id: row.id })
                setRowMenu({ row, x: event.clientX, y: event.clientY })
              }}
              onDoubleClick={() => {
                if (row.kind === 'folder') toggleCollapse(row.id)
              }}
            >
              {row.kind === 'folder' ? (
                <button
                  type="button"
                  className="voice-memo-chevron"
                  data-skin-exempt=""
                  aria-label={collapsed.has(row.id) ? '展开文件夹' : '折叠文件夹'}
                  onClick={(event) => {
                    event.stopPropagation()
                    toggleCollapse(row.id)
                  }}
                >
                  <svg
                    className={
                      collapsed.has(row.id)
                        ? 'voice-memo-chevron-icon'
                        : 'voice-memo-chevron-icon voice-memo-chevron-open'
                    }
                    viewBox="0 0 16 16"
                    width="12"
                    height="12"
                    aria-hidden="true"
                  >
                    <path
                      d="M6 3.5 10.5 8 6 12.5"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="2"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    />
                  </svg>
                </button>
              ) : (
                <span className="voice-memo-chevron voice-memo-chevron-placeholder" aria-hidden="true" />
              )}
              <input
                type="checkbox"
                className="voice-memo-check"
                checked={Boolean(checked[row.key])}
                disabled={locked}
                aria-label={`勾选 ${row.name}`}
                onClick={(event) => event.stopPropagation()}
                onPointerDown={(event) => event.stopPropagation()}
                onChange={() => toggleCheck(row)}
              />
              <span className="voice-memo-row-icon" aria-hidden="true">
                {row.kind === 'folder' ? <FolderIcon /> : <MemoIcon />}
              </span>
              <span className="voice-memo-row-name">{row.name}</span>
              {row.kind === 'folder' && !row.hasChildren && (
                <span className="voice-memo-row-empty">空</span>
              )}
            </div>
          ))}
          {rows.length === 0 && <div className="empty">还没有内容，点上方「新建备忘录」开始</div>}
        </div>

        <div className="editor voice-memo-editor">
          <div
            className={`voice-memo-recbar${recording ? ' voice-memo-recbar-recording' : ''}${
              transcribing ? ' voice-memo-recbar-transcribing' : ''
            }${recPhase === 'error' ? ' voice-memo-recbar-error' : ''}`}
          >
            <div className="voice-memo-recbar-main">
              {recording ? (
                <button
                  type="button"
                  className="primary small"
                  onClick={() => void stopRecording(false)}
                >
                  停止并识别
                </button>
              ) : (
                <button
                  type="button"
                  className="primary small"
                  onClick={() => void beginRecording()}
                  disabled={!openMemo || transcribing || locked}
                  title={openMemo ? undefined : '先打开一条备忘录再录音'}
                >
                  {transcribing ? '识别中…' : '开始录音'}
                </button>
              )}
              <span className="voice-memo-rec-timer mono">{formatDuration(elapsedMs)}</span>
              <span className={warnReached && recording ? 'voice-memo-rec-hint voice-memo-rec-warn' : 'voice-memo-rec-hint'}>
                {recHint}
              </span>
              {pendingWav && recPhase === 'error' && (
                <button
                  type="button"
                  className="ghost small"
                  onClick={() => void retryTranscribe()}
                  disabled={transcribing}
                >
                  重试识别
                </button>
              )}
            </div>
            {(transcribing || recPhase === 'error' || recDone) && (
              <div
                className={`voice-memo-statusline${
                  transcribing
                    ? ' voice-memo-statusline-busy'
                    : recPhase === 'error'
                      ? ' voice-memo-statusline-error'
                      : ' voice-memo-statusline-done'
                }`}
              >
                {transcribing ? '识别中…' : recPhase === 'error' ? `识别失败：${recError}` : recDone}
              </div>
            )}
          </div>

          {openMemo ? (
            <>
              <div className="voice-memo-editor-head">
                <input
                  className="voice-memo-title-input"
                  value={openMemo.title}
                  placeholder="备忘录标题"
                  aria-label="备忘录标题"
                  onChange={(event) => updateDraft({ title: event.target.value })}
                  onBlur={() => void saveOpenMemo()}
                  onKeyDown={(event) => {
                    if (event.key === 'Enter') {
                      event.preventDefault()
                      event.currentTarget.blur()
                    }
                  }}
                />
                <button type="button" className="ghost small" onClick={handleManualSave}>
                  保存
                </button>
                {locked && <span className="tag tag--muted voice-memo-lock-tag">已锁定</span>}
              </div>
              <textarea
                ref={textareaRef}
                className="voice-memo-body"
                value={openMemo.content}
                placeholder="在这里写正文；录音识别出的文字会插入到光标位置"
                spellCheck={false}
                onChange={(event) => updateDraft({ content: event.target.value })}
                onSelect={(event) => {
                  caretRef.current = event.currentTarget.selectionStart
                }}
                onKeyUp={(event) => {
                  caretRef.current = event.currentTarget.selectionStart
                }}
                onMouseUp={(event) => {
                  caretRef.current = event.currentTarget.selectionStart
                }}
                onBlur={(event) => {
                  caretRef.current = event.currentTarget.selectionStart
                  void saveOpenMemo()
                }}
              />
              <div className="voice-memo-editor-foot">
                <span className="dim">{openMemo.content.length} 字符</span>
                <span className="dim">上次同步 {formatTime(openMemo.mtimeMs)}</span>
                {diskChanged && (
                  <span className="voice-memo-foot-warn">磁盘上的文件已变化，保存时会提示冲突</span>
                )}
              </div>
            </>
          ) : (
            <div className="empty">在左侧新建或打开一条备忘录</div>
          )}
        </div>
      </div>

      <div className="status">
        <span>
          备忘录 {snapshot?.memos.length ?? 0} 条 · 文件夹 {snapshot?.folders.length ?? 0} 个
        </span>
        <span>已勾选 {checkedItems.length} 项</span>
        {status && (
          <span className="voice-memo-status-text" title={status}>
            {status}
          </span>
        )}
        {unparsedList && (
          <span className="voice-memo-status-warn" title={unparsedList}>
            {snapshot?.unparsed.length ?? 0} 个文件无法解析
          </span>
        )}
      </div>

      {dragKey &&
        createPortal(
          <div
            className={`voice-memo-drag-ghost${dropHint ? ' voice-memo-drag-ghost-active' : ''}`}
            ref={ghostRef}
          >
            <span className="voice-memo-drag-ghost-name">{dragLabel}</span>
            {dropHint && <span className="voice-memo-drag-ghost-hint">{dropHint.label}</span>}
          </div>,
          pluginPortalRoot('voice-memo')
        )}

      {rowMenu &&
        createPortal(
          <>
            <div
              className="menu-backdrop"
              onClick={() => setRowMenu(null)}
              onContextMenu={(event) => {
                event.preventDefault()
                setRowMenu(null)
              }}
            />
            <div
              className="context-menu"
              role="menu"
              ref={rowMenuRef}
              style={{ left: rowMenu.x, top: rowMenu.y }}
            >
              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  const target = { kind: rowMenu.row.kind, id: rowMenu.row.id }
                  setRowMenu(null)
                  openRename(target)
                }}
              >
                重命名
              </button>
              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  const target = { kind: rowMenu.row.kind, id: rowMenu.row.id }
                  setRowMenu(null)
                  void removeSelected(target)
                }}
              >
                删除
              </button>
              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  const row = rowMenu.row
                  setRowMenu(null)
                  setMoveDialog({ kind: row.kind, id: row.id, label: row.name })
                }}
              >
                移动到…
              </button>
            </div>
          </>,
          pluginPortalRoot('voice-memo')
        )}

      {conflict &&
        renderModal(
          '保存冲突',
          <>
            <p className="voice-memo-modal-text">磁盘上的文件已被外部修改，本次修改尚未写入。</p>
            <div className="voice-memo-conflict-grid">
              <div className="voice-memo-conflict-row">
                <span className="dim">磁盘上的标题</span>
                <span>{conflict.diskTitle || '（空）'}</span>
              </div>
              <div className="voice-memo-conflict-row">
                <span className="dim">磁盘上的正文（片段）</span>
              </div>
              <pre className="voice-memo-conflict-preview">{conflict.diskContent || '（空）'}</pre>
            </div>
            <p className="dim voice-memo-modal-note">
              「重新载入」会用磁盘内容覆盖编辑区并放弃本地修改；「仍然覆盖」会强制把编辑区内容写入磁盘。
            </p>
            <div className="row voice-memo-modal-actions">
              <button type="button" className="ghost" onClick={() => setConflictSafe(null)}>
                取消
              </button>
              <button type="button" onClick={() => void reloadFromDisk()}>
                重新载入
              </button>
              <button type="button" className="primary" onClick={() => void forceOverwrite()}>
                仍然覆盖
              </button>
            </div>
          </>,
          () => setConflictSafe(null)
        )}

      {inputDialog &&
        renderModal(
          inputDialog.title,
          <>
            <div className="field full">
              <label>{inputDialog.label}</label>
              <input
                autoFocus
                value={inputValue}
                placeholder={inputDialog.placeholder}
                onChange={(event) => setInputValue(event.target.value)}
                onKeyDown={(event) => {
                  if (event.key === 'Enter') {
                    event.preventDefault()
                    void submitInputDialog()
                  }
                }}
              />
            </div>
            <p className="dim voice-memo-modal-note">{inputDialog.note}</p>
            <div className="row voice-memo-modal-actions">
              <button type="button" className="ghost" onClick={() => setInputDialog(null)}>
                取消
              </button>
              <button
                type="button"
                className="primary"
                onClick={() => void submitInputDialog()}
                disabled={dialogBusy}
              >
                {inputDialog.confirmLabel}
              </button>
            </div>
          </>,
          () => setInputDialog(null)
        )}

      {confirmDialog &&
        renderModal(
          confirmDialog.title,
          <>
            <p className="voice-memo-modal-text">{confirmDialog.message}</p>
            <div className="row voice-memo-modal-actions">
              <button type="button" className="ghost" onClick={() => setConfirmDialog(null)}>
                取消
              </button>
              <button
                type="button"
                className="primary"
                onClick={() => void submitConfirm()}
                disabled={dialogBusy}
              >
                {confirmDialog.confirmLabel}
              </button>
            </div>
          </>,
          () => setConfirmDialog(null)
        )}

      {moveDialog &&
        snapshot &&
        renderModal(
          `移动「${moveDialog.label}」`,
          <>
            <p className="dim voice-memo-modal-note">
              选择目标文件夹；不可用的目标已置灰，当前所在位置不能再选。
            </p>
            <div className="voice-memo-move-list">
              <button
                type="button"
                className="ghost voice-memo-move-option"
                disabled={moveDialogParent === null}
                onClick={() => void moveTo(null)}
              >
                {ROOT_LABEL}
              </button>
              {moveFolderOptions.map((option) => (
                <button
                  key={option.id}
                  type="button"
                  className="ghost voice-memo-move-option"
                  style={{ paddingLeft: 10 + option.depth * 14 }}
                  disabled={option.disabled}
                  title={option.id}
                  onClick={() => void moveTo(option.id)}
                >
                  {option.id}
                </button>
              ))}
            </div>
            <div className="row voice-memo-modal-actions">
              <button type="button" className="ghost" onClick={() => setMoveDialog(null)}>
                取消
              </button>
            </div>
          </>,
          () => setMoveDialog(null)
        )}

      {exportResult &&
        renderModal(
          '导出完成',
          <>
            <p className="voice-memo-modal-text">
              已导出 {exportResult.memoCount} 条备忘录与 {exportResult.folderCount} 个文件夹，格式：
              {exportResult.kind === 'markdown' ? 'Markdown' : '压缩包'}。
            </p>
            <div className="voice-memo-path-list">
              {exportResult.paths.map((path) => (
                <div key={path} className="voice-memo-path mono">
                  {path}
                </div>
              ))}
            </div>
            <div className="row voice-memo-modal-actions">
              <button type="button" className="primary" onClick={() => setExportResult(null)}>
                知道了
              </button>
            </div>
          </>,
          () => setExportResult(null)
        )}

      {showSettings &&
        createPortal(
          <div className="modal-backdrop" onClick={() => setShowSettings(false)}>
            <div
              className="modal voice-memo-modal voice-memo-settings-modal"
              onClick={(event) => event.stopPropagation()}
            >
              <div className="modal-title">语音备忘录 · 设置</div>
              <div className="voice-memo-settings-scroll">
                <VoiceMemoSettingsBody onSnapshot={(next) => applySnapshot(next)} />
              </div>
              <div className="row voice-memo-modal-actions">
                <button type="button" className="ghost" onClick={() => setShowSettings(false)}>
                  关闭
                </button>
              </div>
            </div>
          </div>,
          pluginPortalRoot('voice-memo')
        )}
    </>
  )
}

// ---------- 设置面板（插件内浮层与宿主设置页共用） ----------

interface VoiceMemoSettingsBodyProps {
  onSnapshot?: (snapshot: StateSnapshot) => void
}

function VoiceMemoSettingsBody({ onSnapshot }: VoiceMemoSettingsBodyProps): JSX.Element {
  const { invoke } = usePlugin('voice-memo')
  const [snapshot, setSnapshot] = useState<StateSnapshot | null>(null)
  const [loadError, setLoadError] = useState('')
  const onChangedRef = useRef(onSnapshot)
  onChangedRef.current = onSnapshot

  const [dataBusy, setDataBusy] = useState(false)
  const [dataMsg, setDataMsg] = useState('')
  const [pendingDir, setPendingDir] = useState<string | null>(null)

  const [exportBusy, setExportBusy] = useState(false)
  const [exportMsg, setExportMsg] = useState('')

  const [keyDraft, setKeyDraft] = useState('')
  const [keyBusy, setKeyBusy] = useState(false)
  const [keyMsg, setKeyMsg] = useState('')
  const [keyTone, setKeyTone] = useState<'ok' | 'err' | ''>('')

  const apply = (next: StateSnapshot): void => {
    setSnapshot(next)
    onChangedRef.current?.(next)
  }

  const load = useCallback(async (): Promise<void> => {
    try {
      const next = await invoke<StateSnapshot>('getState')
      setSnapshot(next)
      onChangedRef.current?.(next)
      setLoadError('')
    } catch (err) {
      setLoadError(errorText(err))
    }
  }, [invoke])

  useEffect(() => {
    void load()
  }, [load])

  const refreshSnapshot = async (): Promise<void> => {
    try {
      const next = await invoke<StateSnapshot>('getState')
      apply(next)
    } catch (err) {
      setLoadError(errorText(err))
    }
  }

  const chooseDataDir = async (): Promise<void> => {
    if (dataBusy) return
    setDataBusy(true)
    setDataMsg('')
    try {
      const picked = await invoke<string | null>('pickDataDir')
      if (!picked) {
        setDataMsg('已取消选择目录')
        return
      }
      setPendingDir(picked)
    } catch (err) {
      setDataMsg(`选择目录失败：${errorText(err)}`)
    } finally {
      setDataBusy(false)
    }
  }

  const confirmDataDir = async (): Promise<void> => {
    const dir = pendingDir
    if (!dir) return
    setPendingDir(null)
    setDataBusy(true)
    try {
      const result = await invoke<MutationResult>('setDataDir', { dir })
      apply(result.snapshot)
      setDataMsg('已切换存储位置并迁移全部数据')
    } catch (err) {
      setDataMsg(`切换存储位置失败：${errorText(err)}`)
    } finally {
      setDataBusy(false)
    }
  }

  const resetDataDir = async (): Promise<void> => {
    if (dataBusy) return
    setDataBusy(true)
    setDataMsg('')
    try {
      const result = await invoke<MutationResult>('resetDataDir')
      apply(result.snapshot)
      setDataMsg('已恢复默认存储位置')
    } catch (err) {
      setDataMsg(`恢复默认位置失败：${errorText(err)}`)
    } finally {
      setDataBusy(false)
    }
  }

  const retryDataDir = async (): Promise<void> => {
    if (dataBusy) return
    setDataBusy(true)
    setDataMsg('')
    try {
      const result = await invoke<MutationResult>('retryDataDir')
      apply(result.snapshot)
      setDataMsg('已重新检测存储位置')
    } catch (err) {
      setDataMsg(`重试失败：${errorText(err)}`)
    } finally {
      setDataBusy(false)
    }
  }

  const chooseExportDir = async (): Promise<void> => {
    if (exportBusy) return
    setExportBusy(true)
    setExportMsg('')
    try {
      const picked = await invoke<string | null>('pickExportDir')
      if (!picked) {
        setExportMsg('已取消选择目录')
        return
      }
      await invoke<{ exportDir: string | null }>('setExportDir', { dir: picked })
      await refreshSnapshot()
      setExportMsg('导出目录已更新')
    } catch (err) {
      setExportMsg(`设置导出目录失败：${errorText(err)}`)
    } finally {
      setExportBusy(false)
    }
  }

  const clearExportDir = async (): Promise<void> => {
    if (exportBusy) return
    setExportBusy(true)
    setExportMsg('')
    try {
      await invoke<{ exportDir: string | null }>('setExportDir', { dir: '' })
      await refreshSnapshot()
      setExportMsg('已清除导出目录')
    } catch (err) {
      setExportMsg(`清除导出目录失败：${errorText(err)}`)
    } finally {
      setExportBusy(false)
    }
  }

  const saveKey = async (): Promise<void> => {
    const plainKey = keyDraft.trim()
    if (!plainKey) {
      setKeyTone('err')
      setKeyMsg('请输入 API key')
      return
    }
    if (keyBusy) return
    setKeyBusy(true)
    setKeyMsg('')
    setKeyTone('')
    try {
      const status = await invoke<KeyStatus>('setApiKey', { plainKey })
      setKeyDraft('')
      if (snapshot) {
        apply({
          ...snapshot,
          keyConfigured: status.keyConfigured,
          encryptionAvailable: status.encryptionAvailable
        })
      } else {
        await refreshSnapshot()
      }
      setKeyTone('ok')
      setKeyMsg('已保存 API key')
    } catch (err) {
      setKeyTone('err')
      setKeyMsg(`保存失败：${errorText(err)}`)
    } finally {
      setKeyBusy(false)
    }
  }

  const clearKey = async (): Promise<void> => {
    if (keyBusy) return
    setKeyBusy(true)
    setKeyMsg('')
    setKeyTone('')
    try {
      const status = await invoke<KeyStatus>('clearApiKey')
      setKeyDraft('')
      if (snapshot) {
        apply({
          ...snapshot,
          keyConfigured: status.keyConfigured,
          encryptionAvailable: status.encryptionAvailable
        })
      } else {
        await refreshSnapshot()
      }
      setKeyTone('ok')
      setKeyMsg('已清除 API key')
    } catch (err) {
      setKeyTone('err')
      setKeyMsg(`清除失败：${errorText(err)}`)
    } finally {
      setKeyBusy(false)
    }
  }

  const checkKey = async (): Promise<void> => {
    if (keyBusy) return
    setKeyBusy(true)
    setKeyMsg('')
    setKeyTone('')
    try {
      const result = await invoke<KeyCheckResult>('checkApiKey')
      setKeyTone(result.ok ? 'ok' : 'err')
      setKeyMsg(result.ok ? `连接正常：${result.message}` : `连接失败：${result.message}`)
    } catch (err) {
      setKeyTone('err')
      setKeyMsg(`校验失败：${errorText(err)}`)
    } finally {
      setKeyBusy(false)
    }
  }

  return (
    <div className="voice-memo-settings-body">
      {loadError && (
        <div className="banner row voice-memo-settings-error">
          <span>读取设置失败：{loadError}</span>
          <button type="button" className="ghost small" onClick={() => void load()}>
            重试
          </button>
        </div>
      )}

      <section className="voice-memo-settings-block">
        <div className="voice-memo-settings-head">
          <div className="voice-memo-settings-title">存储位置</div>
        </div>
        <div className="voice-memo-settings-grid">
          <span className="voice-memo-settings-key dim">当前生效路径</span>
          {snapshot ? (
            <span className="voice-memo-settings-path mono" title={snapshot.dataDir}>
              {snapshot.dataDir}
            </span>
          ) : (
            <span className="voice-memo-settings-path dim">读取中…</span>
          )}
          <span className="voice-memo-settings-key dim">位置类型</span>
          <span className="voice-memo-settings-tag">
            <span
              className={snapshot?.dataDirCustom ? 'tag' : 'tag tag--muted'}
              style={{ marginLeft: 0 }}
            >
              {snapshot ? (snapshot.dataDirCustom ? '自定义' : '默认') : '读取中'}
            </span>
          </span>
        </div>
        {snapshot?.dataDirFallbackFrom && (
          <div className="voice-memo-warn-block">
            <div className="voice-memo-warn-title">自定义存储位置不可用，已临时使用默认位置</div>
            <div className="voice-memo-warn-text">
              可能原因：目录已被删除、无写入权限或所在磁盘不可用。原数据仍保留在：
            </div>
            <div className="voice-memo-settings-path mono" title={snapshot.dataDirFallbackFrom}>
              {snapshot.dataDirFallbackFrom}
            </div>
          </div>
        )}
        <p className="dim voice-memo-settings-hint">
          切换存储位置会把全部数据迁移到新目录，并删除旧的数据存储文件夹。
        </p>
        <div className="row voice-memo-settings-actions">
          <button type="button" className="primary" onClick={() => void chooseDataDir()} disabled={dataBusy}>
            选择目录
          </button>
          <button
            type="button"
            className="ghost"
            onClick={() => void resetDataDir()}
            disabled={dataBusy || !snapshot?.dataDirCustom}
          >
            恢复默认位置
          </button>
          <button type="button" className="ghost" onClick={() => void retryDataDir()} disabled={dataBusy}>
            重试
          </button>
        </div>
        {dataMsg && <div className="dim voice-memo-settings-msg">{dataMsg}</div>}
      </section>

      <section className="voice-memo-settings-block">
        <div className="voice-memo-settings-head">
          <div className="voice-memo-settings-title">导出目录</div>
        </div>
        <div className="voice-memo-settings-grid">
          <span className="voice-memo-settings-key dim">当前导出目录</span>
          {snapshot?.exportDir ? (
            <span className="voice-memo-settings-path mono" title={snapshot.exportDir}>
              {snapshot.exportDir}
            </span>
          ) : (
            <span className="voice-memo-settings-path dim">未设置，首次导出时会提示选择</span>
          )}
          <span className="voice-memo-settings-key dim">目录状态</span>
          <span className="voice-memo-settings-tag">
            <span
              className={snapshot?.exportDir ? 'tag' : 'tag tag--muted'}
              style={{ marginLeft: 0 }}
            >
              {snapshot?.exportDir ? '已设置' : '未设置'}
            </span>
          </span>
        </div>
        <div className="row voice-memo-settings-actions">
          <button type="button" className="primary" onClick={() => void chooseExportDir()} disabled={exportBusy}>
            选择目录
          </button>
          <button
            type="button"
            className="ghost"
            onClick={() => void clearExportDir()}
            disabled={exportBusy || !snapshot?.exportDir}
          >
            清除
          </button>
        </div>
        {exportMsg && <div className="dim voice-memo-settings-msg">{exportMsg}</div>}
      </section>

      <section className="voice-memo-settings-block">
        <div className="voice-memo-settings-head">
          <div className="voice-memo-settings-title">DeepSeek API key</div>
        </div>
        <div className="voice-memo-settings-grid">
          <span className="voice-memo-settings-key dim">当前状态</span>
          <span className="voice-memo-settings-tag">
            <span
              className={snapshot?.keyConfigured ? 'tag' : 'tag tag--muted'}
              style={{ marginLeft: 0 }}
            >
              {snapshot ? (snapshot.keyConfigured ? '已配置' : '未配置') : '读取中'}
            </span>
          </span>
          <span className="voice-memo-settings-key dim">系统加密</span>
          <span className="voice-memo-settings-tag">
            <span
              className={snapshot?.encryptionAvailable ? 'tag' : 'tag tag--muted'}
              style={{ marginLeft: 0 }}
            >
              {snapshot ? (snapshot.encryptionAvailable ? '可用' : '不可用') : '读取中'}
            </span>
          </span>
        </div>
        {snapshot && !snapshot.encryptionAvailable && (
          <div className="voice-memo-warn-block">
            <div className="voice-memo-warn-text">
              当前系统加密不可用，无法保存 API key。请检查系统密钥库后重试。
            </div>
          </div>
        )}
        <div className="field full">
          <label>API key（保存后不再回显）</label>
          <input
            type="password"
            autoComplete="off"
            value={keyDraft}
            placeholder={snapshot?.keyConfigured ? '已配置' : '输入 DeepSeek API key'}
            onChange={(event) => setKeyDraft(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === 'Enter') {
                event.preventDefault()
                void saveKey()
              }
            }}
          />
        </div>
        <div className="row voice-memo-settings-actions">
          <button
            type="button"
            className="primary"
            onClick={() => void saveKey()}
            disabled={keyBusy || !snapshot?.encryptionAvailable}
          >
            保存
          </button>
          <button
            type="button"
            className="ghost"
            onClick={() => void clearKey()}
            disabled={keyBusy || !snapshot?.keyConfigured}
          >
            清除
          </button>
          <button
            type="button"
            className="ghost"
            onClick={() => void checkKey()}
            disabled={keyBusy || !snapshot?.keyConfigured}
          >
            校验连接
          </button>
        </div>
        {keyMsg && (
          <div
            className={`voice-memo-settings-msg${
              keyTone === 'ok'
                ? ' voice-memo-settings-msg-ok'
                : keyTone === 'err'
                  ? ' voice-memo-settings-msg-err'
                  : ''
            }`}
          >
            {keyMsg}
          </div>
        )}
      </section>

      {pendingDir &&
        createPortal(
          <div className="modal-backdrop" onClick={() => setPendingDir(null)}>
            <div className="modal voice-memo-modal" onClick={(event) => event.stopPropagation()}>
              <div className="modal-title">更改存储位置</div>
              <p className="voice-memo-modal-text">将迁移全部数据并删除旧的数据存储文件夹。</p>
              <p className="dim voice-memo-modal-note">新的自定义目录：</p>
              <div className="voice-memo-path mono">{pendingDir}</div>
              <div className="row voice-memo-modal-actions">
                <button type="button" className="ghost" onClick={() => setPendingDir(null)}>
                  取消
                </button>
                <button type="button" className="primary" onClick={() => void confirmDataDir()}>
                  确认迁移
                </button>
              </div>
            </div>
          </div>,
          pluginPortalRoot('voice-memo')
        )}
    </div>
  )
}

/** 挂到宿主设置页「插件」板块的自包含设置面板 */
export function VoiceMemoSettingsPanel(): JSX.Element {
  return (
    <div data-plugin="voice-memo">
      <div className="voice-memo-settings-panel">
        <VoiceMemoSettingsBody />
      </div>
    </div>
  )
}
