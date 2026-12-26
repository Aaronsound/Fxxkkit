// Run after npm run build. All values are fixed instants, independent of the host time zone.
import assert from 'node:assert/strict'
import { chromium } from 'playwright-core'
import { convertTime, zonedTime } from '../src/time.ts'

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
assert.equal(zonedTime(utc, 'custom', '-03:30', false).value, '2025-12-31 20:30:00.123')
assert.ok(zonedTime(utc, 'custom', '+04:60', true).error)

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
  assert.equal(await unit.inputValue(), 'ms')
  assert.equal(await date.inputValue(), raw)
  assert.equal(await epoch.inputValue(), stamp)
  await unit.selectOption('s')
  assert.equal(await epoch.inputValue(), '1767225600')
  assert.equal(await date.inputValue(), raw)
  assert.equal(await out.textContent(), '2025-12-31 19:00:00.123')
  await unit.selectOption('ms')
  assert.equal(await epoch.inputValue(), stamp)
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
  assert.deepEqual(errors, [])
  console.log('双模式日期识别、时区偏移与夏令时、毫秒精度、时区换算与复制测试通过')
} finally {
  await browser.close()
}
