import { useMemo, useRef, useState, type ReactNode } from 'react'
import { ListChecks } from 'lucide-react'
import { MarkdownPreview } from './Markdown'
import { markdownTasks } from './markdownPage'
import type { ExtractedTask, Note } from './noteStore'

type Props = {
  note: Note
  query: string
  expanded: boolean
  toggle: () => void
  update: (text: string) => void
  extract: (tasks: ExtractedTask[]) => void
  disabled: boolean
}

// Search the source, including Markdown punctuation and text omitted from
// the normal preview. Never inject either a query or an excerpt as HTML.
function matches(text: string, query: string, collapsed: boolean) {
  const terms = query.split(/\s+/).sort((a, b) => b.length - a.length)
  const pattern = new RegExp(terms.map(t => t.replace(/[.*+?^$()|[\]{}\\]/g, '\\$&')).join('|'), 'giu')
  const content: ReactNode[] = []
  let from = 0, end = text.length
  for (const match of text.matchAll(pattern)) {
    const at = match.index!
    if (collapsed && !content.length) {
      const left = text.slice(Math.max(0, at - 92), at).split(/(\r\n?|\n)/).slice(-5)
      const right = text.slice(at + match[0].length, at + match[0].length + 120).split(/(\r\n?|\n)/, 5)
      from = at - left.join('').length
      end = at + match[0].length + right.join('').length
      if (/[\uDC00-\uDFFF]/.test(text.charAt(from))) from--
      if (/[\uDC00-\uDFFF]/.test(text.charAt(end))) end++
      if (from) content.push('…')
    }
    // Bound the number of DOM nodes even for a multi-megabyte selection.
    if (at + match[0].length > end || content.length >= 1000) break
    content.push(text.slice(from, at), <mark key={at}>{match[0]}</mark>)
    from = at + match[0].length
  }
  content.push(text.slice(from, end), end < text.length ? '…' : '')
  return content
}

export default function NoteBody({ note, query, expanded, toggle, update, extract, disabled }: Props) {
  const preview = useRef<HTMLElement>(null)
  const editor = useRef<HTMLTextAreaElement>(null)
  const body = useRef<HTMLDivElement>(null)
  const [expandedQuery, setExpandedQuery] = useState('')
  const { text } = note
  // Existing notes predate the excerpt flag. Keep their structured text literal.
  const raw = note.excerpt || (note.excerpt === undefined && /^\s*(?:<|\{|\[\s*(?:\{|\[|"|\d|\]))/.test(text))
    || text.length > 32000
  const short = text.slice(0, 260).split(/(\r\n?|\n)/, 11).join('').replace(/[\uD800-\uDBFF]$/, '')
  const long = short.length < text.length
  const full = query ? query === expandedQuery : expanded
  const collapsed = long && !full
  const tasks = useMemo(() => {
    if (note.kind !== 'note' || raw) return []
    try { return markdownTasks(text) }
    catch { return [] }
  }, [text, note.kind, raw])
  const part = collapsed ? short : text
  const highlighted = useMemo(() => query && matches(text, query, collapsed), [text, query, collapsed])

  function reveal() {
    if (query) setExpandedQuery(full ? '' : query)
    else toggle()
    if (query || full) requestAnimationFrame(() => {
      const target = body.current?.querySelector('mark') ?? body.current
      target?.scrollIntoView({ block: 'nearest' })
    })
  }

  return (
    <div className="note-body" ref={body}>
      {note.kind === 'task' || raw || query
        ? <div className={raw ? 'note-raw' : 'note-plain'}>{highlighted || part + (collapsed ? '…' : '')}</div>
        : <MarkdownPreview className="md-render note-markdown" ref={preview} editor={editor}
            source={text} value={part} start={0} onChange={next => update(next + text.slice(part.length))} />}
      {long && <button className="note-more" aria-expanded={full} onClick={reveal}>
        {full ? '收起全文' : '展开全文'}
      </button>}
      {!!tasks.length && <button className="note-more note-extract" disabled={disabled}
        title="复制到待办列表，保留勾选状态，跳过已有同名待办。原笔记保持不变。"
        onClick={() => extract(tasks)}><ListChecks size={14} />提取待办</button>}
    </div>
  )
}
