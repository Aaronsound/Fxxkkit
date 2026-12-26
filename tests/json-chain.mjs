// Chain JSON actions on the result, retaining a byte-for-byte copy of the typed source.
import assert from 'node:assert/strict'
import { chromium } from 'playwright-core'

const browser = await chromium.launch(
  process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : { channel: 'chrome' },
)
try {
  const page = await browser.newPage({ viewport: { width: 1280, height: 845 } })
  await page.clock.install()
  await page.context().setOffline(true)
  page.setDefaultTimeout(8500)
  const errors = []
  page.on('pageerror', err => errors.push(err.message))
  page.on('dialog', dialog => dialog.accept())
  await page.addInitScript(() => {
    Object.defineProperty(navigator, 'clipboard', { value: { writeText: async value => { window.copied = value } } })
  })
  await page.goto(new URL('../dist/index.html', import.meta.url).href)
  const button = name => page.getByRole('button', { name, exact: true })
  const input = page.getByRole('textbox', { name: '输入内容', exact: true })
  const copy = async () => {
    await page.evaluate(() => { window.copied = undefined })
    await button('复制结果').click()
    return page.evaluate(() => window.copied)
  }
  const data = { orderId: 'ORD-2026-001', status: 'paid',
    items: [{ sku: 'NOTE-01', name: '笔记本', qty: 3 }, { sku: 'PEN-02', name: '钢笔', qty: 1 }],
    delivery: { city: '杭州', method: '快递' } }
  const text = JSON.stringify(data)
  const pretty = JSON.stringify(data, null, 2)
  const raw = JSON.stringify(text).slice(1, -1)
  const compare = async (quick, current) => {
    if (quick) await button('JSON 操作').click()
    await button('JSON 对比').click()
    const original = page.getByLabel('原始 JSON', { exact: true })
    assert.equal(await original.inputValue(), current)
    await page.getByLabel('对比 JSON', { exact: true }).fill(current.replace('"qty": 3', '"qty": 8'))
    await button('开始对比').click()
    await button('修改 1').waitFor()
    await page.locator('.diff-path').getByText('$.items[0].qty').waitFor()
    await page.keyboard.press('Escape')
    await button('放弃修改').click()
  }

  await input.fill(raw)
  await input.press('Enter')
  await page.getByRole('alert').waitFor()
  await button('还原').click()
  assert.equal(await copy(), text)
  await button('格式化').click()
  assert.equal(await copy(), pretty)
  await button('树形').click()
  const tree = page.locator('.tree:visible')
  await button('全部展开').click()
  await tree.getByText('3', { exact: true }).waitFor()
  await compare(true, pretty)
  await button('压缩').click()
  assert.equal(await copy(), text)
  assert.equal(await input.inputValue(), raw)
  await button('回到第 1 步 还原').click()
  await button('格式化').click()
  assert.equal(await copy(), pretty)
  // Editing one source field recomputes the chain. Undo restores its previous value.
  await input.evaluate(el => {
    const i = el.value.indexOf(':3') + 1
    el.focus()
    el.setSelectionRange(i, i + 1)
  })
  await input.press('6')
  assert.equal(await copy(), pretty.replace('"qty": 3', '"qty": 6'))
  await input.press('ControlOrMeta+z')
  assert.equal(await copy(), pretty)
  await button('清空输入').click()
  await button('撤销').click()
  assert.equal(await copy(), pretty)
  assert.equal(await input.inputValue(), raw)
  // Typing over a selection and deleting it both start a new document.
  // Undo and redo must restore the matching chain along with the source.
  for (const key of ['6', 'Backspace']) {
    await input.press('ControlOrMeta+a')
    await input.press(key)
    const replacement = key === '6' ? '6' : ''
    assert.equal(await input.inputValue(), replacement)
    assert.equal(await button('回到第 1 步 还原').count(), 0)
    await input.press('ControlOrMeta+z')
    assert.equal(await input.inputValue(), raw)
    assert.equal(await copy(), pretty)
    await input.press('ControlOrMeta+Shift+z')
    assert.equal(await input.inputValue(), replacement)
    assert.equal(await button('回到第 1 步 还原').count(), 0)
    await input.press('ControlOrMeta+z')
    assert.equal(await copy(), pretty)
  }

  await button('在工作区打开').click()
  const source = page.locator('.input-pane:visible .cm-content')
  assert.equal(await source.textContent(), raw)
  assert.equal(await copy(), pretty)
  await compare(false, pretty)
  await button('压缩').click()
  assert.equal(await copy(), text)
  await button('转义').click()
  assert.equal(await copy(), JSON.stringify(text))
  await button('还原').click()
  assert.equal(await copy(), text)
  await button('从原文开始').click()
  await page.locator('.output-pane:visible .error').waitFor()
  // The earlier error can still be on screen when the next command runs.
  await page.locator('.tool-head:visible').evaluate(async el => {
    el.querySelector('button[title="JSON 字符串还原"]').click()
    await Promise.resolve()
    el.querySelector('.actions > .primary').click()
  })
  assert.equal(await copy(), pretty)
  for (const width of [821, 960, 1280]) {
    await page.setViewportSize({ width, height: 845 })
    assert.ok(await page.locator('.tool-head:visible').evaluate(el =>
      el.querySelector('.heading .focus-button').getBoundingClientRect().right <=
      el.querySelector('.compare-button').getBoundingClientRect().left))
  }
  await button('JSON 键名排序').click()
  await button('压缩').click()
  assert.ok((await copy()).startsWith('{"delivery":{"city":"杭州"'))
  assert.equal(await source.textContent(), raw)
  await button('极简模式').click()
  assert.equal(await copy(), pretty)
  await page.waitForTimeout(650)
  await page.reload()
  await button('恢复草稿').click()
  await page.waitForFunction(raw => document.querySelector('textarea[aria-label="输入内容"]')?.value === raw, raw)
  assert.equal(await input.inputValue(), raw)
  assert.equal(await copy(), pretty)

  // The worker must run the same stages as the small-file converter without
  // parsing and stringifying away duplicate keys, exponents or exact integers.
  await button('新建窗口').click()
  const big = '{"id":9007199254740993,"id":-1.2300e+21,"message":"' + 'a'.repeat(290000) + '"}'
  await input.fill(JSON.stringify(big))
  await input.press('Enter')
  await button('还原').click()
  await button('格式化').click()
  const result = await copy()
  assert.ok(result.includes('"id": 9007199254740993,\n  "id": -1.2300e+21,'))
  await button('压缩').click()
  assert.ok(await copy() === big)

  // A pending preview is not a failed conversion. A quoted JSON source can
  // still parse if the first step is lost, so check the *type* as well.
  await button('新建窗口').click()
  const quoted = JSON.stringify('{"id":2}')
  await input.fill(quoted)
  await button('选择操作').click()
  await page.getByRole('option', { name: 'JSON 字符串还原', exact: true }).click()
  await button('执行').click()
  assert.equal(await copy(), '{"id":2}')
  await page.clock.pauseAt(Date.now() + 60000)
  const idIndex = quoted.indexOf('2')
  const editAndRun = async (key, action) => {
    await input.evaluate((el, index) => {
      el.focus()
      el.setSelectionRange(index, index + 1)
    }, idIndex)
    await input.press(key)
    await button(action).click()
    await page.clock.runFor(1000)
  }
  await editAndRun('3', '格式化')
  assert.deepEqual(JSON.parse(await copy()), { id: 3 })
  await editAndRun('4', '压缩')
  assert.equal(await copy(), '{"id":4}')
  await button('格式化').click()
  await page.clock.runFor(1000)
  await button('在工作区打开').click()
  await page.clock.runFor(1000)
  await source.press('ControlOrMeta+a')
  await source.press('ArrowLeft')
  for (let i = 0; i < idIndex; i++) await source.press('ArrowRight')
  await source.press('Shift+ArrowRight')
  await source.press('7')
  assert.equal(await source.textContent(), quoted.replace('2', '7'))
  await button('压缩').click()
  await page.clock.runFor(1000)
  assert.equal(await copy(), '{"id":7}')
  await page.clock.resume()
  assert.deepEqual(errors, [])
  console.log('双模式 JSON 连续还原、格式化、树形、对比、压缩、编辑与恢复及大文件处理测试通过')
} finally {
  await browser.close()
}
