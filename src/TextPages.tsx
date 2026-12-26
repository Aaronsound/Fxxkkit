import { createContext, Fragment, useContext, useLayoutEffect, useMemo, useRef, useState, type ReactNode, type RefObject } from 'react'
import { ChevronLeft, ChevronRight } from 'lucide-react'
import { isLargeText } from './background'
import { localOffset, measureRow } from './errorLocation'
import { fileOffset } from './textLines'
import { IconButton } from './ui'
import type { SliceEdit } from './useTextHistory'
import './pages.css'

const pageSize = 64 * 1024
function split(value: string) {
  if (!isLargeText(value)) return { value, starts: [0, value.length], index: 0 }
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

// Both textarea and CodeMirror expose LF offsets. Only read a selection when
// the edit crosses the threshold, before React replaces the visible slice.
type Selection = { anchor: number; head: number }
type PageEditor = { read: () => Selection | undefined; restore: (selection: Selection, resized: boolean) => void }
export const PageEditorContext = createContext<RefObject<PageEditor | null> | null>(null)
export type ReplacePage = (next: string, typing?: boolean, selection?: Selection) => void

export function usePageTextarea(area: RefObject<HTMLTextAreaElement | null>) {
  const editor = useContext(PageEditorContext)
  useLayoutEffect(() => {
    if (!editor) return
    editor.current = {
      read() {
        const el = area.current
        if (!el || document.activeElement !== el) return
        const { selectionStart: start, selectionEnd: end } = el
        return el.selectionDirection === 'backward' ? { anchor: end, head: start } : { anchor: start, head: end }
      },
      restore({ anchor, head }, resized) {
        const el = area.current
        if (!el) return
        el.focus({ preventScroll: true })
        el.setSelectionRange(Math.min(anchor, head), Math.max(anchor, head), head < anchor ? 'backward' : 'forward')
        if (resized) el.scrollTop = head === el.value.length
          ? el.scrollHeight : Math.max(0, measureRow(el, head, false) - el.clientHeight / 2)
      },
    }
    return () => { editor.current = null }
  }, [area, editor])
}

function pageAt(starts: number[], offset: number) {
  const page = starts.findIndex(pos => pos > offset) - 1
  return page < 0 ? starts.length - 2 : page
}

type Props = {
  value: string
  name: string
  onChange?: (value: string, slice: SliceEdit) => void
  jump?: { offset: number }
  onNavigate?: (offset: number) => void
  layout?: PageLayout
  onLayout?: (layout: PageLayout) => void
  children: (part: string, replace: ReplacePage, start: number) => ReactNode
}

// Only the visible slice enters the editor. Actions and recovery always use the full string.
export default function TextPages({ value, name, onChange, children, jump, onNavigate, layout, onLayout }: Props) {
  const editor = useRef<PageEditor>(null)
  const pending = useRef<Selection & { resized: boolean }>(null)
  const [visit, setVisit] = useState(0)
  const [local, setLocal] = useState<PageLayout | null>(null)
  const state = useMemo(() => local?.value === value ? local :
    layout?.value === value ? layout : split(value), [value, local, layout])
  if (local && local.value !== value) setLocal(null)
  const { starts, index } = state
  const count = starts.length - 1
  const start = starts[index]
  const end = starts[index + 1]

  useLayoutEffect(() => {
    if (jump && count > 1) move(pageAt(starts, jump.offset), false)
  }, [jump])

  useLayoutEffect(() => {
    if (pending.current) editor.current?.restore(pending.current, pending.current.resized)
    pending.current = null
  }, [value])

  function move(index: number, user = true) {
    if (index < 0 || index >= count) return
    setLocal({ ...state, index })
    if (user) {
      setVisit(n => n + 1)
      onNavigate?.(starts[index])
    }
  }
  function replace(part: string, typing = false, target?: Selection) {
    if (!onChange) return
    const next = value.slice(0, start) + part + value.slice(end)
    pending.current = target ? { ...target, resized: false } : null
    // Loading into an empty editor still opens page one. While editing an
    // existing document, follow the caret to its new page in either direction.
    if (value && isLargeText(next) !== isLargeText(value)) {
      const edited = split(next)
      const selection = target ?? editor.current?.read()
      if (selection) {
        const head = start + Math.min(part.length, fileOffset(part, selection.head))
        const anchor = start + Math.min(part.length, fileOffset(part, selection.anchor))
        // Keep a short formatting selection intact if a new page break
        // would fall inside the selected run.
        if (anchor !== head && Math.abs(head - anchor) <= pageSize)
          edited.starts = edited.starts.filter(at => at <= Math.min(anchor, head) || at >= Math.max(anchor, head))
        edited.index = pageAt(edited.starts, anchor < head ? head - 1 : head)
        const offset = edited.starts[edited.index]
        const slice = next.slice(offset, edited.starts[edited.index + 1])
        pending.current = {
          resized: true,
          head: localOffset(slice, offset, head)!,
          anchor: localOffset(slice, offset, anchor) ?? (anchor < offset ? 0 : slice.replace(/\r\n/g, '\n').length),
        }
        if (isLargeText(next)) onNavigate?.(offset)
      }
      setLocal(edited)
      onLayout?.(edited)
    } else if (count > 1) {
      // Keep the current page boundary stable as the user edits.
      const delta = next.length - value.length
      const shifted = starts.map((at, i) => (i <= index ? at : at + delta))
      const edited = { value: next, starts: shifted, index }
      setLocal(edited)
      onLayout?.(edited)
    }
    onChange(next, { start, before: value.slice(start, end), after: part, typing })
  }

  return (
    <PageEditorContext value={editor}>
      {count > 1 && <div className="text-pages" role="group" aria-label={name + '分段'}>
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
      </div>}
      <Fragment key={visit}>{children(value.slice(start, end), replace, start)}</Fragment>
    </PageEditorContext>
  )
}
