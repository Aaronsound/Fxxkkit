// All "writes" stop at an isolated desktop bridge. Check the actual source,
// including line endings, instead of the textarea's LF-normalized value.
import assert from 'node:assert/strict'
import { chromium } from 'playwright-core'

const browser = await chromium.launch(
  process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : { channel: 'chrome' },
)
try {
  const examples = [
    { original: '# 订单\r\n\r\n保留硬换行  \r\n\r\n', eol: '\r\n', gap: '' },
    { original: '末尾空格  ', eol: '\n', gap: '\n\n' },
    { original: '正文\n'.repeat(89000), eol: '\n', gap: '\n' },
  ]
  for (const { original, eol, gap } of examples) {
    const page = await browser.newPage()
    const errors = []
    page.on('pageerror', e => errors.push(e.message))
    page.setDefaultTimeout(6500)
    await page.context().setOffline(true)
    await page.addInitScript(() => {
      window.writes = []
      window.fxxkkit = {
        async saveDocument(name, text, handle) {
          window.writes.push([name, text, handle])
          return { name, handle: 'document' }
        },
      }
    })
    await page.goto(new URL('../dist/index.html', import.meta.url).href)
    const button = name => page.getByRole('button', { name, exact: true })
    const md = page.getByRole('textbox', { name: 'Markdown 源码' })
    const changed = page.locator('.opened-row .active .draft-dot:visible')
    const open = (name, input) => page.getByLabel('在工作区打开文件')
      .setInputFiles({ name, buffer: Buffer.from(input), mimeType: 'text/plain' })
    const write = async (expected, first = false) => {
      await button('保存').click()
      await changed.waitFor({ state: 'hidden' })
      const [name, text, handle] = await page.evaluate(() => window.writes.at(-1))
      assert.equal(name, 'notes.md')
      assert.equal(handle, first ? undefined : 'document')
      assert.equal(text, expected)
    }
    const data = { id: 102, remark: '保留 ' + '`'.repeat(3) + ' 分隔符' }
    const fence = '`'.repeat(4)
    const expected = original + gap + [fence + 'json', JSON.stringify(data, null, 2)
      .replaceAll('\n', eol), fence, ''].join(eol)
    await button('返回工作区').click()
    await open('notes.md', original)
    await md.waitFor()
    await write(original, true)
    await open('order.json', JSON.stringify(data))
    await button('发送到').click()
    await button('插入 notes.md').click()
    await changed.waitFor()
    await page.locator('.md-render:visible pre code').getByText(/保留/).waitFor()
    assert.ok((await md.inputValue()).endsWith(fence + '\n'))
    if (original.length > 262144) {
      const segment = page.getByLabel('文档所在段')
      assert.equal(Number(await segment.inputValue()), await segment.locator('option').count() - 1)
    }
    await md.press('ControlOrMeta+z')
    await changed.waitFor({ state: 'hidden' })
    await write(original)
    await md.press('ControlOrMeta+Shift+z')
    await changed.waitFor()
    await write(expected)
    // After a save, undo is now a change. Redo returns to the saved version.
    await md.press('ControlOrMeta+z')
    await changed.waitFor()
    await md.press('ControlOrMeta+Shift+z')
    await changed.waitFor({ state: 'hidden' })
    await write(expected)
    assert.deepEqual(errors, [])
    await page.close()
  }
  console.log('Markdown 跨窗口插入、末尾空格、换行风格、代码围栏、分段定位和撤销保存测试通过')
} finally {
  await browser.close()
}
