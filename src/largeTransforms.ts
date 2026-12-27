import { SaxesParser } from 'saxes'

export const maxOutputLength = 48 * 1024 * 1024
const maxDepth = 1024

// Join small runs as we go instead of retaining millions of tokens until the end.
class Output {
  private size = 0
  private pieces: string[] = []
  private chunks: string[] = []
  private breaks: string[] = []

  append(value: string) {
    this.size += value.length
    if (this.size > maxOutputLength) throw new Error('输出内容过大，请减少缩进或分段处理')
    this.pieces.push(value)
    if (this.pieces.length === 4096) {
      this.chunks.push(this.pieces.join(''))
      this.pieces.length = 0
    }
  }

  newline(indent: string, depth: number) {
    if (indent) this.append((this.breaks[depth] ??= '\n' + indent.repeat(depth)))
  }

  finish() {
    this.chunks.push(this.pieces.join(''))
    return this.chunks.join('')
  }
}

function checkDepth(depth: number) {
  if (depth > maxDepth) throw new Error('嵌套超过 ' + maxDepth + ' 层，请分段处理')
}

function space(char: string) {
  return char === ' ' || char === '\n' || char === '\r' || char === '\t'
}

// A stack of closing delimiters is enough to validate the grammar. Building a JS object
// tree here would also lose duplicate keys and the exact spelling of large numbers.
export function largeJson(text: string, indent: string): string {
  const out = new Output()
  scanJson(text, indent, out)
  return out.finish()
}

export function validateJson(source: string) {
  scanJson(source, '')
}

// Formatting and random access must accept exactly the same documents. When
// indexing, record the exclusive end of every value and property name at its
// original UTF-16 offset. Never expose an incomplete or error-recovered parse.
function scanJson(source: string, indent: string, out?: Output, ends?: Uint32Array) {
  const stack: string[] = []
  const openings: number[] = []
  const literal = /true|false|null|-?(?:0|[1-9]\d*)(?:\.\d+)?(?:[eE][+-]?\d+)?/y
  let expect: 'key' | 'value' | 'separator' = 'value'
  let i = /^\s*\uFEFF/.exec(source)?.[0].length ?? 0

  function fail(): never {
    let line = 1
    let start = 0
    for (let j = 0; j < i; j++) {
      if (source[j] === '\r' || source[j] === '\n') {
        if (source[j] === '\r' && source[j + 1] === '\n') j++
        line++
        start = j + 1
      }
    }
    throw new Error('JSON 格式错误，第 ' + line + ' 行，第 ' + (i - start + 1) + ' 列')
  }

  function skipSpace() {
    while (space(source[i])) i++
  }

  function quoted() {
    if (source[i] !== '"') fail()
    const start = i++
    for (; i < source.length; i++) {
      const code = source.charCodeAt(i)
      if (code === 34) {
        i++
        if (ends) ends[start] = i
        out?.append(source.slice(start, i))
        return
      }
      if (code < 32) fail()
      if (code !== 92) continue
      if (source[++i] === 'u') {
        for (let digit = 0; digit < 4; digit++) {
          if (++i >= source.length || !/[\da-f]/i.test(source[i])) fail()
        }
      } else if (!'"\\/bfnrt'.includes(source[i])) fail()
    }
    fail()
  }

  while (true) {
    skipSpace()
    if (expect === 'separator') {
      if (!stack.length) {
        if (i !== source.length) fail()
        return
      }
      const end = stack[stack.length - 1]
      if (source[i] === end) {
        stack.pop()
        out?.newline(indent, stack.length)
        out?.append(end)
        i++
        if (ends) ends[openings.pop()!] = i
        continue
      }
      if (source[i] !== ',') fail()
      i++
      out?.append(',')
      out?.newline(indent, stack.length)
      expect = end === '}' ? 'key' : 'value'
      continue
    }
    if (expect === 'key') {
      quoted()
      skipSpace()
      if (source[i] !== ':') fail()
      i++
      out?.append(indent ? ': ' : ':')
      skipSpace()
    }

    const char = source[i]
    expect = 'separator'
    if (char === '{' || char === '[') {
      checkDepth(stack.length + 1)
      out?.append(char)
      const start = i++
      skipSpace()
      const end = char === '{' ? '}' : ']'
      if (source[i] === end) {
        out?.append(end)
        i++
        if (ends) ends[start] = i
      } else {
        stack.push(end)
        if (ends) openings.push(start)
        out?.newline(indent, stack.length)
        expect = char === '{' ? 'key' : 'value'
      }
    } else if (char === '"') quoted()
    else {
      literal.lastIndex = i
      if (!literal.test(source)) fail()
      if (ends) ends[i] = literal.lastIndex
      out?.append(source.slice(i, literal.lastIndex))
      i = literal.lastIndex
    }
  }
}

export type JsonRange = {
  name: 'Array' | 'Object' | 'String' | 'True' | 'False' | 'Null' | 'Number'
  from: number
  to: number
  children: () => Generator<{ rawKey?: string; node: JsonRange }>
}

export function jsonDocument(source: string): JsonRange {
  const ends = new Uint32Array(source.length)
  scanJson(source, '', undefined, ends)
  function next(i: number, limit = source.length) {
    while (i < limit && !ends[i]) i++
    return i
  }
  function at(from: number): JsonRange {
    const char = source[from]
    const name = char === '{' ? 'Object' : char === '[' ? 'Array' : char === '"' ? 'String' :
      char === 't' ? 'True' : char === 'f' ? 'False' : char === 'n' ? 'Null' : 'Number'
    const to = ends[from]
    return {
      name, from, to,
      *children() {
        if (name !== 'Object' && name !== 'Array') return
        for (let i = next(from + 1, to); i < to; i = next(ends[i], to)) {
          let rawKey: string | undefined
          if (name === 'Object') {
            rawKey = source.slice(i, ends[i])
            i = next(ends[i])
          }
          yield { rawKey, node: at(i) }
        }
      },
    }
  }
  return at(next(0))
}

// One byte per source position, not one DOM node per element. The second pass is
// necessary because text *after* a child can make its entire parent mixed content.
const single = 1
const open = 2
const preserve = 3
const close = 4

// Only reflow whitespace containing a line break. A horizontal gap such as
// <b>A</b> <i>B</i> may separate words. Test the original text so even a
// newline written explicitly as &#10; remains part of the content.
const xmlIndentation = /^[\t ]*[\r\n][\t\r\n ]*$/

function xmlBoundaries(source: string, ranges?: Map<number, number>) {
  const marks = new Uint8Array(source.length)
  const stack: number[] = []
  const parser = new SaxesParser({ xmlns: true })
  let previousEnd = 0
  let previousStart = -1

  function mark(kind: number, end = parser.position, cdata = false) {
    const start = source.indexOf('<', previousEnd)
    const parent = stack[stack.length - 1]
    if (
      parent !== undefined &&
      (cdata ||
        (kind === close && parent === previousStart) ||
        (start > previousEnd && !xmlIndentation.test(source.slice(previousEnd, start))))
    ) {
      marks[parent] = preserve
    }
    marks[start] = kind
    previousStart = start
    previousEnd = end
    return start
  }

  parser.on('error', (error) => {
    const at = '第 ' + parser.line + ' 行，第 ' + Math.max(1, parser.columnIndex) + ' 列'
    if (error.message.includes('undefined entity')) {
      throw new Error('XML 格式错误，' + at + '。仅支持预定义实体和数字字符引用')
    }
    throw new Error('XML 格式错误，' + at)
  })
  parser.on('xmldecl', () => mark(single))
  parser.on('processinginstruction', () => mark(single))
  parser.on('doctype', () => mark(single))
  // saxes emits a comment after "--", immediately before reading the final ">".
  parser.on('comment', () => mark(single, parser.position + 1))
  parser.on('cdata', () => mark(single, parser.position, true))
  parser.on('opentag', (tag) => {
    checkDepth(stack.length + 1)
    if (tag.isSelfClosing) mark(single)
    else stack.push(mark(tag.attributes['xml:space']?.value === 'preserve' ? preserve : open))
    ranges?.set(previousStart, parser.position)
  })
  parser.on('closetag', (tag) => {
    if (tag.isSelfClosing) return
    mark(close)
    const start = stack.pop()!
    ranges?.set(start, parser.position)
  })
  parser.write(source).close()
  return marks
}

function xmlSource(text: string) {
  return text.replace(/^\s*\uFEFF/, '').replace(/^\s+(?=<\?xml\s)/, '')
}

// Only the bounded tree view needs element ranges. Updating an existing key
// at its end tag preserves opening-tag order, matching a DOM preorder walk.
export function xmlElements(text: string) {
  const source = xmlSource(text)
  const ranges = new Map<number, number>()
  const marks = xmlBoundaries(source, ranges)
  const entries = ranges.entries()
  return () => {
    const span = entries.next().value
    if (!span) throw new Error('XML 节点与原文不一致')
    const [start, end] = span
    return { markup: source.slice(start, end), mixed: marks[start] === preserve }
  }
}

export function largeXml(text: string, indent: string): string {
  const source = xmlSource(text)
  const marks = xmlBoundaries(source)
  const out = new Output()
  let depth = 0
  let keepAt = -1
  let start = 0
  for (let i = 0; i < marks.length; i++) {
    const kind = marks[i]
    if (!kind) continue
    if (kind === close) depth--
    if (keepAt < 0) {
      let end = i
      while (end > start && space(source[end - 1])) end--
      if (end > start) {
        out.append(source.slice(start, end))
        out.newline(indent, depth)
      }
      start = i
      if (kind === preserve) keepAt = depth
    } else if (kind === close && depth === keepAt) keepAt = -1
    if (kind === open || kind === preserve) depth++
  }
  out.append(source.slice(start).trimEnd())
  return out.finish()
}
