// This viewer only decodes public JSON. It never resolves URLs or keys, reads
// signature bytes or makes an authentication decision from any claim.
function compact(input: string) {
  return input.trim().replace(/^(?:Authorization[ \t]*:[ \t]*)?Bearer[ \t]+/i, '')
}

function decode(part: string) {
  if (!/^[\w-]+$/.test(part) || part.length % 4 === 1) return
  try {
    const raw = atob(part.replace(/-/g, '+').replace(/_/g, '/'))
    const bytes = new Uint8Array(raw.length)
    for (let i = 0; i < raw.length; i++) bytes[i] = raw.charCodeAt(i)
    const source = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(bytes)
    const fields = JSON.parse(source)
    if (fields && typeof fields === 'object' && !Array.isArray(fields))
      return { source, fields: fields as Record<string, unknown> }
  } catch {
    // Native parsing messages can include parts of the supplied token.
  }
}

// Detect the envelope, including unsupported encrypted tokens. Route these
// away from ordinary quick-window history even when a segment is malformed.
export function looksLikeJwt(input: string): boolean {
  const value = compact(input)
  // This also runs for ordinary drafts, including large JSON and XML files.
  if (!/^[\w-]/.test(value)) return false
  const end = value.indexOf('.')
  if (end < 1 || value.indexOf('.', end + 1) === -1) return false
  const header = decode(value.slice(0, end))?.fields
  return !!header && (typeof header.alg === 'string' || header.typ === 'JWT' || 'enc' in header) && !/\s/.test(value)
}

export type JwtTimes = { iat?: number; nbf?: number; exp?: number }
type Result = { error: string } | { header: string; payload: string; times: JwtTimes }

export function readJwt(input: string): Result {
  const token = compact(input)
  const parts = token.split('.', 6)
  const encrypted = '不支持加密令牌（JWE），只能读取未加密的 JWT。'
  if (parts.length === 5) return { error: encrypted }
  if (parts.length !== 3) return { error: 'JWT 应为以英文句点分隔的三段内容。' }
  const [head, body, signature] = parts
  const header = decode(head)
  if (!header) return { error: 'Header 无法解析，请检查 Base64URL 和 JSON 格式。' }
  const { alg, b64 } = header.fields
  if ('enc' in header.fields) return { error: encrypted }
  if (typeof alg !== 'string' || !alg.trim()) return { error: 'Header 缺少有效的 alg 字段。' }
  if (b64 === false) return { error: '不支持未经 Base64URL 编码的 Payload。' }
  if (alg === 'none' ? !!signature : !/^[\w-]+$/.test(signature))
    return { error: 'JWT 的第三段格式不正确。' }
  const payload = decode(body)
  if (!payload) return { error: 'Payload 无法解析，请检查 Base64URL 和 JSON 格式。' }
  const times: JwtTimes = {}
  for (const key of ['iat', 'nbf', 'exp'] as const) {
    const value = payload.fields[key]
    if (value === undefined) continue
    if (typeof value !== 'number' || !Number.isFinite(new Date(value * 1000).getTime()))
      return { error: 'Payload 的 ' + key + ' 应为以秒为单位的 Unix 时间戳。' }
    times[key] = value * 1000
  }
  // Return the original JSON, not a re-serialization of rounded JS numbers.
  return { header: header.source, payload: payload.source, times }
}

export function jwtTimeStatus({ nbf, exp, iat }: JwtTimes, now: number) {
  if (exp !== undefined && ((nbf !== undefined && nbf >= exp) || (iat !== undefined && iat > exp)))
    return '时间范围异常'
  if (exp !== undefined && now >= exp) return '已过期'
  if (nbf !== undefined && now < nbf) return '尚未生效'
  return exp === undefined ? '未设置过期时间' : '未过期'
}
