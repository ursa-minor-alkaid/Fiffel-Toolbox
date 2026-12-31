import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { usePlugin } from '@fiffel/sdk/renderer'

interface DriveItem {
  letter: string
  root: string
}

interface TreeDirItem {
  name: string
  path: string
  ruleReason: string | null
  override: 'include' | 'exclude' | null
  excluded: string | null
}

interface TreeListResult {
  items: TreeDirItem[]
  truncated: boolean
  total: number
}

interface TreeOverridesResult {
  overrides: Record<string, 'include' | 'exclude'>
}

interface TreeBuildResult {
  ok: boolean
  markdown: string
  count: number
  truncated: boolean
  message: string
}

interface TreeWriteResult {
  ok: boolean
  path: string | null
  message: string
}

interface InboxSettings {
  esPath: string
  exactMatch: boolean
  extraRoots: string[]
  exportDir: string
  excludeEnabled: boolean
  treeExportDir: string
  treeExcludeEnabled: boolean
}

interface TreeNodeState {
  path: string
  name: string
  depth: number
  ruleReason: string | null
  override: 'include' | 'exclude' | null
  expanded: boolean
  loading: boolean
  loaded: boolean
  truncated: boolean
  total: number
  error: string
  children: TreeNodeState[] | null
}

type TreeOverrideMode = 'include' | 'exclude' | 'reset'

type DriveBatch =
  | { root: string; listed: TreeListResult }
  | { root: string; error: string }

interface TreeNodeRowProps {
  node: TreeNodeState
  excludeEnabled: boolean
  checked: Record<string, true>
  onToggleExpand: (path: string) => void
  onToggleCheck: (path: string) => void
  onSetOverride: (node: TreeNodeState, mode: TreeOverrideMode) => void
}

const errorText = (err: unknown): string => (err instanceof Error ? err.message : String(err))

const effectiveExcluded = (node: TreeNodeState, excludeEnabled: boolean): string | null => {
  if (node.override === 'include') return null
  if (node.override === 'exclude') return '手动排除'
  return excludeEnabled ? node.ruleReason : null
}

const createNode = (item: TreeDirItem, depth: number): TreeNodeState => ({
  path: item.path,
  name: item.name,
  depth,
  ruleReason: item.ruleReason,
  override: item.override,
  expanded: false,
  loading: false,
  loaded: false,
  truncated: false,
  total: 0,
  error: '',
  children: null
})

const patchList = (
  list: TreeNodeState[],
  target: string,
  patch: Partial<TreeNodeState>
): { list: TreeNodeState[]; matched: boolean } => {
  let matched = false
  const next = list.map((item) => {
    if (item.path === target) {
      matched = true
      return { ...item, ...patch }
    }
    if (!item.children) return item
    const sub = patchList(item.children, target, patch)
    if (!sub.matched) return item
    matched = true
    return { ...item, children: sub.list }
  })
  return matched ? { list: next, matched } : { list, matched }
}

const patchNode = (
  nodes: Record<string, TreeNodeState>,
  target: string,
  patch: Partial<TreeNodeState>
): Record<string, TreeNodeState> => {
  let changed = false
  const next: Record<string, TreeNodeState> = {}
  for (const [key, value] of Object.entries(nodes)) {
    if (key === target) {
      changed = true
      next[key] = { ...value, ...patch }
      continue
    }
    if (value.children) {
      const sub = patchList(value.children, target, patch)
      if (sub.matched) {
        changed = true
        next[key] = { ...value, children: sub.list }
        continue
      }
    }
    next[key] = value
  }
  return changed ? next : nodes
}

const withSeparator = (path: string): string => (path.endsWith('\\') ? path : `${path}\\`)

const pruneChecked = (paths: string[]): string[] => {
  const unique = Array.from(new Set(paths))
  const kept = unique.filter((path) => {
    const prefix = withSeparator(path)
    return !unique.some((other) => other !== path && prefix.startsWith(withSeparator(other)))
  })
  return kept.sort((a, b) => a.localeCompare(b))
}

const formatStamp = (date: Date): string => {
  const pad = (n: number): string => String(n).padStart(2, '0')
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())} ${pad(date.getHours())}:${pad(date.getMinutes())}:${pad(date.getSeconds())}`
}

function TreeNodeRow({
  node,
  excludeEnabled,
  checked,
  onToggleExpand,
  onToggleCheck,
  onSetOverride
}: TreeNodeRowProps): JSX.Element {
  const excludedReason = effectiveExcluded(node, excludeEnabled)
  const isExcluded = excludedReason !== null
  const canExpand = node.depth < 3 && !isExcluded
  const children = node.expanded && !isExcluded ? node.children : null
  return (
    <>
      <div
        className={
          isExcluded
            ? 'inbox-manager-tree-row inbox-manager-tree-row-excluded'
            : 'inbox-manager-tree-row'
        }
        title={node.path}
      >
        {canExpand ? (
          <button
            className="inbox-manager-tree-chevron"
            data-skin-exempt=""
            onClick={() => onToggleExpand(node.path)}
            disabled={node.loading}
            aria-label={node.expanded ? '折叠' : '展开'}
          >
            {node.loading ? (
              '…'
            ) : (
              <svg
                className={
                  node.expanded
                    ? 'inbox-manager-tree-chevron-icon inbox-manager-tree-chevron-open'
                    : 'inbox-manager-tree-chevron-icon'
                }
                viewBox="0 0 16 16"
                width="16"
                height="16"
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
            )}
          </button>
        ) : (
          <span className="inbox-manager-tree-chevron inbox-manager-tree-chevron-placeholder" />
        )}
        <input
          type="checkbox"
          checked={Boolean(checked[node.path])}
          style={{ width: 'auto' }}
          onChange={() => onToggleCheck(node.path)}
        />
        <span
          className={
            isExcluded ? 'mono inbox-manager-tree-name dim' : 'mono inbox-manager-tree-name'
          }
        >
          {node.name}
        </span>
        {excludedReason !== null && (
          <span className="tag inbox-manager-tree-tag">{excludedReason}</span>
        )}
        <span className="inbox-manager-tree-actions">
          {isExcluded && node.override !== 'include' && (
            <button className="ghost small" onClick={() => onSetOverride(node, 'include')}>
              强制纳入
            </button>
          )}
          {node.override === 'include' && (
            <button className="ghost small" onClick={() => onSetOverride(node, 'reset')}>
              恢复排除
            </button>
          )}
          {!isExcluded && node.override === null && (
            <button className="ghost small" onClick={() => onSetOverride(node, 'exclude')}>
              排除
            </button>
          )}
        </span>
        {node.depth >= 3 && <span className="dim">已达三级上限</span>}
        {node.error && <span className="dim">{node.error}</span>}
        {node.truncated && (
          <span className="dim">仅显示前 400 个文件夹，共 {node.total} 个</span>
        )}
      </div>
      {children && children.length > 0 && (
        <div className="inbox-manager-tree-children">
          {children.map((child) => (
            <TreeNodeRow
              key={child.path}
              node={child}
              excludeEnabled={excludeEnabled}
              checked={checked}
              onToggleExpand={onToggleExpand}
              onToggleCheck={onToggleCheck}
              onSetOverride={onSetOverride}
            />
          ))}
        </div>
      )}
    </>
  )
}

export function WorkspaceTreePanel(): JSX.Element {
  const { invoke } = usePlugin('inbox-manager')
  const [drives, setDrives] = useState<DriveItem[]>([])
  const [nodes, setNodes] = useState<Record<string, TreeNodeState>>({})
  const [checked, setChecked] = useState<Record<string, true>>({})
  const [treeExportDir, setTreeExportDir] = useState('')
  const [treeExcludeEnabled, setTreeExcludeEnabled] = useState(true)
  const [message, setMessage] = useState('')
  const [loadingDrives, setLoadingDrives] = useState(false)
  const [exporting, setExporting] = useState(false)
  const [overrideCount, setOverrideCount] = useState(0)
  const loadingPaths = useRef<Set<string>>(new Set())

  const loadDrives = useCallback(async (): Promise<void> => {
    setLoadingDrives(true)
    try {
      const result = await invoke<{ drives: DriveItem[] }>('listDrives')
      setDrives(result.drives)
      setNodes({})
      setChecked({})
      const batches = await Promise.all(
        result.drives.map(async (drive): Promise<DriveBatch> => {
          try {
            const listed = await invoke<TreeListResult>('listTreeDirs', { path: drive.root })
            return { root: drive.root, listed }
          } catch (err) {
            return { root: drive.root, error: errorText(err) }
          }
        })
      )
      const errors: string[] = []
      const next: Record<string, TreeNodeState> = {}
      for (const batch of batches) {
        if ('error' in batch) {
          errors.push(`${batch.root} 读取顶层目录失败：${batch.error}`)
          continue
        }
        for (const item of batch.listed.items) {
          next[item.path] = createNode(item, 0)
        }
      }
      setNodes(next)
      if (errors.length) setMessage(errors.join('；'))
    } catch (err) {
      setMessage(`读取磁盘列表失败：${errorText(err)}`)
    } finally {
      setLoadingDrives(false)
    }
  }, [invoke])

  useEffect(() => {
    const boot = async (): Promise<void> => {
      const settingsTask = (async () => {
        try {
          const settings = await invoke<InboxSettings>('getSettings')
          setTreeExportDir(settings.treeExportDir ?? '')
          setTreeExcludeEnabled(settings.treeExcludeEnabled !== false)
        } catch (err) {
          setMessage(`读取设置失败：${errorText(err)}`)
        }
      })()
      const overridesTask = (async () => {
        try {
          const result = await invoke<TreeOverridesResult>('getTreeOverrides')
          setOverrideCount(Object.keys(result.overrides).length)
        } catch (err) {
          setMessage(`读取手动排除记录失败：${errorText(err)}`)
        }
      })()
      await Promise.all([settingsTask, overridesTask, loadDrives()])
    }
    void boot()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const refresh = useCallback((): void => {
    setMessage('')
    void loadDrives()
  }, [loadDrives])

  const toggleExpand = useCallback(
    async (path: string): Promise<void> => {
      if (loadingPaths.current.has(path)) return
      const target = nodes[path]
      if (!target || target.depth >= 3) return
      if (target.loaded) {
        setNodes((prev) => {
          const current = prev[path]
          if (!current) return prev
          return patchNode(prev, path, { expanded: !current.expanded })
        })
        return
      }
      loadingPaths.current.add(path)
      setNodes((prev) => patchNode(prev, path, { expanded: true, loading: true, error: '' }))
      try {
        const result = await invoke<TreeListResult>('listTreeDirs', { path })
        setNodes((prev) => {
          const current = prev[path]
          if (!current) return prev
          const children = result.items.map((item) => createNode(item, current.depth + 1))
          const next = patchNode(prev, path, {
            expanded: true,
            loading: false,
            loaded: true,
            truncated: result.truncated,
            total: result.total,
            error: '',
            children
          })
          const merged: Record<string, TreeNodeState> = { ...next }
          for (const child of children) {
            if (!merged[child.path]) merged[child.path] = child
          }
          return merged
        })
      } catch (err) {
        setNodes((prev) =>
          patchNode(prev, path, { loading: false, error: `加载目录失败：${errorText(err)}` })
        )
      } finally {
        loadingPaths.current.delete(path)
      }
    },
    [invoke, nodes]
  )

  const toggleCheck = useCallback((path: string): void => {
    setChecked((prev) => {
      if (prev[path]) {
        const next = { ...prev }
        delete next[path]
        return next
      }
      return { ...prev, [path]: true }
    })
  }, [])

  const toggleDrive = useCallback(
    (root: string): void => {
      const paths = Object.values(nodes)
        .filter((node) => node.path.startsWith(root))
        .map((node) => node.path)
      setChecked((prev) => {
        const allChecked = paths.length > 0 && paths.every((path) => prev[path])
        const next: Record<string, true> = { ...prev }
        if (allChecked) {
          for (const path of paths) delete next[path]
        } else {
          for (const path of paths) next[path] = true
        }
        return next
      })
    },
    [nodes]
  )

  const applyOverride = useCallback(
    async (node: TreeNodeState, mode: TreeOverrideMode): Promise<void> => {
      try {
        const result = await invoke<TreeOverridesResult>('setTreeOverride', {
          path: node.path,
          mode
        })
        setOverrideCount(Object.keys(result.overrides).length)
        const nextOverride: 'include' | 'exclude' | null =
          result.overrides[node.path] ?? (mode === 'reset' ? null : mode)
        setNodes((prev) => patchNode(prev, node.path, { override: nextOverride }))
      } catch (err) {
        setMessage(`调整排除规则失败：${errorText(err)}`)
      }
    },
    [invoke]
  )

  const persistTreeExportDir = async (): Promise<void> => {
    try {
      await invoke('setSettings', { treeExportDir: treeExportDir.trim() })
    } catch (err) {
      setMessage(`保存导出目录失败：${errorText(err)}`)
    }
  }

  const browseTreeExportDir = async (): Promise<void> => {
    try {
      const dir = await invoke<string | null>('pickExportDir')
      if (dir) {
        setTreeExportDir(dir)
        await invoke('setSettings', { treeExportDir: dir.trim() })
      }
    } catch (err) {
      setMessage(`选择导出目录失败：${errorText(err)}`)
    }
  }

  const toggleTreeExclude = async (next: boolean): Promise<void> => {
    setTreeExcludeEnabled(next)
    try {
      await invoke('setSettings', { treeExcludeEnabled: next })
    } catch (err) {
      setMessage(`保存排除规则开关失败：${errorText(err)}`)
    }
  }

  const checkedPaths = useMemo(() => pruneChecked(Object.keys(checked)), [checked])
  const checkedCount = Object.keys(checked).length

  const exportChecked = async (): Promise<void> => {
    if (!checkedPaths.length) {
      setMessage('请先勾选要导出的文件夹')
      return
    }
    setExporting(true)
    try {
      const blocks: string[] = []
      const skipped: string[] = []
      let truncated = false
      for (const path of checkedPaths) {
        try {
          const result = await invoke<TreeBuildResult>('buildTreeMarkdown', { path })
          if (!result.ok) {
            skipped.push(result.message || `导出 ${path} 失败`)
            continue
          }
          blocks.push(result.markdown.trim())
          if (result.truncated) truncated = true
        } catch (err) {
          skipped.push(`导出 ${path} 失败：${errorText(err)}`)
        }
      }
      if (!blocks.length) {
        setMessage(skipped.length ? skipped.join('；') : '没有可导出的内容')
        return
      }
      const stamp = formatStamp(new Date())
      let content = `# 工作区域文件树\n\n导出时间：${stamp} · 共 ${blocks.length} 个根目录\n\n${blocks.join('\n\n')}`
      if (truncated) content += '\n\n_（部分目录数量过多，已截断）_'
      const written = await invoke<TreeWriteResult>('writeTreeMarkdown', { content })
      if (written.ok) {
        const extra = skipped.length ? `；跳过：${skipped.join('；')}` : ''
        setMessage(`已导出 ${blocks.length} 个根目录 → ${written.path ?? ''}${extra}`)
      } else {
        setMessage(written.message || '导出失败')
      }
    } catch (err) {
      setMessage(`导出失败：${errorText(err)}`)
    } finally {
      setExporting(false)
    }
  }

  return (
    <>
      <div className="toolbar">
        <button className="primary" onClick={refresh} disabled={loadingDrives}>
          {loadingDrives ? '扫描中…' : '刷新'}
        </button>
        <label className="row" style={{ gap: 6 }}>
          <input
            type="checkbox"
            checked={treeExcludeEnabled}
            style={{ width: 'auto' }}
            onChange={(e) => void toggleTreeExclude(e.target.checked)}
          />
          <span className="dim">启用排除规则</span>
        </label>
        <button className="ghost" onClick={() => setChecked({})}>
          清空选择
        </button>
        <div className="spacer" />
        <span className="dim">
          已勾选 {checkedCount} 项 · 手动调整 {overrideCount} 项
        </span>
      </div>

      {message && <div className="banner row">{message}</div>}

      <div className="content">
        {drives.length === 0 ? (
          <div className="empty">未发现系统盘之外的可用盘</div>
        ) : (
          <div className="inbox-manager-tree">
            {drives.map((drive) => {
              const topNodes = Object.values(nodes).filter(
                (node) => node.depth === 0 && node.path.startsWith(drive.root)
              )
              const driveNodes = Object.values(nodes).filter((node) =>
                node.path.startsWith(drive.root)
              )
              const allChecked =
                driveNodes.length > 0 && driveNodes.every((node) => Boolean(checked[node.path]))
              const someChecked = driveNodes.some((node) => Boolean(checked[node.path]))
              return (
                <div className="inbox-manager-tree-drive" key={drive.root}>
                  <div className="inbox-manager-tree-drive-head">
                    <input
                      type="checkbox"
                      className="inbox-manager-tree-drive-check"
                      checked={allChecked}
                      style={{ width: 'auto' }}
                      ref={(el) => {
                        if (el) el.indeterminate = someChecked && !allChecked
                      }}
                      onChange={() => toggleDrive(drive.root)}
                      aria-label={`全选 ${drive.root}`}
                    />
                    <span className="mono">{drive.root}</span>
                    <span className="dim">{topNodes.length} 个目录</span>
                  </div>
                  {topNodes.map((node) => (
                    <TreeNodeRow
                      key={node.path}
                      node={node}
                      excludeEnabled={treeExcludeEnabled}
                      checked={checked}
                      onToggleExpand={toggleExpand}
                      onToggleCheck={toggleCheck}
                      onSetOverride={applyOverride}
                    />
                  ))}
                </div>
              )
            })}
          </div>
        )}
      </div>

      <div className="inbox-manager-exportbar">
        <div className="row" style={{ gap: 8 }}>
          <span className="dim">导出目录</span>
          <input
            value={treeExportDir}
            style={{ flex: 1 }}
            onChange={(e) => setTreeExportDir(e.target.value)}
            onBlur={() => void persistTreeExportDir()}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault()
                void persistTreeExportDir()
              }
            }}
            placeholder="未设置"
          />
          <button className="ghost small" onClick={() => void browseTreeExportDir()}>
            浏览…
          </button>
          <button className="primary" onClick={() => void exportChecked()} disabled={exporting}>
            {exporting ? '导出中…' : `导出勾选的 ${checkedCount} 个文件夹`}
          </button>
        </div>
        <span className="dim">
          勾选目录后导出该目录及其下三级子文件夹；被排除的目录不会写入导出文件。导出的文件直接写入该目录，不弹窗。
        </span>
        {checkedPaths.length < checkedCount && (
          <span className="dim">
            其中 {checkedCount - checkedPaths.length} 项已包含在上级勾选里，不重复导出，实际导出{' '}
            {checkedPaths.length} 个根目录。
          </span>
        )}
      </div>
    </>
  )
}
