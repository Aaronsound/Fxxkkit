import assert from 'node:assert/strict'
import { chromium } from 'playwright-core'

const browser = await chromium.launch(
  process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : { channel: 'chrome' },
)
try {
  for (const quick of [false, true]) {
    const page = await browser.newPage()
    page.setDefaultTimeout(7000)
    await page.context().setOffline(true)
    const errors = []
    page.on('pageerror', e => errors.push(e.message))
    await page.addInitScript(() => {
      window.fxxkkit = {
        async saveDocument(name, text) {
          if (window.cancelNext) return null
          window.lastWrite = text
          return { name, handle: 'notes-test' }
        },
      }
    })
    await page.goto(new URL('../dist/index.html', import.meta.url).href)
    const button = name => page.getByRole('button', { name, exact: true })
    const source = page.getByRole('textbox', { name: quick ? '输入内容' : 'Markdown 源码', exact: true })
    const key = keys => source.press('ControlOrMeta+' + keys)
    const waitState = async dirty => {
      assert.equal(await page.evaluate(() =>
        !window.dispatchEvent(new Event('beforeunload', { cancelable: true }))), dirty)
      if (!quick) assert.equal(await page.locator('.opened-row .draft-dot:visible').count(), Number(dirty))
      await page.waitForFunction(async dirty => {
        const read = r => new Promise(resolve => { r.onsuccess = () => resolve(r.result) })
        const db = await read(indexedDB.open('workkit-drafts'))
        const count = await read(db.transaction('bodies').objectStore('bodies').count())
        db.close()
        return count === Number(dirty)
      }, dirty)
    }
    if (!quick) await button('返回工作区').click()
    const file = { name: 'notes.md', mimeType: 'text/markdown', buffer: Buffer.from('# 版本记录\r\n\r\nabc') }
    await page.getByLabel(quick ? '在极简模式打开文件' : '在工作区打开文件').setInputFiles(file)
    await source.waitFor()
    if (quick) await button('执行').click()
    await source.evaluate(el => { el.focus(); el.setSelectionRange(el.value.length, el.value.length) })
    await source.press('d')
    await waitState(true)
    await key('s')
    await page.getByText('已保存 notes.md', { exact: true }).waitFor()
    const saved = await source.inputValue()
    assert.equal(saved, '# 版本记录\n\nabcd')
    assert.equal(await page.evaluate(() => window.lastWrite), saved.replaceAll('\n', '\r\n'))
    await source.press('e')
    await waitState(true)
    await key('z')
    assert.equal(await source.inputValue(), saved, '输入与保存不能合并成同一次撤销')
    await waitState(false)
    await key('Shift+z')
    await waitState(true)
    await page.evaluate(() => { window.cancelNext = true })
    await key('Shift+s')
    await waitState(true)
    await key('z')
    await waitState(false)
    // Removing all text is still a real modification to a previously saved file.
    await source.fill('')
    await waitState(true)
    await key('z')
    await waitState(false)
    await key('w')
    if (quick) {
      await page.locator('.quick-brand:visible').waitFor()
      assert.equal(await source.inputValue(), '')
    } else await source.waitFor({ state: 'hidden' })
    assert.equal(await page.locator('dialog[open]').count(), 0)
    await page.reload()
    await page.locator('.quick-brand:visible').waitFor()
    await waitState(false)
    assert.equal(await page.locator('dialog[open]').count(), 0)
    assert.deepEqual(errors, [])
    await page.close()
  }
  console.log('双模式 Markdown 保存后连续输入、撤销、取消另存为、清空和草稿移除测试通过')
} finally {
  await browser.close()
}
