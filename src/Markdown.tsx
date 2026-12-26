import { useEffect, useLayoutEffect, useMemo, useRef, useState, type ComponentProps, type ReactNode } from 'react'
import { Bold, CodeXml, Heading2, Italic, Link2, List, ListOrdered, Quote } from 'lucide-react'
import DOMPurify from 'dompurify'
import { markdownContext, markdownHtml } from './markdownPage'
import { mac, mod } from './catalog'
import { TextMirror, useScrollPair, type Match } from './TextTools'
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

function sanitize(html: string) {
  return DOMPurify.sanitize(html, {
    ALLOWED_TAGS: [
      'p',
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
    ALLOWED_ATTR: ['href', 'title', 'start', 'align'],
    // start / align aren't URLs. Keep list numbering and table alignment while
    // restricting actual link targets to http(s).
    ADD_URI_SAFE_ATTR: ['start', 'align'],
    ALLOWED_URI_REGEXP: /^https?:\/\//i,
  })
}

type PreviewProps = Pick<ComponentProps<'article'>, 'ref' | 'onScroll' | 'className'> & {
  source: string
  value: string
  start: number
}

export function MarkdownPreview({ source, value, start, ...props }: PreviewProps) {
  const before = source.slice(0, start)
  // Edits in the current slice don't invalidate its preceding block context.
  const context = useMemo(() => markdownContext(before), [before])
  const midLine = !!start && !/[\r\n]/.test(source[start - 1])
  const continues = start + value.length < source.length && !/[\r\n]$/.test(value)
  const html = useMemo(() => sanitize(markdownHtml(value, context, midLine, continues)),
    [value, context, midLine, continues])
  return (
    <article
      {...props}
      aria-label="Markdown 预览"
      onClick={(event) => {
        const anchor = (event.target as Element).closest('a')
        if (!anchor) return
        event.preventDefault()
        if (anchor.href) window.open(anchor.href, '_blank', 'noopener,noreferrer')
      }}
      dangerouslySetInnerHTML={{ __html: html }}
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
  onChange: (s: string, typing?: boolean) => void
  revealEnd: boolean
}) {
  const [hint, setHint] = useState<Tool>()
  const editor = useRef<HTMLTextAreaElement>(null)
  const preview = useRef<HTMLElement>(null)
  const syncScroll = useScrollPair()
  const count = useMemo(() => Array.from(value.replace(/\s/g, '')).length, [value])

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

  function format(tool: Tool) {
    const input = editor.current
    if (!input) return
    // Selection offsets refer to the textarea's LF-normalized text, including for CRLF files.
    const source = input.value
    let start = input.selectionStart
    let end = input.selectionEnd
    let text = source.slice(start, end)
    let prefix = ''
    let suffix = ''

    if (tool === 'bold' || tool === 'italic') {
      prefix = suffix = tool === 'bold' ? '**' : '*'
      text ||= tool === 'bold' ? '粗体文字' : '斜体文字'
    } else if (tool === 'link') {
      prefix = '[' + (text || '链接文字') + ']('
      text = 'https://'
      suffix = ')'
    } else if (tool === 'code') {
      prefix = (start > 0 && source[start - 1] !== '\n' ? '\n' : '') + '```\n'
      text ||= '代码'
      suffix = '\n```' + (source[end] === '\n' ? '' : '\n')
    } else {
      start = source.slice(0, start).lastIndexOf('\n') + 1
      const nextLine = source.indexOf('\n', end)
      if (!text.endsWith('\n')) end = nextLine < 0 ? source.length : nextLine
      else end -= 1
      const marker = { heading: '## ', bullet: '- ', ordered: '1. ', quote: '> ' }[tool]
      const lines = source.slice(start, end).split('\n')
      prefix = marker
      text = lines
        .map((line, index) => {
          if (index === 0) return line
          return (tool === 'ordered' ? `${index + 1}. ` : marker) + line
        })
        .join('\n')
    }

    onChange(source.slice(0, start) + prefix + text + suffix + source.slice(end))
    requestAnimationFrame(() => {
      input.focus()
      input.setSelectionRange(start + prefix.length, start + prefix.length + text.length)
    })
  }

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
                    format(name)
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
            <button type="button" key={name} aria-pressed={mode === name} onClick={() => setMode(name)}>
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
              aria-label="Markdown 源码"
              spellCheck={false}
              placeholder="输入 Markdown 内容…"
              value={value.replace(/\r\n?/g, '\n')}
              onScroll={(event) => syncScroll(event.currentTarget, preview.current)}
              onChange={(event) => onChange(event.target.value, (event.nativeEvent as InputEvent).inputType !== 'insertFromPaste')}
              onKeyDown={(event) => {
                if (!(event.metaKey || event.ctrlKey) || event.shiftKey || event.altKey) return
                const key = event.key.toLowerCase()
                if (key !== 'b' && key !== 'i') return
                event.preventDefault()
                format(key === 'b' ? 'bold' : 'italic')
              }}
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
              onScroll={(event) => syncScroll(event.currentTarget, editor.current)}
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
        <span>{count.toLocaleString()} 字符</span>
      </div>
    </div>
  )
}
