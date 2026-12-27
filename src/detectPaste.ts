import { convertTime, hasMicros, timestampUnit } from './time'
import { unescapeHtml, unescapeJson, urlQuery } from './extraActions'
import { base64, detectStructuredFormat, readCsv } from './transforms'
import { looksLikeSql } from './detectSql'

// Match the UTF-8 decoder, including URL-safe and line-wrapped Base64. Checking the
// alphabet alone would also match ordinary words, identifiers and binary data.
function isBase64Text(source: string) {
  const encoded = source
    .replace(/[\r\n]/g, '')
    .replace(/-/g, '+')
    .replace(/_/g, '/')
  // Short words such as "blog" can round-trip to printable text by coincidence.
  if (encoded.length < 4 || /^[a-z]{4,8}$/.test(encoded)) return false
  if (!/^[a-zA-Z0-9+/]+={0,2}$/.test(encoded)) return false
  const decoded = base64(encoded, true)
  if (!decoded.trim() || /[\x00-\x08\x0b\x0c\x0e-\x1f\x7f-\x9f]/.test(decoded)) return false
  const canonical = base64(decoded, false)
  return encoded === canonical || encoded === canonical.replace(/=+$/, '')
}

// A cheap prefilter for known JSON files and the workspace JSON editor.
// Smart selection still requires a successful parse below.
export function looksLikeEscapedJson(text: string) {
  return /^\s*"/.test(text) || (/^\s*[{\[]/.test(text) && text.includes('\\"'))
}

// Decode exactly one layer. Keep the original tokens (including large numbers)
// and never unwrap strings embedded inside an already valid document.
export function restoredJson(text: string) {
  if (looksLikeEscapedJson(text)) {
    try {
      const decoded = unescapeJson(text)
      if (decoded !== text && /^\s*[{\[]/.test(decoded) && detectStructuredFormat(decoded) === 'json') return decoded
    } catch { /* Still editing, or not an encoded document. */ }
  }
  return ''
}

export function detectPaste(text: string) {
  const source = text.trim()
  if (!source) return
  // Prefer the outer document over any encoded values in its contents.
  if (/^[{\[<"]/.test(source)) {
    const outer = detectStructuredFormat(text)
    if (outer) return outer
    if (restoredJson(source)) return 'escapedJson'
    if (!source.startsWith('"')) return
  }
  if (/^#{1,6}[ \t]+\S/.test(source) || /^(```|~~~)[^\r\n]*\r?\n[\s\S]*\n\1$/.test(source) ||
      /^(?: {0,3}>)* {0,3}(?:[-*+]|\d{1,9}[.)])[ \t]+\[[ xX]\](?=[ \t]|$)/m.test(source)) {
    return 'markdown'
  }
  if (/^\d+$/.test(source)) return timestampUnit(source)?.stamp
  if (/^\d{4}-\d\d-\d\d[T ]/.test(source)) {
    const data = convertTime(source, true, 'ms')
    if (!data.error) return hasMicros(data.utc) ? 'dateUs' : source.includes('.') ? 'dateMs' : 'date'
    return
  }
  if (/^[+-]?0x[\da-f]+$/i.test(source)) return 'hex'
  if (/^[+-]?0b[01]+$/i.test(source)) return 'binary'
  if (/^[+-]?0o[0-7]+$/i.test(source)) return 'octal'
  if (looksLikeSql(source)) return 'sql'

  try {
    if (source.includes(',') && /[\r\n]/.test(source)) {
      const { keys, rows } = readCsv(text)
      if (keys.length > 1 && rows.length && keys.some((key) => /\p{L}/u.test(key))) return 'csv'
      return
    }
    // A leading '?' disambiguates a single parameter from an assignment or
    // padded Base64. Inspect delimiters before decoding any escaped values.
    if (source.startsWith('?')) {
      const query = urlQuery(source)
      if (!/^[^\s?&=]+=[^\s&]*(?:&[^\s?&=]+(?:=[^\s&]*)?)*&?$/.test(query)) return
      if (query.includes('%')) decodeURIComponent(query)
      if (query.includes('&') && unescapeHtml(query) !== query) return 'htmlEntities'
      return 'query'
    }
    if (source.includes('%') && !/\s/.test(source)) {
      if (decodeURIComponent(source) !== source) return 'encodedUrl'
    }
    if (source.includes('&') && unescapeHtml(source) !== source) return 'htmlEntities'
    if (/^https?:\/\/\S+$/i.test(source) && new URL(source).hostname) return 'url'
    if (/^[^\s?&#=]+=[^\s&#]*(?:&[^\s?&#=]+=[^\s&#]*)+(?:#\S*)?$/.test(source)) return 'query'
    if (/\\u[\da-fA-F]{4}/.test(source) && !/\\u(?![\da-fA-F]{4})/.test(source)) return 'unicode'
    if (isBase64Text(source)) return 'base64'
  } catch {
    // A failed parse is inconclusive. Keep the current action and the original input.
    return
  }
}

export type PasteKind = NonNullable<ReturnType<typeof detectPaste>>
