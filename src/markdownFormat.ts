import { fileOffset } from './textLines'

type Format = 'heading' | 'bold' | 'italic' | 'bullet' | 'ordered' | 'quote' | 'link' | 'code'

export function markdownFence(text: string) {
  let width = 3
  for (const match of text.matchAll(/\x60+/g)) width = Math.max(width, match[0].length + 1)
  return '\x60'.repeat(width)
}

function replace(value: string, from: number, to: number, text: string, prefix = '', suffix = '') {
  const before = value.slice(0, from) + prefix
  const start = before.replace(/\r\n/g, '\n').length
  return {
    value: before + text + suffix + value.slice(to),
    start,
    end: start + text.replace(/\r\n/g, '\n').length,
  }
}

// Visit lines in selection order. Read fence markers from the original file,
// including earlier pages and the rest of a partially selected delimiter line.
function codeLines(source: string) {
  const markers = source.matchAll(/^((?: {0,3}>)*)(?: {0,3}([-+*]|\d{1,9}[.)])[ \t]+)? {0,3}(\x60{3,}|~{3,})([^\r\n]*)/gm)
  let next = markers.next().value
  let fence = ''
  let quote = ''
  let close = -1
  return (offset: number) => {
    while (next && next.index! <= offset) {
      const [, prefix, list, run, tail] = next
      const nesting = prefix.replaceAll(' ', '')
      if (!fence) {
        if (run[0] === '~' || !tail.includes('`')) {
          fence = run
          quote = nesting
        }
      } else if (nesting === quote && !list && run.startsWith(fence) && !tail.trim()) {
        close = next.index! + next[0].length
        fence = ''
      }
      next = markers.next().value
    }
    return !!fence || offset <= close
  }
}

function emphasize(value: string, from: number, to: number, bold: boolean, source: string, offset: number) {
  const selected = value.slice(from, to)
  const inCode = codeLines(source)
  const start = offset + from
  if (/[\r\n]/.test(selected)) {
    // Inline emphasis cannot span blocks. Leave blank lines, Markdown
    // prefixes, hard breaks and the original line endings outside the marks.
    const prefix = /^[ \t]*(?:>[ \t]*)*(?:#{1,6}[ \t]+|(?:[-+*]|\d{1,9}[.)])[ \t]+(?:\[[ xX]\][ \t]+)?)?/
    const changed = selected.replace(/[^\r\n]+/g, (line, index) => {
      if (inCode(start + index)) return line
      const head = !index && start && !/[\r\n]/.test(source[start - 1]) ? '' : prefix.exec(line)![0]
      const body = line.slice(head.length).trimEnd()
      if (!body || /^(?:-{3,}|\*{3,}|_{3,})$/.test(body)) return line
      return head + inlineEmphasis(body, 0, body.length, bold).value + line.slice(head.length + body.length)
    })
    return replace(value, from, to, changed)
  }
  return inCode(start) ? replace(value, from, to, selected) : inlineEmphasis(value, from, to, bold)
}

function inlineEmphasis(value: string, from: number, to: number, bold: boolean) {
  const selected = value.slice(from, to)
  // Accept both the highlighted words and a freshly selected whole span.
  const mark = /^(\*{1,3}|_{1,3})/.exec(selected)?.[0]
  if (mark && selected.length > mark.length * 2 && selected.endsWith(mark) &&
      selected.indexOf(mark, mark.length) === selected.length - mark.length) {
    from += mark.length
    to -= mark.length
  }
  const char = value[from - 1] === '_' ? '_' : '*'
  let width = 0
  while (width < 3 && value[from - width - 1] === char && value[to + width] === char) width++
  // The three valid widths encode italic, bold, or both. Toggling one
  // preserves the other and keeps the words selected for the next command.
  const flag = bold ? 2 : 1
  const marker = (width ? char : '*').repeat(width ^ flag)
  const body = value.slice(from, to) || (bold ? '粗体文字' : '斜体文字')
  return replace(value, from - width, to + width, body, marker, marker)
}

function codeBlock(value: string, from: number, to: number, eol: string) {
  const selected = value.slice(from, to)
  // Leave a selected terminal newline after the closing fence.
  to -= /(?:\r\n?|\n)$/.exec(selected)?.[0].length ?? 0
  const body = value.slice(from, to)
  const open = /(?:^|(?<=[\r\n]))(\x60{3,})(?:\r\n?|\n)$/.exec(value.slice(0, from))
  const close = /^(?:\r\n?|\n)(\x60{3,})(?=[\r\n]|$)/.exec(value.slice(to))
  if (open && close && open[1] === close[1]) {
    return replace(value, from - open[0].length, to + close[0].length, body)
  }
  const fence = markdownFence(body)
  const before = from && !/[\r\n]/.test(value[from - 1]) ? eol : ''
  const after = to < value.length && !/[\r\n]/.test(value[to]) ? eol : ''
  return replace(value, from, to, body || '代码', before + fence + eol, eol + fence + after)
}

function block(value: string, from: number, to: number, tool: 'heading' | 'bullet' | 'ordered' | 'quote') {
  // A selection ending at the start of a line doesn't include that line.
  if (to > from) to -= /(?:\r\n?|\n)$/.exec(value.slice(from, to))?.[0].length ?? 0
  const left = value.slice(0, from)
  from = Math.max(left.lastIndexOf('\r'), left.lastIndexOf('\n')) + 1
  const right = value.slice(to).search(/[\r\n]/)
  to = right < 0 ? value.length : to + right
  const parts = value.slice(from, to).split(/(\r\n?|\n)/)
  const prefix = tool === 'quote' ? /^([ \t]*)(?:(>)[ \t]?)?/
    : /^([ \t]*(?:>[ \t]*)*)(?:(#{1,6}|[-+*]|\d{1,9}[.)])(?:[ \t]+|$))?/
  const target = { heading: /^##$/, bullet: /^[-+*]$/, ordered: /^\d/, quote: /^>$/ }[tool]
  const lines = []
  for (let i = 0; i < parts.length; i += 2) {
    if (parts.length > 1 && !parts[i].trim()) continue
    const [full, indent, mark] = prefix.exec(parts[i])!
    lines.push({ i, full, indent, mark })
  }
  const remove = lines.every(line => target.test(line.mark || ''))
  let skip = 0
  lines.forEach(({ i, full, indent }, index) => {
    const marker = { heading: '## ', bullet: '- ', ordered: (index + 1) + '. ', quote: '> ' }[tool]
    const next = indent + (remove ? '' : marker)
    parts[i] = next + parts[i].slice(full.length)
    if (!i) skip = next.length
  })
  const changed = parts.join('')
  return replace(value, from, to, changed.slice(skip), changed.slice(0, skip))
}

export function formatMarkdown(tool: Format, value: string, start: number, end: number, eol: string,
  source = value, offset = 0) {
  let from = fileOffset(value, start)
  let to = fileOffset(value, end)
  if (tool === 'code') return codeBlock(value, from, to, eol)
  if (tool === 'bold' || tool === 'italic' || tool === 'link') {
    const text = value.slice(from, to)
    if (text.trim()) {
      from += text.length - text.trimStart().length
      to -= text.length - text.trimEnd().length
    }
    if (tool === 'link') {
      const old = /(?<!!)\[([^\[\]\r\n]*)\]\($/.exec(value.slice(0, from))
      if (old && value[to] === ')') return replace(value, old.index, to + 1, old[1])
      return replace(value, from, to, 'https://', '[' + (value.slice(from, to) || '链接文字') + '](', ')')
    }
    return emphasize(value, from, to, tool === 'bold', source, offset)
  }
  return block(value, from, to, tool)
}
