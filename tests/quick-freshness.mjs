// Run against the built app with an isolated profile and a virtual clipboard.
import assert from 'node:assert/strict'
import { chromium } from 'playwright-core'

const browser = await chromium.launch({
  headless: true,
  ...(process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : { channel: 'chrome' }),
})
try {
  const page = await browser.newPage()
  page.setDefaultTimeout(8000)
  const errors = []
  page.on('pageerror', (error) => errors.push(error.message))
  await page.clock.install()
  await page.addInitScript(() => {
    Object.defineProperty(navigator, 'clipboard', {
      value: { writeText: async (text) => { window.copied = text } },
    })
    // Hold one real job until the test cancels it or changes tabs. Subsequent jobs run normally.
    const send = Worker.prototype.postMessage
    Worker.prototype.postMessage = function (job, ...rest) {
      if (!window.holdJob || job?.kind !== window.holdJob) return send.call(this, job, ...rest)
      window.holdJob = null
      window.releaseJob = () => {
        window.releaseJob = null
        send.call(this, job, ...rest)
      }
    }
  })
  await page.goto(new URL('../dist/index.html', import.meta.url).href)
  const button = (name) => page.getByRole('button', { name, exact: true })
  const input = page.getByRole('textbox', { name: '输入内容' })
  const output = page.locator('.quick-output:visible')
  const copyResult = async () => {
    await page.evaluate(() => { window.copied = null })
    await button('复制结果').click()
    return page.evaluate(() => window.copied)
  }
  const checkStaleActions = async () => {
    for (const name of ['复制结果', '将结果用作输入', '保存结果']) {
      assert.equal(await button(name).and(page.locator(':enabled')).count(), 0, '旧结果不能用于' + name)
    }
  }

  await input.fill('{"order":1}')
  await input.press('Enter')
  await output.getByText(/"order": 1/).waitFor()

  // Freeze the debounce window so slow test machines still click before it expires.
  await page.clock.pauseAt(Date.now() + 60000)
  await input.fill('{"order":2}')
  await button('格式化').click()
  await page.clock.runFor(1000)
  assert.equal(await copyResult(), '{\n  "order": 2\n}', '重复选择当前操作不能中断新输入的转换')
  await button('压缩').dblclick()
  await page.clock.runFor(1000)
  assert.equal(await copyResult(), '{"order":2}', '连续点压缩也应得到最新结果')
  // Escape exposes a save action. It must stop exporting the previous input immediately.
  await button('转义').click()
  await page.clock.runFor(1000)
  await button('保存结果').waitFor()
  await input.fill('{"order":3}')
  await checkStaleActions()
  await button('压缩').click()
  await page.clock.runFor(1000)
  assert.equal(await copyResult(), '{"order":3}')
  await page.clock.resume()

  const large = JSON.stringify({ order: 4, text: 'a'.repeat(300000) })
  await page.evaluate(() => { window.holdJob = 'convert' })
  await input.fill(large)
  await page.waitForFunction(() => !!window.releaseJob)
  await checkStaleActions()
  await button('取消').click()
  await page.evaluate(() => window.releaseJob())
  await checkStaleActions()
  await button('清空输入').click()
  await button('撤销').click()
  await button('重新执行').waitFor()
  await button('复制原文').click()
  assert.ok((await page.evaluate(() => window.copied)) === large, '取消后保留新输入的全部分段')
  await button('重新执行').click()
  assert.ok((await copyResult()) === large, '重新执行后应复制整份压缩结果')

  // Switch away before detection replies, then reopen the unsubmitted input.
  await button('新建窗口').click()
  const body = 'x'.repeat(300000)
  await input.evaluate((el, text) => {
    window.holdJob = 'detect'
    const clipboardData = new DataTransfer()
    clipboardData.setData('text/plain', text)
    el.dispatchEvent(new ClipboardEvent('paste', { clipboardData, bubbles: true, cancelable: true }))
  }, '<root><item>' + body + '</item></root>')
  await page.waitForFunction(() => !!window.releaseJob)
  assert.equal(await button('执行').isEnabled(), false)
  await page.locator('.quick-tab:visible').click()
  await button('选择操作').getByText('JSON 压缩', { exact: true }).waitFor()
  await page.evaluate(() => window.releaseJob())
  await button('继续输入').click()
  await button('选择操作').getByText('XML 格式化', { exact: true }).waitFor()
  await button('执行').click()
  assert.ok((await copyResult()) === '<root>\n  <item>' + body + '</item>\n</root>', '切回窗口应能处理整份 XML')
  assert.deepEqual(errors, [])
  console.log('极简模式重复操作、取消和重试、切换窗口恢复识别测试通过')
} finally {
  await browser.close()
}
