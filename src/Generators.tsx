import { convertTime, hasMicros, localTime, repeatedTime, timestampAt, timestampUnit, timeUnits, zonedTime, type TimeUnit } from './time'
import type { Draft } from './catalog'
import { useEffect, useId, useMemo, useState } from 'react'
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
type GeneratorProps = CopyProps & { id: 'password' | 'uuid' | 'time'; draft: Draft }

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

function CopyButton({ value, copy, label, title }: CopyProps & { value: string; label?: string; title?: string }) {
  return (
    <button
      type="button"
      className={label ? 'gen-button gen-primary' : 'gen-icon'}
      onClick={() => copy(value)}
      aria-label={title || label || '复制'}
      title={title || label || '复制'}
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

function Clock({ copy, unit }: CopyProps & { unit: TimeUnit }) {
  const [now, setNow] = useState(Date.now)
  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 1000)
    return () => clearInterval(timer)
  }, [])
  const stamp = timestampAt(new Date(now).toISOString(), unit)
  return (
    <div className="gen-now">
      <div>
        <Clock3 size={16} />
        当前时间戳
      </div>
      <div>
        <strong>{stamp}</strong>
        <CopyButton value={stamp} copy={copy} title="复制当前时间戳" />
      </div>
      <time>{localTime(new Date(now), unit)}</time>
    </div>
  )
}

const commonZones: Record<string, string> = {
  'Asia/Shanghai': '上海',
  'Asia/Tokyo': '东京',
  'Asia/Singapore': '新加坡',
  'Europe/London': '伦敦',
  'Europe/Paris': '巴黎',
  'America/New_York': '纽约',
  'America/Los_Angeles': '洛杉矶',
  'Australia/Sydney': '悉尼',
}

function ZoneResult({ utc, unit, copy }: CopyProps & { utc: string; unit: TimeUnit }) {
  const [zone, setZone] = useState('local')
  const [offset, setOffset] = useState('+08:00')
  const target = zonedTime(utc, zone, offset, unit)
  const otherZones = useMemo(() => (Intl.supportedValuesOf?.('timeZone') ?? [])
    .filter(id => !(id in commonZones))
    .map(id => <option value={id} key={id}>{id}</option>), [])
  return (
    <div className="gen-zone">
      <div className="gen-row">
        <label>目标时区
          <select aria-label="目标时区" value={zone} onChange={(event) => setZone(event.target.value)}>
            <option value="local">本地 · {Intl.DateTimeFormat().resolvedOptions().timeZone}</option>
            <option value="UTC">UTC</option>
            <option value="custom">自定义 UTC 偏移</option>
            <optgroup label="常用地区">
              {Object.entries(commonZones).map(([id, city]) =>
                <option value={id} key={id}>{city} · {id}</option>)}
            </optgroup>
            <optgroup label="其他地区">{otherZones}</optgroup>
          </select>
        </label>
        {zone === 'custom' ? (
          <input aria-label="UTC 偏移" placeholder="+08:00" value={offset} maxLength={6}
            onFocus={(event) => event.target.select()}
            onChange={(event) => setOffset(event.target.value)} />
        ) : <span>{target.offset}</span>}
      </div>
      <div className="gen-zone-value">
        <output aria-label="换算结果">{target.value || '—'}</output>
        <CopyButton value={target.value} copy={copy} title="复制换算结果" />
      </div>
      {target.error && <div role="alert">{target.error}</div>}
    </div>
  )
}

function RepeatedTime({ pair, apply }: {
  pair: NonNullable<ReturnType<typeof repeatedTime>>
  apply: (value: string) => void
}) {
  return (
    <div className="time-correction" role="status">
      <span>本地时间重复，当前按 UTC{pair.current} 解析</span>
      <button type="button" onClick={() => apply(pair.alternate)}>改用 UTC{pair.other}</button>
    </div>
  )
}

// The unit selector converts the instant. These shortcuts reinterpret an
// input only after the user explicitly chooses a unit or offset.
export function TimeCorrection({ text, mode, apply, applyDate }: {
  text: string
  mode: number
  apply: (unit: typeof timeUnits[number]) => void
  applyDate?: (value: string) => void
}) {
  if (applyDate && timeUnits.some(unit => mode === unit.dateMode)) {
    const pair = repeatedTime(text)
    return pair ? <RepeatedTime pair={pair} apply={applyDate} /> : null
  }
  const guess = timestampUnit(text)
  if (!guess || mode === guess.stampMode || !timeUnits.some(unit => mode === unit.stampMode)) return null
  return (
    <div className="time-correction" role="status">
      <span>{guess.digits} 位数字，可能是{guess.name}级时间戳</span>
      <button type="button" onClick={() => apply(guess)}>按{guess.name}解析</button>
    </div>
  )
}

function Time({ copy, draft }: CopyProps & { draft: Draft }) {
  const epochId = useId()
  const localId = useId()
  const initial = timeUnits.find(item => item.stampMode === draft.mode || item.dateMode === draft.mode) ?? timeUnits[0]
  const [unit, setUnit] = useState<TimeUnit>(initial.id)
  const [editing, setEditing] = useState<'stamp' | 'date' | undefined>(
    draft.input ? (initial.stampMode === draft.mode ? 'stamp' : 'date') : undefined,
  )
  const [values, setValues] = useState(() => draft.input
    ? convertTime(draft.input.trim(), initial.dateMode === draft.mode, unit)
    : convertTime(timestampAt(new Date().toISOString(), unit), false, unit))
  const pair = values.utc ? repeatedTime(values.local) : undefined
  const explicit = values.utc && !pair && /(?:Z|[+-]\d\d:?\d\d)$/i.test(values.local.trim())
  function editDate(text: string) {
    setEditing('date')
    setValues(convertTime(text, true, unit))
  }
  function displayAs(next: TimeUnit) {
    // Only change how the timestamp is displayed. Never reparse the rounded
    // seconds or replace the date string the user pasted.
    if (values.utc) setValues({ ...values, stamp: timestampAt(values.utc, next) })
    else if (values.stamp) setValues(convertTime(values.stamp, false, next))
    setEditing(undefined)
    setUnit(next)
  }
  return (
    <div className="gen-root gen-time">
      <Clock copy={copy} unit={unit} />
      <section className="gen-panel">
        <div className="gen-head">
          <CalendarClock size={17} />
          时间互转
          <button
            className="gen-button"
            onClick={() => {
              setEditing(undefined)
              setValues(convertTime(timestampAt(new Date().toISOString(), unit), false, unit))
            }}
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
                  setEditing('stamp')
                  setValues(convertTime(event.target.value, false, unit))
                }}
              />
              <select
                aria-label="时间戳单位"
                value={unit}
                onChange={(event) => displayAs(event.target.value as TimeUnit)}
              >
                <option value="s">秒 (s)</option>
                <option value="ms">毫秒 (ms)</option>
                <option value="us">微秒 (µs)</option>
              </select>
              <CopyButton value={values.stamp} copy={copy} title="复制时间戳" />
            </div>
            {editing === 'stamp' && (
              <TimeCorrection text={values.stamp} mode={timeUnits.find(item => item.id === unit)!.stampMode}
                apply={next => {
                  setUnit(next.id)
                  setValues(convertTime(values.stamp, false, next.id))
                }} />
            )}
          </div>
          <ArrowDownUp className="gen-arrows" size={18} />
          <div>
            <label htmlFor={localId}>
              {explicit ? '日期时间 · 按输入时区' : '本地时间 · ' + Intl.DateTimeFormat().resolvedOptions().timeZone}
            </label>
            <div className="gen-input">
              <input
                id={localId}
                value={values.local}
                placeholder="YYYY-MM-DD HH:mm:ss，支持 Z 或 +08:00"
                onChange={(event) => editDate(event.target.value)}
              />
              <CopyButton value={values.local} copy={copy} title="复制日期时间" />
            </div>
            {pair && <RepeatedTime pair={pair} apply={editDate} />}
            {editing === 'date' && unit !== 'us' && hasMicros(values.utc) && (
              <div className="time-correction" role="status">
                <span>日期包含微秒</span>
                <button type="button" onClick={() => displayAs('us')}>显示微秒时间戳</button>
              </div>
            )}
          </div>
          {values.error && <div role="alert">{values.error}</div>}
          {values.utc && (
            <div className="gen-utc">
              UTC <code>{values.utc}</code>
              <CopyButton value={values.utc} copy={copy} title="复制 UTC 时间" />
            </div>
          )}
          <ZoneResult utc={values.utc} unit={unit} copy={copy} />
        </div>
      </section>
    </div>
  )
}

export default function Generators({ id, copy, draft }: GeneratorProps) {
  if (id === 'password') return <Password copy={copy} />
  if (id === 'uuid') return <UUIDs copy={copy} />
  return <Time copy={copy} draft={draft} />
}
