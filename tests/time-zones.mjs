// Run after npm run build. All values are fixed instants, independent of the host time zone.
import assert from 'node:assert/strict'
import { chromium } from 'playwright-core'
import { convertTime, timestampAt, zonedTime } from '../src/time.ts'

const raw = '2026-01-01T08:00:00.123+08:00'
const utc = '2026-01-01T00:00:00.123Z'
const stamp = '1767225600123'
for (const text of [raw, utc, '2025-12-31 19:00:00.123-0500', '2026-01-01 05:45:00.123+05:45']) {
  const data = convertTime(text, true, true)
  assert.equal(data.utc, utc)
  assert.equal(data.stamp, stamp)
  assert.equal(data.local, text)
}
assert.equal(convertTime('2024-02-29T00:00:00.1Z', true, true).utc, '2024-02-29T00:00:00.100Z')
assert.equal(convertTime('1969-12-31T23:59:59.999Z', true, false).stamp, '-1')
for (const invalid of [
  '2026-02-29T12:00:00+08:00', '2026-04-31T00:00:00Z', '2026-01-01T24:00:00Z',
  '2026-01-01T00:00:00+24:00', '2026-01-01T00:00:00+05:60', '2026-01-01T00:00:00Z+02:00',
]) {
  assert.ok(convertTime(invalid, true, true).error, invalid)
}
assert.equal(zonedTime(utc, 'America/New_York', '', true).offset, 'UTC-05:00')
assert.equal(zonedTime(utc.replace('-01-', '-07-'), 'America/New_York', '', true).offset, 'UTC-04:00')
// Both sides of the overlap need their offset. The UTC offset can also
// be zero, and a backward transition need not be a whole hour.
for (const [zone, instant, expected] of [
  ['America/New_York', '2026-11-01T04:59:59Z', '2026-11-01 00:59:59'],
  ['America/New_York', '2026-11-01T05:00:00Z', '2026-11-01 01:00:00-04:00'],
  ['America/New_York', '2026-11-01T06:59:59Z', '2026-11-01 01:59:59-05:00'],
  ['America/New_York', '2026-11-01T07:00:00Z', '2026-11-01 02:00:00'],
  ['Europe/London', '2026-10-25T01:30:00Z', '2026-10-25 01:30:00+00:00'],
  ['Australia/Lord_Howe', '2026-04-04T14:45:00Z', '2026-04-05 01:45:00+11:00'],
  ['Australia/Lord_Howe', '2026-04-04T15:15:00Z', '2026-04-05 01:45:00+10:30'],
]) {
  const { value } = zonedTime(instant, zone, '', 's')
  assert.equal(value, expected)
  if (expected.length > 19) assert.equal(convertTime(value, true, 's').stamp, timestampAt(instant, 's'))
}
assert.equal(zonedTime(utc, 'custom', '-03:30', false).value, '2025-12-31 20:30:00.123')
assert.ok(zonedTime(utc, 'custom', '+04:60', true).error)
const microDate = '2026-01-01T08:00:00.123456+08:00'
const microUtc = '2026-01-01T00:00:00.123456Z'
const microStamp = '1767225600123456'
assert.equal(convertTime(microDate, true, 'us').stamp, microStamp)
assert.equal(convertTime(microStamp, false, 'us').utc, microUtc)
assert.equal(convertTime('2026-01-01T00:00:00.0012Z', true, 'us').stamp, '1767225600001200')
assert.equal(convertTime('2026-01-01T00:00:00.00123Z', true, 'us').stamp, '1767225600001230')
assert.ok(convertTime('2026-01-01T00:00:00.1234567Z', true, 'us').error)
assert.equal(zonedTime(microUtc, 'custom', '-03:30', 'us').value, '2025-12-31 20:30:00.123456')
assert.equal(zonedTime(microUtc, 'Asia/Shanghai', 's').value, '2026-01-01 08:00:00.123456')
for (const value of ['-1', '-1001', '0', '9007199254740993']) {
  const { utc, error } = convertTime(value, false, 'us')
  assert.equal(error, '')
  assert.equal(timestampAt(utc, 'us'), value)
  assert.equal(convertTime(utc, true, 'us').stamp, value)
}
assert.equal(convertTime('-1', false, 'us').utc, '1969-12-31T23:59:59.999999Z')

const browser = await chromium.launch(
  process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : { channel: 'chrome' },
)
try {
  const page = await browser.newPage({ timezoneId: 'America/New_York' })
  page.setDefaultTimeout(6000)
  const errors = []
  page.on('pageerror', error => errors.push(error.message))
  await page.context().setOffline(true)
  await page.addInitScript(() => {
    Object.defineProperty(navigator, 'clipboard', { value: { writeText: async text => { window.copied = text } } })
  })
  await page.goto(new URL('../dist/index.html', import.meta.url).href)
  const button = name => page.getByRole('button', { name, exact: true })
  const field = name => page.getByLabel(name, { exact: true })
  const input = field('输入内容')
  const paste = text => input.evaluate((el, value) => {
    el.focus()
    el.select()
    const clipboardData = new DataTransfer()
    clipboardData.setData('text/plain', value)
    if (el.dispatchEvent(new ClipboardEvent('paste', { bubbles: true, cancelable: true, clipboardData })))
      document.execCommand('insertText', false, value)
  }, text)
  await paste('2026-01-01T00:00:00Z')
  assert.equal(await button('选择操作').innerText(), '日期转时间戳（秒）')
  await input.press('Enter')
  await page.locator('.quick-output:visible').getByText('1767225600', { exact: true }).waitFor()
  await paste(raw)
  assert.equal(await button('选择操作').innerText(), '日期转时间戳（毫秒）')
  await page.locator('.quick-output:visible').getByText(stamp, { exact: true }).waitFor()
  await button('在工作区打开').click()
  const unit = field('时间戳单位')
  const epoch = field('Unix 时间戳')
  const date = page.locator('.gen-time .gen-input input').nth(1)
  const zone = field('目标时区')
  const out = field('换算结果')
  const first = '1793511000', second = '1793514600'
  const local = '2026-11-01 01:30:00'
  assert.equal(await unit.inputValue(), 'ms')
  assert.equal(await date.inputValue(), raw)
  assert.equal(await epoch.inputValue(), stamp)
  await unit.selectOption('s')
  assert.equal(await epoch.inputValue(), '1767225600')
  assert.equal(await date.inputValue(), raw)
  assert.equal(await out.textContent(), '2025-12-31 19:00:00.123')
  await unit.selectOption('ms')
  assert.equal(await epoch.inputValue(), stamp)
  for (const [start, offset] of [[first, '-04:00'], [second, '-05:00']]) {
    const clock = local + '.123' + offset
    await epoch.fill(start + '123')
    assert.equal(await date.inputValue(), clock)
    assert.equal(await out.textContent(), clock)
    for (const buttonName of ['复制日期时间', '复制换算结果']) {
      await button(buttonName).click()
      assert.equal(await page.evaluate(() => window.copied), clock)
    }
  }
  await button('改用 UTC-04:00').click()
  assert.equal(await epoch.inputValue(), first + '123')
  await button('改用 UTC-05:00').click()
  assert.equal(await epoch.inputValue(), second + '123')
  await date.fill(local + '.456-05:00')
  assert.equal(await epoch.inputValue(), second + '456')
  await date.fill('2026-11-01T06:30:00Z')
  assert.equal(await page.locator('.time-correction:visible').count(), 0)
  await epoch.fill('-1')
  await unit.selectOption('s')
  assert.equal(await epoch.inputValue(), '-1')
  await unit.selectOption('ms')
  assert.equal(await epoch.inputValue(), '-1')
  await epoch.fill(stamp)
  await unit.selectOption('s')
  assert.equal(await epoch.inputValue(), '1767225600')
  await unit.selectOption('ms')
  assert.equal(await epoch.inputValue(), stamp)
  await zone.selectOption('Asia/Shanghai')
  assert.equal(await out.textContent(), '2026-01-01 08:00:00.123')
  await zone.selectOption('custom')
  await field('UTC 偏移').fill('+05:45')
  assert.equal(await out.textContent(), '2026-01-01 05:45:00.123')
  await button('复制换算结果').click()
  assert.equal(await page.evaluate(() => window.copied), '2026-01-01 05:45:00.123')
  await field('UTC 偏移').fill('+25:00')
  assert.equal(await button('复制换算结果').isDisabled(), true)
  await zone.selectOption('UTC')
  await date.fill('2026-03-08 02:30:00')
  assert.equal(await epoch.inputValue(), '', '本地夏令时跳过的时刻无效')
  await date.fill('2026-03-08T02:30:00-05:00')
  assert.equal(await out.textContent(), '2026-03-08 07:30:00.000')
  await date.fill('2026-01-01 00:00:00')
  assert.equal(await out.textContent(), '2026-01-01 05:00:00.000')
  await date.fill('')
  assert.equal(await epoch.inputValue(), '')
  assert.equal(await button('复制换算结果').isDisabled(), true)

  // Correcting a mismatched unit must reinterpret the literal digits.
  // The ordinary unit menu still preserves the instant.
  await epoch.fill('1767225600')
  assert.equal(await unit.inputValue(), 'ms')
  assert.match(await out.textContent(), /^1970-/)
  await button('按秒解析').click()
  assert.equal(await unit.inputValue(), 's')
  assert.equal(await epoch.inputValue(), '1767225600')
  assert.equal(await out.textContent(), '2026-01-01 00:00:00')
  assert.equal(await page.locator('.time-correction:visible').count(), 0)
  await epoch.fill(stamp)
  await button('按毫秒解析').click()
  assert.equal(await epoch.inputValue(), stamp)
  assert.equal(await out.textContent(), '2026-01-01 00:00:00.123')
  await epoch.fill(microStamp)
  await button('按微秒解析').click()
  assert.equal(await unit.inputValue(), 'us')
  assert.equal(await out.textContent(), '2026-01-01 00:00:00.123456')
  await unit.selectOption('s')
  assert.equal(await epoch.inputValue(), '1767225600')
  await unit.selectOption('ms')
  assert.equal(await epoch.inputValue(), stamp)
  await unit.selectOption('us')
  assert.equal(await epoch.inputValue(), microStamp)
  await button('复制 UTC 时间').click()
  assert.equal(await page.evaluate(() => window.copied), microUtc)
  await unit.selectOption('ms')
  await date.fill(microDate)
  await button('显示微秒时间戳').click()
  assert.equal(await epoch.inputValue(), microStamp)
  assert.equal(await date.inputValue(), microDate)

  await button('极简模式').click()
  await paste(microDate)
  assert.equal(await button('选择操作').innerText(), '日期转时间戳（微秒）')
  await page.locator('.quick-output:visible').getByText(microStamp, { exact: true }).waitFor()
  await paste(microStamp)
  assert.equal(await button('选择操作').innerText(), '时间戳转日期（微秒）')
  await page.locator('.quick-output:visible').getByText('2025-12-31 19:00:00.123456', { exact: true }).waitFor()
  const result = text => page.locator('.quick-output:visible').getByText(text, { exact: true }).waitFor()
  for (const [start, offset] of [[first, '-04:00'], [second, '-05:00']]) {
    for (const fraction of ['', '123', '123456']) {
      const clock = local + (fraction && '.' + fraction) + offset
      await paste(start + fraction)
      await result(clock)
      await button('复制结果').click()
      const copied = await page.evaluate(() => window.copied)
      assert.equal(copied, clock)
      await paste(copied)
      await result(start + fraction)
    }
  }
  await paste(local)
  await result(first)
  await button('改用 UTC-05:00').click()
  await result(second)
  assert.equal(await input.inputValue(), local + '-05:00')
  await input.press('ControlOrMeta+z')
  await result(first)
  assert.equal(await input.inputValue(), local)
  await button('设置').click()
  await button('手动优先').click()
  await page.keyboard.press('Escape')
  await button('选择操作').click()
  await page.getByRole('option', { name: '时间戳转日期（毫秒）', exact: true }).click()
  await paste('1767225600')
  assert.equal(await button('选择操作').innerText(), '时间戳转日期（毫秒）')
  await button('按秒解析').click()
  assert.equal(await button('选择操作').innerText(), '时间戳转日期（秒）')
  await page.locator('.quick-output:visible').getByText('2025-12-31 19:00:00', { exact: true }).waitFor()
  assert.deepEqual(errors, [])
  console.log('双模式日期识别、时区偏移与夏令时、时间戳单位纠错、微秒精度与复制测试通过')
} finally {
  await browser.close()
}
