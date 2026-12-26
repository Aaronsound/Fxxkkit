// A copied document may include whitespace before its byte order mark.
function stripBom(text: string) {
  return text.replace(/^\s*\uFEFF/, '')
}

function readJson(text: string): unknown {
  try {
    return JSON.parse(stripBom(text))
  } catch (error) {
    const message = error instanceof Error ? error.message : ''
    let position = Number(message.match(/position (\d+)/)?.[1])
    if (message.includes('Unexpected end of JSON')) position = text.length
    const token = message.match(/Unexpected token '(.)'/)?.[1]
    if (token && text.indexOf(token) === text.lastIndexOf(token)) position = text.indexOf(token)
    if (position >= 0) {
      const lines = text.slice(0, position).split(/\r\n?|\n/)
      const column = lines[lines.length - 1].length + 1
      throw new Error('JSON 格式错误，第 ' + lines.length + ' 行，第 ' + column + ' 列')
    }
    throw new Error('JSON 格式错误，请检查引号、逗号和括号')
  }
}

// Only tokenize validated JSON. Quoted strings stay intact, including escaped quotes.
function jsonTokens(text: string) {
  return text.match(/"(?:[^"\\]|\\.)*"|[{}\[\],:]|[^\s{}\[\],:"]+/g) ?? []
}

export function formatJson(text: string, indent: string): string {
  readJson(text)
  // Reformat the source tokens so duplicate keys and numeric literals survive unchanged.
  const tokens = jsonTokens(text)
  let depth = 0
  const newline = () => (indent ? '\n' + indent.repeat(depth) : '')
  return tokens
    .map((token, index) => {
      if (token === '{' || token === '[') {
        depth++
        const next = tokens[index + 1]
        return next === '}' || next === ']' ? token : token + newline()
      }
      if (token === '}' || token === ']') {
        depth--
        const last = tokens[index - 1]
        return last === '{' || last === '[' ? token : newline() + token
      }
      if (token === ':') return indent ? ': ' : ':'
      if (token === ',') return ',' + newline()
      return token
    })
    .join('')
}

function readXml(text: string) {
  const source = stripBom(text).replace(/^\s+(?=<\?xml\s)/, '')
  const doc = new DOMParser().parseFromString(source, 'application/xml')
  const error = doc.querySelector('parsererror')
  if (
    error?.namespaceURI?.endsWith('/parsererror.xml') ||
    error?.namespaceURI === 'http://www.w3.org/1999/xhtml'
  ) {
    const location = error.textContent?.match(/(?:line (\d+).*?column (\d+)|(\d+):(\d+):)/i)
    if (location) {
      const line = location[1] ?? location[3]
      const column = location[2] ?? location[4]
      throw new Error('XML 格式错误，第 ' + line + ' 行，第 ' + column + ' 列')
    }
    throw new Error('XML 格式错误，请检查标签和属性')
  }
  return doc
}

export function detectStructuredFormat(text: string): 'json' | 'xml' | undefined {
  const source = text.trim()
  try {
    // Scalars are ambiguous here, especially timestamps and other numeric inputs.
    if (source.startsWith('{') || source.startsWith('[')) {
      readJson(text)
      return 'json'
    }
    if (source.startsWith('<') && source.endsWith('>')) {
      const doc = readXml(text)
      if (doc.documentElement.localName.toLowerCase() !== 'html') return 'xml'
    }
  } catch {
    // Leave invalid or incomplete input for the user's chosen operation.
    return undefined
  }
}

export function formatXml(text: string, indent: string): string {
  const doc = readXml(text)

  function reflow(element: Element, depth: number) {
    if (!element.childNodes.length || element.getAttribute('xml:space') === 'preserve') return
    const children = Array.from(element.childNodes)
    // Whitespace in mixed content, CDATA, and text-only elements can be significant.
    if (children.every((node) => node.nodeType === node.TEXT_NODE)) return
    const hasContent = children.some(
      (node) =>
        node.nodeType === node.CDATA_SECTION_NODE ||
        (node.nodeType === node.TEXT_NODE && /[^\t\r\n ]/.test(node.nodeValue ?? '')),
    )
    if (hasContent) return
    for (const node of children) {
      if (node.nodeType === node.TEXT_NODE) {
        node.remove()
        continue
      }
      if (indent) node.before('\n' + indent.repeat(depth + 1))
      if (node.nodeType === node.ELEMENT_NODE) reflow(node as Element, depth + 1)
    }
    if (indent) element.append('\n' + indent.repeat(depth))
  }

  reflow(doc.documentElement, 0)
  const serializer = new XMLSerializer()
  const parts = Array.from(doc.childNodes, (node) => serializer.serializeToString(node))
  const declaration = text.match(/^\s*(<\?xml\s[\s\S]*?\?>)/)?.[1]
  if (declaration) parts.unshift(declaration)
  return parts.join(indent ? '\n' : '')
}

export function base64(text: string, decode: boolean): string {
  if (decode) {
    let binary: string
    try {
      binary = atob(text.replace(/\s/g, '').replace(/-/g, '+').replace(/_/g, '/'))
    } catch {
      throw new Error('Base64 格式错误，请检查字符和末尾填充')
    }
    const bytes = new Uint8Array(binary.length)
    for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i)
    try {
      return new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(bytes)
    } catch {
      throw new Error('解码结果不是有效的 UTF-8 文本')
    }
  }
  const bytes = new TextEncoder().encode(text)
  let encoded = ''
  // Encode in multiples of three bytes to keep padding at the very end.
  const chunkSize = 3 * 8192
  for (let i = 0; i < bytes.length; i += chunkSize) {
    encoded += btoa(String.fromCharCode(...bytes.subarray(i, i + chunkSize)))
  }
  return encoded
}

export function unicode(text: string, decode: boolean): string {
  if (decode) {
    if (/\\u(?![0-9a-fA-F]{4})/.test(text)) throw new Error('每个 \\u 后需跟四位十六进制数')
    return text.replace(/\\u([0-9a-fA-F]{4})/g, (_, hex) => String.fromCharCode(parseInt(hex, 16)))
  }
  const parts: string[] = []
  for (let i = 0; i < text.length; i += 8192) {
    let chunk = ''
    const end = Math.min(i + 8192, text.length)
    for (let j = i; j < end; j++) chunk += '\\u' + text.charCodeAt(j).toString(16).padStart(4, '0')
    parts.push(chunk)
  }
  return parts.join('')
}

function readRows(text: string): string[][] {
  const rows: string[][] = []
  let row: string[] = []
  let value = ''
  let quoted = false
  let closed = false
  for (let i = 0; i < text.length; i++) {
    const char = text[i]
    if (quoted) {
      if (char !== '"') value += char
      else if (text[i + 1] === '"') {
        value += '"'
        i++
      } else {
        quoted = false
        closed = true
      }
    } else if (char === ',' || char === '\n' || char === '\r') {
      row.push(value)
      value = ''
      closed = false
      if (char !== ',') {
        rows.push(row)
        row = []
        if (char === '\r' && text[i + 1] === '\n') i++
      }
    } else if (closed || (char === '"' && value)) {
      throw new Error('CSV 第 ' + (rows.length + 1) + ' 条记录的引号位置错误')
    } else if (char === '"') quoted = true
    else value += char
  }
  if (quoted) throw new Error('CSV 存在未闭合的引号')
  if (row.length || value || closed) rows.push([...row, value])
  return rows
}

function csvCell(text: string): string {
  return /[",\r\n]/.test(text) ? '"' + text.replace(/"/g, '""') + '"' : text
}

export function readCsv(text: string) {
  const [keys, ...rows] = readRows(text.replace(/^\uFEFF/, ''))
  if (!keys || keys.some((key) => !key.trim())) throw new Error('请在 CSV 首行填写列名')
  if (new Set(keys).size !== keys.length) throw new Error('CSV 列名不能重复')
  const mismatch = rows.findIndex((row) => row.length !== keys.length)
  if (mismatch !== -1) throw new Error('CSV 第 ' + (mismatch + 2) + ' 条记录的列数与表头不符')
  return { keys, rows }
}

function jsonCsvRows(text: string): Record<string, string>[] {
  const rows = readJson(text)
  if (
    !Array.isArray(rows) ||
    !rows.length ||
    rows.some((row) => !row || typeof row !== 'object' || Array.isArray(row))
  ) {
    throw new Error('请输入非空的 JSON 对象数组')
  }

  // JSON.parse validates the shape, but its numbers can already be rounded. Read each
  // cell from the original tokens, consuming nested objects and arrays as one value.
  const tokens = jsonTokens(text)
  const fields = new Set<string>()
  let row = -1
  for (let i = 0; i < tokens.length; i++) {
    if (tokens[i] === '{') {
      row++
      fields.clear()
    }
    if (tokens[i] !== ':') continue
    const key = JSON.parse(tokens[i - 1])
    // Compare decoded keys before writing the cell. JSON.parse has already collapsed duplicates.
    if (fields.has(key))
      throw new Error('JSON 第 ' + (row + 1) + ' 条记录中字段 ' + JSON.stringify(key) + ' 重复，请先修改字段名')
    fields.add(key)
    const value = tokens[++i]
    if (value === '{' || value === '[') {
      const start = i
      let depth = 1
      while (depth > 0) {
        const token = tokens[++i]
        if (token === '{' || token === '[') depth++
        if (token === '}' || token === ']') depth--
      }
      rows[row][key] = tokens.slice(start, i + 1).join('')
    } else {
      rows[row][key] = value === 'null' ? '' : value.startsWith('"') ? JSON.parse(value) : value
    }
  }
  return rows
}

export function csv(text: string, toJson: boolean): string {
  if (toJson) {
    const { keys, rows } = readCsv(text)
    // A long repeated header can expand a small CSV to gigabytes of JSON.
    if (keys.reduce((length, key) => length + key.length + 10, 0) * rows.length > 48 * 1024 * 1024)
      throw new Error('转换结果过大，请将表格分段处理')
    const objects = rows.map((row) => Object.fromEntries(keys.map((key, i) => [key, row[i]])))
    return JSON.stringify(objects, null, 2)
  }
  const rows = jsonCsvRows(text)
  const keys = Array.from(new Set(rows.flatMap((row) => Object.keys(row))))
  if (!keys.length) throw new Error('数组中没有可转换的字段')
  if (rows.length * keys.length > 48 * 1024 * 1024) throw new Error('转换结果过大，请缩小表格范围')
  const lines = rows.map((row) => {
    const line = keys.map((key) => csvCell(Object.hasOwn(row, key) ? row[key] : '')).join(',')
    // A single empty cell at EOF would otherwise look like a trailing line break.
    return line || '""'
  })
  return [keys.map(csvCell).join(','), ...lines].join('\n')
}
