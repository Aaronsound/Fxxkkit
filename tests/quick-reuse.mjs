// Exercise the built UI using only synthetic data, including a result spanning several pages.
import assert from 'node:assert/strict'
import { chromium } from 'playwright-core'

const browser = await chromium.launch(
  process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : { channel: 'chrome' },
)
try {
  const page = await browser.newPage()
  page.setDefaultTimeout(8000)
  const errors = []
  page.on('pageerror', (error) => errors.push(error.message))
  await page.addInitScript(() => {
    Object.defineProperty(navigator, 'clipboard', {
      value: { writeText: async (text) => { window.copied = text } },
    })
  })
  await page.goto(new URL('../dist/index.html', import.meta.url).href)
  const button = (name) => page.getByRole('button', { name, exact: true })
  const input = page.getByRole('textbox', { name: '输入内容' })
  const picker = button('选择操作')
  const dialog = page.getByRole('dialog')
  const confirm = dialog.getByRole('button', { name: '替换输入' })
  const output = page.locator('.quick-output:visible')
  const choose = async (name) => {
    await picker.click()
    await page.getByRole('option', { name, exact: true }).click()
  }
  const reuse = async () => {
    await button('将结果用作输入').click()
    assert.doesNotMatch(await dialog.innerText(), /打开文件/)
    await confirm.click()
  }

  await choose('Base64 解码')
  const json = '{"order":1123,"status":"已付款"}'
  const encoded = Buffer.from(json).toString('base64')
  await input.fill(encoded)
  await input.press('Enter')
  await button('将结果用作输入').click()
  assert.match(await dialog.innerText(), /重新识别/)
  await dialog.getByRole('button', { name: '取消' }).click()
  assert.equal(await input.inputValue(), encoded)
  assert.equal(await output.textContent(), json)
  await reuse()
  assert.equal(await input.inputValue(), json)
  assert.equal(await picker.innerText(), 'JSON 格式化')
  await output.getByText(/"order": 1123/).waitFor()
  assert.equal(await page.locator('.quick-tab:visible').count(), 1)

  // Opening a file has its own confirmation and never uses the backfill prompt.
  await page.getByLabel('在极简模式打开文件').setInputFiles({
    name: 'order.xml', mimeType: 'text/xml', buffer: Buffer.from('<order/>'),
  })
  await dialog.getByRole('button', { name: '打开文件' }).waitFor()
  assert.equal(await confirm.count(), 0)
  await page.keyboard.press('Escape')
  assert.equal(await input.inputValue(), json)

  await choose('Base64 解码')
  await input.fill('aGVsbG8=')
  await reuse()
  assert.equal(await input.inputValue(), 'hello')
  await page.getByText(/未识别出合适的操作/).waitFor()
  await button('清空输入').click()
  await button('撤销').click()
  await page.getByText(/未识别出合适的操作/).waitFor()
  assert.equal(await input.inputValue(), 'hello')
  assert.equal(await page.getByRole('alert').count(), 0)
  await choose('Base64 编码')
  await output.getByText('aGVsbG8=').waitFor()

  const bigXML = '<orders><id>' + '1'.repeat(300000) + '</id></orders>'
  await choose('Base64 解码')
  await input.fill(Buffer.from(bigXML).toString('base64'))
  await button('输出下一段').click()
  await reuse()
  await picker.getByText('XML 格式化').waitFor()
  await button('复制原文').click()
  assert.ok((await page.evaluate(() => window.copied)) === bigXML)
  await button('复制结果').click()
  assert.ok((await page.evaluate(() => window.copied)) ===
    bigXML.replace('<id>', '\n  <id>').replace('</id>', '</id>\n'))

  await button('清空输入').click()
  await button('设置').click()
  await page.getByRole('button', { name: '关闭识别', exact: true }).click()
  await page.keyboard.press('Escape')
  await choose('JSON 压缩')
  await input.fill('{ "id": 2 }')
  await button('将结果用作输入').click()
  assert.doesNotMatch(await dialog.innerText(), /重新识别/)
  await confirm.click()
  assert.equal(await picker.innerText(), 'JSON 压缩')
  assert.equal(await input.inputValue(), '{"id":2}')
  await output.getByText('{"id":2}', { exact: true }).waitFor()
  assert.deepEqual(errors, [])
  console.log('结果回填确认、重新识别、分段全文、未知内容和关闭识别测试通过')
} finally {
  await browser.close()
}
