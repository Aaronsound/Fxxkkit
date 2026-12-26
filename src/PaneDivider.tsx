import { useLayoutEffect, useRef, useState } from 'react'
import { GripVertical } from 'lucide-react'

export function usePaneSplit(minimumWidth = 0, visible = true) {
  const [preferred, setRatio] = useState(50)
  const [width, setWidth] = useState(0)
  const handle = useRef<HTMLDivElement>(null)
  useLayoutEffect(() => {
    const panel = handle.current?.parentElement
    if (!visible || !minimumWidth || !panel) return
    const observer = new ResizeObserver(([entry]) => setWidth(entry.contentRect.width))
    observer.observe(panel)
    return () => observer.disconnect()
  }, [visible, minimumWidth])
  const min = width ? Math.min(50, Math.max(32, Math.ceil(minimumWidth * 100 / width))) : 32
  const limit = (value: number) => Math.max(min, Math.min(100 - min, value))
  const ratio = limit(preferred)
  const adjust = (value: number) => setRatio(limit(value))
  const divider = (
    <div
      className="gutter"
      ref={handle}
      title="拖动调整宽度，双击还原"
      aria-label="调整左右宽度"
      role="separator"
      tabIndex={0}
      aria-orientation="vertical"
      aria-valuemin={min}
      aria-valuemax={100 - min}
      aria-valuenow={Math.round(ratio)}
      onPointerDown={(e) => e.currentTarget.setPointerCapture(e.pointerId)}
      onPointerMove={(e) => {
        if (!e.currentTarget.hasPointerCapture(e.pointerId)) return
        const bounds = e.currentTarget.parentElement!.getBoundingClientRect()
        adjust(((e.clientX - bounds.left) / bounds.width) * 100)
      }}
      onDoubleClick={() => setRatio(50)}
      onKeyDown={(e) => {
        if (e.key === 'ArrowLeft') adjust(ratio - 2)
        else if (e.key === 'ArrowRight') adjust(ratio + 2)
        else if (e.key === 'Home') setRatio(50)
        else return
        e.preventDefault()
      }}
    >
      <GripVertical size={16} />
    </div>
  )
  return { ratio, divider }
}
