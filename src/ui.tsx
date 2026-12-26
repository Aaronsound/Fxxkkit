import { useEffect, useRef, useState, type ReactNode } from 'react'
import { Check, ChevronDown, X, type LucideIcon } from 'lucide-react'
import { type ToolId, tools } from './catalog'

export function ToolIcon({ id, size = 18 }: { id: ToolId; size?: number }) {
  const { icon: Icon, color } = tools[id]
  return <Icon size={size} color={color} strokeWidth={2.1} />
}

export function IconButton({
  label,
  icon: Icon,
  run,
  disabled,
  className = '',
  size = 17,
}: {
  label: string
  icon: LucideIcon
  run: () => void
  disabled?: boolean
  className?: string
  size?: number
}) {
  return (
    <button
      className={'icon-button ' + className}
      title={label}
      aria-label={label}
      disabled={disabled}
      onClick={run}
    >
      <Icon size={size} />
    </button>
  )
}

export function Popover({
  label,
  trigger,
  children,
  className = '',
  disabled,
}: {
  label: string
  trigger: ReactNode
  children: ReactNode
  className?: string
  disabled?: boolean
}) {
  const [open, setOpen] = useState(false)
  const ref = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (!open) return
    function click(e: PointerEvent) {
      if (!ref.current?.contains(e.target as Node)) setOpen(false)
    }
    function escape(e: KeyboardEvent) {
      if (e.key === 'Escape') {
        e.preventDefault()
        setOpen(false)
      }
    }
    document.addEventListener('pointerdown', click)
    document.addEventListener('keydown', escape)
    return () => {
      document.removeEventListener('pointerdown', click)
      document.removeEventListener('keydown', escape)
    }
  }, [open])
  return (
    <div ref={ref} className={'popover ' + className}>
      <button
        title={label}
        aria-label={label}
        className="trigger"
        disabled={disabled}
        aria-expanded={open}
        onClick={() => setOpen(!open)}
      >
        {trigger}
      </button>
      {open && (
        <div className="menu" onClick={() => setOpen(false)}>
          {children}
        </div>
      )}
    </div>
  )
}

export function Choice({
  name,
  choices,
  value,
  onSelect,
}: {
  name: string
  choices: string[]
  value: number
  onSelect: (index: number) => void
}) {
  return (
    <Popover
      label={name}
      trigger={
        <>
          {choices[value]} <ChevronDown size={14} />
        </>
      }
      className="choice"
    >
      {choices.map((item, i) => (
        <button key={item} onClick={() => onSelect(i)}>
          {item}
          {i === value && <Check size={15} />}
        </button>
      ))}
    </Popover>
  )
}

export function Modal({
  title,
  close,
  children,
  className = '',
}: {
  title: string
  close: () => void
  children: ReactNode
  className?: string
}) {
  const ref = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    ref.current!.showModal()
  }, [])
  return (
    <dialog
      ref={ref}
      className={'modal ' + className}
      aria-label={title}
      onCancel={(event) => {
        // A native Escape would otherwise hide the dialog even if the
        // component needs to confirm an edit or finish a pending write.
        event.preventDefault()
        event.stopPropagation()
        close()
      }}
      onClick={(e) => {
        if (e.target === ref.current) close()
      }}
    >
      <div>
        <div className="modal-title">
          <strong>{title}</strong>
          <IconButton label="关闭" icon={X} run={close} />
        </div>
        {children}
      </div>
    </dialog>
  )
}

export function DiscardChanges({ message, cancel, discard, continueLabel = '继续编辑' }: {
  message: string
  cancel: () => void
  discard: () => void
  continueLabel?: string
}) {
  const keep = useRef<HTMLButtonElement>(null)
  useEffect(() => { keep.current?.focus() }, [])
  return (
    <Modal title="放弃修改？" close={cancel} className="discard-dialog">
      <p>{message}</p>
      <footer>
        <button className="button discard-action" onClick={discard}>放弃修改</button>
        <button className="primary" ref={keep} onClick={cancel}>{continueLabel}</button>
      </footer>
    </Modal>
  )
}

// Only user-initiated dismissal goes through this guard. Locking the vault
// must always dispose of the open operation and its in-memory choices.
export function usePendingOperation(close: () => void, busy: boolean, message: string) {
  const [confirming, setConfirming] = useState(false)
  const previous = useRef<HTMLElement | null>(null)
  function requestClose() {
    if (busy) return
    if (!message) return close()
    previous.current = document.activeElement instanceof HTMLElement ? document.activeElement : null
    setConfirming(true)
  }
  function resume() {
    setConfirming(false)
    const target = previous.current
    requestAnimationFrame(() => {
      if (target?.isConnected) target.focus({ preventScroll: true })
    })
  }
  const confirmation = confirming && (
    <DiscardChanges message={message} continueLabel="继续操作" cancel={resume} discard={close} />
  )
  return { requestClose, confirmation }
}
