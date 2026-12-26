import { Fragment, useLayoutEffect, useMemo, useState, type ReactNode } from 'react'
import { ChevronLeft, ChevronRight } from 'lucide-react'
import { isLargeText } from './background'
import { IconButton } from './ui'
import type { SliceEdit } from './useTextHistory'
import './pages.css'

const pageSize = 64 * 1024
function split(value: string) {
  const starts = [0]
  let at = 0
  while (at + pageSize < value.length) {
    const limit = at + pageSize
    // Prefer full lines, but never scan backwards over a whole minified document.
    const tail = value.slice(limit - 8192, limit)
    const lf = tail.lastIndexOf('\n')
    const cut = lf >= 0 ? lf : tail.lastIndexOf('\r')
    at = cut >= 0 ? limit - 8192 + cut + 1 : limit
    if (/[\udc00-\udfff]/.test(value[at]) || (value[at] === '\n' && value[at - 1] === '\r')) at--
    starts.push(at)
  }
  starts.push(value.length)
  return { value, starts, index: 0 }
}

export type PageLayout = ReturnType<typeof split>

type Props = {
  value: string
  name: string
  onChange?: (value: string, slice: SliceEdit) => void
  jump?: { offset: number }
  onNavigate?: (offset: number) => void
  layout?: PageLayout
  onLayout?: (layout: PageLayout) => void
  children: (part: string, replace: (next: string, typing?: boolean) => void, start: number) => ReactNode
}

// Only the visible slice enters the editor. Actions and recovery always use the full string.
export default function TextPages(props: Props) {
  const { value, onChange, children } = props
  if (!isLargeText(value)) return children(value, (text, typing = false) =>
    onChange?.(text, { start: 0, before: value, after: text, typing }), 0)
  return <Paged {...props} />
}

function Paged({ value, name, onChange, children, jump, onNavigate, layout, onLayout }: Props) {
  const [local, setLocal] = useState<PageLayout | null>(null)
  const state = useMemo(() => local?.value === value ? local :
    layout?.value === value ? layout : split(value), [value, local, layout])
  if (local && local.value !== value) setLocal(null)
  const { starts, index } = state
  const count = starts.length - 1
  const start = starts[index]
  const end = starts[index + 1]

  useLayoutEffect(() => {
    if (!jump) return
    const page = starts.findIndex((pos) => pos > jump.offset) - 1
    move(page < 0 ? count - 1 : page, false)
  }, [jump])

  function move(index: number, user = true) {
    if (index < 0 || index >= count) return
    setLocal({ ...state, index })
    if (user) onNavigate?.(starts[index])
  }
  function replace(part: string, typing = false) {
    if (!onChange) return
    const next = value.slice(0, start) + part + value.slice(end)
    // Keep the current page boundary stable as the user edits or undoes changes.
    const delta = next.length - value.length
    const shifted = starts.map((at, i) => (i <= index ? at : at + delta))
    const edited = { value: next, starts: shifted, index }
    setLocal(edited)
    onLayout?.(edited)
    onChange(next, { start, before: value.slice(start, end), after: part, typing })
  }

  return (
    <>
      <div className="text-pages" role="group" aria-label={name + '分段'}>
        <span>{name === '文档' ? '分段预览 · 全文保存' : '分段显示 · 全文处理'}</span>
        <div className="spacer" />
        <IconButton
          icon={ChevronLeft}
          size={14}
          label={name + '上一段'}
          disabled={!index}
          run={() => move(index - 1)}
        />
        <select
          aria-label={name + '所在段'}
          value={index}
          onChange={(e) => move(Number(e.target.value))}
        >
          {starts.slice(0, -1).map((_, i) => (
            <option key={i} value={i}>
              {i + 1} / {count}
            </option>
          ))}
        </select>
        <IconButton
          icon={ChevronRight}
          size={14}
          label={name + '下一段'}
          disabled={index === count - 1}
          run={() => move(index + 1)}
        />
      </div>
      <Fragment key={index}>{children(value.slice(start, end), replace, start)}</Fragment>
    </>
  )
}
