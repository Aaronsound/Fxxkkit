import { useLayoutEffect, useMemo, type ComponentPropsWithoutRef, type RefObject } from 'react'
import { localOffset, measureRow, type Jump } from './errorLocation'
import { usePageTextarea } from './TextPages'

type Props = ComponentPropsWithoutRef<'textarea'> & {
  area: RefObject<HTMLTextAreaElement | null>
  value: string
  start: number
  errorAt?: number
  jump?: Jump
}

export default function QuickTextarea({ area, value, start, errorAt, jump, ...props }: Props) {
  usePageTextarea(area)
  const offset = useMemo(() => localOffset(value, start, errorAt), [value, start, errorAt])
  useLayoutEffect(() => {
    const el = area.current
    if (!el || offset === undefined) return
    const top = measureRow(el, offset)
    // A changed diagnostic can paint the row, but only the locate button moves the caret.
    if (jump && jump.offset === errorAt) {
      el.focus({ preventScroll: true })
      el.setSelectionRange(offset, offset)
      el.scrollTop = Math.max(0, top - el.clientHeight / 2)
    }
    const observer = new ResizeObserver(() => measureRow(el, offset))
    observer.observe(el)
    return () => observer.disconnect()
  }, [area, value, offset, jump, errorAt])

  return <textarea {...props} ref={area} data-start={start} value={value.replace(/\r\n?/g, '\n')} aria-invalid={offset !== undefined} />
}
