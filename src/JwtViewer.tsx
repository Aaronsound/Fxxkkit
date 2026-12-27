import { useEffect, useMemo, useRef, useState } from 'react'
import { Check, Clock3, Copy, ShieldAlert } from 'lucide-react'
import { jwtTimeStatus, readJwt, type JwtTimes } from './jwt'
import { largeJson } from './largeTransforms'
import { Modal } from './ui'
import './jwt.css'

type Props = {
  input?: string
  close: () => void
  copy: (text: string) => Promise<boolean>
}

function parse(text: string) {
  if (!text.trim()) return
  const result = readJwt(text)
  if ('error' in result) return result
  try {
    return {
      header: largeJson(result.header, '  '),
      payload: largeJson(result.payload, '  '),
      times: result.times,
    }
  } catch {
    return { error: 'JSON 层级过深或格式化后内容过大。' }
  }
}

const fields = { iat: '签发时间', nbf: '生效时间', exp: '过期时间' } as const
const local = new Intl.DateTimeFormat('sv-SE', {
  year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit',
  hourCycle: 'h23',
})

function Times({ times }: { times: JwtTimes }) {
  const [, refresh] = useState(0)
  const now = Date.now()
  const status = jwtTimeStatus(times, now)
  useEffect(() => {
    // Wake only at a relevant boundary. Also refresh on return from sleep.
    const next = [times.nbf, times.exp].filter((ms): ms is number => ms !== undefined && ms > now)
    if (!next.length) return
    const wake = () => refresh(n => n + 1)
    const timer = window.setTimeout(wake, Math.min(2_147_483_647, Math.ceil(Math.min(...next) - now)))
    document.addEventListener('visibilitychange', wake)
    return () => {
      clearTimeout(timer)
      document.removeEventListener('visibilitychange', wake)
    }
  }, [times, now])
  return (
    <section className="jwt-times" aria-label="时间信息">
      <div className="jwt-row">
        <strong role="status" data-status={status}><Clock3 size={15} />{status}</strong>
        <span>本地时间 · {local.resolvedOptions().timeZone}</span>
      </div>
      <dl>{(Object.keys(fields) as (keyof JwtTimes)[]).map(key => {
        const ms = times[key]
        return <div key={key}>
          <dt>{fields[key]} <code>{key}</code></dt>
          <dd>{ms === undefined ? '未设置' :
            <time dateTime={new Date(ms).toISOString()} title={new Date(ms).toISOString()}>{local.format(ms)}</time>}
          </dd>
        </div>
      })}</dl>
    </section>
  )
}

// Only color small previews. Use text nodes throughout, including for keys
// and strings that look like markup or links.
function highlight(source: string) {
  if (source.length > 16384) return source
  const tokens = /"(?:[^"\\]|\\.)*"|[-\d][\d.eE+-]*|true|false|null/g
  const parts = []
  let from = 0
  for (const match of source.matchAll(tokens)) {
    const value = match[0]
    const end = match.index! + value.length
    const type = value.startsWith('"') ? source[end] === ':' ? 'key' : 'string' :
      /^[-\d]/.test(value) ? 'num' : 'value'
    parts.push(source.slice(from, match.index), <span key={end} className={'jwt-' + type}>{value}</span>)
    from = end
  }
  parts.push(source.slice(from))
  return parts
}

function JsonBlock({ name, source, copy }: { name: 'Header' | 'Payload'; source: string; copy: Props['copy'] }) {
  const [message, setMessage] = useState('')
  const content = useMemo(() => highlight(source), [source])
  useEffect(() => { setMessage('') }, [source])
  useEffect(() => {
    if (!message) return
    const timer = window.setTimeout(() => setMessage(''), 2000)
    return () => clearTimeout(timer)
  }, [message])
  async function toClipboard() {
    try { setMessage(await copy(source) ? '已复制' : '请手动复制') }
    catch { setMessage('请手动复制') }
  }
  return (
    <section className="jwt-block" aria-label={name}>
      <div className="jwt-row">
        <strong>{name}</strong>
        <button className="subtle" aria-label={'复制 ' + name} onClick={toClipboard}>
          {message === '已复制' ? <Check size={14} /> : <Copy size={14} />}
          <span aria-live="polite">{message || '复制'}</span>
        </button>
      </div>
      <pre aria-label={name + ' JSON'} tabIndex={0}>{content}</pre>
    </section>
  )
}

export default function JwtViewer({ input = '', close, copy }: Props) {
  const [text, setText] = useState(input)
  const editor = useRef<HTMLTextAreaElement>(null)
  const result = useMemo(() => parse(text), [text])
  useEffect(() => { editor.current?.focus() }, [])
  return (
    <Modal title="JWT 解析" className="jwt-viewer" close={close}>
      <div className="jwt-row jwt-intro">
        <strong><ShieldAlert size={16} />未验证签名</strong>
        <span>仅在本机解析，关闭即清空</span>
      </div>
      <div className="jwt-input">
        <textarea ref={editor} aria-label="JWT 内容" spellCheck={false} autoComplete="off"
          autoCorrect="off" autoCapitalize="off" value={text} rows={4}
          placeholder="粘贴 JWT，支持 Bearer 前缀"
          onChange={event => setText(event.currentTarget.value)} />
        {text && <button className="subtle" onClick={() => { setText(''); editor.current?.focus() }}>清空</button>}
      </div>
      {result && ('error' in result
        ? <div className="jwt-error" role="alert">{result.error}</div>
        : <>
          <Times times={result.times} />
          <div className="jwt-json">
            <JsonBlock name="Header" source={result.header} copy={copy} />
            <JsonBlock name="Payload" source={result.payload} copy={copy} />
          </div>
        </>)}
    </Modal>
  )
}
