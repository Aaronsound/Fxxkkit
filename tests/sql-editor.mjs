import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { chromium } from 'playwright-core'
import { formatSql } from '../src/sql.ts'

const browser = await chromium.launch(
  process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : { channel: 'chrome' },
)
try {
  const page = await browser.newPage()
  await page.context().setOffline(true)
  page.setDefaultTimeout(8000)
  const errors = []
  page.on('pageerror', e => errors.push(e.message))
  await page.addInitScript(() => {
    Object.defineProperty(navigator, 'clipboard', { value: { writeText: async text => { window.copy = text } } })
  })
  await page.goto(new URL('../dist/index.html', import.meta.url).href)
  const btn = name => page.getByRole('button', { name, exact: true })
  const click = name => btn(name).click()
  const input = page.getByLabel('输入内容', { exact: true })
  const paste = text => input.evaluate((el, text) => {
    el.focus()
    el.select()
    const clipboardData = new DataTransfer()
    clipboardData.setData('text/plain', text)
    const event = new ClipboardEvent('paste', { clipboardData, bubbles: true, cancelable: true })
    if (el.dispatchEvent(event)) document.execCommand('insertText', false, text)
  }, text)
  const check = async expected => {
    await click('复制结果')
    assert.equal(await page.evaluate(() => window.copy), expected)
  }
  const save = async expected => {
    const [file] = await Promise.all([page.waitForEvent('download'), click('保存结果')])
    assert.ok(file.suggestedFilename().endsWith('.sql'))
    assert.equal(await readFile(await file.path(), 'utf8'), expected)
  }
  const source = "select id,amount from orders where status='paid' order by amount desc;"
  await paste(source)
  assert.equal(await btn('选择操作').innerText(), 'SQL 格式化')
  await input.press('Enter')
  await check(formatSql(source, '  ', 0))
  await page.locator('.quick-output:visible span').getByText('SELECT', { exact: true }).waitFor()
  await click('SQL 方言')
  await click('PostgreSQL')
  const next = 'select data::jsonb from events where id=$1;'
  await paste(next)
  assert.equal(await btn('选择操作').innerText(), 'PostgreSQL 格式化')
  await check(formatSql(next, '  ', 2))
  await save(formatSql(next, '  ', 2))
  assert.equal(await input.inputValue(), next)
  await click('在工作区打开')
  assert.equal(await btn('SQL 方言').innerText(), 'PostgreSQL')
  await click('缩进方式')
  await click('4 空格')
  assert.equal(await btn('SQL 方言').innerText(), 'PostgreSQL')
  await check(formatSql(next, '    ', 2))
  await click('文本对比')
  assert.equal(await page.getByLabel('原始文本', { exact: true }).inputValue(), next)
  assert.equal(await page.getByLabel('对比文本', { exact: true }).inputValue(), formatSql(next, '    ', 2))
  await page.keyboard.press('Escape')
  await page.getByLabel('在工作区打开文件').setInputFiles({
    name: 'orders.sql', mimeType: 'text/plain', buffer: Buffer.from(source),
  })
  await page.locator('.heading:visible .filename').getByText('orders.sql').waitFor()
  await save(formatSql(source, '    ', 0))
  await click('全部工具')
  const card = name => page.locator('.open-card b').getByText(name, { exact: true })
  for (const name of ['SQL 格式化', '文本对比', 'JWT 解析']) assert.equal(await card(name).count(), 1)
  await card('SQL 格式化').click()
  await click('SQL 方言')
  await click('MySQL')
  assert.equal(await btn('SQL 方言').innerText(), 'MySQL')
  assert.deepEqual(errors, [])
  console.log('SQL 智能识别、切换方言、调整缩进、跨模式、对比与 .sql 文件往返测试通过')
} finally {
  await browser.close()
}
