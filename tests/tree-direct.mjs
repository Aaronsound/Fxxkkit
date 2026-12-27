// Match the order tree in FxxkJson. Array indices and object keys are direct
// children, including at and beyond the former 100-item grouping boundary.
import assert from 'node:assert/strict'
import { chromium } from 'playwright-core'

const orders = Array.from({ length: 300 }, (_, i) => ({
  orderId: 'ORD-2026-' + String(i + 1).padStart(3, '0'),
  status: '已发货',
  amount: i === 1 ? 123 : i === 299 ? 456 : 349,
  address: { city: '杭州', region: '西湖区' },
}))
const source = JSON.stringify({ batch: '2026-12', count: 300, orders })
  .replace('"amount":123', '"amount":-1.2300E+21')
  .replace('"amount":456', '"amount":9007199254740993')
const browser = await chromium.launch(
  process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : { channel: 'chrome' },
)
try {
  for (const quick of [true, false]) {
    const page = await browser.newPage()
    const errors = []
    page.on('pageerror', error => errors.push(error.message))
    page.setDefaultTimeout(7000)
    await page.context().setOffline(true)
    await page.addInitScript(() => Object.defineProperty(navigator, 'clipboard', {
      value: { writeText: async text => { window.copied = text } },
    }))
    await page.goto(new URL('../dist/index.html', import.meta.url).href)
    const click = name => page.getByRole('button', { name, exact: true }).click()
    const scroll = page.locator('.tree:visible .tree-scroll')
    const names = () => scroll.locator('.tree-line b').allTextContents()
    const sizes = () => scroll.locator('.tree-size').allTextContents()
    const values = () => scroll.locator('.tree-String, .tree-Number').allTextContents()
    const copy = async () => {
      await click('复制结果')
      return page.evaluate(() => window.copied)
    }
    const open = async (name, text) => {
      await page.locator(quick ? '.quick-mode:visible' : 'body')
        .getByLabel(quick ? '在极简模式打开文件' : '在工作区打开文件')
        .setInputFiles({ name, mimeType: 'application/json', buffer: Buffer.from(text) })
      if (quick) {
        await page.getByRole('button', { name: '选择操作' }).getByText('JSON 格式化').waitFor()
        await click('执行')
      } else await page.getByRole('button', { name, exact: true }).waitFor()
      await click('树形')
      await scroll.waitFor()
    }
    if (!quick) await click('返回工作区')
    await open('orders.json', source)
    const root = ['JSON', 'batch', 'count', 'orders']
    assert.deepEqual(await names(), root)
    assert.deepEqual(await values(), ['"2026-12"', '300'])
    assert.deepEqual(await sizes(), ['(300)'])
    await click('展开 orders')
    assert.deepEqual(await names(), [...root, ...orders.map((_, i) => '[' + i + ']')])
    assert.deepEqual(await sizes(), orders.map(() => '(4)'))
    await click('展开 [0]')
    const first = [...root, '[0]', 'orderId', 'status', 'amount', 'address', '[1]']
    assert.deepEqual((await names()).slice(0, first.length), first)
    assert.deepEqual((await values()).slice(2), ['"ORD-2026-001"', '"已发货"', '349'])
    assert.deepEqual((await sizes()).slice(0, 2), ['(2)', '(4)'])
    await click('展开 address')
    await click('折叠 orders')
    assert.deepEqual(await names(), root)
    await click('展开 orders')
    assert.deepEqual((await names()).slice(8, 12), ['address', 'city', 'region', '[1]'])

    await scroll.evaluate(el => { el.scrollTop = el.scrollHeight })
    await click('展开 [299]')
    const last = scroll.getByText('"ORD-2026-300"', { exact: true })
    await last.waitFor()
    // Scroll the newly revealed fields into view before invoking a menu.
    // A scroll event dismisses an open menu by design.
    await scroll.evaluate(el => { el.scrollTop = el.scrollHeight })
    assert.equal(await scroll.locator('.tree-range').count(), 0)
    const original = await copy()
    assert.match(original, /-1\.2300E\+21/)
    assert.match(original, /9007199254740993/)
    await last.click({ button: 'right' })
    await click('复制 JSONPath')
    assert.equal(await page.evaluate(() => window.copied), '$.orders[299].orderId')
    await last.click({ button: 'right' })
    await click('编辑节点值')
    await page.getByRole('textbox', { name: '节点值' }).fill('"ORD-2026-300B"')
    await click('应用修改')
    await scroll.getByText('"ORD-2026-300B"', { exact: true }).waitFor()
    assert.ok(await copy() === original.replace('ORD-2026-300', 'ORD-2026-300B'))
    if (quick) await click('新建窗口')
    const keys = Array.from({ length: 105 }, (_, i) => 'field' + i)
    await open('fields.json', JSON.stringify(Object.fromEntries(keys.map(key => [key, 1]))))
    assert.deepEqual(await names(), ['JSON', ...keys])
    assert.deepEqual(errors, [])
    await page.close()
  }
  console.log('双模式 300 条订单逐层展开、末项路径与无损编辑、宽对象直接展示测试通过')
} finally {
  await browser.close()
}
