import { marked, Marked } from 'marked'

// Never create image requests or live form controls from a document.
// Keep the labels and GFM task state in both previews, even while offline.
const preview = new Marked({
  renderer: {
    checkbox({ checked }) {
      const label = checked ? '已完成' : '未完成'
      return `<span role="checkbox" aria-checked="${checked}" aria-readonly="true" aria-label="${label}"></span>`
    },
    image({ tokens, title }) {
      const alt = this.parser.parseInline(tokens, this.parser.textRenderer).trim() || title || '图片未加载'
      const text = alt.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;')
      return `<span role="img" title="离线预览，仅显示图片说明" aria-label="${text.replaceAll('"', '&quot;')}">${text}</span>`
    },
  },
})

// Paged previews keep a small amount of block context. Don't lex the entire
// document or create a DOM for off-screen pages, even on jumps to the last one.
const marker = /^ {0,3}(`{3,}|~{3,})([^\r\n]*)/gm
const list = /^( *)(?:(\d{1,9})([.)])|([-+*]))(?:[ \t]+|$)/
const separator = (line: string) => line.includes('|') && line.includes('-') && /^[ \t|:-]+$/.test(line)

type Context = {
  fence?: string
  header?: string
  table?: string
  item?: { mark: string; number: number; indent: number; width: number }
}

function table(header: string, delimiter: string) {
  if (!header.includes('|') || !separator(delimiter)) return
  // Use marked's GFM validation for escaped pipes, alignment and column count.
  const pair = header + '\n' + delimiter + '\n'
  if (marked.lexer(pair)[0]?.type === 'table') return pair
}

// Scan only completed lines. A 64 KiB cut inside a very long line is not a
// block boundary and cannot end a fence, even when the next slice starts with ```.
export function markdownContext(before: string): Context {
  if (!before || !before.trim()) return {}
  const midLine = !/[\r\n]$/.test(before)
  if (midLine) before = before.slice(0, Math.max(before.lastIndexOf('\r'), before.lastIndexOf('\n')) + 1)
  let fence: string | undefined
  let afterFence = 0
  for (const hit of before.matchAll(marker)) {
    const [, run, tail] = hit
    if (fence) {
      if (run.startsWith(fence) && !tail.trim()) {
        fence = undefined
        afterFence = hit.index! + hit[0].length
      }
    } else if (run[0] === '~' || !tail.includes('`')) {
      fence = run
    }
  }
  if (fence || midLine) return { fence }

  // Only the adjacent run of rows/items can continue on the next page.
  // Walk backwards without retaining an array containing every line.
  const context: Context = {}
  let end = before.length
  if (before[end - 1] === '\n') end--
  if (before[end - 1] === '\r') end--
  const eol = before.includes('\n') ? '\n' : '\r'
  let newer = '', gap = false, following = 0
  while (end > afterFence) {
    const start = before.lastIndexOf(eol, end - 1) + 1
    const line = before.slice(start, end)
    if (!line.trim()) {
      gap = true
    } else {
      if (!context.header && !gap) context.header = line
      if (!gap && !context.item) {
        const pair = table(line, newer)
        if (pair) return { table: pair }
      }
      const bullet = list.exec(line)
      if (bullet) {
        const mark = bullet[3] || bullet[4], indent = bullet[1].length
        const item = context.item
        if (!item) {
          context.item = { mark, number: Number(bullet[2] || 0), indent, width: bullet[0].length }
          if (!bullet[2]) break
        } else if (indent < item.indent || (indent === item.indent && item.mark !== mark)) break
        else if (indent === item.indent) item.number = Number(bullet[2]) + ++following
        gap = false
      } else if (gap || (!line.includes('|') && !/^ +/.test(line))) break
    }
    newer = line
    end = start - 1
    if (before[end - 1] === '\r') end--
  }
  return context
}

// This produces preview HTML only. The shared renderer sanitizes the whole
// result, including any repeated table header, before it reaches the DOM.
export function markdownHtml(value: string, context: Context, midLine: boolean, continues: boolean) {
  let html = ''
  if (context.fence) {
    let close: RegExpMatchArray | undefined
    for (const hit of value.matchAll(marker)) {
      if (midLine && hit.index === 0) continue
      if (continues && hit.index! + hit[0].length === value.length) break
      if (hit[1].startsWith(context.fence) && !hit[2].trim()) { close = hit; break }
    }
    const body = value.slice(0, close?.index)
    if (body) html = marked.parser([{ type: 'code', raw: body, text: body.replace(/\r\n?/g, '\n') }])
    if (!close) return html
    value = value.slice(close.index! + close[0].length)
  } else if (midLine) {
    // A continuation of a long plain-text line cannot start a new block.
    value = value.replace(/^( {0,3})([`~#>*+-])/, '$1\\$2')
  } else if (context.header || context.table || context.item) {
    const first = value.split(/[\r\n]/, 1)[0]
    if (context.table && first.includes('|')) value = context.table + value
    else if (context.header && table(context.header, first)) value = context.header + '\n' + value
    else if (context.item) {
      const { mark, number, indent, width } = context.item
      const bullet = list.exec(first)
      if (bullet && bullet[3] === mark && bullet[1].length === indent) {
        value = value.replace(/^ *\d+/, String(number + 1))
      } else if (!bullet && first.startsWith(' '.repeat(width))) {
        value = (mark === '.' || mark === ')' ? number + mark : mark) + ' ' + value.slice(width)
      }
    }
  }
  return html + preview.parse(value, { async: false, gfm: true })
}
