// An unclassified file inherits the complete current operation. A new
// recognized document must not inherit a chain belonging to another tool.
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { chromium } from 'playwright-core'

const browser = await chromium.launch(
  process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : { channel: 'chrome' },
)
try {
  const page = await browser.newPage()
  await page.context().setOffline(true)
  page.setDefaultTimeout(8000)
  const errors = []
  page.on('pageerror', error => errors.push(error.message))
  await page.addInitScript(() => {
    Object.defineProperty(navigator, 'clipboard', {
      value: { writeText: async text => { window.copied = text } },
    })
  })
  await page.goto(new URL('../dist/index.html', import.meta.url).href)
  const button = name => page.getByRole('button', { name, exact: true })
  const open = async (name, value) => {
    await page.getByLabel('在工作区打开文件').setInputFiles({
      name, mimeType: 'text/plain', buffer: Buffer.from(value),
    })
    await page.locator('.heading:visible .filename').getByText(name, { exact: true }).waitFor()
  }
  const check = async (expected, save = false) => {
    await button('复制结果').click()
    assert.ok(await page.evaluate(text => window.copied === text, expected), '复制结果与操作不符')
    if (!save) return
    const pending = page.waitForEvent('download')
    await button('保存结果').click()
    assert.ok(await readFile(await (await pending).path(), 'utf8') === expected, '导出结果与操作不符')
  }

  await button('返回工作区').click()
  await open('a.json', '{"id":1}')
  await button('转义').click()
  await check(JSON.stringify('{"id":1}'))
  await open('b.log', 'hello world')
  assert.equal(await button('转义').getAttribute('aria-pressed'), 'true')
  await check('"hello world"', true)
  assert.equal(await page.locator('.output-pane:visible .cm-content').textContent(), '"hello world"')
  await open('c.xml', '<orders/>')
  await check('<orders/>')
  await open('d.json', '{"id":3}')
  assert.equal(await button('转义').getAttribute('aria-pressed'), 'false')
  await check(JSON.stringify({ id: 3 }, null, 2))

  await button('设置').click()
  await button('关闭识别').click()
  await page.keyboard.press('Escape')
  await button('转义').click()
  const big = JSON.stringify({ note: 'x'.repeat(270000) })
  await open('large.log', big)
  await check(JSON.stringify(big), true)
  await button('还原').click()
  await check(big)
  await open('chain.log', '{"id":4}')
  await button('回到第 1 步 转义').waitFor()
  await check('{"id":4}')
  await button('从原文开始').click()
  await button('还原').click()
  await open('plain.txt', JSON.stringify('订单已付款'))
  await check('订单已付款', true)
  await open('large-string.txt', JSON.stringify(big))
  await check(big)

  await button('全部工具').click()
  await page.locator('.open-card b').getByText('进制转换', { exact: true }).click()
  await button('交换输入与输出').click()
  await open('hex.txt', '10')
  assert.equal(await button('源进制').innerText(), '16 进制')
  assert.equal(await button('目标进制').innerText(), '10 进制')
  await check('16', true)
  await button('设置').click()
  await button('智能识别').click()
  await page.keyboard.press('Escape')
  await open('first.log', '0x20')
  await check('32')
  await open('second.txt', '10')
  await check('16')
  await open('binary.log', '0b10')
  await check('2')
  await open('third.txt', '10')
  await check('2')
  assert.deepEqual(errors, [])
  console.log('工作区打开文件保留 JSON 处理步骤、进制方向、复制及导出结果测试通过')
} finally {
  await browser.close()
}
