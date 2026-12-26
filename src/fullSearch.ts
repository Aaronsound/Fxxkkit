// Search the unmodified source. Keep offsets in UTF-16, including CRLF, so a
// match that starts on one page and ends on another is still a single edit.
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

// The regexp runs in a cancellable worker. Keep only the current hit and the
// previous offset, even for files with millions of matches.
export function searchSource(job: SearchJob): SearchResult {
  const { text, query, position, sensitive, word, regexp, replace } = job
  const escaped = regexp ? query : query.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
  const letter = '[\\p{L}\\p{N}\\p{M}_]'
  const pattern = word ? '(?<!' + letter + ')(?:' + escaped + ')(?!' + letter + ')' : escaped
  let expression: RegExp
  try {
    expression = new RegExp(pattern, sensitive ? 'gmu' : 'gimu')
  } catch {
    throw new Error('正则表达式无效')
  }
  const result: SearchResult = { count: 0, index: 0, previous: -1 }
  let last = -1, copied = 0, output = ''
  let first: SearchResult['match']
  for (const hit of text.matchAll(expression)) {
    const offset = hit.index!, length = hit[0].length
    if (!result.count) first = { offset, length }
    result.count++
    if (!result.match && offset >= position) {
      result.match = { offset, length }
      result.index = result.count
      result.previous = last
    }
    last = offset
    if (!replace || (!replace.all && offset !== position)) continue
    const insert = !regexp ? replace.value : replace.value.replace(/\$(\$|&|[1-9]\d?)/g, (token, key) =>
      key === '$' ? '$' : key === '&' ? hit[0] : Number(key) < hit.length ? hit[Number(key)] ?? '' : token)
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
