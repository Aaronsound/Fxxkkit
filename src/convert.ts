import { largeJson, largeXml } from './largeTransforms'
import { sortJson } from './sortJson'
import { jsonModes, runJsonSteps } from './jsonChain'
import type { Draft, ToolId } from './catalog'
import { base64, csv, formatJson, unicode } from './transforms'
import { changeLines } from './textLines'
import { queryJson, stats, unescapeHtml } from './extraActions'

export const hashes = ['SHA-256', 'SHA-384', 'SHA-512']

function changeBase(text: string, from: number, to: number) {
  const prefix = new Map([
    [2, '0b'],
    [8, '0o'],
    [10, ''],
    [16, '0x'],
  ]).get(from)!
  const input = text.trim().toLowerCase()
  const sign = input.startsWith('-') ? '-' : ''
  let digits = input.replace(/^[-+]/, '')
  if (digits.startsWith(prefix)) digits = digits.slice(prefix.length)
  if (!digits || [...digits].some((c) => !'0123456789abcdef'.slice(0, from).includes(c))) {
    throw new Error('请输入有效的 ' + from + ' 进制整数')
  }
  const number = BigInt(prefix + digits)
  return (number ? sign : '') + number.toString(to).toUpperCase()
}

export async function convert(id: ToolId, draft: Draft, indent: string): Promise<string> {
  const { input, mode } = draft
  if (!input) return ''
  if (draft.jsonSteps?.length) return runJsonSteps(input, draft.jsonSteps, indent)
  const decode = mode === 1
  switch (id) {
    case 'xml':
      // Use the same source-preserving formatter as the worker. DOM serialization
      // loses the distinction between a character reference and indentation.
      return largeXml(input, mode ? '' : indent)
    case 'json':
      // Older saved drafts can have a selected operation but no recipe.
      if (jsonModes[mode] === '转义' || jsonModes[mode] === '还原')
        return runJsonSteps(input, [jsonModes[mode]], indent)
      try {
        return mode === 2 ? sortJson(input, indent) : formatJson(input, mode ? '' : indent)
      } catch (error) {
        // Native parser messages vary by engine. Get consistent line/column diagnostics.
        largeJson(input, '')
        throw error
      }
    case 'base64':
      return base64(input, decode)
    case 'unicode':
      return unicode(input, decode)
    case 'url':
      if (mode === 2) return queryJson(input)
      try {
        return decode ? decodeURIComponent(input) : encodeURIComponent(input)
      } catch {
        throw new Error('URL 编码无效，请检查百分号后的字符')
      }
    case 'csv':
      return csv(input, !decode)
    case 'text':
      switch (mode) {
        case 0:
          return changeLines(input, rows => Array.from(new Set(rows)))
        case 1:
          return changeLines(input, rows => rows.sort((a, b) => a.localeCompare(b, 'zh')))
        case 2:
          return input.toUpperCase()
        case 3:
          return input.toLowerCase()
        case 4:
          return changeLines(input, rows => rows.filter(line => line.trim()))
        case 6:
          return stats(input)
        case 7:
          return unescapeHtml(input)
        default:
          return changeLines(input, rows => rows.map(line => line.trim()))
      }
    case 'hash': {
      const bytes = await crypto.subtle.digest(hashes[mode], new TextEncoder().encode(input))
      return Array.from(new Uint8Array(bytes), (n) => n.toString(16).padStart(2, '0')).join('')
    }
    case 'number':
      return changeBase(input, draft.from, draft.to)
    default:
      return input
  }
}
