export function localTime(date: Date, milliseconds: boolean) {
  const d = new Date(date.getTime() - date.getTimezoneOffset() * 60000)
  return d
    .toISOString()
    .slice(0, milliseconds ? 23 : 19)
    .replace('T', ' ')
}

// Keep offset-free values in the machine's local time. Validate the wall
// clock independently so JS cannot silently roll February 30 into March.
const datePattern = /^(\d{4}-\d\d-\d\d)[T ](\d\d:\d\d:\d\d)(?:\.(\d{1,3}))?(Z|[+-]\d\d:?\d\d)?$/i
function parseDate(text: string) {
  const match = datePattern.exec(text)
  if (!match) return
  const [, day, time, fraction = '', zone = ''] = match
  const clock = day + 'T' + time + '.' + fraction.padEnd(3, '0')
  const check = new Date(clock + 'Z')
  if (!(check.getUTCFullYear() >= 1) || check.toISOString() !== clock + 'Z') return
  const date = new Date(clock + zone.toUpperCase())
  if (!zone && localTime(date, true) !== clock.replace('T', ' ')) return
  return date
}

export function convertTime(raw: string, fromDate: boolean, ms: boolean) {
  const text = raw.trim()
  const blank = { local: '', stamp: '', utc: '', error: '' }
  if (!text) return blank
  const failed = { ...blank, local: fromDate ? raw : '', stamp: fromDate ? '' : raw }
  const unit = ms ? 1 : 1000
  if (!fromDate && !/^-?\d+$/.test(text)) return { ...failed, error: '请输入整数时间戳' }
  const date = fromDate ? parseDate(text) : new Date(Number(text) * unit)
  if (!date) return { ...failed, error: '日期或时间无效，例如 2026-01-01 12:00:00 或 2026-01-01T08:00:00.123+08:00' }
  if (!(date.getUTCFullYear() >= 1 && date.getUTCFullYear() <= 9999) ||
      (!fromDate && !(date.getFullYear() >= 1 && date.getFullYear() <= 9999))) {
    return { ...failed, error: fromDate ? '日期或时间无效' : '时间戳超出范围，请检查单位' }
  }
  return {
    local: fromDate ? raw : localTime(date, ms),
    stamp: fromDate ? String(Math.floor(date.getTime() / unit)) : raw,
    utc: date.toISOString(),
    error: '',
  }
}

// Named regions follow the offset in force at the converted instant, not
// today's offset. A fixed offset is useful for API logs without a region.
export function zonedTime(utc: string, zone: string, offset: string, ms: boolean) {
  const blank = { value: '', offset: '', error: '' }
  if (!utc) return blank
  const date = new Date(utc)
  const precise = ms || !!date.getUTCMilliseconds()
  if (zone === 'custom') {
    const match = /^([+-])(\d\d):([0-5]\d)$/.exec(offset.trim())
    if (!match || Number(match[2]) > 23)
      return { ...blank, error: '请输入 UTC 偏移，例如 +05:30 或 -04:00' }
    const minutes = (Number(match[2]) * 60 + Number(match[3])) * (match[1] === '+' ? 1 : -1)
    const clock = new Date(date.getTime() + minutes * 60000)
    if (clock.getUTCFullYear() < 1 || clock.getUTCFullYear() > 9999)
      return { ...blank, error: '换算后的年份超出范围' }
    return { ...blank, value: clock.toISOString().slice(0, precise ? 23 : 19).replace('T', ' ') }
  }
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone: zone === 'local' ? undefined : zone, timeZoneName: 'longOffset',
    year: 'numeric', month: '2-digit', day: '2-digit', era: 'short',
    hourCycle: 'h23', hour: '2-digit', minute: '2-digit', second: '2-digit',
  }).formatToParts(date)
  const p = Object.fromEntries(parts.map(({ type, value }) => [type, value]))
  if (p.era === 'BC' || p.year.length > 4) return { ...blank, error: '换算后的年份超出范围' }
  const value = p.year.padStart(4, '0') + '-' + p.month + '-' + p.day + ' ' +
    p.hour + ':' + p.minute + ':' + p.second + (precise ? utc.slice(19, 23) : '')
  return { value, offset: p.timeZoneName.replace('GMT', 'UTC'), error: '' }
}
