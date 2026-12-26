// Built single-file app, isolated profile and synthetic files. Never use the OS clipboard.
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { chromium } from 'playwright-core'

const browser = await chromium.launch(
  process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : { channel: 'chrome' },
)
try {
  const page = await browser.newPage()
  page.setDefaultTimeout(15000)
  const errors = []
  const workers = []
  page.on('pageerror', (error) => errors.push(error.message))
  page.on('worker', (worker) => workers.push(worker.url()))
  page.on('dialog', (dialog) => dialog.accept())
  await page.addInitScript(() => {
    Object.defineProperty(navigator, 'clipboard', {
      value: { writeText: async (text) => (window.copy = text) },
    })
  })
  await page.goto(new URL('../dist/index.html', import.meta.url).href)
  const button = (name) => page.getByRole('button', { name, exact: true })
  await button('返回工作区').click()
  const open = (name, text, quick = false) =>
    page
      .getByLabel(quick ? '在极简模式打开文件' : '在工作区打开文件')
      .setInputFiles({ name, mimeType: 'text/plain', buffer: Buffer.from(text) })
  const output = page.locator('.output-pane:visible')
  const valid = output.locator('.valid')
  const data = '["' + 'a'.repeat(65533) + '🙂' + 'b'.repeat(2200000) + '",9007199254740993,{"end":true}]'
  const compact = async () => {
    await button('压缩').click()
    await page.locator('.toast').filter({ hasText: '已压缩' }).waitFor()
    await valid.waitFor()
    const saved = page.waitForEvent('download')
    await button('保存结果').click()
    return readFile(await (await saved).path(), 'utf8')
  }
  await open('rows.json', data)
  await valid.waitFor()
  assert.ok(workers.length >= 2, '文件解码和内容转换都应使用后台线程')
  assert.ok((await page.getByLabel('输入所在段').locator('option').count()) > 30)
  await button('输出下一段').click()
  assert.equal(await page.getByLabel('输出所在段').inputValue(), '1')
  assert.equal((await compact()) === data, true, '导出应包括每段，保留跨段 emoji 和大整数')

  // Stop a scheduled task, retry and check that the original was left intact.
  await page.evaluate(() => {
    const observer = new MutationObserver(() => {
      const cancel = document.querySelector('.output-pane .worker-status button')
      if (cancel) {
        observer.disconnect()
        cancel.click()
      }
    })
    observer.observe(document.body, { childList: true, subtree: true })
  })
  await page
    .getByRole('button', { name: /^格式化/ })
    .first()
    .click()
  await output.getByText(/已取消处理/).waitFor()
  assert.equal((await compact()) === data, true)

  const xml = '<orders>' + '<order id="1234">已付款</order>'.repeat(86000) + '</orders>'
  await button('极简模式').click()
  await open('orders.xml', xml, true)
  await page.locator('.composer').getByLabel('输入所在段').waitFor()
  await button('选择操作').click()
  await page.getByRole('option', { name: 'XML 压缩', exact: true }).click()
  await button('执行').click()
  await button('输出下一段').click()
  await button('复制结果').click()
  assert.equal((await page.evaluate(() => window.copy)) === xml, true, '应复制完整 XML')
  await button('输入下一段').click()
  const source = page.getByLabel('输入内容')
  const part = await source.inputValue()
  await source.fill(part.replace('已付款', '已发货'))
  await page.waitForTimeout(500)
  await page.reload()
  await button('恢复草稿').click()
  await button('执行').click()
  await button('复制结果').click()
  const restored = await page.evaluate(() => window.copy)
  assert.equal(restored.replace('已发货', '已付款') === xml, true)
  assert.equal(restored.includes('已发货'), true)
  await page.getByLabel('在极简模式打开文件').evaluate((input) => {
    const dt = new DataTransfer()
    dt.items.add(new File([new Uint8Array(20 * 1024 * 1024 + 1)], 'too-large.xml'))
    input.files = dt.files
    input.dispatchEvent(new Event('change', { bubbles: true }))
  })
  await page.getByRole('alert').filter({ hasText: '20 MB' }).waitFor()
  assert.equal(await source.inputValue().then((t) => t.startsWith('<orders>')), true)
  assert.deepEqual(errors, [])
  console.log('大文件后台处理、分段编辑、取消、全文导出、草稿恢复和导入限制测试通过')
} finally {
  await browser.close()
}
