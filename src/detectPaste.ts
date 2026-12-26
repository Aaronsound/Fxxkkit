import { convertTime, hasMicros, timestampUnit } from './time'
import { unescapeHtml, unescapeJson } from './extraActions'
import { base64, detectStructuredFormat, readCsv } from './transforms'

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

export function detectPaste(text: string) {
  const source = text.trim()
  if (!source) return
  // Prefer the outer document over any encoded values in its contents.
  if (/^[{\[<"]/.test(source)) {
    const outer = detectStructuredFormat(text)
    if (outer) return outer
    // Decode one layer only. A valid outer document always wins, including
    // documents containing embedded JSON strings and escaped field values.
    if (looksLikeEscapedJson(source)) {
      try {
        const decoded = unescapeJson(source)
        if (/^\s*[{\[]/.test(decoded) && detectStructuredFormat(decoded) === 'json') return 'escapedJson'
      } catch { /* Incomplete pasted text is not enough to pick an operation. */ }
    }
    if (!source.startsWith('"')) return
  }
  if (/^#{1,6}[ \t]+\S/.test(source) || /^(```|~~~)[^\r\n]*\r?\n[\s\S]*\n\1$/.test(source)) {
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

  try {
    if (source.includes(',') && /[\r\n]/.test(source)) {
      const { keys, rows } = readCsv(text)
      if (keys.length > 1 && rows.length && keys.some((key) => /\p{L}/u.test(key))) return 'csv'
      return
    }
    if (source.includes('%') && !/\s/.test(source)) {
      if (decodeURIComponent(source) !== source) return 'encodedUrl'
    }
    if (source.includes('&') && unescapeHtml(source) !== source) return 'htmlEntities'
    if (/^https?:\/\/\S+$/i.test(source) && new URL(source).hostname) return 'url'
    if (/^\??[^\s?&#=]+=[^\s&#]*(?:&[^\s?&#=]+=[^\s&#]*)+$/.test(source)) return 'query'
    if (/\\u[\da-fA-F]{4}/.test(source) && !/\\u(?![\da-fA-F]{4})/.test(source)) return 'unicode'
    if (isBase64Text(source)) return 'base64'
  } catch {
    // A failed parse is inconclusive. Keep the current action and the original input.
    return
  }
}

export type PasteKind = NonNullable<ReturnType<typeof detectPaste>>
