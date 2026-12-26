export function localTime(date: Date, milliseconds: boolean) {
  const d = new Date(date.getTime() - date.getTimezoneOffset() * 60000)
  return d
    .toISOString()
    .slice(0, milliseconds ? 23 : 19)
    .replace('T', ' ')
}

export function convertTime(raw: string, fromDate: boolean, ms: boolean) {
  const text = raw.trim()
  const blank = { local: '', stamp: '', utc: '', error: '' }
  if (!text) return blank
  const failed = { ...blank, local: fromDate ? raw : '', stamp: fromDate ? '' : raw }
  const unit = ms ? 1 : 1000
  if (!fromDate && !/^-?\d+$/.test(text)) return { ...failed, error: '请输入整数时间戳' }
  const normalized = text.replace('T', ' ')
  if (fromDate && !/^\d{4}-\d\d-\d\d \d\d:\d\d:\d\d(\.\d{3})?$/.test(normalized)) {
    return { ...failed, error: '请输入日期和时间，例如 2026-01-01 12:00:00' }
  }
  const date = fromDate ? new Date(normalized.replace(' ', 'T')) : new Date(Number(text) * unit)
  if (!(date.getFullYear() >= 1 && date.getFullYear() <= 9999)) {
    return { ...failed, error: fromDate ? '日期或时间无效' : '时间戳超出范围，请检查单位' }
  }
  if (fromDate && localTime(date, normalized.includes('.')) !== normalized)
    return { ...failed, error: '日期或时间无效' }
  return {
    local: fromDate ? raw : localTime(date, ms),
    stamp: fromDate ? String(Math.floor(date.getTime() / unit)) : raw,
    utc: date.toISOString(),
    error: '',
  }
}
