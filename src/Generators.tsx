import { convertTime, localTime } from './time'
import { useEffect, useId, useState } from 'react'
import {
  ArrowDownUp,
  CalendarClock,
  Clock3,
  Copy,
  Eye,
  EyeOff,
  RefreshCw,
  SlidersHorizontal,
} from 'lucide-react'
import './generators.css'

type CopyProps = { copy: (text: string) => void }
type GeneratorProps = CopyProps & { id: 'password' | 'uuid' | 'time' }

const groups = [
  ['大写字母', 'A–Z', 'ABCDEFGHIJKLMNOPQRSTUVWXYZ'],
  ['小写字母', 'a–z', 'abcdefghijklmnopqrstuvwxyz'],
  ['数字', '0–9', '0123456789'],
  ['特殊字符', '!@#', '!@#$%^&*()-_=+[]{},.<>?'],
]

// Rejection sampling avoids favoring the first entries when the range is uneven.
function randomIndex(size: number) {
  const limit = 256 - (256 % size)
  const byte = new Uint8Array(1)
  do crypto.getRandomValues(byte)
  while (byte[0] >= limit)
  return byte[0] % size
}

export function newPassword(length: number, enabled = groups.map(() => true), exclude = false) {
  const pools = groups
    .filter((_, i) => enabled[i])
    .map(([, , pool]) => (exclude ? pool.replace(/[Il1O0o]/g, '') : pool))
  const alphabet = pools.join('')
  const chars = pools.map((pool) => pool[randomIndex(pool.length)])
  while (chars.length < length) chars.push(alphabet[randomIndex(alphabet.length)])
  for (let i = chars.length - 1; i > 0; i--) {
    const j = randomIndex(i + 1)
    const temporary = chars[i]
    chars[i] = chars[j]
    chars[j] = temporary
  }
  return chars.join('')
}

function CopyButton({ value, copy, label }: CopyProps & { value: string; label?: string }) {
  return (
    <button
      type="button"
      className={label ? 'gen-button gen-primary' : 'gen-icon'}
      onClick={() => copy(value)}
      aria-label={label || '复制'}
      title={label || '复制'}
      disabled={!value}
    >
      <Copy size={15} />
      {label}
    </button>
  )
}

function Amount({
  label,
  min,
  max,
  value,
  set,
}: {
  label: string
  min: number
  max: number
  value: number
  set: (n: number) => void
}) {
  const countId = useId()
  const [draft, setDraft] = useState<string | null>(null)
  return (
    <div className="gen-amount">
      <div className="gen-row">
        <label htmlFor={countId}>{label}</label>
        <input
          id={countId}
          type="number"
          min={min}
          max={max}
          value={draft ?? value}
          onChange={(event) => {
            setDraft(event.target.value)
            const n = event.target.valueAsNumber
            if (Number.isInteger(n) && n >= min && n <= max) set(n)
          }}
          onBlur={() => setDraft(null)}
          onKeyDown={(event) => {
            if (event.key === 'Enter') event.currentTarget.blur()
          }}
        />
      </div>
      <input
        type="range"
        aria-label={label}
        min={min}
        max={max}
        value={value}
        onChange={(event) => set(event.target.valueAsNumber)}
      />
    </div>
  )
}

function Password({ copy }: CopyProps) {
  const [length, setLength] = useState(20)
  const [enabled, setEnabled] = useState(groups.map(() => true))
  const [exclude, setExclude] = useState(false)
  const [visible, setVisible] = useState(true)
  const [value, setValue] = useState(() => newPassword(length, enabled, exclude))
  return (
    <div className="gen-root gen-layout">
      <section className="gen-panel">
        <div className="gen-head">
          <SlidersHorizontal size={16} />
          生成选项
        </div>
        <div className="gen-options">
          <Amount
            label="密码长度"
            min={4}
            max={128}
            value={length}
            set={(n) => {
              setLength(n)
              setValue(newPassword(n, enabled, exclude))
            }}
          />
          {groups.map(([name, example], i) => (
            <label key={name} className="gen-check">
              <input
                type="checkbox"
                checked={enabled[i]}
                disabled={enabled[i] && enabled.filter(Boolean).length === 1}
                onChange={() => {
                  const next = enabled.map((v, j) => (i === j ? !v : v))
                  setEnabled(next)
                  setValue(newPassword(length, next, exclude))
                }}
              />
              {name}
              <span>{example}</span>
            </label>
          ))}
          <label className="gen-check gen-divide">
            <input
              type="checkbox"
              checked={exclude}
              onChange={() => {
                setExclude(!exclude)
                setValue(newPassword(length, enabled, !exclude))
              }}
            />
            排除易混淆字符<span>Il1O0o</span>
          </label>
        </div>
      </section>
      <section className="gen-panel">
        <div className="gen-head">
          生成结果
          <button
            className="gen-icon"
            onClick={() => setVisible(!visible)}
            title={visible ? '隐藏密码' : '显示密码'}
            aria-label={visible ? '隐藏密码' : '显示密码'}
          >
            {visible ? <EyeOff size={17} /> : <Eye size={17} />}
          </button>
        </div>
        <div className="gen-password">
          <output>
            {visible
              ? [...value].map((char, i) => (
                  <span
                    key={i}
                    className={
                      /[0-9]/.test(char) ? 'gen-num' : /[a-zA-Z]/.test(char) ? '' : 'gen-symbol'
                    }
                  >
                    {char}
                  </span>
                ))
              : '•'.repeat(length)}
          </output>
          <div className="gen-actions">
            <button
              className="gen-button"
              onClick={() => setValue(newPassword(length, enabled, exclude))}
            >
              <RefreshCw size={15} />
              重新生成
            </button>
            <CopyButton value={value} copy={copy} label="复制密码" />
          </div>
        </div>
      </section>
    </div>
  )
}

export function uuid() {
  if (crypto.randomUUID) return crypto.randomUUID()
  const bytes = crypto.getRandomValues(new Uint8Array(16))
  bytes[6] = (bytes[6] & 0x0f) | 0x40
  bytes[8] = (bytes[8] & 0x3f) | 0x80
  const hex = Array.from(bytes, (n) => n.toString(16).padStart(2, '0')).join('')
  return hex.replace(/^(.{8})(.{4})(.{4})(.{4})(.+)$/, '$1-$2-$3-$4-$5')
}

function UUIDs({ copy }: CopyProps) {
  const [values, setValues] = useState(() => Array.from({ length: 10 }, uuid))
  const [upper, setUpper] = useState(false)
  const [hyphens, setHyphens] = useState(true)
  const result = values.map((value) => {
    const id = hyphens ? value : value.replaceAll('-', '')
    return upper ? id.toUpperCase() : id
  })
  return (
    <div className="gen-root gen-layout">
      <section className="gen-panel">
        <div className="gen-head">
          <SlidersHorizontal size={16} />
          生成选项
        </div>
        <div className="gen-options">
          <Amount
            label="生成数量"
            min={1}
            max={100}
            value={values.length}
            set={(length) => setValues(Array.from({ length }, (_, i) => values[i] ?? uuid()))}
          />
          <label className="gen-check">
            <input type="checkbox" checked={upper} onChange={() => setUpper(!upper)} />
            大写字母
          </label>
          <label className="gen-check">
            <input type="checkbox" checked={hyphens} onChange={() => setHyphens(!hyphens)} />
            保留连字符
          </label>
          <button className="gen-button gen-roll" onClick={() => setValues(values.map(uuid))}>
            <RefreshCw size={15} />
            重新生成
          </button>
        </div>
      </section>
      <section className="gen-panel">
        <div className="gen-head">
          UUID v4
          <CopyButton value={result.join('\n')} copy={copy} label="复制全部" />
        </div>
        <div className="gen-results">
          {result.map((id, i) => (
            <div key={id} className="gen-id">
              <span>{i + 1}</span>
              <code>{id}</code>
              <CopyButton value={id} copy={copy} />
            </div>
          ))}
        </div>
      </section>
    </div>
  )
}

function Clock({ copy, ms }: CopyProps & { ms: boolean }) {
  const [now, setNow] = useState(Date.now)
  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 1000)
    return () => clearInterval(timer)
  }, [])
  const stamp = String(ms ? now : Math.floor(now / 1000))
  return (
    <div className="gen-now">
      <div>
        <Clock3 size={16} />
        当前时间戳
      </div>
      <div>
        <strong>{stamp}</strong>
        <CopyButton value={stamp} copy={copy} />
      </div>
      <time>{localTime(new Date(now), ms)}</time>
    </div>
  )
}

function Time({ copy }: CopyProps) {
  const epochId = useId()
  const localId = useId()
  const [ms, setMs] = useState(false)
  const [values, setValues] = useState(() =>
    convertTime(String(Math.floor(Date.now() / 1000)), false, false),
  )
  function setUnit(next: boolean) {
    const date = values.utc ? new Date(values.utc) : null
    const stamp = date ? String(next ? date.getTime() : Math.floor(date.getTime() / 1000)) : values.stamp
    setValues(convertTime(stamp || values.local, !stamp, next))
    setMs(next)
  }
  return (
    <div className="gen-root gen-time">
      <Clock copy={copy} ms={ms} />
      <section className="gen-panel">
        <div className="gen-head">
          <CalendarClock size={17} />
          时间互转
          <button
            className="gen-button"
            onClick={() =>
              setValues(convertTime(String(Math.floor(Date.now() / (ms ? 1 : 1000))), false, ms))
            }
          >
            使用当前时间
          </button>
        </div>
        <div className="gen-fields">
          <div>
            <label htmlFor={epochId}>Unix 时间戳</label>
            <div className="gen-input">
              <input
                id={epochId}
                value={values.stamp}
                placeholder="输入时间戳"
                onChange={(event) => {
                  setValues(convertTime(event.target.value, false, ms))
                }}
              />
              <select
                aria-label="时间戳单位"
                value={ms ? 'ms' : 's'}
                onChange={(event) => setUnit(event.target.value === 'ms')}
              >
                <option value="s">秒 (s)</option>
                <option value="ms">毫秒 (ms)</option>
              </select>
              <CopyButton value={values.stamp} copy={copy} />
            </div>
          </div>
          <ArrowDownUp className="gen-arrows" size={18} />
          <div>
            <label htmlFor={localId}>
              本地时间 · {Intl.DateTimeFormat().resolvedOptions().timeZone}
            </label>
            <div className="gen-input">
              <input
                id={localId}
                value={values.local}
                placeholder="YYYY-MM-DD HH:mm:ss"
                onChange={(event) => setValues(convertTime(event.target.value, true, ms))}
              />
              <CopyButton value={values.local} copy={copy} />
            </div>
          </div>
          {values.error && <div role="alert">{values.error}</div>}
          {values.utc && (
            <div className="gen-utc">
              UTC <code>{values.utc}</code>
              <CopyButton value={values.utc} copy={copy} />
            </div>
          )}
        </div>
      </section>
    </div>
  )
}

export default function Generators({ id, copy }: GeneratorProps) {
  if (id === 'password') return <Password copy={copy} />
  if (id === 'uuid') return <UUIDs copy={copy} />
  return <Time copy={copy} />
}
