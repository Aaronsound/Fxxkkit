// Restore three windows from the same session, including two inactive ones.
// A cancelled worker must stay stopped until the user explicitly retries.
import assert from 'node:assert/strict'
import { chromium } from 'playwright-core'

const browser = await chromium.launch(
  process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : { channel: 'chrome' },
)
try {
  const page = await browser.newPage()
  await page.context().setOffline(true)
  page.setDefaultTimeout(8000)
  const errors = []
  page.on('pageerror', e => errors.push(e.message))
  page.on('dialog', d => d.accept())
  await page.addInitScript(() => {
    const post = Worker.prototype.postMessage
    window.jobs = 0
    Worker.prototype.postMessage = function (job, ...rest) {
      if (job.kind === 'convert') {
        window.jobs++
        if (window.hold) return
      }
      return post.call(this, job, ...rest)
    }
  })
  const button = name => page.getByRole('button', { name, exact: true })
  const input = page.getByRole('textbox', { name: '输入内容' })
  const tabs = page.locator('.quick-tab:visible')
  const output = page.locator('.quick-output:visible')
  const choose = async name => {
    await button('选择操作').click()
    await page.getByRole('option', { name, exact: true }).click()
  }
  const restore = async () => {
    await page.reload()
    await button('恢复草稿').click()
    await tabs.nth(2).waitFor()
  }
  await page.goto(new URL('../dist/index.html', import.meta.url).href)
  await choose('Base64 解码')
  await input.fill('aGVsbG8=')
  await input.press('Enter')
  await button('将结果用作输入').click()
  await button('替换输入').click()
  const waiting = page.getByText(/未识别出合适的操作/)
  await waiting.waitFor()
  await button('新建窗口').click()
  await input.fill('{"id":1}')
  await input.press('Enter')
  await button('树形').click()
  await button('收起结果').click()
  await button('新建窗口').click()
  await page.evaluate(() => { window.hold = true })
  await input.fill(JSON.stringify({ order: 'a'.repeat(270000) }))
  await button('执行').click()
  await page.waitForFunction(() => window.jobs > 0)
  await button('取消').click()
  await button('重新执行').waitFor()
  await restore()
  await button('重新执行').waitFor()
  await tabs.nth(1).click()
  await button('展开结果').click()
  await page.locator('.tree:visible').getByText('id', { exact: true }).waitFor()
  await tabs.first().click()
  await waiting.waitFor()
  assert.equal(await input.inputValue(), 'hello')
  assert.equal(await page.getByRole('alert').count(), 0)
  await button('上一步').click()
  await output.getByText('hello', { exact: true }).waitFor()
  await button('前进').click()
  await waiting.waitFor()
  await restore()
  await waiting.waitFor()
  await choose('Base64 编码')
  await output.getByText('aGVsbG8=').waitFor()
  await tabs.last().click()
  await button('重新执行').waitFor()
  assert.equal(await page.evaluate(() => window.jobs), 0)
  await button('重新执行').click()
  await button('复制结果').waitFor()
  assert.equal(await page.evaluate(() => window.jobs), 1)
  assert.deepEqual(errors, [])
  console.log('极简窗口重启恢复等待选择、取消、折叠、树形视图与前进后退测试通过')
} finally {
  await browser.close()
}
