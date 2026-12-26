import { largeJson } from './largeTransforms'

// Validate first, then reorder only the key/value pairs. Sorting a JS object would
// collapse repeated keys, reorder integer keys and round high-precision numbers.
export function sortJson(input: string, indent = '  '): string {
  const source = largeJson(input, '')
  let pos = 0

  function quoted() {
    const start = pos++
    while (source[pos] !== '"') {
      if (source[pos] === '\\') pos++
      pos++
    }
    return source.slice(start, ++pos)
  }

  function value(): string {
    const start = pos
    if (source[pos] === '"') return quoted()
    if (source[pos] === '{') {
      pos++
      const pairs: { name: string; source: string }[] = []
      while (source[pos] !== '}') {
        const key = quoted()
        pos++ // colon
        pairs.push({ name: JSON.parse(key), source: key + ':' + value() })
        if (source[pos] === ',') pos++
      }
      pos++
      pairs.sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0))
      return '{' + pairs.map((pair) => pair.source).join(',') + '}'
    }
    if (source[pos] === '[') {
      pos++
      // Append incrementally to avoid allocating one array slot per scalar.
      let result = '['
      while (source[pos] !== ']') {
        result += value()
        if (source[pos] === ',') result += source[pos++]
      }
      pos++
      return result + ']'
    }
    while (pos < source.length && !',}]'.includes(source[pos])) pos++
    return source.slice(start, pos)
  }

  const sorted = value()
  return indent ? largeJson(sorted, indent) : sorted
}
