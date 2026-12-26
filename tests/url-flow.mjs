// Use synthetic clipboard events and an isolated profile. No URL is opened.
import assert from 'node:assert/strict'
import { chromium } from 'playwright-core'

const browser = await chromium.launch(
  process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : { channel: 'chrome' },
)
try {
  const page = await browser.newPage()
  await page.context().setOffline(true)
  const errors = []
  page.on('pageerror', (error) => errors.push(error.message))
  page.setDefaultTimeout(8000)
  await page.goto(new URL('../dist/index.html', import.meta.url).href)
  const button = (name) => page.getByRole('button', { name, exact: true })
  const input = page.getByRole('textbox', { name: '输入内容' })
  const output = page.locator('.quick-output:visible')
  const choose = async (name) => {
    await button('选择操作').click()
    await page.getByRole('option', { name, exact: true }).click()
  }
  const paste = (text) => input.evaluate((el, value) => {
    el.focus()
    el.select()
    const clipboardData = new DataTransfer()
    clipboardData.setData('text/plain', value)
    const event = new ClipboardEvent('paste', { clipboardData, bubbles: true, cancelable: true })
    if (el.dispatchEvent(event)) document.execCommand('insertText', false, value)
  }, text)
  const reuse = async () => {
    await button('将结果用作输入').click()
    await button('替换输入').click()
  }
  const decode = async (source) => {
    await paste(source)
    await button('执行').click()
    await button('下一步：URL 参数转 JSON').waitFor()
    assert.equal(await button('选择操作').innerText(), 'URL 解码')
    assert.equal(await output.textContent(), decodeURIComponent(source))
  }
  const check = async (expected) => {
    await button('下一步：JSON 格式化').waitFor()
    assert.equal(await button('选择操作').innerText(), 'URL 参数转 JSON')
    assert.deepEqual(JSON.parse(await output.textContent()), expected)
  }

  for (const [source, expected] of [
    ['?orderId=123', { orderId: '123' }],
    ['?orderId=123&status=paid#details', { orderId: '123', status: 'paid' }],
    ['orderId=123&status=paid#details', { orderId: '123', status: 'paid' }],
    ['?label=A%23B%26C&tag=1&tag=2&flag&empty=#ignore=1', { label: 'A#B&C', tag: ['1', '2'], flag: '', empty: '' }],
    ['?body=' + 'a'.repeat(270000) + '#end', { body: 'a'.repeat(270000) }],
  ]) {
    await paste(source)
    await button('执行').click()
    if (source.length < 270000) {
      await check(expected)
      assert.equal(await input.inputValue(), source)
    } else {
      await button('输出下一段').waitFor()
      assert.equal(await button('选择操作').innerText(), 'URL 参数转 JSON')
      await button('清空输入').click()
    }
  }
  // Bare assignments are ambiguous. Don't capture padded Base64 or a URL
  // fragment as a query, or attempt to parse broken percent escapes.
  await choose('文本统计')
  for (const raw of ['orderId=123', '?orderId=%ZZ', '?order#id=123', '#ref?a=1&b=2']) {
    await paste(raw)
    assert.equal(await button('选择操作').innerText(), '文本统计')
  }
  await paste('aGVsbG8=')
  assert.equal(await button('选择操作').innerText(), 'Base64 解码')

  const nested = 'https://example.org/orders?name=A%26B&id=12#info'
  const url = 'https://example.org/api?q=A%26B&lang=C%2B%2B&tag=x%23y&tag=z&name=Tom+Lee' +
    '&discount=10%25&next=' + encodeURIComponent(nested) + '&flag&empty=&after=ok#ignored=1'
  const params = {
    q: 'A&B', lang: 'C++', tag: ['x#y', 'z'], name: 'Tom Lee',
    discount: '10%', next: nested, flag: '', empty: '', after: 'ok',
  }
  // Preserve the same data when the URL itself has an additional layer of escaping.
  for (const source of [url, encodeURIComponent(url)]) {
    await decode(source)
    await button('下一步：URL 参数转 JSON').click()
    await check(params)
    assert.equal(await input.inputValue(), url)
    await button('下一步：JSON 格式化').click()
    await button('回到原文').click()
    assert.equal(await input.inputValue(), source)
  }
  const query = 'q=A%26B&lang=C%2B%2B&%23x%26y=1%3D2&literal=%252B'
  await decode(query)
  await reuse()
  await check({ q: 'A&B', lang: 'C++', '#x&y': '1=2', literal: '%2B' })
  await button('上一步').click()
  assert.equal(await input.inputValue(), query)

  // An explicitly selected parser also validates percent escapes in each individual field.
  await choose('URL 参数转 JSON')
  await input.fill('?ok=1&bad=%ZZ')
  await page.getByRole('alert').getByText(/URL 参数编码无效/).waitFor()
  await input.fill('?%26key=x%23y&x=1=2&x=+')
  await check({ '&key': 'x#y', x: ['1=2', ' '] })

  // With detection disabled the ordinary backfill command must still use the literal result.
  await button('设置').click()
  await page.getByRole('button', { name: '关闭识别', exact: true }).click()
  await page.keyboard.press('Escape')
  await choose('URL 解码')
  await input.fill(query)
  await output.getByText(/lang=C\+\+/).waitFor()
  await reuse()
  assert.equal(await input.inputValue(), decodeURIComponent(query))
  assert.equal(await button('选择操作').innerText(), 'URL 解码')
  assert.deepEqual(errors, [])
  console.log('URL 连续处理、整串编码、重复键、嵌套网址与手动回填测试通过')
} finally {
  await browser.close()
}
