// Removing a live copy suppresses this text revision, even when the editor
// gets a fresh key. A different window with identical text remains independent.
import assert from 'node:assert/strict'
import { chromium } from 'playwright-core'

const browser = await chromium.launch(
  process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : { channel: 'chrome' },
)
try {
  const page = await browser.newPage()
  page.setDefaultTimeout(6000)
  await page.context().setOffline(true)
  const errors = []
  page.on('pageerror', e => errors.push(e.message))
  const button = name => page.getByRole('button', { name, exact: true })
  const click = name => button(name).click()
  const press = keys => page.keyboard.press('ControlOrMeta+' + keys)
  const input = page.getByRole('textbox', { name: '输入内容', exact: true })
  const quick = page.locator('.quick-tab.active:visible')
  const workspace = page.locator('.opened-row .active:visible')
  const editor = page.getByRole('textbox', { name: 'Markdown 源码', exact: true })
  const text = '{"order":{"id":42}}'
  const manager = page.locator('dialog.draft-manager')
  async function remove(name) {
    await click('草稿箱')
    await manager.getByLabel('搜索草稿').fill(name)
    await manager.locator('pre').filter({ hasText: text }).waitFor()
    await click('删除草稿')
    await click('确认删除')
    await manager.getByText(/暂无草稿|没有匹配的草稿/).waitFor()
    await page.keyboard.press('Escape')
    await manager.waitFor({ state: 'detached' })
  }
  async function rename(tab, name) {
    await tab.dblclick()
    const field = page.getByLabel('重命名', { exact: true })
    await field.fill(name)
    await field.press('Enter')
    await tab.getByText(name, { exact: true }).waitFor()
  }
  const snapshot = () => page.evaluate(async () => {
    // Force a flush so the assertion covers the actual persisted records.
    window.dispatchEvent(new Event('pagehide'))
    const get = request => new Promise((resolve, reject) => {
      request.onsuccess = () => resolve(request.result)
      request.onerror = () => reject(request.error)
    })
    const db = await get(indexedDB.open('workkit-drafts'))
    const records = await get(db.transaction('bodies').objectStore('bodies').getAll())
    db.close()
    return records.map(doc => (doc.draft ?? doc).input).sort()
  })
  const reopen = async (tab, action, name) => {
    await press('w')
    await click(action)
    await press('Shift+t')
    await tab.getByText(name, { exact: true }).waitFor()
  }
  await page.goto(new URL('../dist/index.html', import.meta.url).href)
  await input.fill(text)
  await remove('order')
  await input.press('Enter')
  await rename(quick, '极简订单')
  await click('树形')
  await click('展开 order')
  assert.deepEqual(await snapshot(), [])
  await reopen(quick, '关闭窗口', '极简订单')
  await button('折叠 order').waitFor()
  assert.equal(await input.inputValue(), text)
  assert.deepEqual(await snapshot(), [])

  // Undoing a clear (including a close during the undo interval) is a restore.
  await click('清空输入')
  await click('撤销')
  assert.equal(await input.inputValue(), text)
  assert.deepEqual(await snapshot(), [])
  await click('清空输入')
  await reopen(quick, '关闭窗口', '极简订单')
  assert.equal(await input.inputValue(), text)
  assert.deepEqual(await snapshot(), [])

  await click('返回工作区')
  await page.locator('.open-card b').getByText('Markdown 编辑', { exact: true }).click()
  await editor.fill(text)
  await rename(workspace, '工作区订单')
  assert.deepEqual(await snapshot(), [text])
  await remove('工作区订单')
  await rename(workspace, '改名订单')
  await reopen(workspace, '关闭工具', '改名订单')
  assert.equal(await editor.inputValue(), text)
  assert.deepEqual(await snapshot(), [])
  await click('极简模式')
  const newer = '{"order":{"id":43}}'
  await input.fill(newer)
  assert.deepEqual(await snapshot(), [newer])
  await click('返回工作区')
  await editor.fill('待复查')
  assert.deepEqual(await snapshot(), [newer, '待复查'])
  assert.deepEqual(errors, [])
  console.log('双模式已删除草稿在窗口恢复、重命名和撤销清空时不重建，独立窗口与后续编辑正常保存')
} finally {
  await browser.close()
}
