// Exercise actual keyboard events in a fresh profile, with synthetic drafts only.
import assert from 'node:assert/strict'
import { chromium } from 'playwright-core'

const browser = await chromium.launch(
  process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : { channel: 'chrome' },
)
try {
  const page = await browser.newPage()
  page.setDefaultTimeout(8000)
  const errors = []
  page.on('pageerror', (error) => errors.push(error.message))
  const press = (keys) => page.keyboard.press(keys)
  const button = (name) => page.getByRole('button', { name, exact: true })
  const input = page.getByRole('textbox', { name: '输入内容' })
  const quick = page.locator('.quick-tab.active:visible')
  const workspace = page.locator('.opened-row .active:visible')
  const editor = page.locator('.input-pane:visible .cm-content')
  const search = page.getByLabel('搜索窗口', { exact: true })
  const matches = page.locator('.window-matches button')
  const highlighted = matches.and(page.locator('.highlight'))
  const rename = async (tab, name) => {
    await tab.dblclick()
    const field = page.getByLabel('重命名', { exact: true })
    await field.fill(name)
    await field.press('Enter')
    await tab.getByText(name, { exact: true }).waitFor()
  }
  const pick = async (name) => {
    await press('ControlOrMeta+p')
    await search.fill(name)
    assert.equal(await matches.count(), 1)
    await search.press('Enter')
    await search.waitFor({ state: 'hidden' })
  }
  const choose = async (name) => {
    await button('选择操作').click()
    await page.getByRole('option', { name, exact: true }).click()
  }
  await page.goto(new URL('../dist/index.html', import.meta.url).href)

  // Unsubmitted input never appears in the picker, and Escape preserves it.
  const first = '{"order":1}'
  const second = '<order>2</order>'
  await input.fill(first)
  await press('Control+p')
  await page.getByText('还没有打开的窗口').waitFor()
  assert.ok(await search.evaluate((el) => document.activeElement === el))
  await press('Escape')
  assert.equal(await input.inputValue(), first)
  await input.press('Enter')
  await rename(quick, '极简订单')
  await button('新建窗口').click()
  await choose('XML 格式化')
  await input.fill(second)
  await input.press('Enter')
  await rename(quick, '极简库存')
  await press('Control+Tab')
  assert.equal(await input.inputValue(), first)
  await press('Control+Shift+Tab')
  assert.equal(await input.inputValue(), second)

  await button('返回工作区').click()
  const file = (name, text) => ({ name, mimeType: 'text/plain', buffer: Buffer.from(text) })
  await page.getByLabel('在工作区打开文件').setInputFiles([
    file('one.json', '{"order":3}'), file('two.xml', '<order>4</order>'),
  ])
  await button('two.xml').waitFor()
  await editor.click()
  await press('Control+Tab')
  await rename(workspace, '工作订单')
  await editor.click()
  await press('ControlOrMeta+a')
  const edited = '{"order":333}'
  await page.keyboard.insertText(edited)
  await press('Control+Shift+Tab')
  await workspace.getByText('two.xml').waitFor()
  await press('Control+Tab')
  assert.equal(await editor.textContent(), edited)

  // Search by type across both modes, wrap highlight in both directions, then select by name.
  await editor.click()
  await press('ControlOrMeta+p')
  await search.fill('jSoN')
  assert.deepEqual(await matches.locator('span').allTextContents(), ['极简订单', '工作订单'])
  assert.deepEqual(await matches.locator('small').allTextContents(), ['极简模式', '工作区'])
  await press('ArrowUp')
  assert.match(await highlighted.textContent(), /工作订单/)
  await press('ArrowDown')
  assert.match(await highlighted.textContent(), /极简订单/)
  await search.fill('不匹配的名字')
  await page.getByText('没有匹配的窗口').waitFor()
  await press('Enter')
  await search.fill('极简订单')
  await press('Enter')
  assert.equal(await input.inputValue(), first)

  // Both close shortcuts must honor dirty confirmation, including cancellation.
  await press('Control+w')
  await button('取消').waitFor()
  await press('Control+p')
  await press('Control+Tab')
  assert.equal(await search.count(), 0, '确认弹窗打开时不能唤起窗口搜索')
  await button('取消').click()
  assert.equal(await input.inputValue(), first)
  await press('ControlOrMeta+w')
  await button('关闭窗口').click()
  assert.equal(await input.inputValue(), second)
  await pick('工作订单')
  await editor.click()
  await press('ControlOrMeta+w')
  await button('取消').click()
  assert.equal(await editor.textContent(), edited)
  await press('Control+w')
  await button('关闭工具').click()
  await workspace.getByText('two.xml').waitFor()

  // Recover in reverse close order, across modes, with the edited input and custom names.
  await press('ControlOrMeta+Shift+t')
  await workspace.getByText('工作订单').waitFor()
  assert.equal(await editor.textContent(), edited)
  await press('Control+Shift+t')
  await quick.getByText('极简订单').waitFor()
  assert.equal(await input.inputValue(), first)

  // Start with one ordinary entry. Closing private tools must leave it at the top.
  await press('ControlOrMeta+w')
  await button('关闭窗口').click()
  await button('新建窗口选项').click()
  await button('新建临时窗口').click()
  await input.fill('{"private-marker":5}')
  await input.press('Enter')
  await quick.getByText(/临时窗口/).waitFor()
  await press('ControlOrMeta+p')
  await search.waitFor()
  assert.doesNotMatch((await matches.allTextContents()).join(''), /private-marker/)
  await press('Escape')
  await press('ControlOrMeta+w')
  await button('关闭窗口').click()
  for (const action of ['UUID 生成', '密码生成']) {
    await button('新建窗口').click()
    await choose(action)
    await button('执行').click()
    await quick.getByText(action, { exact: true }).waitFor()
    await press('ControlOrMeta+w')
    await button('关闭窗口').click()
  }
  await choose('打开密码库')
  await button('创建并解锁').waitFor()
  await press('ControlOrMeta+w')
  await button('返回工作区').click()
  await workspace.click({ button: 'right' })
  await page.getByRole('menuitem', { name: '新建临时窗口' }).click()
  await workspace.getByText(/临时/).waitFor()
  await editor.click()
  await page.keyboard.insertText('{"private-workspace":1}')
  await press('ControlOrMeta+w')
  await button('关闭工具').click()
  for (const name of ['密码生成', 'UUID 生成', '密码库']) {
    await button('全部工具').click()
    await page.locator('.open-card b').getByText(name, { exact: true }).click()
    await workspace.getByText(name, { exact: true }).waitFor()
    await press('ControlOrMeta+w')
    await workspace.getByText('工作订单').waitFor()
  }
  await button('极简模式').click()
  await button('新建窗口选项').click()
  await button('切换窗口').click()
  await page.locator('.reopen-window').click()
  await quick.getByText('极简订单').waitFor()
  assert.equal(await input.inputValue(), first)
  await press('ControlOrMeta+Shift+t')
  await page.getByText('没有可恢复的普通窗口').waitFor()
  assert.deepEqual(errors, [])
  console.log('窗口搜索、跨模式切换、快捷键关闭确认、恢复与隐私排除测试通过')
} finally {
  await browser.close()
}
