// Offsets and lengths sent to the editor always address the original source.
export type SearchJob = {
  kind: 'search'
  text: string
  query: string
  position: number
  sensitive: boolean
  word: boolean
  regexp: boolean
  replace?: { all: boolean; value: string; limit: number }
}
export type SearchResult = {
  count: number
  index: number
  previous: number
  match?: { offset: number; length: number }
  changed?: string
  resume?: number
}

// Match CodeMirror's one character per line ending. JavaScript multiline
// anchors on raw CRLF would also match between the CR and LF. Index only
// the removed CRs so captures, including lookarounds, can refer back to the
// exact original ranges even in files that mix line endings.
function logicalLines(text: string) {
  const source = text.replace(/\r\n?/g, '\n')
  const breaks = new Uint32Array(text.length - source.length)
  for (let i = 0, at = 0; i < breaks.length; i++) {
    at = text.indexOf('\r\n', at)
    breaks[i] = at - i
    at += 2
  }
  function original(pos: number) {
    let lo = 0, hi = breaks.length
    while (lo < hi) {
      const mid = (lo + hi) >>> 1
      if (breaks[mid] < pos) lo = mid + 1
      else hi = mid
    }
    return pos + lo
  }
  return { source, original }
}

// The regexp runs in a cancellable worker. Keep only the current hit and the
// previous offset, even for files with millions of matches.
export function searchSource(job: SearchJob): SearchResult {
  const { text, query, position, sensitive, word, regexp, replace } = job
  // An explicit \r means the expression is addressing raw file separators.
  // In particular \r\n should still distinguish CRLF from LF in a mixed file.
  const rawCR = regexp && /(?:^|[^\\])(?:\\\\)*\\r/.test(query)
  const lines = regexp && !rawCR && text.includes('\r') ? logicalLines(text) : undefined
  const original = lines?.original ?? ((pos: number) => pos)
  const eol = /\r\n?|\n/.exec(text)?.[0] ?? '\n'
  const replacement = regexp && replace ? replace.value
    .replace(/\\([nrt\\])/g, (_, c: string) => c === 'n' ? '\n' : c === 'r' ? '\r' : c === 't' ? '\t' : '\\')
    .replace(/\r\n?|\n/g, eol) : replace?.value ?? ''
  const escaped = regexp ? query : query.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
  const letter = '[\\p{L}\\p{N}\\p{M}_]'
  const pattern = word ? '(?<!' + letter + ')(?:' + escaped + ')(?!' + letter + ')' : escaped
  let expression: RegExp
  try {
    const indices = lines && replace && /\$\d/.test(replacement)
    expression = new RegExp(pattern, (sensitive ? 'gmu' : 'gimu') + (indices ? 'd' : ''))
  } catch {
    throw new Error('正则表达式无效')
  }
  const result: SearchResult = { count: 0, index: 0, previous: -1 }
  let last = -1, copied = 0, output = ''
  let first: SearchResult['match']
  for (const hit of (lines?.source ?? text).matchAll(expression)) {
    const offset = original(hit.index!), length = original(hit.index! + hit[0].length) - offset
    if (rawCR && !length && text[offset - 1] === '\r' && text[offset] === '\n') continue
    if (!result.count) first = { offset, length }
    result.count++
    if (!result.match && offset >= position) {
      result.match = { offset, length }
      result.index = result.count
      result.previous = last
    }
    last = offset
    if (!replace || (!replace.all && offset !== position)) continue
    const insert = !regexp ? replacement : replacement.replace(/\$(\$|&|[1-9]\d?)/g, (token, key) => {
      if (key === '$') return '$'
      if (key === '&') return text.slice(offset, offset + length)
      const group = Number(key)
      if (group >= hit.length) return token
      const range = hit.indices?.[group]
      return range ? text.slice(original(range[0]), original(range[1])) : hit[group] ?? ''
    })
    if (output.length + offset - copied + insert.length > replace.limit) throw new Error('替换后的文本过大，请缩小替换范围')
    output += text.slice(copied, offset) + insert
    copied = offset + length
    if (!replace.all) {
      result.resume = offset + insert.length + (length ? 0 : 1)
      break
    }
  }
  if (!result.match && first) {
    result.match = first
    result.index = 1
  }
  if (result.previous < 0) result.previous = last
  if (replace) {
    if (output.length + text.length - copied > replace.limit) throw new Error('替换后的文本过大，请缩小替换范围')
    result.changed = output + text.slice(copied)
  }
  return result
}
