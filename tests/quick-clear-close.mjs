// The five-second undo snapshot can protect a close, never a disk draft.
import assert from 'node:assert/strict'
import { chromium } from 'playwright-core'

const browser = await chromium.launch(
  process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : { channel: 'chrome' },
)
try {
  const page = await browser.newPage()
  const errors = []
  page.on('pageerror', e => errors.push(e.message))
  page.setDefaultTimeout(6000)
  await page.clock.install()
  await page.context().setOffline(true)
  await page.goto(new URL('../dist/index.html', import.meta.url).href)
  const button = name => page.getByRole('button', { name, exact: true })
  const click = name => button(name).click()
  const press = keys => page.keyboard.press('ControlOrMeta+' + keys)
  const input = page.getByRole('textbox', { name: '输入内容', exact: true })
  const dialog = page.getByRole('dialog')
  const tabs = page.locator('.quick-tab:visible')
  const clear = async () => {
    await click('清空输入')
    await button('撤销').waitFor()
    assert.equal(await input.inputValue(), '')
  }
  const shutdownState = () => page.evaluate(async () => {
    const dirty = !window.dispatchEvent(new Event('beforeunload', { cancelable: true }))
    window.dispatchEvent(new Event('pagehide'))
    const read = req => new Promise((resolve, reject) => {
      req.onsuccess = () => resolve(req.result)
      req.onerror = () => reject(req.error)
    })
    const db = await read(indexedDB.open('workkit-drafts'))
    const drafts = await read(db.transaction('bodies').objectStore('bodies').count())
    db.close()
    return { dirty, drafts }
  })

  const original = '{"order":{"id":42}}'
  await input.fill(original)
  await input.press('Enter')
  await click('树形')
  await click('展开 order')
  await clear()
  assert.deepEqual(await shutdownState(), { dirty: true, drafts: 0 })
  await press('w')
  await click('取消')
  await click('撤销')
  assert.equal(await input.inputValue(), original)
  await button('折叠 order').waitFor()

  // Capture on request, even if confirmation takes longer than the undo window.
  await clear()
  await press('w')
  await button('关闭窗口').waitFor()
  await page.clock.fastForward(5100)
  assert.deepEqual(await shutdownState(), { dirty: false, drafts: 0 })
  await click('关闭窗口')
  await press('Shift+t')
  await button('折叠 order').waitFor()
  assert.equal(await input.inputValue(), original)

  // New input supersedes the snapshot. Closing other windows must protect
  // the next clear even while the editor is hidden.
  const revised = '{"revised":true}'
  await clear()
  await input.fill(revised)
  await press('w')
  await click('关闭窗口')
  await press('Shift+t')
  assert.equal(await input.inputValue(), revised)
  await clear()
  await click('新建窗口')
  await input.fill('{"keep":1}')
  await input.press('Enter')
  await tabs.filter({ hasText: 'keep' }).click({ button: 'right' })
  await page.getByRole('menuitem', { name: '关闭其他窗口' }).click()
  await click('关闭其他窗口')
  await press('Shift+t')
  assert.equal(await input.inputValue(), revised)

  // After expiry, a hidden, empty editor must no longer warn or restore
  // its pre-clear text. A private window never enters the reopen history.
  await clear()
  await tabs.first().click()
  await page.clock.fastForward(5100)
  await tabs.last().click({ button: 'right' })
  await page.getByRole('menuitem', { name: '关闭', exact: true }).click()
  await tabs.nth(1).waitFor({ state: 'detached' })
  assert.equal(await dialog.count(), 0)
  await press('Shift+t')
  assert.equal(await input.inputValue(), '')
  await tabs.first().click()
  await clear()
  await press('w')
  await click('关闭窗口')
  await click('新建窗口选项')
  await click('新建临时窗口')
  await input.fill('{"private":true}')
  await input.press('Enter')
  await clear()
  assert.deepEqual(await shutdownState(), { dirty: true, drafts: 0 })
  await press('w')
  await click('关闭窗口')
  await press('Shift+t')
  assert.equal(await input.inputValue(), '{"keep":1}')

  // A new file is independent. The earlier clear still protects the source
  // window but must not block a clean close of the file just opened.
  await clear()
  const file = '{"clean":true}'
  await page.locator('.quick-mode:visible').getByLabel('在极简模式打开文件').setInputFiles({
    name: 'clean.json', mimeType: 'application/json', buffer: Buffer.from(file),
  })
  await page.locator('.quick-filename:visible').getByText('clean.json').waitFor()
  assert.deepEqual(await shutdownState(), { dirty: true, drafts: 0 })
  await press('w')
  await button('撤销').waitFor()
  await press('Shift+t')
  assert.equal(await input.inputValue(), file)
  await page.clock.fastForward(5100)
  assert.deepEqual(await shutdownState(), { dirty: false, drafts: 0 })
  assert.deepEqual(errors, [])
  console.log('极简模式清空后关闭保护、确认超时、批量关闭、重新输入、临时窗口与过期隔离测试通过')
} finally {
  await browser.close()
}
