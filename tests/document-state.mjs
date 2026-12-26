// Isolated simulated desktop file picker. No handles or document text leave this profile.
import assert from 'node:assert/strict'
import { chromium } from 'playwright-core'

const browser = await chromium.launch(
  process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : { channel: 'chrome' },
)
try {
  const page = await browser.newPage({ viewport: { width: 1280, height: 800 } })
  page.setDefaultTimeout(7000)
  const errors = []
  page.on('pageerror', error => errors.push(error.message))
  await page.context().setOffline(true)
  await page.addInitScript(() => {
    window.writes = []
    window.fxxkkit = {
      saveDocument(name, content, handle) {
        window.writes.push({ name, content, handle: handle ?? null })
        return new Promise(resolve => { window.finishSave = resolve })
      },
    }
  })
  await page.goto(new URL('../dist/index.html', import.meta.url).href)
  const button = name => page.getByRole('button', { name, exact: true })
  const quick = page.locator('.quick-tab.active:visible')
  const workspace = page.locator('.opened-row .active:visible')
  const input = page.getByLabel('输入内容', { exact: true })
  const picker = page.getByLabel('搜索窗口', { exact: true })
  const matches = page.locator('.window-matches button')
  const open = async (name, text, quick = true) => {
    const picker = quick ? page.locator('.quick-mode:visible').getByLabel('在极简模式打开文件')
      : page.getByLabel('在工作区打开文件')
    await picker.setInputFiles({ name, mimeType: 'text/plain', buffer: Buffer.from(text) })
    await page.waitForFunction(text => Array.from(document.querySelectorAll('textarea'))
      .some(el => el.getClientRects().length && el.value === text), text)
  }
  const rename = async (tab, name) => {
    await tab.dblclick()
    const field = page.getByLabel('重命名', { exact: true })
    await field.fill(name)
    await field.press('Enter')
    await tab.getByText(name, { exact: true }).waitFor()
  }
  const search = async (name, title, file) => {
    await page.keyboard.press('ControlOrMeta+p')
    await picker.fill(name)
    assert.equal(await matches.count(), title ? 1 : 0, name)
    if (title) {
      assert.equal(await matches.locator('span').textContent(), title)
      if (file) assert.equal(await matches.locator('em').textContent(), file)
      await picker.press('Enter')
    } else await picker.press('Escape')
    await picker.waitFor({ state: 'hidden' })
  }
  const complete = (name, handle) => page.evaluate(data => window.finishSave(data), { name, handle })
  const lastWrite = () => page.evaluate(() => window.writes.at(-1))
  const clear = async () => {
    await button('清空输入').click()
    await button('撤销').waitFor()
  }
  const original = '# 快速笔记'
  await open('First-Notes.md', original)
  await input.press('Enter')
  await rename(quick, '接口笔记')
  await search('FIRST  笔记 Markdown', '接口笔记', 'First-Notes.md')
  await input.press('ControlOrMeta+Shift+s')
  await complete('renamed.md', 'file-A')
  await page.getByText('已保存 renamed.md').waitFor()
  await search('first-notes', '接口笔记', 'First-Notes.md')
  await search('RENAMED', '接口笔记', 'renamed.md')
  await input.press('End')
  await input.press('x')
  await input.evaluate(el => { el.focus(); el.setSelectionRange(2, 4) })
  await clear()
  await button('撤销').click()
  await page.waitForFunction(() => document.activeElement.selectionStart === 2 && document.activeElement.selectionEnd === 4)
  assert.equal(await input.inputValue(), original + 'x')
  await input.press('ControlOrMeta+w')
  await button('取消').click()
  await input.press('ControlOrMeta+z')
  assert.equal(await input.inputValue(), original)
  await clear()
  await input.press('ControlOrMeta+z')
  await input.press('ControlOrMeta+s')
  assert.deepEqual(await lastWrite(), { name: 'renamed.md', content: original, handle: 'file-A' })
  await complete('renamed.md', 'file-A')

  // A confirmed Save As while detached must follow the restored document.
  await input.press('ControlOrMeta+Shift+s')
  await clear()
  await complete('current.md', 'file-B')
  await button('撤销').click()
  await search('current.md', '接口笔记', 'current.md')
  await input.press('ControlOrMeta+s')
  assert.deepEqual(await lastWrite(), { name: 'current.md', content: original, handle: 'file-B' })
  await complete('current.md', 'file-B')
  await clear()
  await button('撤销').click()
  await input.press('ControlOrMeta+w')
  await quick.waitFor({ state: 'hidden' })
  assert.equal(await page.getByRole('dialog').count(), 0, '撤销清空后已保存的文档可直接关闭')

  // The reused placeholder keeps its title. Search always finds the actual file.
  await button('返回工作区').click()
  await page.locator('.open-card b').getByText('Markdown 编辑', { exact: true }).click()
  await open('Orders-API.md', '# 订单', false)
  await search('orders-api', 'Markdown 编辑', 'Orders-API.md')
  await page.getByLabel('Markdown 源码').press('ControlOrMeta+s')
  await rename(workspace, '订单联调')
  await complete('Saved-Orders.md', 'file-C')
  await page.getByText('已保存 Saved-Orders.md').waitFor()
  await search('orders-API 订单', '订单联调', 'Orders-API.md')
  await search('saved-orders', '订单联调', 'Saved-Orders.md')

  await button('极简模式').click()
  await button('新建窗口选项').click()
  await button('新建临时窗口').click()
  await open('temporary-secret.md', '# 临时内容')
  await input.press('Enter')
  await quick.getByText(/临时窗口/).waitFor()
  await search('temporary-secret')
  await page.keyboard.press('ControlOrMeta+p')
  assert.doesNotMatch(await page.locator('.window-matches').innerHTML(), /temporary-secret|临时内容/)
  await picker.press('Escape')
  await search('联调 markdown', '订单联调', 'Saved-Orders.md')
  await workspace.getByText('订单联调').waitFor()
  assert.deepEqual(errors, [])
  console.log('跨模式搜索文件名和自定义名称、临时窗口隐私、清空撤销的保存目标与编辑状态测试通过')
} finally {
  await browser.close()
}
