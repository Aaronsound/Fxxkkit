export function firstLineEnd(input: string) {
  return /\r\n?|\n/.exec(input)?.[0] ?? '\n'
}

// Both textarea and CodeMirror count a CRLF pair as one character.
export function fileOffset(value: string, offset: number) {
  let at = value.indexOf('\r\n')
  while (at >= 0 && at < offset) {
    offset++
    at = value.indexOf('\r\n', at + 2)
  }
  return offset
}

// The last terminator belongs to the document. It is not a blank record
// to move, number or deduplicate. Interior blank lines are real records.
export function lines(input: string) {
  const rows = input.split(/\r\n?|\n/)
  if (rows.at(-1) === '') rows.pop()
  return rows
}

export function changeLines(input: string, change: (rows: string[]) => string[]) {
  const rows = change(lines(input))
  if (!rows.length) return ''
  const end = /(?:\r\n?|\n)$/.exec(input)?.[0] ?? ''
  // Keep separators in their original positions even in mixed files.
  if (input.includes('\r') && input.includes('\n') && /\r(?!\n)|(?<!\r)\n/.test(input)) {
    const breaks = /\r\n?|\n/g
    for (let i = 0; i < rows.length - 1; i++) rows[i] += breaks.exec(input)?.[0] ?? '\n'
    return rows.join('') + end
  }
  return rows.join(firstLineEnd(input)) + end
}
