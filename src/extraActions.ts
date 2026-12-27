import { sortJson } from './sortJson'
import { changeLines, firstLineEnd, lines } from './textLines'

function parseJson(input: string, message: string): unknown {
  try {
    return JSON.parse(input)
  } catch {
    throw new Error(message)
  }
}

export function unescapeJson(input: string) {
  const message = '请输入带双引号的 JSON 字符串或含转义引号的 JSON 文本'
  const source = input.trim()
  const structured = source.startsWith('{') || source.startsWith('[')
  if (structured) {
    // Keep an already unescaped document byte-for-byte, including its number literals.
    try {
      JSON.parse(source)
      return input
    } catch {
      if (!source.includes('\\"')) throw new Error(message)
      return parseJson('"' + source + '"', message) as string
    }
  }
  const value = parseJson(source, message)
  if (typeof value !== 'string') throw new Error(message)
  return value
}

export function jsonKeys(input: string) {
  const message = '请输入 JSON 对象或由对象组成的数组'
  const value = parseJson(input.replace(/^\s*\uFEFF/, ''), message)
  for (const row of Array.isArray(value) ? value : [value]) {
    if (typeof row !== 'object' || !row || Array.isArray(row)) throw new Error(message)
  }

  // Object.keys sorts integer names. In validated JSON a colon at this depth
  // always follows a row key. Skip strings without tokenizing large values.
  const rowDepth = Array.isArray(value) ? 2 : 1
  const keys = new Set<string>()
  let depth = 0
  let stringStart = 0
  for (let i = 0; i < input.length; i++) {
    const char = input[i]
    if (char === '"') {
      stringStart = i
      for (i++; i < input.length && input[i] !== '"'; i++) {
        if (input[i] === '\\') i++
      }
    } else if (char === '{' || char === '[') depth++
    else if (char === '}' || char === ']') depth--
    else if (char === ':' && depth === rowDepth) keys.add(JSON.parse(input.slice(stringStart, i)))
  }
  return JSON.stringify([...keys], null, 2)
}

// Split on the original URL delimiters. An encoded '&', '#' or '+' belongs
// to a field and must not become a separator, fragment or space.
export function urlQuery(input: string) {
  const [source] = input.trim().split('#', 1)
  if (/^[^/?=]*=/.test(source)) return source
  const mark = source.indexOf('?')
  return mark < 0 ? '' : source.slice(mark + 1)
}

function decodeField(text: string) {
  try {
    return decodeURIComponent(text.replace(/\+/g, ' '))
  } catch {
    throw new Error('URL 参数编码无效，请检查百分号转义')
  }
}

export function queryJson(input: string) {
  const params: Record<string, string | string[]> = Object.create(null)
  for (const pair of urlQuery(input).split('&')) {
    if (!pair) continue
    const equal = pair.indexOf('=')
    const key = decodeField(equal < 0 ? pair : pair.slice(0, equal))
    const value = equal < 0 ? '' : decodeField(pair.slice(equal + 1))
    const prior = params[key]
    if (Array.isArray(prior)) prior.push(value)
    else params[key] = prior === undefined ? value : [prior, value]
  }
  if (!Object.keys(params).length) throw new Error('请输入带查询参数的网址或参数串，例如 a=1&b=2')
  return JSON.stringify(params, null, 2)
}

const escapeChars: Record<string, string> = {
  '&': '&amp;',
  '<': '&lt;',
  '>': '&gt;',
  '"': '&quot;',
  "'": '&#39;',
}
const entities: Record<string, string> = {
  amp: '&',
  lt: '<',
  gt: '>',
  quot: '"',
  apos: "'",
  nbsp: '\u00a0',
  copy: '©',
  reg: '®',
  AMP: '&',
  LT: '<',
  GT: '>',
  QUOT: '"',
  COPY: '©',
  REG: '®',
  hellip: '…',
  mdash: '—',
  ndash: '–',
  middot: '·',
  times: '×',
  euro: '€',
  yen: '¥',
  trade: '™',
}

// Decode just one layer of text, leaving unrecognized entities intact.
export function unescapeHtml(input: string) {
  return input.replace(/&(#(?:x[\da-f]+|\d+)|[a-z]+);/gi, (token, name: string) => {
    if (name[0] !== '#') return Object.hasOwn(entities, name) ? entities[name] : token
    const point = name[1].toLowerCase() === 'x' ? parseInt(name.slice(2), 16) : Number(name.slice(1))
    if (!point || point > 0x10ffff || (point >= 0xd800 && point <= 0xdfff)) return token
    return String.fromCodePoint(point)
  })
}

export function stats(input: string) {
  let count = 0
  let visible = 0
  for (const char of input) {
    count++
    if (!/\s/.test(char)) visible++
  }
  return [
    '字符数 ' + count,
    '非空白字符 ' + visible,
    '行数 ' + lines(input).length,
    'UTF-8 字节数 ' + new TextEncoder().encode(input).length,
  ].join('\n')
}

export const extras: {
  id: 'text' | 'json' | 'url' | 'base64'
  label: string
  transform: (input: string, indent?: string) => string
}[] = [
  { id: 'json', label: 'JSON 字符串转义', transform: (s) => JSON.stringify(s) },
  { id: 'json', label: 'JSON 字符串还原', transform: unescapeJson },
  { id: 'json', label: 'JSON 键名列表', transform: jsonKeys },
  { id: 'json', label: 'JSON 键名排序', transform: sortJson },
  { id: 'text', label: 'HTML 实体转义', transform: (s) => s.replace(/[&<>"']/g, (c) => escapeChars[c]) },
  {
    id: 'text',
    label: '去除每行首尾空格',
    transform: (s) => changeLines(s, rows => rows.map(line => line.trim())),
  },
  { id: 'text', label: '行倒序', transform: (s) => changeLines(s, rows => rows.reverse()) },
  {
    id: 'text',
    label: '行编号',
    transform: (s) => changeLines(s, rows => rows.map((line, i) => i + 1 + '. ' + line)),
  },
  { id: 'text', label: '逗号分隔转多行', transform: (s) => s.split(/[,，]/).join(firstLineEnd(s)) },
  { id: 'text', label: '多行转逗号分隔', transform: (s) => lines(s).join(',') },
]
