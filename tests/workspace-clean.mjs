// Test visible dirty state, quit protection and the actual IndexedDB records together.
import assert from 'node:assert/strict'
import { chromium } from 'playwright-core'

const browser = await chromium.launch(
  process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : { channel: 'chrome' },
)
try {
  const page = await browser.newPage({ viewport: { width: 1280, height: 805 } })
  page.setDefaultTimeout(8000)
  await page.context().setOffline(true)
  const errors = []
  page.on('pageerror', error => errors.push(error.message))
  page.on('dialog', dialog => dialog.accept())
  await page.goto(new URL('../dist/index.html', import.meta.url).href)
  const button = name => page.getByRole('button', { name, exact: true })
  const click = name => button(name).click()
  const input = page.locator('.input-pane:visible .cm-content')
  const current = page.locator('.opened-row .tool-row.active:visible')
  const undo = () => input.press('ControlOrMeta+z')
  const redo = () => input.press('ControlOrMeta+Shift+z')
  const load = (name, text, quick = false) =>
    page.getByLabel(quick ? '在极简模式打开文件' : '在工作区打开文件')
      .setInputFiles({ name, mimeType: 'text/plain', buffer: Buffer.from(text) })
  const paste = async value => {
    await input.press('ControlOrMeta+a')
    await input.evaluate((el, text) => {
      const clipboardData = new DataTransfer()
      clipboardData.setData('text/plain', text)
      const paste = new ClipboardEvent('paste', { clipboardData, bubbles: true, cancelable: true })
      if (el.dispatchEvent(paste)) document.execCommand('insertText', false, text)
    }, value)
  }
  const check = async (dirty, documents = Number(dirty)) => {
    await current.waitFor()
    assert.equal(await current.locator('.draft-dot').count(), Number(dirty))
    const status = await page.evaluate(async () => {
      const quit = !window.dispatchEvent(new Event('beforeunload', { cancelable: true }))
      window.dispatchEvent(new Event('pagehide'))
      const read = request => new Promise(resolve => { request.onsuccess = () => resolve(request.result) })
      const db = await read(indexedDB.open('workkit-drafts'))
      const data = await read(db.transaction('bodies').objectStore('bodies').getAll())
      db.close()
      return { quit, count: data.length, text: JSON.stringify(data, (_, v) => v instanceof Map ? [...v] : v) }
    })
    assert.equal(status.quit, documents > 0)
    assert.equal(status.count, documents)
    return status.text
  }

  await click('返回工作区')
  await page.locator('.open-card b').getByText('JSON 格式化', { exact: true }).click()
  const original = '{"id":"unique-file-original"}'
  const changed = '{"id":"updated"}'
  await load('orders.json', original)
  await page.locator('.heading:visible .filename').getByText('orders.json').waitFor()
  await check(false)
  await input.press('ControlOrMeta+End')
  await input.press('Space')
  await check(true)
  await undo()
  await check(false)
  await redo()
  await check(true)
  await undo()
  await click('树形')
  await button('折叠 JSON').waitFor()
  await paste(changed)
  assert.ok(!(await check(true)).includes('unique-file-original'), '原文基线不得写入编辑后的草稿')

  // Copies share the reference text, never each other's dirty flag.
  await current.click({ button: 'right' })
  await page.getByRole('menuitem', { name: '复制窗口' }).click()
  await page.locator('.opened-row').nth(1).waitFor()
  await check(true, 2)
  await paste(original)
  await check(false, 1)
  await input.press('ControlOrMeta+w')
  await page.locator('.opened-row').nth(1).waitFor({ state: 'hidden' })
  await check(true)
  await click('清空输入')
  await click('继续')
  await check(false)
  await undo()
  await check(true)
  await undo()
  await check(false)

  // A second open of the same name has a distinct baseline. Native file
  // effects must compare complete text, even when only line endings change.
  const mixed = '{\r\n"id":"other"\n}\r'
  await load('orders.json', mixed)
  await page.locator('.opened-row').nth(1).waitFor()
  await check(false)
  await paste(mixed.replace(/\r\n?/g, '\n'))
  await check(true)
  await paste(mixed)
  await check(false)
  await undo()
  await check(true)
  await undo()
  await check(false)

  const large = '{"body":"' + 'x'.repeat(280000) + '"}'
  await load('paged.json', large)
  await page.getByLabel('输入所在段').waitFor()
  await input.press('ControlOrMeta+Home')
  await input.press('Space')
  await check(true)
  await undo()
  await check(false)
  await redo()
  await check(true)
  await undo()
  await check(false)

  // A modified file from quick mode keeps its real original. Returning to
  // it in the workspace must not clear the unrelated pending quick edit.
  await click('极简模式')
  await load('cross.json', original, true)
  const area = page.getByRole('textbox', { name: '输入内容' })
  await page.waitForFunction(text => document.querySelector('.composer textarea').value === text, original)
  await click('执行')
  await area.fill(changed)
  await click('在工作区打开')
  await button('cross.json').waitFor()
  await check(true, 2)
  await paste(original)
  await check(false, 1)
  await undo()
  await check(true, 2)
  // Restored drafts do not have a file baseline or a confirmed save.
  await page.reload()
  await click('恢复草稿')
  await button('cross.json').waitFor()
  await input.press('ControlOrMeta+End')
  await input.press('Space')
  await undo()
  await check(true, 2)
  assert.deepEqual(errors, [])
  console.log('工作区文件修改与撤销、草稿清理、复制、换行、分段及跨模式基线测试通过')
} finally {
  await browser.close()
}
