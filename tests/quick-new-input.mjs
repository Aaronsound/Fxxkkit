// A new input is independent from all unfinished inputs and open files.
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
  page.on('pageerror', error => errors.push(error.message))
  page.on('dialog', dialog => dialog.accept())
  await page.goto(new URL('../dist/index.html', import.meta.url).href)

  const button = name => page.getByRole('button', { name, exact: true })
  const click = name => button(name).click()
  const input = page.getByRole('textbox', { name: '输入内容', exact: true })
  const tabs = page.locator('.quick-tab:visible')
  const matches = page.locator('.window-matches button')
  const action = () => button('选择操作').innerText()
  const key = keys => page.keyboard.press(keys)
  const choose = async name => {
    await click('选择操作')
    await page.getByRole('option', { name, exact: true }).click()
  }
  const open = (name, text) => page.getByLabel('在极简模式打开文件').setInputFiles({
    name, mimeType: 'text/plain', buffer: Buffer.from(text),
  })
  const paste = text => input.evaluate((el, text) => {
    const clipboardData = new DataTransfer()
    clipboardData.setData('text/plain', text)
    el.dispatchEvent(new ClipboardEvent('paste', { clipboardData, bubbles: true, cancelable: true }))
  }, text)
  const pick = async query => {
    const search = page.getByLabel('搜索窗口', { exact: true })
    await search.fill(query)
    assert.equal(await matches.count(), 1)
    await search.press('Enter')
    await search.waitFor({ state: 'detached' })
  }
  const fresh = async () => {
    assert.equal(await input.inputValue(), '')
    assert.equal(await action(), 'JSON 格式化')
    await page.waitForFunction(() => document.activeElement?.getAttribute('aria-label') === '输入内容')
  }

  const first = '还没执行的普通输入'
  const second = '<report>第二份</report>'
  const third = '{"third":true}'
  await choose('Base64 编码')
  await input.fill(first)
  await click('新建窗口')
  await fresh()
  await key('Control+Tab')
  assert.equal(await input.inputValue(), first)
  assert.equal(await action(), 'Base64 编码')
  await key('ControlOrMeta+Alt+n')
  await fresh()
  await choose('JSON 压缩')
  await click('新建窗口')
  await fresh()
  assert.equal(await page.locator('.quick-mode').count(), 2, '反复新建不保留空白编辑器')
  await paste(second)
  assert.equal(await action(), 'XML 格式化')
  await click('收起窗口列表')
  await click('新建窗口')
  await fresh()
  await click('展开窗口列表')
  assert.equal(await tabs.count(), 0)
  assert.doesNotMatch(await page.locator('.quick-sidebar').innerText(), /普通输入|第二份/)
  await input.fill(third)
  await key('ControlOrMeta+Alt+n')
  await fresh()
  await click('继续输入')
  assert.equal(await matches.count(), 3)
  await pick('third')
  assert.equal(await input.inputValue(), third)
  assert.equal(await tabs.count(), 0)
  await input.press('Enter')
  await tabs.first().dblclick()
  const rename = page.getByLabel('重命名', { exact: true })
  await rename.fill('保留这份订单')
  await rename.press('Enter')
  await tabs.first().getByText('保留这份订单').waitFor()

  // Opening from a custom title, a clean file and a dirty file preserves
  // each source. Distinct files can have the same base name.
  await open('report.xml', '<new/>')
  await tabs.nth(1).getByText('report.xml').waitFor()
  assert.equal(await action(), 'XML 格式化')
  await open('orders.json', '{"id":1}')
  await tabs.nth(2).getByText('orders.json').waitFor()
  await input.fill('{"id":11}')
  await open('orders.json', '{"id":2}')
  await tabs.nth(3).getByText('orders.json').waitFor()
  assert.equal(await input.inputValue(), '{"id":2}')
  await tabs.nth(2).click()
  assert.equal(await input.inputValue(), '{"id":11}')
  await tabs.nth(1).click()
  assert.equal(await input.inputValue(), '<new/>')
  await tabs.first().click()
  assert.equal(await input.inputValue(), third)

  // Only unfinished ordinary inputs belong in Resume. Temporary input
  // remains private and never becomes a restored draft.
  await click('新建窗口选项')
  await click('新建临时窗口')
  await input.fill('temporary-secret')
  await click('新建窗口')
  await fresh()
  await click('继续输入')
  assert.equal(await matches.count(), 2)
  assert.doesNotMatch(await page.locator('.window-matches').innerText(), /temporary-secret|订单|orders.json/)
  await pick('第二份')
  assert.equal(await action(), 'XML 格式化')
  assert.equal(await input.inputValue(), second)
  await key('ControlOrMeta+p')
  await pick(first)
  assert.equal(await input.inputValue(), first)
  await click('新建窗口选项')
  await click('继续临时输入')
  assert.equal(await input.inputValue(), 'temporary-secret')
  await tabs.first().click()
  await page.reload()
  await click('恢复草稿')
  await tabs.first().getByText('保留这份订单').waitFor()
  assert.equal(await tabs.count(), 2)
  await click('继续输入')
  assert.equal(await matches.count(), 2)
  await pick(first)
  assert.equal(await action(), 'Base64 编码')
  await input.press('Enter')
  assert.equal(await tabs.count(), 3)
  await click('继续输入')
  assert.equal(await input.inputValue(), second)
  assert.equal(await action(), 'XML 格式化')
  await click('清空输入')
  await click('新建窗口')
  await fresh()
  await click('继续输入')
  await click('撤销')
  assert.equal(await input.inputValue(), second)
  assert.deepEqual(errors, [])
  console.log('极简多份未执行输入、新建快捷键、独立操作、文件标题、临时隔离、恢复与清空撤销测试通过')
} finally {
  await browser.close()
}
