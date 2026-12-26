import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { chromium } from 'playwright-core'

const browser = await chromium.launch(
  process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : { channel: 'chrome' },
)
const url = new URL('../dist/index.html', import.meta.url).href
const file = (name, text) => ({ name, mimeType: 'text/plain', buffer: Buffer.from(text) })
const xml = file('response.log', '<order><id>123</id></order>')
const json = file('request.dat', '{"order":123}')
const errors = []
try {
  const page = await browser.newPage()
  page.on('pageerror', (error) => errors.push(error.message))
  page.setDefaultTimeout(5500)
  const button = (name) => page.getByRole('button', { name, exact: true })
  const quick = page.getByLabel('在极简模式打开文件')
  const workspace = page.getByLabel('在工作区打开文件')
  const input = page.getByLabel('输入内容', { exact: true })
  const action = (name) => button('选择操作').getByText(name, { exact: true }).waitFor()
  const save = async () => {
    const pending = page.waitForEvent('download')
    await page.keyboard.press('ControlOrMeta+s')
    const item = await pending
    return readFile(await item.path(), 'utf8')
  }
  await page.goto(url)
  await quick.setInputFiles(xml)
  await action('XML 格式化')
  await input.press('Enter')
  await page.getByLabel('处理结果', { exact: true }).waitFor()
  const formatted = await save()
  assert.match(formatted, /\n  <id>123<\/id>/)
  await quick.setInputFiles([xml, json])
  await page.locator('.quick-tab').nth(2).waitFor()
  await action('XML 格式化')
  await page.locator('.quick-tab').last().click()
  await action('JSON 格式化')
  await button('返回工作区').click()
  await workspace.setInputFiles(xml)
  const output = page.locator('.output-pane:visible .cm-content')
  await output.getByText(/123/).waitFor()
  assert.equal(await save(), formatted)
  await workspace.setInputFiles(json)
  await output.getByText('"order"', { exact: true }).waitFor()
  assert.deepEqual(JSON.parse(await save()), { order: 123 })
  let downloads = 0
  page.on('download', () => downloads++)
  await page.locator('.input-pane:visible .cm-content').press('x')
  await page.keyboard.press('ControlOrMeta+s')
  await page.locator('.output-pane:visible .error').waitFor()
  await page.keyboard.press('ControlOrMeta+s')
  await page.waitForTimeout(200)
  assert.equal(downloads, 0)
  await button('极简模式').click()
  await button('新建窗口').click()
  await button('设置').click()
  await page.getByRole('button', { name: '关闭识别', exact: true }).click()
  await page.keyboard.press('Escape')
  await quick.setInputFiles(xml)
  await page.waitForFunction(() => document.querySelector('.quick-mode[data-active=true] textarea').value.includes('<id>'))
  await action('JSON 格式化')
  await page.close()

  const doc = await browser.newPage()
  doc.setDefaultTimeout(5500)
  doc.on('pageerror', (error) => errors.push(error.message))
  await doc.goto(url)
  const area = doc.getByRole('textbox', { name: '输入内容', exact: true })
  const dirty = () => doc.evaluate(() => !window.dispatchEvent(new Event('beforeunload', { cancelable: true })))
  const drafts = (n) => doc.waitForFunction(async (n) => {
    const read = (r) => new Promise((resolve) => { r.onsuccess = () => resolve(r.result) })
    const db = await read(indexedDB.open('workkit-drafts'))
    const count = await read(db.transaction('bodies').objectStore('bodies').count())
    db.close()
    return count === n
  }, n)
  await doc.getByLabel('在极简模式打开文件').setInputFiles(file('note.md', '# one'))
  await doc.getByText('Markdown 预览', { exact: true }).first().waitFor()
  await area.press('Enter')
  await drafts(1)
  const download = doc.waitForEvent('download')
  await area.press('ControlOrMeta+s')
  await download
  assert.equal(await dirty(), true)
  await doc.evaluate(() => {
    window.fxxkkit = {
      saveDocument: () => new Promise((resolve) => {
        window.complete = () => { resolve({ name: 'note.md', handle: 'test' }); delete window.complete }
      }),
    }
  })
  await area.press('ControlOrMeta+s')
  await area.fill('# two')
  await doc.evaluate(() => window.complete())
  await doc.getByText(/最新修改尚未保存/).waitFor()
  assert.equal(await dirty(), true)
  await area.press('ControlOrMeta+s')
  await doc.getByRole('button', { name: '新建窗口', exact: true }).click()
  await doc.locator('.quick-brand').waitFor()
  await doc.evaluate(() => window.complete())
  await drafts(0)
  assert.equal(await dirty(), false)
  await doc.locator('.quick-tab:visible').click()
  await area.fill('# three')
  await drafts(1)
  assert.equal(await dirty(), true)
  await area.fill('# two')
  await drafts(0)
  await area.press('ControlOrMeta+w')
  await doc.locator('.quick-brand').waitFor()
  assert.equal(await doc.locator('dialog[open]').count(), 0)
  assert.deepEqual(errors, [])
  console.log('单文件、批量和工作区识别，保存结果与 Markdown 写入后的草稿状态测试通过')
} finally {
  await browser.close()
}
