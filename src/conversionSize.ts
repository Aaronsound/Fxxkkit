// These estimates only choose where to run. Parsing, validation and hard
// output limits always stay with the converter, including for invalid input.
export function expandsTable(input: string, toCsv: boolean, limit: number) {
  if (toCsv) {
    // Empty cells of a sparse table can dwarf the input. Stop as soon as
    // the union of top-level column names × row count crosses the budget.
    const keys = new Set<string>()
    let depth = 0, rows = 0
    for (let i = 0; i < input.length; i++) {
      const char = input[i]
      if (char === '"') {
        const start = i
        while (++i < input.length && input[i] !== '"') if (input[i] === '\\') i++
        if (depth !== 2) continue
        let j = i + 1
        while (j < input.length && input.charCodeAt(j) <= 32) j++
        if (input[j] !== ':') continue
        keys.add(input.slice(start, i + 1))
      } else if (char === '[' || char === '{') {
        if (++depth !== 2) continue
        rows++
      } else if (char === ']' || char === '}') depth--
      else continue
      if (rows * keys.size + input.length >= limit) return true
    }
    return false
  }

  // CSV repeats its header for every JSON object. Treat doubled quotes
  // as two toggles, and skip CRLF and line breaks inside quoted cells.
  let quoted = false, columns = 1, perRow = 0, size = input.length
  for (let i = 0; i < input.length; i++) {
    const char = input[i]
    if (char === '"') quoted = !quoted
    if (quoted) continue
    if (!perRow && char === ',') columns++
    if (char !== '\n' && char !== '\r') continue
    if (!perRow) perRow = i + columns * 10 + 8
    if ((size += perRow) >= limit) return true
    if (char === '\r' && input[i + 1] === '\n') i++
  }
  return false
}

export function expandsXml(input: string, indent: string, limit: number) {
  let size = input.length, depth = 0
  // A literal ">" in an attribute is valid and doesn't end the tag.
  // Skip CDATA and comments, which may contain whole XML examples.
  for (let start = input.indexOf('<'); start >= 0; start = input.indexOf('<', start + 1)) {
    const next = input[start + 1]
    const terminator = next === '?' ? '?>' : input.startsWith('<!--', start) ? '-->' :
      input.startsWith('<![CDATA[', start) ? ']]>' : ''
    if (terminator) {
      const end = input.indexOf(terminator, start + 2)
      if (end < 0) break
      start = end + terminator.length - 1
      continue
    }
    let end = start + 1
    while (end < input.length && input[end] !== '>') {
      if (input[end] === '"' || input[end] === "'") {
        end = input.indexOf(input[end], end + 1)
        if (end < 0) return true
      }
      end++
    }
    if (end >= input.length) break
    if (next === '/') depth = Math.max(0, depth - 1)
    size += 1 + depth * indent.length
    if (size >= limit) return true
    if (next !== '/' && next !== '!' && input[end - 1] !== '/') depth++
    start = end
  }
  return false
}
