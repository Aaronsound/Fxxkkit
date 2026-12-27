import assert from 'node:assert/strict'
import { chromium } from 'playwright-core'

const browser = await chromium.launch(
  process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : { channel: 'chrome' },
)
try {
  const page = await browser.newPage()
  await page.context().setOffline(true)
  await page.clock.install()
  page.setDefaultTimeout(6000)
  const errors = []
  page.on('pageerror', error => errors.push(error.message))
  await page.goto(new URL('../dist/index.html', import.meta.url).href)
  const button = name => page.getByRole('button', { name, exact: true })
  const click = name => button(name).click()
  const press = keys => page.keyboard.press('ControlOrMeta+' + keys)
  const input = page.getByRole('textbox', { name: '输入内容', exact: true })
  const tabs = page.locator('.quick-tab:visible')
  const choose = async name => {
    await click('选择操作')
    await page.getByRole('option', { name, exact: true }).click()
  }
  const open = (name, text) => page.getByLabel('在极简模式打开文件').setInputFiles({
    name, mimeType: 'text/plain', buffer: Buffer.from(text),
  })

  // An empty file is a real pending document. Closing or reopening it must
  // neither run the tool nor create a visible tab.
  assert.equal(await button('关闭未执行输入').count(), 0)
  await open('empty.md', '')
  await button('关闭未执行输入').waitFor()
  await click('新建窗口')
  await click('继续输入')
  await press('w')
  assert.equal(await page.getByRole('dialog').count(), 0)
  assert.equal(await button('继续输入').count(), 0)
  assert.equal(await button('选择操作').innerText(), 'JSON 格式化')
  await press('Shift+t')
  assert.equal(await button('选择操作').innerText(), 'Markdown 预览')
  assert.equal(await tabs.count(), 0)

  // Dirty pending input uses the same confirmation and in-memory undo as
  // an executed window, including the snapshot taken before confirmation.
  const note = '# 还没执行'
  await input.fill(note)
  await click('收起窗口列表')
  await click('关闭未执行输入')
  await click('取消')
  assert.equal(await input.inputValue(), note)
  await click('清空输入')
  await choose('XML 格式化')
  await press('w')
  await button('关闭窗口').waitFor()
  await page.clock.fastForward(5100)
  await click('关闭窗口')
  await press('Shift+t')
  await click('展开窗口列表')
  assert.equal(await input.inputValue(), note)
  assert.equal(await button('选择操作').innerText(), 'Markdown 预览')
  assert.equal(await tabs.count(), 0)
  await press('w')
  await click('关闭窗口')

  const first = '{"order":{"id":1}}'
  const second = '{"order":{"id":2}}'
  await input.fill(first)
  await input.press('Enter')
  await click('树形')
  await click('展开 order')
  await click('清空输入')
  await choose('XML 格式化')
  await choose('Base64 编码')
  await input.press('ControlOrMeta+z')
  await button('折叠 order').waitFor()
  assert.equal(await input.inputValue(), first)
  assert.equal(await button('选择操作').innerText(), 'JSON 格式化')

  // The original five-second deadline still applies after changing tools.
  await click('清空输入')
  await page.clock.fastForward(3000)
  await choose('XML 格式化')
  assert.ok(await button('撤销').isVisible())
  await page.clock.fastForward(2100)
  assert.equal(await button('撤销').count(), 0)
  assert.equal(await input.inputValue(), '')
  await press('w')

  // File suffixes are display-only and follow the document through reordering.
  await open('orders.json', first)
  await button('关闭未执行输入').waitFor()
  await input.press('Enter')
  await open('orders.json', second)
  await tabs.nth(1).waitFor()
  assert.deepEqual(await tabs.locator('strong').allTextContents(), ['orders.json', 'orders.json 2'])
  await tabs.last().press('Alt+ArrowUp')
  assert.deepEqual(await tabs.locator('strong').allTextContents(), ['orders.json 2', 'orders.json'])
  await tabs.last().click()
  assert.equal(await input.inputValue(), first)
  await press('p')
  const search = page.getByLabel('搜索窗口', { exact: true })
  await search.fill('orders.json')
  const matches = page.locator('.window-matches button')
  assert.deepEqual(await matches.locator('span').allTextContents(), ['orders.json 2', 'orders.json'])
  await search.fill('orders.json 2')
  assert.equal(await matches.count(), 1)
  await search.press('Enter')
  assert.equal(await input.inputValue(), second)
  assert.equal(await page.locator('.quick-filename:visible').innerText(), 'orders.json')
  assert.deepEqual(errors, [])
  console.log('极简未执行输入关闭与恢复、跨操作清空撤销、同名文件排序与切换测试通过')
} finally {
  await browser.close()
}
