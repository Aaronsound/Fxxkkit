import assert from 'node:assert/strict'
import { chromium } from 'playwright-core'

const browser = await chromium.launch(
  process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : { channel: 'chrome' },
)
try {
  const page = await browser.newPage()
  page.setDefaultTimeout(5000)
  const errors = []
  page.on('pageerror', (error) => errors.push(error.message))
  await page.clock.install()
  await page.addInitScript(() => {
    Object.defineProperty(navigator, 'clipboard', {
      value: { writeText: async (text) => { window.copied = text } },
    })
  })
  await page.goto(new URL('../dist/index.html', import.meta.url).href)
  const button = (name) => page.getByRole('button', { name, exact: true })
  const input = page.getByRole('textbox', { name: '输入内容', exact: true })
  const undo = button('撤销')
  const clear = async () => {
    await button('清空输入').click()
    await undo.waitFor()
    assert.equal(await input.inputValue(), '')
    await page.waitForFunction(() => document.activeElement?.getAttribute('aria-label') === '输入内容')
  }

  const original = '{"id":42}'
  await input.fill(original)
  await clear()
  await input.press('ControlOrMeta+z')
  assert.equal(await input.inputValue(), original)
  assert.equal(await page.locator('.quick-tab:visible').count(), 0)

  await input.press('Enter')
  const output = page.locator('.quick-output:visible')
  await output.waitFor()
  await clear()
  await input.press('Tab')
  assert.ok(await undo.evaluate((element) => element === document.activeElement))
  await undo.click()
  assert.equal(await input.inputValue(), original)
  await output.waitFor()
  assert.equal(JSON.parse(await output.textContent()).id, 42)

  await clear()
  await input.fill('{"id":43}')
  await undo.waitFor({ state: 'hidden' })
  await page.clock.fastForward(5100)
  assert.equal(await input.inputValue(), '{"id":43}')

  await clear()
  await page.clock.fastForward(3000)
  assert.ok(await undo.isVisible())
  await page.clock.fastForward(2100)
  await undo.waitFor({ state: 'hidden' })
  assert.equal(await input.inputValue(), '')

  // The undo deadline belongs to the original window and keeps running while it is hidden.
  await input.fill(original)
  await clear()
  await button('新建窗口').click()
  assert.ok(!(await undo.isVisible()))
  await page.clock.fastForward(5100)
  await page.locator('.quick-tab:visible').first().click()
  assert.ok(!(await undo.isVisible()))
  assert.equal(await input.inputValue(), '')

  // The displayed page is only a fragment. Undo must restore the whole source.
  const large = JSON.stringify({ start: 1, text: 'x'.repeat(300000), end: 2 })
  await input.fill(large)
  await button('输入下一段').click()
  await clear()
  await undo.click()
  await button('复制原文').click()
  assert.ok((await page.evaluate(() => window.copied)) === large)
  assert.deepEqual(errors, [])
  console.log('极简模式清空撤销、限时恢复、窗口隔离与分段全文测试通过')
} finally {
  await browser.close()
}
