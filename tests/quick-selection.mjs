import assert from 'node:assert/strict'
import { chromium } from 'playwright-core'

const browser = await chromium.launch({
  headless: true,
  ...(process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : { channel: 'chrome' }),
})
try {
  const page = await browser.newPage()
  page.setDefaultTimeout(6000)
  await page.goto(new URL('../dist/index.html', import.meta.url).href)
  const button = (name) => page.getByRole('button', { name, exact: true })
  const area = page.getByRole('textbox', { name: '输入内容' })
  const picker = button('选择操作')
  const output = page.locator('.quick-output:visible')

  async function choose(label) {
    await picker.click()
    await page.getByRole('option', { name: label, exact: true }).click()
    assert.equal(await picker.innerText(), label)
  }

  async function paste(text, label) {
    await area.evaluate((el, text) => {
      el.focus()
      el.select()
      const clipboardData = new DataTransfer()
      clipboardData.setData('text/plain', text)
      const event = new ClipboardEvent('paste', { clipboardData, bubbles: true, cancelable: true })
      if (el.dispatchEvent(event)) document.execCommand('insertText', false, text)
    }, text)
    await page.waitForFunction(() => document.querySelector('.quick-mode[data-active=true] .quick-run:enabled'))
    assert.equal(await picker.innerText(), label, '粘贴 ' + text.slice(0, 32))
  }

  await choose('JSON 压缩')
  await paste('{ "order": 1 }', 'JSON 压缩')
  await area.press('Enter')
  await output.getByText('{"order":1}', { exact: true }).waitFor()
  await paste('{ "order": 2 }', 'JSON 压缩')
  await output.getByText('{"order":2}', { exact: true }).waitFor()
  await button('转义').click()
  await paste('{"order":3}', 'JSON 字符串转义')
  await button('还原').click()
  await paste('{"order":4}', 'JSON 字符串还原')
  await button('压缩').click()
  await paste('{"incomplete":', 'JSON 压缩')

  // A fresh window starts with the default action. The previous one keeps its own choice.
  await button('新建窗口').click()
  await paste('{ "order": 5 }', 'JSON 格式化')
  await area.press('Enter')
  await output.getByText(/"order": 5/).waitFor()
  await page.locator('.quick-tab').first().click()
  await paste('{ "order": 6 }', 'JSON 压缩')
  await output.getByText('{"order":6}', { exact: true }).waitFor()
  await paste('<order/>', 'XML 格式化')
  await paste('{"order":7}', 'JSON 格式化')

  await choose('JSON 键名列表')
  await paste('{"order":8}', 'JSON 键名列表')
  await choose('JSON 转 CSV')
  await paste('[{"id":9}]', 'JSON 转 CSV')
  await paste('order,id\nA,9', 'CSV 转 JSON')
  await choose('XML 压缩')
  await paste('<order><id>10</id></order>', 'XML 压缩')
  await paste('<row>' + 'x'.repeat(270000) + '</row>', 'XML 压缩')
  await button('清空输入').click()

  await choose('16 进制转 2 进制')
  await paste('0xF0', '16 进制转 2 进制')
  await paste('0b101', '2 进制转 10 进制')
  await choose('时间戳转日期（秒）')
  await paste('1767225600123', '时间戳转日期（毫秒）')
  await paste('2026-01-01 12:00:00', '日期转时间戳（秒）')
  await choose('URL 编码')
  await paste('a=1&b=2', 'URL 参数转 JSON')
  await paste('https%3A%2F%2Fexample.com', 'URL 解码')

  await button('设置').click()
  await page.getByRole('button', { name: '关闭识别', exact: true }).click()
  await page.keyboard.press('Escape')
  await choose('JSON 压缩')
  await paste('<order/>', 'JSON 压缩')
  await paste('aGVsbG8=', 'JSON 压缩')
  console.log('极简模式手动选择、粘贴识别和窗口独立性测试通过')
} finally {
  await browser.close()
}
