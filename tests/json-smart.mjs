// The editors share one recognition policy and compare against the actual displayed JSON.
import assert from 'node:assert/strict'
import { chromium } from 'playwright-core'
import { join } from 'node:path'

const browser = await chromium.launch(
  process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : { channel: 'chrome' },
)
try {
  const page = await browser.newPage({ viewport: { width: 1280, height: 805 }, colorScheme: 'light' })
  page.setDefaultTimeout(8000)
  const errors = []
  page.on('pageerror', error => errors.push(error.message))
  await page.context().setOffline(true)
  await page.addInitScript(() => {
    Object.defineProperty(navigator, 'clipboard', {
      value: {
        writeText: async value => { window.copied = value },
        readText: async () => window.virtualClipboard,
      },
    })
  })
  await page.goto(new URL('../dist/index.html', import.meta.url).href)
  const button = name => page.getByRole('button', { name, exact: true })
  const field = name => page.getByLabel(name, { exact: true }).filter({ visible: true })
  const quick = field('输入内容')
  const editor = page.locator('.input-pane:visible .cm-content')
  const left = field('原始 JSON')
  const right = field('对比 JSON')
  const source = button('原始内容')
  const current = button('当前结果')
  const preview = async name => {
    if (!process.env.JSON_PREVIEW) return
    await page.mouse.move(10, 760)
    await page.locator('.toast').waitFor({ state: 'hidden' })
    await page.screenshot({ path: join(process.env.JSON_PREVIEW, name + '.png') })
  }
  const paste = async (area, text) => {
    await area.press('ControlOrMeta+a')
    await area.evaluate((el, text) => {
      const clipboardData = new DataTransfer()
      clipboardData.setData('text/plain', text)
      const event = new ClipboardEvent('paste', { clipboardData, bubbles: true, cancelable: true })
      if (el.dispatchEvent(event)) document.execCommand('insertText', false, text)
    }, text)
  }
  const select = async action => {
    await button('选择操作').click()
    await page.getByRole('option', { name: action, exact: true }).click()
  }
  const selected = action => button('选择操作').getByText(action, { exact: true }).waitFor()
  const settings = async name => {
    await button('设置').click()
    await button(name).click()
    await page.keyboard.press('Escape')
  }
  const copy = async () => {
    await button('复制结果').click()
    return page.evaluate(() => window.copied)
  }
  const compare = async (workspace = false) => {
    if (!workspace) await button('JSON 操作').click()
    await button('JSON 对比').click()
    await left.waitFor()
  }
  const close = async (edited = false) => {
    await page.keyboard.press('Escape')
    if (edited) await button('放弃修改').click()
    await left.waitFor({ state: 'hidden' })
  }
  const order = { orderId: 'ORD-2026-001', status: 'paid', items: [
    { sku: 'KEY-01', name: '机械键盘', qty: 2 },
    { sku: 'MOUSE-02', name: '无线鼠标', qty: 1 },
  ], delivery: { city: '杭州', method: '快递' } }
  const raw = JSON.stringify(JSON.stringify(order)).slice(1, -1)
  const pretty = JSON.stringify(order, null, 2)
  const combined = 'JSON 还原并格式化'
  await paste(quick, raw)
  await selected(combined)
  assert.equal(await page.locator('.quick-tab:visible').count(), 0)
  await quick.press('Enter')
  assert.equal(await copy(), pretty)
  assert.equal(await quick.inputValue(), raw)
  await button('回到第 1 步 还原').waitFor()
  await page.locator('.quick-tab.active:visible').dblclick()
  await field('重命名').fill('订单接口响应')
  await field('重命名').press('Enter')
  await preview('json-auto-restore')
  await compare()
  assert.equal(await left.inputValue(), pretty)
  assert.equal(await current.getAttribute('aria-pressed'), 'true')
  await right.fill(pretty.replace('paid', 'shipped').replace('"qty": 2', '"qty": 4'))
  await button('开始对比').click()
  await button('修改 2').waitFor()
  await right.evaluate(el => { el.scrollTop = 0 })
  await preview('json-compare-result')
  await source.click()
  assert.equal(await left.inputValue(), raw)
  assert.equal(await button('修改 2').count(), 0)
  assert.match(await right.inputValue(), /shipped/)
  await preview('json-compare-original')
  await left.fill('{"id":"manual"}')
  await current.click()
  assert.equal(await left.inputValue(), pretty)
  await button('交换两份 JSON').click()
  await source.click()
  assert.equal(await right.inputValue(), '{"id":"manual"}')
  assert.match(await left.inputValue(), /shipped/)
  await current.click()
  assert.equal(await right.inputValue(), pretty)
  await close(true)

  // Key lists are JSON themselves. CSV should fall back to the previous valid JSON.
  await button('JSON 操作').click()
  await button('JSON 键名列表').click()
  await compare()
  assert.deepEqual(JSON.parse(await left.inputValue()), Object.keys(order))
  await source.click()
  assert.equal(await left.inputValue(), raw)
  await close()
  const records = '[{"id":"A"},{"id":"B"}]'
  const escaped = JSON.stringify(records)
  await paste(quick, escaped)
  await selected(combined)
  await button('JSON 操作').click()
  await button('JSON 转 CSV').click()
  assert.equal((await copy()).replaceAll('\r', ''), 'id\nA\nB')
  await compare()
  assert.equal(await left.inputValue(), JSON.stringify(JSON.parse(records), null, 2))
  await source.click()
  assert.equal(await left.inputValue(), escaped)
  await close()
  await button('在工作区打开').click()
  await compare(true)
  assert.deepEqual(JSON.parse(await left.inputValue()), JSON.parse(records))
  await close()

  await button('极简模式').click()
  await button('新建窗口').click()
  const normal = JSON.stringify({ nested: '{"name":"test"}', title: 'a "quoted" string' })
  await paste(quick, normal)
  await selected('JSON 格式化')
  for (const text of [JSON.stringify('{"id":}').slice(1, -1), '"ordinary text"', '"123"', JSON.stringify(escaped)]) {
    await paste(quick, text)
    await selected('JSON 格式化')
  }
  await paste(quick, raw)
  await quick.press('ControlOrMeta+z')
  await selected('JSON 格式化')
  await quick.press('ControlOrMeta+Shift+z')
  await selected(combined)
  await quick.press('Enter')
  assert.equal(await copy(), pretty)
  await button('压缩').click()
  assert.equal(await copy(), JSON.stringify(order))

  await settings('手动优先')
  await select('Base64 编码')
  await paste(quick, raw)
  await selected('Base64 编码')
  assert.equal(await copy(), Buffer.from(raw).toString('base64'))
  await settings('关闭识别')
  await select('JSON 格式化')
  await paste(quick, escaped)
  await selected('JSON 格式化')
  assert.equal(await copy(), escaped)
  await compare()
  assert.equal(await source.count(), 0)
  await close()
  await settings('智能识别')
  const long = 'x'.repeat(265000)
  const large = '{"id":9007199254740993,"text":"' + long + '"}'
  const largeEscaped = JSON.stringify(large)
  await paste(quick, largeEscaped)
  await selected(combined)
  assert.ok((await copy()).startsWith('{\n  "id": 9007199254740993,'))
  await quick.press('ControlOrMeta+z')
  await selected('JSON 格式化')
  assert.equal(await quick.inputValue(), escaped)
  const file = { name: 'orders.json', mimeType: 'application/json', buffer: Buffer.from(escaped) }
  await button('新建窗口').click()
  await page.locator('.quick-mode:visible').getByLabel('在极简模式打开文件').setInputFiles(file)
  await selected(combined)
  await quick.press('Enter')
  assert.deepEqual(JSON.parse(await copy()), JSON.parse(records))

  await button('返回工作区').click()
  await page.getByLabel('在工作区打开文件').setInputFiles(file)
  await page.locator('.heading:visible').getByText('orders.json').waitFor()
  assert.deepEqual(JSON.parse(await copy()), JSON.parse(records))
  await paste(editor, raw)
  assert.equal(await copy(), pretty)
  await compare(true)
  assert.equal(await left.inputValue(), pretty)
  await source.click()
  assert.equal(await left.inputValue(), raw)
  await close()
  await paste(editor, normal)
  assert.deepEqual(JSON.parse(await copy()), JSON.parse(normal))
  assert.equal(await button('回到第 1 步 还原').count(), 0)
  await editor.press('ControlOrMeta+z')
  assert.equal(await copy(), pretty)
  await editor.press('ControlOrMeta+Shift+z')
  assert.deepEqual(JSON.parse(await copy()), JSON.parse(normal))
  await paste(editor, largeEscaped)
  await field('输入所在段').waitFor()
  assert.ok((await copy()).startsWith('{\n  "id": 9007199254740993,'))
  await editor.press('ControlOrMeta+z')
  assert.deepEqual(JSON.parse(await copy()), JSON.parse(normal))
  await settings('关闭识别')
  await paste(editor, escaped)
  assert.equal(await copy(), escaped)
  await settings('手动优先')
  await button('压缩').click()
  await paste(editor, JSON.stringify(normal))
  assert.equal(await copy(), JSON.stringify(normal))
  await settings('智能识别')
  await page.evaluate(text => { window.virtualClipboard = text }, raw)
  await button('粘贴').click()
  await button('继续').click()
  assert.equal(await copy(), pretty)
  assert.deepEqual(errors, [])
  console.log('双模式转义 JSON 识别与撤销、比较来源切换、保留编辑、CSV 和键名列表回退及大文件测试通过')
} finally {
  await browser.close()
}
