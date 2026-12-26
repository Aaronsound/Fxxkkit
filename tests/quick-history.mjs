// Test navigation in an isolated profile, including changes to intermediate steps.
import assert from 'node:assert/strict'
import { chromium } from 'playwright-core'

const browser = await chromium.launch(
  process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : { channel: 'chrome' },
)
try {
  const page = await browser.newPage()
  await page.context().setOffline(true)
  const errors = []
  page.setDefaultTimeout(8000)
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('dialog', (dialog) => dialog.accept())
  const button = (name) => page.getByRole('button', { name, exact: true })
  const input = page.getByRole('textbox', { name: '输入内容' })
  const output = page.locator('.quick-output:visible')
  const select = async (name) => {
    await button('选择操作').click()
    await page.getByRole('option', { name, exact: true }).click()
  }
  const run = async (name, value) => {
    await select(name)
    await input.fill(value)
    await button('执行').click()
  }
  const persist = async () => page.evaluate(async () => {
    window.dispatchEvent(new Event('pagehide'))
    const read = (request) => new Promise((resolve, reject) => {
      request.onsuccess = () => resolve(request.result)
      request.onerror = () => reject(request.error)
    })
    const db = await read(indexedDB.open('workkit-drafts'))
    const bodies = await read(db.transaction('bodies').objectStore('bodies').getAll())
    db.close()
    return JSON.stringify(bodies)
  })
  await page.goto(new URL('../dist/index.html', import.meta.url).href)
  const raw = Buffer.from('{"test":1}').toString('base64')
  await run('Base64 解码', raw)
  await button('下一步：JSON 格式化').click()
  const edit = '{"edited":2}'
  await input.fill(edit)
  await output.getByText(/"edited": 2/).waitFor()
  await button('树形').click()
  await page.locator('.tree:visible').waitFor()
  await button('上一步').click()
  assert.equal(await input.inputValue(), raw)
  await button('下一步：JSON 格式化').click()
  await button('取消').click()
  await button('前进').click()
  assert.equal(await input.inputValue(), edit)
  await page.locator('.tree:visible').getByText('edited', { exact: true }).waitFor()
  await button('上一步').click()
  await button('清空输入').click()
  assert.equal(await button('前进').count(), 0)
  await button('撤销').click()
  assert.match(await persist(), /edited/)
  await page.reload()
  await button('恢复草稿').click()
  await button('前进').click()
  assert.equal(await input.inputValue(), edit)

  await button('新建窗口').click()
  const rawUrl = encodeURIComponent('https://example.org/orders?id=123&status=pending')
  await run('URL 解码', rawUrl)
  await button('下一步：URL 参数转 JSON').click()
  const changedUrl = 'https://example.org/orders?id=456&status=paid'
  await input.fill(changedUrl)
  await button('下一步：JSON 格式化').click()
  await input.fill('{"id":789}')
  await button('回到原文').click()
  assert.equal(await input.inputValue(), rawUrl)
  await button('前进').click()
  assert.equal(await input.inputValue(), changedUrl)
  await button('前进').click()
  assert.equal(await input.inputValue(), '{"id":789}')
  await button('回到原文').click()
  await button('下一步：URL 参数转 JSON').click()
  await button('重新处理').click()
  await output.getByText(/pending/).waitFor()
  assert.equal(await button('前进').count(), 0)

  await button('新建窗口选项').click()
  await button('新建临时窗口').click()
  await run('Base64 解码', raw)
  await button('下一步：JSON 格式化').click()
  await input.fill('{"ephemeral-only":7}')
  await button('上一步').click()
  await button('前进').waitFor()
  assert.doesNotMatch(await persist(), /ephemeral-only/)
  assert.deepEqual(errors, [])
  console.log('步骤前进、后退、分支确认、恢复草稿与临时窗口隔离测试通过')
} finally {
  await browser.close()
}
