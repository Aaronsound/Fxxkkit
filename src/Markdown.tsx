import {
  useEffect, useLayoutEffect, useMemo, useRef, useState,
  type ComponentProps, type KeyboardEvent as ReactKeyEvent, type ReactNode, type RefObject,
} from 'react'
import { Bold, CodeXml, Heading2, Italic, Link2, List, ListOrdered, Quote } from 'lucide-react'
import DOMPurify from 'dompurify'
import { markdownContext, markdownHtml, taskPrefix } from './markdownPage'
import { mac, mod } from './catalog'
import { formatMarkdown } from './markdownFormat'
import { usePageTextarea, type ReplacePage } from './TextPages'
import { firstLineEnd } from './textLines'
import { editedText, pasteText, TextMirror, useScrollPair, type Match } from './TextTools'
import type { Jump } from './errorLocation'
import './markdown.css'

const tools = [
  { name: 'heading', label: '二级标题', icon: Heading2 },
  { name: 'bold', label: '加粗', icon: Bold },
  { name: 'italic', label: '斜体', icon: Italic },
  { name: 'bullet', label: '无序列表', icon: List },
  { name: 'ordered', label: '有序列表', icon: ListOrdered },
  { name: 'quote', label: '引用', icon: Quote },
  { name: 'link', label: '插入链接', icon: Link2 },
  { name: 'code', label: '代码块', icon: CodeXml },
] as const

const modes = [
  { name: 'edit', label: '编辑' },
  { name: 'split', label: '分栏' },
  { name: 'preview', label: '预览' },
] as const

type Tool = (typeof tools)[number]['name']
export type MarkdownMode = (typeof modes)[number]['name']
const shortcuts: Partial<Record<Tool, string>> = { bold: 'B', italic: 'I' }

// Both textareas operate on one visible page. Return each command as a
// single change to that page, so the document's undo stack stays intact.
export function useMarkdownFormat(editor: RefObject<HTMLTextAreaElement | null>, source: string) {
  type Range = ReturnType<typeof formatMarkdown>
  const fence = useRef<{ before: Range; after: Range } | null>(null)
  return (command: Tool | ReactKeyEvent<HTMLTextAreaElement>, value: string, onChange: ReplacePage) => {
    const input = editor.current
    if (!input) return
    if (typeof command !== 'string') {
      if (command.defaultPrevented || command.nativeEvent.isComposing || command.shiftKey || command.altKey ||
          !(command.ctrlKey || command.metaKey)) return
      const key = command.key.toLowerCase()
      if (key !== 'b' && key !== 'i') return
      command.preventDefault()
      command = key === 'b' ? 'bold' : 'italic'
    }
    const { selectionStart: start, selectionEnd: end } = input
    // Only the newly wrapped selection knows which surrounding newlines
    // were inserted to separate a code block from the rest of its line.
    const last = fence.current
    fence.current = null
    const change = command === 'code' && last && last.after.value === value &&
      last.after.start === start && last.after.end === end
      ? last.before : formatMarkdown(command, value, start, end, firstLineEnd(source), source, Number(input.dataset.start ?? 0))
    if (command === 'code' && change.value.length > value.length)
      fence.current = { before: { value, start, end }, after: change }
    if (change.value === value) return
    const backward = input.selectionDirection === 'backward'
    onChange(change.value, false, backward
      ? { anchor: change.end, head: change.start } : { anchor: change.start, head: change.end })
  }
}

function sanitize(html: string) {
  return DOMPurify.sanitize(html, {
    ALLOWED_TAGS: [
      'p',
      'span',
      'br',
      'em',
      'strong',
      'del',
      'pre',
      'code',
      'a',
      'hr',
      'blockquote',
      'h1',
      'h2',
      'h3',
      'h4',
      'h5',
      'h6',
      'ul',
      'ol',
      'li',
      'table',
      'thead',
      'tbody',
      'tr',
      'th',
      'td',
    ],
    ALLOWED_ATTR: ['href', 'title', 'start', 'align', 'role'],
    // start / align aren't URLs. Keep list numbering and table alignment while
    // restricting actual link targets to http(s).
    ADD_URI_SAFE_ATTR: ['start', 'align', 'role'],
    ALLOWED_URI_REGEXP: /^https?:\/\//i,
  })
}

type PreviewProps = Pick<ComponentProps<'article'>, 'onScroll' | 'className'> & {
  ref: RefObject<HTMLElement | null>
  editor: RefObject<HTMLTextAreaElement | null>
  onChange: ReplacePage
  source: string
  value: string
  start: number
}

export function MarkdownPreview({ source, value, start, ref, editor, onChange, ...props }: PreviewProps) {
  const before = source.slice(0, start)
  // Edits in the current slice don't invalidate its preceding block context.
  const context = useMemo(() => markdownContext(before), [before])
  const midLine = !!start && !/[\r\n]/.test(source[start - 1])
  const continues = start + value.length < source.length && !/[\r\n]$/.test(value)
  const html = useMemo(() => ({ __html: sanitize(markdownHtml(value, context, midLine, continues)) }),
    [value, context, midLine, continues])
  const restore = useRef<(() => void) | null>(null)
  useLayoutEffect(() => {
    const controls = ref.current?.querySelectorAll<HTMLElement>(`span[data-task^="${taskPrefix}"]`)
    controls?.forEach(control => {
      control.tabIndex = 0
      control.title = control.ariaChecked === 'true' ? '标为未完成' : '标为完成'
      const text = control.parentElement?.textContent?.trim().split('\n', 1)[0]
      if (text) control.ariaLabel = text
    })
    restore.current?.()
    restore.current = null
  }, [html, ref])

  function toggle(target: HTMLElement) {
    const id = target.dataset.task
    if (!id?.startsWith(taskPrefix)) return
    const offset = Number(id.slice(taskPrefix.length))
    if (!/^\[[ xX]\]$/.test(value.slice(offset - 1, offset + 2))) return
    // The marker is exactly one character. Keep the editor selection and
    // position while replacing the preview DOM, including keyboard focus.
    const area = editor.current
    const range = area && [area.selectionStart, area.selectionEnd, area.selectionDirection] as const
    const scroll = area?.scrollTop ?? 0
    restore.current = () => {
      if (area && range) {
        area.setSelectionRange(...range)
        area.scrollTop = scroll
      }
      ref.current?.querySelector<HTMLElement>(`[data-task="${id}"]`)?.focus({ preventScroll: true })
    }
    onChange(value.slice(0, offset) + (value[offset] === ' ' ? 'x' : ' ') + value.slice(offset + 1))
  }
  return (
    <article
      {...props}
      ref={ref}
      aria-label="Markdown 预览"
      onKeyDown={event => {
        if (event.key !== ' ' && event.key !== 'Enter') return
        const target = event.target as HTMLElement
        if (!target.dataset.task?.startsWith(taskPrefix)) return
        event.preventDefault()
        if (!event.repeat) toggle(target)
      }}
      onClick={(event) => {
        const target = event.target as HTMLElement
        if (target.dataset.task?.startsWith(taskPrefix)) {
          event.preventDefault()
          return toggle(target)
        }
        const anchor = target.closest('a')
        if (!anchor) return
        event.preventDefault()
        if (anchor.href) window.open(anchor.href, '_blank', 'noopener,noreferrer')
      }}
      dangerouslySetInnerHTML={html}
    />
  )
}

export default function Markdown({
  source,
  mode,
  setMode,
  value,
  start,
  match,
  caret,
  onChange,
  revealEnd,
  filename,
  fileActions,
  focusButton,
  toggleFocus,
}: {
  source: string
  mode: MarkdownMode
  setMode: (mode: MarkdownMode) => void
  filename?: string
  fileActions: ReactNode
  focusButton: ReactNode
  toggleFocus: () => void
  value: string
  match?: Match
  caret?: Jump
  start: number
  onChange: ReplacePage
  revealEnd: boolean
}) {
  const [hint, setHint] = useState<Tool>()
  const editor = useRef<HTMLTextAreaElement>(null)
  usePageTextarea(editor)
  const format = useMarkdownFormat(editor, source)
  const preview = useRef<HTMLElement>(null)
  const syncScroll = useScrollPair()
  const count = useMemo(() => Array.from(value.replace(/\s/g, '')).length, [value])
  const selection = useRef<[number, number, HTMLTextAreaElement['selectionDirection']] | null>(null)
  const scroll = useRef<number | null>(null)

  function switchMode(next: MarkdownMode) {
    if (next === mode) return
    const el = editor.current
    if (el) selection.current = [el.selectionStart, el.selectionEnd, el.selectionDirection]
    const pane = el ?? preview.current
    if (scroll.current === null && pane && pane.scrollHeight > pane.clientHeight)
      scroll.current = pane.scrollTop / (pane.scrollHeight - pane.clientHeight)
    setMode(next)
  }

  function scrollPane(pane: HTMLElement, other: HTMLElement | null) {
    // A short preview rounds many source rows to the same pixel. Keep
    // the original fraction until the user actually scrolls either pane.
    if (scroll.current !== null &&
        Math.abs(scroll.current * (pane.scrollHeight - pane.clientHeight) - pane.scrollTop) < 1) return
    scroll.current = null
    syncScroll(pane, other)
  }

  // The two modes with only one pane unmount the other. Restore the native
  // selection and the reading position after the new widths have taken effect.
  useLayoutEffect(() => {
    selection.current = null
    scroll.current = null
  }, [value, start, match])

  useLayoutEffect(() => {
    // Finding a match can also open the split view. Leave focus in Find.
    if (match) return
    const el = editor.current
    if (el && selection.current) {
      el.focus({ preventScroll: true })
      el.setSelectionRange(...selection.current)
    }
    if (scroll.current === null) return
    for (const pane of [el, preview.current]) {
      if (pane) pane.scrollTop = scroll.current * (pane.scrollHeight - pane.clientHeight)
    }
  }, [mode])

  useEffect(() => {
    if (!hint) return
    function dismiss(event: KeyboardEvent) {
      if (event.key === 'Escape') setHint(undefined)
    }
    document.addEventListener('keydown', dismiss)
    return () => document.removeEventListener('keydown', dismiss)
  }, [hint])

  useLayoutEffect(() => {
    if (!revealEnd) return
    if (editor.current) {
      const end = editor.current.value.length
      editor.current.setSelectionRange(end, end)
      editor.current.scrollTop = editor.current.scrollHeight
    }
    if (preview.current) preview.current.scrollTop = preview.current.scrollHeight
  }, [revealEnd, value])

  return (
    <div className="md-work">
      <div
        className="md-actions"
        onDoubleClick={(event) => {
          if (event.target === event.currentTarget) toggleFocus()
        }}
      >
        <div className="md-format" role="group" aria-label="Markdown 格式">
          {tools.map(({ name, label, icon: Icon }) => {
            const shortcut = shortcuts[name]
            const previewOnly = mode === 'preview'
            return (
              <div
                key={name}
                className="md-tool"
                onPointerEnter={(event) => {
                  if (event.pointerType !== 'touch') setHint(name)
                }}
                onPointerLeave={() => setHint(undefined)}
              >
                <button
                  type="button"
                  aria-label={label}
                  aria-keyshortcuts={shortcut && (mac ? 'Meta+' : 'Control+') + shortcut}
                  disabled={previewOnly}
                  onFocus={() => setHint(name)}
                  onBlur={() => setHint(undefined)}
                  onMouseDown={(event) => event.preventDefault()}
                  onClick={() => {
                    setHint(undefined)
                    format(name, value, onChange)
                  }}
                >
                  <Icon size={17} />
                </button>
                {hint === name && (
                  <div className="md-hint" role="tooltip">
                    {label}
                    {previewOnly ? (
                      <small>切换到编辑或分栏后使用</small>
                    ) : (
                      shortcut && (
                        <kbd>
                          {mod} {shortcut}
                        </kbd>
                      )
                    )}
                  </div>
                )}
              </div>
            )
          })}
        </div>
        <div className="md-modes" role="group" aria-label="视图">
          {modes.map(({ name, label }) => (
            <button type="button" key={name} aria-pressed={mode === name} onClick={() => switchMode(name)}>
              {label}
            </button>
          ))}
        </div>
        {fileActions}
      </div>

      <div className="md-panes">
        {mode !== 'preview' && (
          <div className="md-pane">
            <textarea
              ref={editor}
              data-start={start}
              aria-label="Markdown 源码"
              spellCheck={false}
              placeholder="输入 Markdown 内容…"
              value={value.replace(/\r\n?/g, '\n')}
              onScroll={(event) => scrollPane(event.currentTarget, preview.current)}
              onPaste={(event) => pasteText(event, value, onChange)}
              onChange={(event) => onChange(editedText(source, value, event.currentTarget),
                (event.nativeEvent as InputEvent).inputType !== 'insertFromPaste')}
              onKeyDown={(event) => format(event, value, onChange)}
            />
            <TextMirror area={editor} value={value} start={start} match={match} caret={caret} />
          </div>
        )}
        {mode !== 'edit' && (
          <div className="md-pane">
            <MarkdownPreview
              source={source}
              value={value}
              start={start}
              ref={preview}
              editor={editor}
              onChange={onChange}
              onScroll={(event) => scrollPane(event.currentTarget, editor.current)}
              className="md-render"
            />
          </div>
        )}
      </div>
      <div className="md-status">
        <span title="双击切换专注模式" onDoubleClick={toggleFocus}>
          {filename || 'Markdown'}
        </span>
        {focusButton}
        <div className="spacer" />
        <span>{source.length !== value.length && '本段 '}{count.toLocaleString()} 字符</span>
      </div>
    </div>
  )
}
