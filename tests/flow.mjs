// Exercise quick pipelines, document saves and locating errors in both editors.
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { chromium } from 'playwright-core'

const browser = await chromium.launch(
  process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : { channel: 'chrome' },
)
try {
  const page = await browser.newPage()
  page.setDefaultTimeout(8000)
  const errors = []
  page.on('pageerror', (error) => errors.push(error.message))
  page.on('dialog', (dialog) => dialog.accept())
  const button = (name) => page.getByRole('button', { name, exact: true })
  const input = page.getByRole('textbox', { name: '输入内容' })
  const output = page.locator('.quick-output:visible')
  const paste = async (text) => input.evaluate((el, value) => {
    el.focus()
    el.select()
    const clipboardData = new DataTransfer()
    clipboardData.setData('text/plain', value)
    const event = new ClipboardEvent('paste', { clipboardData, bubbles: true, cancelable: true })
    if (el.dispatchEvent(event)) document.execCommand('insertText', false, value)
  }, text)
  const file = (name, text) => ({ name, mimeType: 'text/plain', buffer: Buffer.from(text) })
  const open = async (name, text) => {
    await button('新建窗口').click()
    await page.locator('.quick-mode:visible').getByLabel('在极简模式打开文件').setInputFiles(file(name, text))
    await page.locator('.composer:visible textarea').and(page.locator(':not(:placeholder-shown)')).waitFor()
    await button('执行').click()
  }
  const download = async (name, text, shortcut = false) => {
    const pending = page.waitForEvent('download')
    if (shortcut) await page.keyboard.press('ControlOrMeta+s')
    else await button('保存结果').click()
    const saved = await pending
    assert.equal(saved.suggestedFilename(), name)
    assert.ok(await readFile(await saved.path(), 'utf8') === text, '保存全文与预览匹配')
  }
  async function locate(line) {
    await button('定位错误').click()
    await page.waitForFunction(() => document.activeElement?.matches('textarea[aria-invalid=true]'))
    const caret = await input.evaluate((el) => {
      const { value, selectionStart: start, selectionEnd: end } = el
      const last = value.indexOf('\n', start)
      return { start, end, line: value.slice(value.lastIndexOf('\n', start - 1) + 1, last === -1 ? undefined : last) }
    })
    assert.equal(caret.start, caret.end, '定位只移动光标，不能选中原文')
    assert.equal(caret.line, line)
  }
  await page.goto(new URL('../dist/index.html', import.meta.url).href)
  const json = '{"order":"12345","active":true}'
  const encoded = Buffer.from(json).toString('base64')
  await paste(encoded)
  await input.press('Enter')
  await button('下一步：JSON 格式化').click()
  await output.getByText(/"active": true/).waitFor()
  assert.equal(await input.inputValue(), json)
  await button('树形').click()
  await page.locator('.tree:visible').waitFor()
  await download('JSON 格式化.json', JSON.stringify(JSON.parse(json), null, 2), true)
  await button('上一步').click()
  assert.equal(await input.inputValue(), encoded)
  await output.getByText(json).waitFor()
  const rawUrl = encodeURIComponent('https://example.org/orders?id=123&status=pending')
  await paste(rawUrl)
  await button('下一步：URL 参数转 JSON').click()
  await button('下一步：JSON 格式化').click()
  await output.getByText(/"id": "123"/).waitFor()
  await button('清空输入').click()
  await button('撤销').click()
  await button('回到原文').click()
  assert.equal(await input.inputValue(), rawUrl)
  await open('订单.json', json)
  await output.getByText(/"active": true/).waitFor()
  await download('订单.json', JSON.stringify(JSON.parse(json), null, 2))
  await open('文档.xml', '<root><a>test</a></root>')
  await output.getByText(/<root>/).waitFor()
  await download('文档.xml', await output.textContent(), true)
  await button('树形').click()
  await page.locator('.tree:visible').getByText(/test/).first().waitFor()
  await input.fill('<root>\n<bad>\n</root>')
  await locate('</root>')

  // The first error is beyond four 64 KiB pages. Clicking should move the caret to the actual line.
  const invalid = '[\r\n' + '  123,\r\n'.repeat(40000) + '  BAD\r\n]'
  await open('错误.json', invalid)
  await locate('  BAD')
  assert.ok(Number(await page.locator('.composer:visible').getByLabel('输入所在段').inputValue()) >= 4)
  await open('说明.md', '# 订单')
  await output.getByText('订单').waitFor()
  await download('说明.md', '# 订单')
  await page.evaluate(() => {
    window.saves = []
    window.fxxkkit = {
      async saveDocument(filename, content, handle) {
        window.saves.push([filename, content, handle || null])
        return { name: '订单.md', handle: handle || 'document-' + window.saves.length }
      },
    }
  })
  await page.keyboard.press('ControlOrMeta+s')
  await input.fill('# 订单更新')
  await output.getByText('订单更新').waitFor()
  await page.keyboard.press('ControlOrMeta+s')
  await button('另存为').click()
  assert.deepEqual(await page.evaluate(() => window.saves), [
    ['说明.md', '# 订单', null],
    ['订单.md', '# 订单更新', 'document-1'],
    ['订单.md', '# 订单更新', null],
  ])
  await button('在工作区打开').click()
  await page.getByLabel('Markdown 源码').fill('# 工作区')
  await page.keyboard.press('ControlOrMeta+Shift+s')
  await button('保存').click()
  assert.deepEqual(await page.evaluate(() => window.saves.slice(-2)), [
    ['订单.md', '# 工作区', null], ['订单.md', '# 工作区', 'document-4'],
  ])
  const upload = page.getByLabel('在工作区打开文件')
  await upload.setInputFiles(file('错误.json', invalid))
  await button('定位错误').click()
  await page.locator('.input-pane:visible .cm-invalid-line').getByText(/BAD/).first().waitFor()
  assert.ok(await page.locator('.input-pane:visible .cm-content').evaluate((el) => el === document.activeElement))
  await upload.setInputFiles([file('A.json', '{"n":1}'), file('B.json', '{"n":2}')])
  await button('直接对比').click()
  await button('修改 1').waitFor()
  await page.keyboard.press('Escape')
  await upload.setInputFiles([file('A.json', json), file('B.xml', '<item/>')])
  await button('B.xml').waitFor()
  const menu = async (name, item) => {
    await button(name).click({ button: 'right' })
    await page.getByRole('menuitem', { name: item, exact: true }).click()
  }
  await menu('A.json', '复制窗口')
  await button('A.json 副本').waitFor()
  assert.equal(await page.locator('.input-pane:visible .cm-content').textContent(), json)
  // A copy of an unmodified file is still clean. Make a real edit
  // before testing the unsaved-window confirmation below.
  await page.locator('.input-pane:visible .cm-content').press('Space')
  await menu('A.json 副本', '新建临时窗口')
  await upload.setInputFiles(file('hidden-marker.json', '{"hidden-marker": true}'))
  await page.locator('.input-pane:visible .cm-content').getByText(/hidden-marker/).first().waitFor()
  assert.doesNotMatch(await page.title(), /hidden-marker/)
  await button('已打开').click()
  assert.doesNotMatch(await page.locator('.open-card:visible').allTextContents().then((t) => t.join('')), /hidden-marker/)
  await menu('A.json', '关闭其他窗口')
  await button('关闭其他窗口').click()
  assert.equal(await page.locator('.opened-row:visible').count(), 1)
  assert.deepEqual(errors, [])
  console.log('连续处理、保存与另存、跨段错误定位、工作区多窗口测试通过')
} finally {
  await browser.close()
}
