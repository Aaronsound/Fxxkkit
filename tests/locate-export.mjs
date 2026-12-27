// Isolated profile and synthetic data. Verify the actual bytes of each download.
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { chromium } from 'playwright-core'

const browser = await chromium.launch(
  process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : { channel: 'chrome' },
)
try {
  const page = await browser.newPage()
  await page.context().setOffline(true)
  const errors = []
  page.setDefaultTimeout(10000)
  page.on('pageerror', (err) => errors.push(err.message))
  page.on('dialog', (dialog) => dialog.accept())
  await page.goto(new URL('../dist/index.html', import.meta.url).href)
  const button = (name) => page.getByRole('button', { name, exact: true })
  const input = page.getByRole('textbox', { name: '输入内容' })
  const output = page.locator('.quick-output:visible')
  const download = async (shortcut = false, extension = 'xml') => {
    const saved = page.waitForEvent('download')
    if (shortcut) await page.keyboard.press('ControlOrMeta+s')
    else await button('保存结果').click()
    const item = await saved
    assert.ok(item.suggestedFilename().endsWith('.' + extension), item.suggestedFilename())
    return new TextDecoder('utf-8', { fatal: true }).decode(await readFile(await item.path()))
  }
  const locate = async () => {
    await button('定位错误').click()
    await page.waitForFunction(() => document.activeElement?.matches('textarea[aria-invalid=true]'))
    const caret = await input.evaluate((el) => {
      const { value, selectionStart: start, selectionEnd: end } = el
      const row = parseFloat(el.style.getPropertyValue('--error-top')) - el.scrollTop
      const painted = getComputedStyle(el).backgroundImage !== 'none'
      return { start, end, char: value[start], visible: row >= 0 && row < el.clientHeight && painted }
    })
    assert.equal(caret.start, caret.end)
    assert.ok(caret.visible, '错误字符所在的可视行应在输入区内高亮')
    return caret
  }
  const single = '{"orderId":123,"amount":,"mode":"CNY"}'
  await input.fill(single)
  await input.press('Enter')
  assert.equal((await locate()).start, single.indexOf(',"mode"'))
  await page.keyboard.type('5')
  assert.equal(await input.inputValue(), single.replace('":,', '":5,'))
  await output.getByText(/"amount": 5/).waitFor()
  assert.equal(await input.getAttribute('aria-invalid'), 'false')

  // Check scrolling and caret placement in a very long wrapped line.
  const long = '{"note":"' + 'x'.repeat(270000) + '","n":,"valid":true}'
  await input.fill(long)
  const cursor = await locate()
  assert.equal(cursor.char, ',')
  assert.ok(Number(await page.getByLabel('输入所在段').inputValue()) >= 4)
  await page.keyboard.type('6')
  await page.getByLabel('输出所在段').waitFor()
  await button('清空输入').click()
  await button('选择操作').click()
  await page.getByRole('option', { name: 'XML 格式化', exact: true }).click()
  const sample = '<?xml version="1.0" encoding="GBK"?><order encoding="GBK">已付款</order>'
  await input.fill(sample)
  await output.getByText(/已付款/).waitFor()
  const xml = await download(true)
  assert.equal(xml, sample.replace('GBK', 'UTF-8').replace('?><', '?>\n<'))
  assert.equal(await input.inputValue(), sample)
  assert.ok((await output.textContent()).startsWith('<?xml version="1.0" encoding="GBK"?>'))
  await input.fill('<order encoding="GBK">原文不变</order>')
  await output.getByText(/原文不变/).waitFor()
  assert.equal(await download(), '<order encoding="GBK">原文不变</order>')

  await button('返回工作区').click()
  const prefix = "<?xml version='1.0' encoding = 'UTF-16' standalone='yes'?>"
  const body = '<order>' + '已发货'.repeat(90000) + '</order>'
  await page.getByLabel('在工作区打开文件').setInputFiles({
    name: 'package.xml', mimeType: 'text/xml', buffer: Buffer.from(prefix + body),
  })
  await page.locator('.output-pane:visible .valid').waitFor()
  await button('压缩').click()
  await page.locator('.toast').filter({ hasText: '已压缩' }).waitFor()
  const large = await download()
  assert.ok(large === prefix.replace('UTF-16', 'UTF-8') + body, '所有段导出一次，只更改 XML 声明')
  // Open the same transformation in both modes. A leading bracket or angle
  // bracket alone must not make a log line, fragment or HTML file structured.
  for (const [text, ext] of [
    ['[INFO] /orders/1', 'txt'],
    ['{invalid}', 'txt'],
    ['<order><id></order>', 'txt'],
    ['<html><body>订单</body></html>', 'txt'],
    ['[{"id":9007199254740993}]', 'json'],
    ['<order id="1"/>', 'xml'],
    ['[{"note":"' + 'a'.repeat(270000) + '"}]', 'json'],
    ['[{"note":"' + 'a'.repeat(270000) + '"}] trailing', 'txt'],
  ]) {
    await button('极简模式').click()
    await button('新建窗口').click()
    await button('选择操作').click()
    await page.getByRole('option', { name: 'Base64 解码', exact: true }).click()
    await input.fill(Buffer.from(text).toString('base64'))
    await button('执行').click()
    await output.waitFor()
    assert.ok(await download(false, ext) === text)
    await button('在工作区打开').click()
    await page.locator('.output-pane:visible .valid').waitFor()
    assert.ok(await download(true, ext) === text)
  }
  assert.deepEqual(errors, [])
  console.log('单行 JSON 插入修复、长行定位、双模式导出格式及 XML 编码测试通过')
} finally {
  await browser.close()
}
