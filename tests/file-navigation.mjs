// Delay only the chosen file so the foreground can change during a read.
import assert from 'node:assert/strict'
import { chromium } from 'playwright-core'

const browser = await chromium.launch(
  process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : { channel: 'chrome' },
)
try {
  const page = await browser.newPage()
  page.setDefaultTimeout(8000)
  await page.context().setOffline(true)
  const errors = []
  page.on('pageerror', e => errors.push(e.message))
  await page.addInitScript(() => {
    const read = File.prototype.arrayBuffer
    File.prototype.arrayBuffer = async function () {
      if (this.name.startsWith('slow')) await new Promise(resolve => { window.finish = resolve })
      return read.call(this)
    }
    const set = Storage.prototype.setItem
    Storage.prototype.setItem = function (key, value) {
      if (key.startsWith('fxxkkit.notes.composer')) throw new DOMException('QuotaExceededError')
      set.call(this, key, value)
    }
  })
  await page.goto(new URL('../dist/index.html', import.meta.url).href)
  const click = name => page.getByRole('button', { name, exact: true }).click()
  const open = (...names) => page.getByLabel('在工作区打开文件').setInputFiles(names.map(name => ({
    name, mimeType: 'text/plain', buffer: Buffer.from(name.endsWith('.xml') ? '<order/>' : JSON.stringify({ name })),
  })))
  const selected = () => page.locator('.opened-row .tool-row.active').getAttribute('aria-label')
  const release = async name => {
    await page.evaluate(() => { window.finish(); delete window.finish })
    await page.locator('.opened-row [aria-label="' + name + '"]').waitFor({ state: 'attached' })
  }

  await click('返回工作区')
  await open('first.json')
  await page.locator('.heading:visible .filename').getByText('first.json').waitFor()
  await open('slow.json')
  await page.waitForFunction(() => !!window.finish)
  await click('随手记')
  const notes = page.getByRole('dialog', { name: '随手记' })
  const input = notes.getByLabel('记录内容')
  await input.fill('这份输入只有一份')
  await notes.getByRole('alert').waitFor()
  await release('slow.json')
  assert.equal(await selected(), 'first.json')
  assert.ok(await input.evaluate(el => document.activeElement === el))
  assert.equal(await input.inputValue(), '这份输入只有一份')
  assert.ok(await page.evaluate(() => !window.dispatchEvent(new Event('beforeunload', { cancelable: true }))))
  await input.press('Enter')
  await notes.locator('li.note-row').getByText('这份输入只有一份').waitFor()
  await notes.getByRole('button', { name: '关闭', exact: true }).click()
  await click('slow.json')
  await page.locator('.output-pane:visible .valid').waitFor()
  assert.match(await page.locator('.output-pane:visible .cm-content').innerText(), /slow\.json/)

  // A more recent file request keeps focus even when the first batch finishes last.
  await open('slow-batch.json', 'end.log')
  await page.waitForFunction(() => !!window.finish)
  await open('new.json')
  await page.locator('.heading:visible .filename').getByText('new.json').waitFor()
  await release('slow-batch.json')
  await page.locator('.opened-row [aria-label="end.log"]').waitFor()
  assert.equal(await selected(), 'new.json')

  // The old example tab is a reusable placeholder until the user starts
  // renaming it. Replacing it mid-edit would strand the shortcut guard.
  await click('全部工具')
  await page.locator('.open-card b').getByText('XML 格式化', { exact: true }).click()
  await open('slow.xml')
  await page.waitForFunction(() => !!window.finish)
  await page.locator('.opened-row .tool-row.active').press('F2')
  const title = page.getByRole('textbox', { name: '重命名', exact: true })
  await title.fill('订单模板')
  await release('slow.xml')
  assert.equal(await title.inputValue(), '订单模板')
  await title.press('Enter')
  assert.equal(await selected(), '订单模板')
  await page.keyboard.press('ControlOrMeta+p')
  await page.getByLabel('搜索窗口', { exact: true }).waitFor()
  await page.keyboard.press('Escape')
  await open('slow-edit.xml')
  await page.waitForFunction(() => !!window.finish)
  const editor = page.locator('.input-pane:visible .cm-content')
  await editor.press('ControlOrMeta+a')
  await page.keyboard.insertText('<working/>')
  await release('slow-edit.xml')
  assert.equal(await selected(), '订单模板')
  assert.equal(await editor.textContent(), '<working/>')
  assert.deepEqual(errors, [])
  console.log('慢文件读取期间的随手记输入、焦点、暂存失败保护和多批次打开顺序测试通过')
} finally {
  await browser.close()
}
