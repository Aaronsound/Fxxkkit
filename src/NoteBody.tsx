import { useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { ListChecks } from 'lucide-react'
import { MarkdownPreview } from './Markdown'
import { markdownTasks } from './markdownPage'
import { noteFormat, notePreviewLimit, type ExtractedTask, type Note } from './noteStore'

type Props = {
  note: Note
  query: string
  expanded: boolean
  toggle: () => void
  update: (text: string) => void
  extract: (tasks: ExtractedTask[]) => void
  disabled: boolean
}

function searchPattern(query: string) {
  if (!query) return
  const terms = query.split(/\s+/).sort((a, b) => b.length - a.length)
  return new RegExp(terms.map(t => t.replace(/[.*+?^$()|[\]{}\\]/g, '\\$&')).join('|'), 'giu')
}

// Keep the exact source offset, including CRLF. Checkbox edits in a search
// snippet must splice back into that part of the note and nowhere else.
function contextRange(text: string, pattern: RegExp) {
  const match = text.matchAll(pattern).next().value
  if (!match) return { start: 0, end: 260 }
  const at = match.index!
  const after = at + match[0].length
  const left = text.slice(Math.max(0, at - 92), at).split(/(\r\n?|\n)/).slice(-5)
  const right = text.slice(after, after + 120).split(/(\r\n?|\n)/, 5)
  let start = at - left.join('').length
  let end = after + right.join('').length
  if (/[\uDC00-\uDFFF]/.test(text.charAt(start))) start--
  if (/[\uDC00-\uDFFF]/.test(text.charAt(end))) end++
  return { start, end }
}

function matches(text: string, pattern: RegExp) {
  const content: ReactNode[] = []
  let from = 0
  for (const match of text.matchAll(pattern)) {
    if (content.length >= 1000) break
    const at = match.index!
    content.push(text.slice(from, at), <mark key={at}>{match[0]}</mark>)
    from = at + match[0].length
  }
  content.push(text.slice(from))
  return content
}

// Only touch text nodes inside the sanitized Markdown preview. Preserve the
// renderer's checkboxes, event delegation and original source offsets.
function markPreview(article: HTMLElement, pattern: RegExp) {
  const walker = document.createTreeWalker(article, NodeFilter.SHOW_TEXT)
  const marks: HTMLElement[] = []
  let node: Node | null
  while ((node = walker.nextNode()) && marks.length < 500) {
    const text = node as Text
    let tail = text, from = 0
    for (const match of text.data.matchAll(pattern)) {
      const at = match.index!
      const hit = tail.splitText(at - from)
      tail = hit.splitText(match[0].length)
      const mark = document.createElement('mark')
      hit.replaceWith(mark)
      mark.append(hit)
      marks.push(mark)
      from = at + match[0].length
      if (marks.length === 500) break
    }
    walker.currentNode = tail
  }
  return marks
}

export default function NoteBody({ note, query, expanded, toggle, update, extract, disabled }: Props) {
  const preview = useRef<HTMLElement>(null)
  const editor = useRef<HTMLTextAreaElement>(null)
  const body = useRef<HTMLDivElement>(null)
  const [expandedQuery, setExpandedQuery] = useState('')
  const [showSource, setShowSource] = useState(false)
  const { text } = note
  const raw = text.length > notePreviewLimit || noteFormat(note) === 'plain'
  const markdown = note.kind === 'note' && !raw
  const short = text.slice(0, 260).split(/(\r\n?|\n)/, 11).join('').replace(/[\uD800-\uDBFF]$/, '')
  const long = short.length < text.length
  const full = query ? query === expandedQuery : expanded
  const collapsed = long && !full
  const tasks = useMemo(() => {
    if (!markdown) return []
    try { return markdownTasks(text) }
    catch { return [] }
  }, [text, markdown])
  const pattern = useMemo(() => searchPattern(query), [query])
  const { start, end } = useMemo(() => {
    if (!collapsed) return { start: 0, end: text.length }
    return pattern ? contextRange(text, pattern) : { start: 0, end: short.length }
  }, [text, short, pattern, collapsed])
  const part = text.slice(start, end)

  useLayoutEffect(() => {
    const article = preview.current
    if (!article) return
    if (!pattern) {
      // Keep a literal fallback for XML-only notes explicitly set to Markdown.
      setShowSource(!article.textContent?.trim() && !article.querySelector('hr, [role=checkbox]'))
      return
    }
    const marks = markPreview(article, pattern)
    // A URL or formatting marker can match the source but not visible text.
    setShowSource(!marks.length)
    return () => {
      for (const mark of marks) mark.replaceWith(...mark.childNodes)
      article.normalize()
    }
  }, [markdown, pattern, start, part, text])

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
      {markdown && <MarkdownPreview className="md-render note-markdown" ref={preview} editor={editor}
        source={text} value={part} start={start}
        onChange={next => update(text.slice(0, start) + next + text.slice(end))} />}
      {(!markdown || showSource) && <div className={raw || markdown ? 'note-raw' : 'note-plain'}>
        {start > 0 && '…'}{pattern ? matches(part, pattern) : part}{end < text.length && '…'}
      </div>}
      {long && <button className="note-more" aria-expanded={full} onClick={reveal}>
        {full ? '收起全文' : '展开全文'}
      </button>}
      {!!tasks.length && <button className="note-more note-extract" disabled={disabled}
        title="复制到待办列表，保留勾选状态，跳过已有同名待办。原笔记保持不变。"
        onClick={() => extract(tasks)}><ListChecks size={14} />提取待办</button>}
    </div>
  )
}
