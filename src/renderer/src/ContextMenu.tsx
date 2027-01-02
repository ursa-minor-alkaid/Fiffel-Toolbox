import { useEffect, useLayoutEffect, useRef, useState } from 'react'

export interface ContextMenuItem {
  id: string
  label: string
  onSelect(): void
}

interface ContextMenuProps {
  x: number
  y: number
  items: ContextMenuItem[]
  onClose(): void
}

/** 宿主右键菜单：贴在指针处弹出，整体夹在视口内，点外部、Esc、失焦或缩放窗口即关闭 */
export default function ContextMenu({ x, y, items, onClose }: ContextMenuProps): JSX.Element {
  const menuRef = useRef<HTMLDivElement | null>(null)
  const [pos, setPos] = useState({ left: x, top: y })
  // 默认不预选任何项：首项是「隐藏此工具」，误触回车会直接改掉侧栏
  const [activeIndex, setActiveIndex] = useState(-1)

  // 量出菜单实际尺寸再夹到视口内，贴边右键时也不会被裁掉
  useLayoutEffect(() => {
    const node = menuRef.current
    if (!node) return
    const rect = node.getBoundingClientRect()
    const margin = 4
    const maxLeft = Math.max(margin, window.innerWidth - rect.width - margin)
    const maxTop = Math.max(margin, window.innerHeight - rect.height - margin)
    setPos({
      left: Math.min(Math.max(margin, x), maxLeft),
      top: Math.min(Math.max(margin, y), maxTop)
    })
  }, [x, y, items.length])

  useEffect(() => {
    const currentIndex = Math.min(activeIndex, Math.max(0, items.length - 1))

    const onKeyDown = (event: KeyboardEvent): void => {
      if (event.key === 'Escape') {
        event.preventDefault()
        onClose()
        return
      }
      if (event.key === 'ArrowDown') {
        event.preventDefault()
        setActiveIndex(currentIndex + 1 >= items.length ? 0 : currentIndex + 1)
        return
      }
      if (event.key === 'ArrowUp') {
        event.preventDefault()
        setActiveIndex(currentIndex <= 0 ? items.length - 1 : currentIndex - 1)
        return
      }
      if (event.key === 'Enter') {
        event.preventDefault()
        const item = items[currentIndex]
        if (!item) return
        item.onSelect()
        onClose()
      }
    }

    // 菜单外的 pointerdown 直接关闭，免得遮罩层级压住指针命中
    const onPointerDown = (event: PointerEvent): void => {
      if (menuRef.current?.contains(event.target as Node)) return
      onClose()
    }

    // 窗口失焦或尺寸变化后菜单位置可能失效，直接收起
    const onBlur = (): void => onClose()
    const onResize = (): void => onClose()

    window.addEventListener('keydown', onKeyDown)
    window.addEventListener('pointerdown', onPointerDown, true)
    window.addEventListener('blur', onBlur)
    window.addEventListener('resize', onResize)
    return () => {
      window.removeEventListener('keydown', onKeyDown)
      window.removeEventListener('pointerdown', onPointerDown, true)
      window.removeEventListener('blur', onBlur)
      window.removeEventListener('resize', onResize)
    }
  }, [activeIndex, items, onClose])

  const currentIndex = Math.min(activeIndex, Math.max(0, items.length - 1))

  return (
    <>
      {/* 透明遮罩只负责截获外部指针，不压暗页面 */}
      <div className="host-menu-backdrop" />
      <div
        ref={menuRef}
        className="context-menu"
        role="menu"
        style={{ left: pos.left, top: pos.top }}
      >
        {items.map((item, index) => (
          <button
            key={item.id}
            type="button"
            role="menuitem"
            className={index === currentIndex ? 'is-active' : undefined}
            onMouseEnter={() => setActiveIndex(index)}
            onClick={() => {
              item.onSelect()
              onClose()
            }}
          >
            {item.label}
          </button>
        ))}
      </div>
    </>
  )
}
