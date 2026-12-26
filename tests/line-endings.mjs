// Use a synthetic clipboard to exercise the bytes delivered to each editor.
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
  const quick = page.getByRole('textbox', { name: '输入内容' })
  const choose = async name => {
    await button('选择操作').click()
    await page.getByRole('option', { name, exact: true }).click()
  }
  const paste = async (area, text) => {
    await area.press('ControlOrMeta+a')
    await area.evaluate((el, value) => {
      const clipboardData = new DataTransfer()
      clipboardData.setData('text/plain', value)
      const event = new ClipboardEvent('paste', { clipboardData, bubbles: true, cancelable: true })
      if (el.dispatchEvent(event)) document.execCommand('insertText', false, value)
    }, text)
  }
  const copied = async (name = '复制结果') => {
    await page.evaluate(() => { window.copied = null })
    await button(name).click()
    return page.evaluate(() => window.copied)
  }

  const raw = 'A\r\nB'
  await choose('Base64 编码')
  await paste(quick, raw)
  await button('执行').click()
  assert.equal(await copied('复制原文'), raw)
  assert.equal(await copied(), 'QQ0KQg==')
  await paste(quick, 'A\nB')
  assert.equal(await copied(), 'QQpC')
  await quick.press('ControlOrMeta+z')
  assert.equal(await copied(), 'QQ0KQg==')
  await quick.press('ControlOrMeta+Shift+z')
  assert.equal(await copied('复制原文'), 'A\nB')

  for (const [operation, input, expected] of [
    ['升序排列', 'z\r\na\r\n', 'a\r\nz\r\n'],
    ['升序排列', 'z\na\n', 'a\nz\n'],
    ['升序排列', 'z\ra', 'a\rz'],
    ['升序排列', 'z\r\na\nb\r\n', 'a\r\nb\nz\r\n'],
    ['按行去重', 'z\r\n\r\nz\r\n', 'z\r\n\r\n'],
    ['移除空行', 'a\r\n \r\nb\r\n', 'a\r\nb\r\n'],
    ['去除首尾空格', ' a \r\n b ', 'a\r\nb'],
    ['行倒序', 'a\r\nb\r\n', 'b\r\na\r\n'],
    ['行编号', 'a\r\nb\r\n', '1. a\r\n2. b\r\n'],
    // Exercise the worker and segmented input without rendering a large result.
    ['按行去重', 'a\r\n'.repeat(90000), 'a\r\n'],
  ]) {
    await paste(quick, input)
    await choose(operation)
    await button('执行').click()
    assert.equal(await copied(), expected, operation)
  }

  await button('返回工作区').click()
  await page.locator('.open-card b').getByText('Base64 编解码', { exact: true }).click()
  await button('编码').click()
  const editor = page.locator('.input-pane:visible .cm-content')
  await paste(editor, raw)
  assert.equal(await copied(), 'QQ0KQg==')
  await paste(editor, 'A\nB')
  assert.equal(await copied(), 'QQpC')
  await editor.press('ControlOrMeta+z')
  assert.equal(await copied(), 'QQ0KQg==')
  await editor.press('ControlOrMeta+Shift+z')
  assert.equal(await copied(), 'QQpC')
  const large = 'a\r\n'.repeat(90000)
  await paste(editor, large)
  await page.locator('.input-pane:visible').getByLabel('输入所在段').waitFor()
  assert.equal(await copied(), Buffer.from(large).toString('base64'))
  await editor.press('ControlOrMeta+z')
  assert.equal(await copied(), 'QQpC')
  await paste(editor, raw)
  assert.equal(await copied(), 'QQ0KQg==')

  await page.getByLabel('在工作区打开文件').setInputFiles({
    name: 'test.md', mimeType: 'text/markdown', buffer: Buffer.from('# before\n'),
  })
  const markdown = page.getByRole('textbox', { name: 'Markdown 源码' })
  const save = async () => {
    const download = page.waitForEvent('download')
    await button('保存').click()
    return readFile(await (await download).path(), 'utf8')
  }
  const note = '# after\r\n\r\nA\r\n'
  await paste(markdown, note)
  assert.equal(await save(), note)
  await markdown.press('ControlOrMeta+z')
  assert.equal(await save(), '# before\n')
  assert.deepEqual(errors, [])
  console.log('整段粘贴、换行符撤销、保留文件末尾换行和分段文本处理测试通过')
} finally {
  await browser.close()
}
