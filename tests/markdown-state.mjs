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
    page.on('dialog', dialog => dialog.accept())
    await page.addInitScript(() => {
      window.fxxkkit = {
        async saveDocument(name, text, handle) {
          if (window.cancelNext) return null
          window.lastWrite = text
          window.lastHandle = handle ?? null
          return { name, handle: 'notes-test' }
        },
      }
    })
    await page.goto(new URL('../dist/index.html', import.meta.url).href)
    const button = name => page.getByRole('button', { name, exact: true })
    const source = page.getByRole('textbox', { name: quick ? '输入内容' : 'Markdown 源码', exact: true })
    const key = keys => source.press('ControlOrMeta+' + keys)
    const waitState = async (dirty, stored = Number(dirty)) => {
      assert.equal(await page.evaluate(() =>
        !window.dispatchEvent(new Event('beforeunload', { cancelable: true }))), dirty)
      if (!quick) assert.equal(await page.locator('.opened-row .draft-dot:visible').count(), Number(dirty))
      await page.waitForFunction(async stored => {
        const read = r => new Promise(resolve => { r.onsuccess = () => resolve(r.result) })
        const db = await read(indexedDB.open('workkit-drafts'))
        const count = await read(db.transaction('bodies').objectStore('bodies').count())
        db.close()
        return count === stored
      }, stored)
    }
    if (!quick) await button('返回工作区').click()
    const file = { name: 'notes.md', mimeType: 'text/markdown', buffer: Buffer.from('# 版本记录\r\n\r\nabc') }
    await page.getByLabel(quick ? '在极简模式打开文件' : '在工作区打开文件').setInputFiles(file)
    await source.waitFor()
    if (quick) await button('执行').click()
    const original = '# 版本记录\n\nabc'
    assert.equal(await source.inputValue(), original)
    await waitState(false)
    if (quick) {
      for (const name of ['Base64 编码', 'Markdown 预览']) {
        await button('选择操作').click()
        await page.getByRole('option', { name, exact: true }).click()
        await waitState(false)
      }
    }
    await key('a')
    await source.press('Backspace')
    assert.equal(await source.inputValue(), '')
    await waitState(true)
    await key('w')
    await page.getByRole('dialog').getByRole('button', { name: '取消' }).click()
    await key('z')
    assert.equal(await source.inputValue(), original)
    await waitState(false)
    await source.evaluate(el => { el.focus(); el.setSelectionRange(el.value.length, el.value.length) })
    await source.press('d')
    await waitState(true)
    await key('s')
    await page.getByText('已保存 notes.md', { exact: true }).waitFor()
    assert.equal(await page.evaluate(() => window.lastHandle), null)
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
    if (quick) {
      const paste = async (text, label) => {
        await source.evaluate((el, text) => {
          el.focus()
          el.select()
          const clipboardData = new DataTransfer()
          clipboardData.setData('text/plain', text)
          el.dispatchEvent(new ClipboardEvent('paste', { clipboardData, bubbles: true, cancelable: true }))
        }, text)
        await button('选择操作').getByText(label, { exact: true }).waitFor()
      }
      await page.evaluate(() => { window.cancelNext = false })
      await source.press('End')
      await source.press('x')
      await paste('<order/>', 'XML 格式化')
      await key('z')
      await waitState(true)
      await key('z')
      assert.equal(await source.inputValue(), saved)
      await waitState(false)
      await key('s')
      assert.equal(await page.evaluate(() => window.lastHandle), 'notes-test')

      // Reusing the same file name for a different Markdown document must not
      // retroactively mark an old undo snapshot as a confirmed disk write.
      await paste('{"order":1}', 'JSON 格式化')
      const second = '# 第二版\n\n- 新内容'
      await paste(second, 'Markdown 预览')
      await key('s')
      assert.equal(await page.evaluate(() => window.lastHandle), null)
      await waitState(false)
      await key('z')
      await key('z')
      assert.equal(await source.inputValue(), saved)
      assert.equal(await page.evaluate(() => window.lastWrite), second)
      await waitState(true)
      await key('w')
      await page.getByRole('dialog').getByRole('button', { name: '取消' }).click()
      await key('Shift+z')
      await key('Shift+z')
      assert.equal(await source.inputValue(), second)
      await waitState(false)
    }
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
    if (quick) {
      // Batch import initializes all documents, including the hidden one.
      const open = files => page.locator('.quick-mode:visible').getByLabel('在极简模式打开文件').setInputFiles(files)
      const other = { ...file, name: 'review.markdown', buffer: Buffer.from('# 待审核') }
      await open([file, other])
      const tabs = page.locator('.quick-tab:visible')
      await tabs.nth(1).waitFor()
      await waitState(false)
      await key('w')
      await tabs.filter({ hasText: 'review.markdown' }).waitFor()
      assert.equal(await tabs.count(), 1)
      await waitState(false)
      await button('在工作区打开').click()
      await page.getByLabel('Markdown 源码').waitFor()
      await waitState(false)
      await button('极简模式').click()
      await key('a')
      await source.press('Backspace')
      await waitState(true)
      await page.reload()
      await button('恢复草稿').click()
      await tabs.filter({ hasText: 'review.markdown' }).waitFor()
      assert.equal(await source.inputValue(), '')
      await waitState(true)
      await key('w')
      await button('取消').click()
      await key('s')
      await page.getByText('已保存 review.markdown', { exact: true }).waitFor()
      assert.deepEqual(await page.evaluate(() => [window.lastWrite, window.lastHandle]), ['', null])
      await waitState(false)

      // Temporary documents warn about actual edits but never create disk drafts.
      await button('新建窗口选项').click()
      await button('新建临时窗口').click()
      await open(other)
      await button('选择操作').getByText('Markdown 预览').waitFor()
      await waitState(false)
      await button('新建窗口选项').click()
      await button('继续临时输入').click()
      assert.equal(await source.inputValue(), '# 待审核')
      await key('a')
      await source.press('Backspace')
      await waitState(true, 0)
      await button('关闭临时窗口').click()
      await button('关闭窗口').click()
      await waitState(false)
    }
    assert.deepEqual(errors, [])
    await page.close()
  }
  console.log('双模式 Markdown 保存、跨工具撤销与重做、取消另存为、清空和草稿移除测试通过')
} finally {
  await browser.close()
}
