import { useEffect, useLayoutEffect, useRef, type KeyboardEvent, type ReactNode } from 'react'
import { Copy, EyeOff, Pencil, Plus, X, XCircle } from 'lucide-react'
import { mac, tools } from './catalog'
import type { ToolTab } from './useTabs'
import './tab-menu.css'

type Props = {
  x: number
  y: number
  tab: ToolTab
  dismiss: () => void
  create: () => void
  rename?: () => void
  close: () => void
  temporary?: () => void
  duplicate?: () => void
  closeOthers?: () => void
}

type MenuPosition = { x: number; y: number; anchor?: never } | { anchor: HTMLElement; x?: never; y?: never }

export function ContextMenu({ x, y, anchor, label, dismiss, rename, children }: MenuPosition & {
  label: string
  dismiss: () => void
  rename?: () => void
  children: ReactNode
}) {
  const menu = useRef<HTMLDivElement>(null)
  const previous = useRef<HTMLElement | null>(null)

  useLayoutEffect(() => {
    const el = menu.current!
    const { width, height } = el.getBoundingClientRect()
    const rect = anchor?.getBoundingClientRect()
    const left = rect ? rect.right - width : x!
    const top = rect ? rect.top - height - 6 : y!
    el.style.left = Math.max(8, Math.min(left, window.innerWidth - width - 8)) + 'px'
    el.style.top = Math.max(8, Math.min(top, window.innerHeight - height - 8)) + 'px'
    if (anchor) previous.current = anchor
    else if (document.activeElement instanceof HTMLElement && !el.contains(document.activeElement)) {
      previous.current = document.activeElement
    }
    el.querySelector('button')?.focus({ preventScroll: true })
  }, [x, y, anchor, label, rename !== undefined])

  useEffect(() => {
    function outside(event: Event) {
      if (event.type === 'pointerdown' && anchor?.contains(event.target as Node)) return
      if (!menu.current?.contains(event.target as Node)) dismiss()
    }
    document.addEventListener('pointerdown', outside, true)
    document.addEventListener('scroll', outside, true)
    window.addEventListener('resize', dismiss)
    window.addEventListener('blur', dismiss)
    return () => {
      document.removeEventListener('pointerdown', outside, true)
      document.removeEventListener('scroll', outside, true)
      window.removeEventListener('resize', dismiss)
      window.removeEventListener('blur', dismiss)
    }
  }, [dismiss, anchor])

  function navigate(event: KeyboardEvent<HTMLDivElement>) {
    const { key } = event
    if (key === 'Escape' || key === 'Tab') {
      if (key === 'Escape') event.preventDefault()
      event.stopPropagation()
      dismiss()
      previous.current?.focus({ preventScroll: true })
    } else if (key === 'F2' && rename) {
      event.preventDefault()
      dismiss()
      rename()
    } else if (['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(key)) {
      event.preventDefault()
      const buttons = Array.from(event.currentTarget.querySelectorAll<HTMLButtonElement>('button:enabled'))
      const at = buttons.indexOf(event.target as HTMLButtonElement)
      const next = key === 'ArrowDown' ? at + 1 : at - 1
      const index = key === 'Home' ? 0 : key === 'End' ? -1 : next
      buttons[(index + buttons.length) % buttons.length].focus()
    }
  }

  return (
    <div
      ref={menu}
      className="tab-menu"
      role="menu"
      aria-label={label}
      onKeyDown={navigate}
      onContextMenu={(e) => {
        e.preventDefault()
        e.stopPropagation()
      }}
    >
      {children}
    </div>
  )
}

export default function TabMenu({ x, y, tab, dismiss, create, rename, close, duplicate, temporary, closeOthers }: Props) {
  function run(action: () => void) {
    dismiss()
    action()
  }
  return (
    <ContextMenu x={x} y={y} label={tab.name} dismiss={dismiss} rename={rename}>
      {tab.id !== 'vault' && (
        <button role="menuitem" tabIndex={-1} onClick={() => run(create)}>
          <Plus size={16} />
          新建 {tools[tab.id].name}
          <kbd aria-hidden="true">{mac ? '⌥ ⌘ N' : 'Ctrl Alt N'}</kbd>
        </button>
      )}
      {temporary && (
        <button role="menuitem" tabIndex={-1} onClick={() => run(temporary)}>
          <EyeOff size={15} />新建临时窗口
        </button>
      )}
      {duplicate && (
        <button role="menuitem" tabIndex={-1} onClick={() => run(duplicate)}>
          <Copy size={15} />复制窗口
        </button>
      )}
      {rename && (
        <button role="menuitem" tabIndex={-1} onClick={() => run(rename)}>
          <Pencil size={15} />
          重命名
          <kbd aria-hidden="true">F2</kbd>
        </button>
      )}
      <button role="menuitem" tabIndex={-1} onClick={() => run(close)}>
        <X size={16} />
        关闭
      </button>
      {closeOthers && (
        <button role="menuitem" tabIndex={-1} onClick={() => run(closeOthers)}>
          <XCircle size={15} />关闭其他窗口
        </button>
      )}
    </ContextMenu>
  )
}
