// Exercise both renderers, including the first run with no explicit JSON recipe.
import assert from 'node:assert/strict'
import { chromium } from 'playwright-core'

const nested = (layers, inner = '0') => '['.repeat(layers) + inner + ']'.repeat(layers)
const valid = nested(1024)
const invalid = nested(1025)
// 52 KiB of input, but two spaces of indentation at depth 1024 would exceed 48 Mi characters.
const inflated = nested(1024, '0,'.repeat(25000) + '1')
const browser = await chromium.launch(
  process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : { channel: 'chrome' },
)
try {
  const page = await browser.newPage()
  await page.context().setOffline(true)
  page.setDefaultTimeout(10000)
  const errors = []
  page.on('pageerror', e => errors.push(e.message))
  await page.addInitScript(() => {
    Object.defineProperty(navigator, 'clipboard', {
      value: { writeText: async text => { window.copied = text } },
    })
    window.jobs = []
    const post = Worker.prototype.postMessage
    Worker.prototype.postMessage = function (job, ...rest) {
      if (job.kind === 'convert' && job.id === 'json') {
        window.jobs.push(job.draft.input.length)
        if (window.hold) return
      }
      return post.call(this, job, ...rest)
    }
  })
  await page.goto(new URL('../dist/index.html', import.meta.url).href)
  const button = name => page.getByRole('button', { name, exact: true })
  const input = page.getByRole('textbox', { name: '输入内容' })
  const result = page.locator('.quick-result:visible')
  const depthError = /嵌套超过 1024 层/
  await input.fill(invalid)
  await input.press('Enter')
  await result.getByText(depthError).waitFor()
  assert.equal(await input.inputValue(), invalid)
  assert.deepEqual(await page.evaluate(() => window.jobs), [invalid.length])
  await button('压缩').click()
  await page.waitForFunction(() => window.jobs.length === 2)
  await result.getByText(depthError).waitFor()

  await input.fill(valid)
  await result.getByText(valid, { exact: true }).waitFor()
  await button('格式化').click()
  await page.getByLabel('输出所在段').waitFor()
  await button('压缩').click()
  await result.getByText(valid, { exact: true }).waitFor()

  // Hold a compact but highly expanding input. It must still be cancellable.
  await button('新建窗口').click()
  await page.evaluate(() => { window.hold = true })
  await input.fill(inflated)
  await input.press('Enter')
  await page.waitForFunction(length => window.jobs.includes(length), inflated.length)
  await button('取消').click()
  assert.equal(await input.inputValue(), inflated)
  await page.evaluate(() => { window.hold = false })
  await button('重新执行').click()
  await result.getByText(/输出内容过大/).waitFor()
  await button('压缩').click()
  await button('复制结果').click()
  assert.equal((await page.evaluate(() => window.copied)) === inflated, true)

  await button('返回工作区').click()
  const open = text => page.getByLabel('在工作区打开文件').setInputFiles({
    name: 'nested.json', mimeType: 'application/json', buffer: Buffer.from(text),
  })
  const output = page.locator('.output-pane:visible')
  await open(invalid)
  await output.getByText(depthError).waitFor()
  await open(inflated)
  await output.getByText(/输出内容过大/).waitFor()
  await open('[\r\n  12,\r\n  ]')
  await output.getByText(/第 3 行，第 3 列/).waitFor()
  const jobs = await page.evaluate(() => window.jobs.length)
  await open('{"id":9007199254740993,"id":-1.20E+9}')
  await output.getByText('有效的 JSON').waitFor()
  assert.equal(await page.evaluate(() => window.jobs.length), jobs)
  const code = await output.locator('.cm-content').innerText()
  assert.match(code, /"id": 9007199254740993,\s+"id": -1\.20E\+9/)
  assert.deepEqual(errors, [])
  console.log('双模式 JSON 深度与输出上限、后台取消、压缩重试、错误位置和原始数字测试通过')
} finally {
  await browser.close()
}
