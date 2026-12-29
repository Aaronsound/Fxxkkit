// Run after npm run build. Set CHROME_PATH to use a specific Chromium executable.
import assert from 'node:assert/strict'
import { chromium } from 'playwright-core'

const browser = await chromium.launch({
  headless: true,
  ...(process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : { channel: 'chrome' }),
})
try {
  const page = await browser.newPage({ timezoneId: 'UTC' })
  page.setDefaultTimeout(5000)
  await page.addInitScript(() => {
    Object.defineProperty(navigator, 'clipboard', {
      value: { writeText: async (value) => { window.copied = value } },
    })
  })
  await page.goto(new URL('../dist/index.html', import.meta.url).href)
  const button = (name) => page.getByRole('button', { name, exact: true })
  const area = page.getByRole('textbox', { name: '输入内容' })
  const result = page.locator('.quick-output:visible')
  const toggle = page.getByRole('button', { name: '关闭识别', exact: true })

  async function paste(text, action, replace = true) {
    await area.evaluate(
      (el, { text, replace }) => {
        el.focus()
        if (replace) el.select()
        // Synthetic paste events need a separate text insertion. Never use the system clipboard.
        const clipboardData = new DataTransfer()
        clipboardData.setData('text/plain', text)
        const event = new ClipboardEvent('paste', { clipboardData, bubbles: true, cancelable: true })
        if (el.dispatchEvent(event)) document.execCommand('insertText', false, text)
      },
      { text, replace },
    )
    if (!(await page.locator('.quick-tab:visible').count())) {
      assert.equal(await result.count(), 0, '首次粘贴后不应自动执行')
    }
    if (replace) assert.equal(await area.inputValue(), text)
    assert.equal(await button('选择操作').innerText(), action, '粘贴 ' + text)
  }

  await area.waitFor()
  assert.equal(await page.locator('.quick-tab:visible').count(), 0)
  await page.locator('.quick-brand').getByText('Fxxkkit', { exact: true }).waitFor()
  await button('圣诞帽').click({ button: 'right' })
  await button('不挂').click()
  await button('更多功能').click()
  await page.getByRole('menuitem', { name: '开启挂饰' }).click()
  await button('红灯笼').click()
  await button('红灯笼').waitFor()
  for (const [text, action, expected] of [
    ['<a><b>1</b></a>', 'XML 格式化', '<a>\n  <b>1</b>\n</a>'],
    ['{"id":1}', 'JSON 格式化', '{\n  "id": 1\n}'],
    ['aGVsbG8=', 'Base64 解码', 'hello'],
    ['1767225600', '时间戳转日期（秒）', '2026-01-01 00:00:00'],
    ['1767225600123', '时间戳转日期（毫秒）', '2026-01-01 00:00:00.123'],
    ['2026-01-01 00:00:00', '日期转时间戳（秒）', '1767225600'],
    ['2026-01-01T00:00:00.123', '日期转时间戳（毫秒）', '1767225600123'],
    ['5L2g5aW9', 'Base64 解码', '你好'],
    ['SGVs\nbG8', 'Base64 解码', 'Hello'],
    ['https://example.com', 'URL 编码', 'https%3A%2F%2Fexample.com'],
    ['https%3A%2F%2Fexample.com%2F%E4%BD%A0%E5%A5%BD', 'URL 解码', 'https://example.com/你好'],
    ['a=1&b=2', 'URL 参数转 JSON', '{\n  "a": "1",\n  "b": "2"\n}'],
    ['\\u4f60\\u597d', 'Unicode 还原', '你好'],
    ['&lt;b&gt;', 'HTML 实体还原', '<b>'],
    ['0xFF', '16 进制转 10 进制', '255'],
    ['0o77', '8 进制转 10 进制', '63'],
    ['0b101', '2 进制转 10 进制', '5'],
    ['name,id\nTom,001', 'CSV 转 JSON', JSON.stringify([{ name: 'Tom', id: '001' }], null, 2)],
    ['# Fxxkkit', 'Markdown 预览', 'Fxxkkit'],
    ['{"url":"%20"}', 'JSON 格式化', '{\n  "url": "%20"\n}'],
  ]) {
    await paste(text, action)
    if (text.startsWith('<a>')) {
      assert.equal(await page.locator('.quick-tab:visible').count(), 0)
      await area.press('Enter')
    } else await button('执行').click()
    await page.waitForFunction((value) => document.querySelector('.quick-output')?.textContent.trim() === value, expected)
    assert.equal((await result.textContent()).trim(), expected, action)
    assert.equal(await area.inputValue(), text)
    const inputBounds = await area.boundingBox()
    const outputBounds = await result.boundingBox()
    assert.ok(inputBounds.x + inputBounds.width < outputBounds.x)
    await button('收起结果').click()
    assert.equal(await result.count(), 0)
    await button('展开结果').click()
    assert.equal((await result.textContent()).trim(), expected)
  }

  const documentText = '{"rows":[{"a.b":9007199254740993}]}'
  await area.fill(documentText)
  await button('树形').click()
  const field = page.locator('.tree b').getByText('a.b', { exact: true })
  await button('展开 rows').click()
  assert.equal(await field.count(), 0)
  await button('展开 [0]').click()
  await field.click({ button: 'right' })
  await button('复制 JSONPath').click()
  assert.equal(await page.evaluate(() => window.copied), '$.rows[0]["a.b"]')
  await field.click({ button: 'right' })
  await button('复制字段值').click()
  assert.equal(await page.evaluate(() => window.copied), '9007199254740993')
  await button('代码').click()
  await button('压缩').click()
  await result.waitFor()
  assert.equal(await result.textContent(), documentText)
  await button('转义').click()
  await result.waitFor()
  assert.equal(await result.textContent(), JSON.stringify(documentText))
  await button('还原').click()
  await result.waitFor()
  assert.equal(await result.textContent(), documentText)
  await area.fill(JSON.stringify(documentText).slice(1, -1))
  await page.waitForFunction((value) => document.querySelector('.quick-output')?.textContent === value, documentText)
  await area.fill(documentText)
  await button('JSON 操作').click()
  await button('JSON 键名列表').click()
  await result.waitFor()
  assert.deepEqual(JSON.parse(await result.textContent()), ['rows'])
  await button('JSON 操作').click()
  await button('JSON 对比').click()
  assert.deepEqual(JSON.parse(await page.getByLabel('原始 JSON', { exact: true }).inputValue()), ['rows'])
  await button('原始内容').click()
  assert.equal(await page.getByLabel('原始 JSON', { exact: true }).inputValue(), documentText)
  await page.keyboard.press('Escape')
  await button('选择操作').click()
  await page.getByRole('option', { name: 'JSON 压缩', exact: true }).click()
  await area.fill('{"data":""}')
  await area.evaluate((el) => el.setSelectionRange(9, 9))
  await paste('aGVsbG8=', 'JSON 压缩', false)
  assert.equal(await area.inputValue(), '{"data":"aGVsbG8="}')
  for (const text of [
    'plain text',
    'blog',
    '12345',
    '13800138000',
    '2026-02-30 12:00:00',
    'AAAA',
    'aGVsbG8===',
    '%E4%BD',
    '{bad}',
    '<a></b>',
    'a,b\n1,2,3',
  ]) {
    await paste(text, 'JSON 压缩')
  }

  await button('清空输入').click()
  await button('设置').click()
  await toggle.click()
  await page.keyboard.press('Escape')
  await page.reload()
  await button('设置').click()
  assert.equal(await toggle.getAttribute('aria-pressed'), 'true')
  await page.keyboard.press('Escape')
  await paste('1767225600', 'JSON 格式化')
  await paste('aGVsbG8=', 'JSON 格式化')
  await paste('{"first":1}', 'JSON 格式化')
  assert.equal(await page.locator('.quick-tab:visible').count(), 0)
  await area.press('Enter')
  await result.waitFor()
  await area.fill('{')
  await page.getByRole('alert').waitFor()
  await page.getByRole('separator').waitFor()
  await area.fill('{"first":2}')
  await result.getByText(/"first": 2/).waitFor()
  await button('新建窗口').click()
  assert.equal(await area.inputValue(), '')
  await area.fill('{"window":2}')
  assert.equal(await page.locator('.quick-tab:visible').count(), 1)
  await button('执行').click()
  const divider = page.getByRole('separator', { name: '调整左右宽度' })
  const handle = await divider.boundingBox()
  const board = await page.locator('.quick-board:visible').boundingBox()
  const y = handle.y + handle.height / 2
  await page.mouse.move(handle.x + handle.width / 2, y)
  await page.mouse.down()
  await page.mouse.move(board.x + board.width * 0.6, y, { steps: 5 })
  await page.mouse.up()
  assert.equal(await divider.getAttribute('aria-valuenow'), '60')
  await button('放大面板').click()
  assert.ok((await page.locator('.quick-board:visible').boundingBox()).width > board.width)
  await page.keyboard.press('Escape')
  assert.equal(await divider.getAttribute('aria-valuenow'), '60')
  await divider.dblclick()
  assert.equal(await divider.getAttribute('aria-valuenow'), '50')
  await button('重命名窗口 2').click()
  await page.getByLabel('重命名', { exact: true }).fill('订单详情')
  await page.getByLabel('重命名', { exact: true }).press('Enter')
  await page.getByText('订单详情', { exact: true }).waitFor()
  await page.locator('.quick-tab').first().click()
  assert.equal(await area.inputValue(), '{"first":2}')
  await button('选择操作').click()
  await page.getByRole('option', { name: '打开密码库', exact: true }).click()
  await button('创建并解锁').waitFor()
  assert.equal(await page.locator('.app.minimal').count(), 1)
  await button('返回输入').click()
  assert.equal(await area.inputValue(), '{"first":2}')
  await page.locator('.quick-tab').nth(1).click()
  assert.equal(JSON.parse(await result.innerText()).window, 2)
  await button('设置').click()
  await button('启动模式').click()
  await button('工作区').click()
  await page.keyboard.press('Escape')
  await page.waitForTimeout(450)
  page.on('dialog', (dialog) => dialog.accept())
  await page.reload()
  await page.getByText('2 份未保存的草稿').waitFor()
  await page.keyboard.press('Escape')
  await button('极简模式').waitFor()
  await page.reload()
  await button('恢复草稿').click()
  await area.waitFor()
  assert.equal(await area.inputValue(), '{"window":2}')
  await page.getByText('订单详情', { exact: true }).waitFor()
  await page.locator('.quick-tab').nth(1).dblclick()
  await page.getByLabel('重命名', { exact: true }).fill('不保存')
  await page.getByLabel('重命名', { exact: true }).press('Escape')
  await page.getByText('订单详情', { exact: true }).waitFor()
  await page.locator('.quick-tab').first().click()
  assert.equal(await area.inputValue(), '{"first":2}')
  await page.locator('.quick-tab').first().hover()
  await button('关闭窗口 1').click()
  await button('关闭窗口').click()
  await button('关闭窗口 2').click()
  await button('关闭窗口').click()
  await area.waitFor()
  assert.equal(await page.locator('.quick-tab:visible').count(), 0)
  assert.equal(await area.inputValue(), '')
  console.log('极简模式粘贴识别测试通过')
} finally {
  await browser.close()
}
