import { useLayoutEffect, useRef } from 'react'
import { Undo2 } from 'lucide-react'
import { mod } from './catalog'
import './quick-undo.css'

type Props = {
  expiresAt: number
  onUndo: () => void
  onExpire: () => void
}

export default function QuickUndo({ expiresAt, onUndo, onExpire }: Props) {
  const progress = useRef<HTMLSpanElement>(null)
  useLayoutEffect(() => {
    // Activity suspends effects in hidden tabs. Check the original deadline before paint.
    const remaining = expiresAt - Date.now()
    if (remaining <= 0) {
      onExpire()
      return
    }
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return
    const animation = progress.current?.animate(
      [{ transform: 'scaleX(' + remaining / 5000 + ')' }, { transform: 'scaleX(0)' }],
      { duration: remaining, fill: 'forwards' },
    )
    return () => animation?.cancel()
  }, [expiresAt, onExpire])

  return (
    <div className="quick-undo" role="status">
      已清空
      <button
        type="button"
        title={'5 秒内撤销清空 (' + mod + ' Z)'}
        onClick={() => Date.now() < expiresAt ? onUndo() : onExpire()}
      >
        <Undo2 size={15} aria-hidden="true" />撤销
      </button>
      <span className="undo-progress" aria-hidden="true" ref={progress} />
    </div>
  )
}
