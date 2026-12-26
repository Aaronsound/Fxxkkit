// Existing saved windows use modes 0–3 for second and millisecond conversions.
export const timeUnits = [
  { id: 's', name: '秒', stamp: 'timestamp', date: 'date', stampMode: 0, dateMode: 2, digits: 10 },
  { id: 'ms', name: '毫秒', stamp: 'timestampMs', date: 'dateMs', stampMode: 1, dateMode: 3, digits: 13 },
  { id: 'us', name: '微秒', stamp: 'timestampUs', date: 'dateUs', stampMode: 4, dateMode: 5, digits: 16 },
] as const
export type TimeUnit = typeof timeUnits[number]['id']

function unitOf(precision: TimeUnit | boolean): TimeUnit {
  return typeof precision === 'boolean' ? (precision ? 'ms' : 's') : precision
}

export function timestampUnit(raw: string) {
  const text = raw.trim()
  if (!/^[1-9]\d{9,15}$/.test(text)) return
  return timeUnits.find(unit => unit.digits === text.length)
}

function offsetText(minutes: number) {
  const absolute = Math.abs(minutes)
  return (minutes < 0 ? '-' : '+') + String(Math.floor(absolute / 60)).padStart(2, '0') +
    ':' + String(absolute % 60).padStart(2, '0')
}

function offsetMinutes(text: string) {
  const match = /^([+-])(\d\d):([0-5]\d)$/.exec(text)
  if (!match || Number(match[2]) > 23) return NaN
  return (Number(match[2]) * 60 + Number(match[3])) * (match[1] === '+' ? 1 : -1)
}

// During a backward clock change, two instants can share the same wall
// time. Probe the offsets on either side, then verify the other instant
// really uses that offset. The jump can be half an hour, not just one.
function overlap(ms: number, current: number, offsetAt: (instant: number) => number) {
  for (const day of [-86400000, 86400000]) {
    const other = offsetAt(ms + day)
    if (other === current || !Number.isFinite(other)) continue
    if (offsetAt(ms + (current - other) * 60000) === other)
      return { current: offsetText(current), other: offsetText(other) }
  }
}

function localOverlap(date: Date) {
  return overlap(date.getTime(), -date.getTimezoneOffset(), ms => -new Date(ms).getTimezoneOffset())
}

function localClock(date: Date, unit: TimeUnit, micros = '') {
  const d = new Date(date.getTime() - date.getTimezoneOffset() * 60000)
  const time = d.toISOString().slice(0, unit === 's' ? 19 : 23).replace('T', ' ')
  return time + (unit === 'us' ? micros || '000' : '')
}

export function localTime(date: Date, precision: TimeUnit | boolean, micros = '') {
  return localClock(date, unitOf(precision), micros) + (localOverlap(date)?.current ?? '')
}

// Keep offset-free values in the machine's local time. Validate the wall
// clock independently so JS cannot silently roll February 30 into March.
const datePattern = /^(\d{4}-\d\d-\d\d)[T ](\d\d:\d\d:\d\d)(?:\.(\d{1,6}))?(Z|[+-]\d\d:?\d\d)?$/i
function parseDate(text: string) {
  const match = datePattern.exec(text)
  if (!match) return
  const [, day, time, fraction = '', zone = ''] = match
  const clock = day + 'T' + time + '.' + fraction.slice(0, 3).padEnd(3, '0')
  const check = new Date(clock + 'Z')
  if (!(check.getUTCFullYear() >= 1) || check.toISOString() !== clock + 'Z') return
  const date = new Date(clock + zone.toUpperCase())
  if (!zone && localClock(date, 'ms') !== clock.replace('T', ' ')) return
  return { date, micros: fraction.length > 3 ? fraction.slice(3).padEnd(3, '0') : '', zone }
}

// Leave typed dates intact until a user explicitly switches occurrences.
// A date with a foreign offset is already unambiguous and should not be
// offered a switch based on a different local wall time.
export function repeatedTime(raw: string) {
  const parsed = parseDate(raw.trim())
  if (!parsed || !Number.isFinite(parsed.date.getTime())) return
  const pair = localOverlap(parsed.date)
  if (!pair) return
  const zone = parsed.zone.toUpperCase().replace('Z', '+00:00')
  if (zone && zone.replace(':', '') !== pair.current.replace(':', '')) return
  const end = raw.trimEnd().length
  const clock = raw.slice(0, end - parsed.zone.length)
  return { ...pair, alternate: clock + pair.other + raw.slice(end) }
}

// Date stores whole milliseconds. Keep the 0–999 µs remainder separately,
// including for negative instants, without rounding a 16+ digit integer.
function parseStamp(text: string, unit: TimeUnit) {
  if (unit !== 'us') return { date: new Date(Number(text) * (unit === 's' ? 1000 : 1)), micros: '' }
  const compact = text.replace(/^(-?)0+(?=\d)/, '$1')
  if (compact.length > 19) return { date: new Date(NaN), micros: '' }
  const value = BigInt(compact)
  const tail = (value % 1000n + 1000n) % 1000n
  return { date: new Date(Number((value - tail) / 1000n)), micros: String(tail).padStart(3, '0') }
}

function stampValue(date: Date, unit: TimeUnit, micros: string) {
  const ms = date.getTime()
  if (unit === 'us') return String(BigInt(ms) * 1000n + BigInt(micros || '0'))
  return String(unit === 'ms' ? ms : Math.floor(ms / 1000))
}

export function hasMicros(utc: string) {
  return /\.\d{6}Z$/.test(utc)
}

function utcParts(utc: string) {
  if (!hasMicros(utc)) return { date: new Date(utc), micros: '' }
  return { date: new Date(utc.slice(0, -4) + 'Z'), micros: utc.slice(-4, -1) }
}

export function timestampAt(utc: string, unit: TimeUnit) {
  const { date, micros } = utcParts(utc)
  return stampValue(date, unit, micros)
}

export function convertTime(raw: string, fromDate: boolean, precision: TimeUnit | boolean) {
  const unit = unitOf(precision)
  const text = raw.trim()
  const blank = { local: '', stamp: '', utc: '', error: '' }
  if (!text) return blank
  const failed = { ...blank, local: fromDate ? raw : '', stamp: fromDate ? '' : raw }
  if (!fromDate && !/^-?\d+$/.test(text)) return { ...failed, error: '请输入整数时间戳' }
  const parsed = fromDate ? parseDate(text) : parseStamp(text, unit)
  if (!parsed) return { ...failed, error: '日期或时间无效，例如 2026-01-01 12:00:00 或 2026-01-01T08:00:00.123456+08:00' }
  const { date, micros } = parsed
  if (!(date.getUTCFullYear() >= 1 && date.getUTCFullYear() <= 9999) ||
      (!fromDate && !(date.getFullYear() >= 1 && date.getFullYear() <= 9999))) {
    return { ...failed, error: fromDate ? '日期或时间无效' : '时间戳超出范围，请检查单位' }
  }
  return {
    local: fromDate ? raw : localTime(date, unit, micros),
    stamp: fromDate ? stampValue(date, unit, micros) : raw,
    utc: date.toISOString().slice(0, -1) + micros + 'Z',
    error: '',
  }
}

// Named regions follow the offset in force at the converted instant, not
// today's offset. A fixed offset is useful for API logs without a region.
export function zonedTime(utc: string, zone: string, offset: string, precision: TimeUnit | boolean) {
  const blank = { value: '', offset: '', error: '' }
  if (!utc) return blank
  const { date, micros } = utcParts(utc)
  const unit = unitOf(precision)
  const fraction = unit !== 's' || micros || date.getUTCMilliseconds()
    ? date.toISOString().slice(19, 23) + (micros || (unit === 'us' ? '000' : '')) : ''
  if (zone === 'custom') {
    const minutes = offsetMinutes(offset.trim())
    if (!Number.isFinite(minutes))
      return { ...blank, error: '请输入 UTC 偏移，例如 +05:30 或 -04:00' }
    const clock = new Date(date.getTime() + minutes * 60000)
    if (clock.getUTCFullYear() < 1 || clock.getUTCFullYear() > 9999)
      return { ...blank, error: '换算后的年份超出范围' }
    return { ...blank, value: clock.toISOString().slice(0, 19).replace('T', ' ') + fraction }
  }
  const formatter = new Intl.DateTimeFormat('en-GB', {
    timeZone: zone === 'local' ? undefined : zone, timeZoneName: 'longOffset',
    year: 'numeric', month: '2-digit', day: '2-digit', era: 'short',
    hourCycle: 'h23', hour: '2-digit', minute: '2-digit', second: '2-digit',
  })
  const parts = formatter.formatToParts(date)
  const p = Object.fromEntries(parts.map(({ type, value }) => [type, value]))
  if (p.era === 'BC' || p.year.length > 4) return { ...blank, error: '换算后的年份超出范围' }
  const value = p.year.padStart(4, '0') + '-' + p.month + '-' + p.day + ' ' +
    p.hour + ':' + p.minute + ':' + p.second + fraction
  // Include the offset in the copyable date too, but only for repeated times.
  const minutes = (name: string) => name === 'GMT' ? 0 : offsetMinutes(name.replace(/^GMT/, ''))
  const current = minutes(p.timeZoneName)
  const pair = Number.isFinite(current) && overlap(date.getTime(), current, ms =>
    minutes(formatter.formatToParts(ms).find(part => part.type === 'timeZoneName')!.value))
  return { value: value + (pair ? pair.current : ''), offset: p.timeZoneName.replace('GMT', 'UTC'), error: '' }
}
