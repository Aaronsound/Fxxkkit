import assert from 'node:assert/strict'
import { chromium } from 'playwright-core'

const browser = await chromium.launch(
  process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : { channel: 'chrome' },
)
try {
  const page = await browser.newPage({ viewport: { width: 1280, height: 800 } })
  const errors = []
  page.on('pageerror', error => errors.push(error.message))
  page.setDefaultTimeout(8000)
  await page.context().setOffline(true)
  await page.addInitScript(() => {
    Object.defineProperty(navigator, 'clipboard', {
      value: { writeText: async text => { window.copied = text } },
    })
  })
  await page.goto(new URL('../dist/index.html', import.meta.url).href)
  const button = name => page.getByRole('button', { name, exact: true })
  const input = page.locator('.input-pane:visible .cm-content')
  const swap = button('交换输入与输出')
  const output = async () => {
    await button('复制结果').click()
    return page.evaluate(() => window.copied)
  }
  const open = async name => {
    await page.locator('.open-card b').getByText(name, { exact: true }).click()
    await input.waitFor()
  }
  const load = async (name, content) => {
    await page.getByLabel('在工作区打开文件').setInputFiles({
      name, mimeType: 'text/plain', buffer: Buffer.from(content),
    })
    await page.locator('.heading:visible .filename').getByText(name, { exact: true }).waitFor()
  }
  const direction = async label => {
    if (label === '10' || label === '16') {
      assert.equal((await button('源进制').innerText()).trim(), label + ' 进制')
      assert.equal((await button('目标进制').innerText()).trim(), (label === '10' ? '16' : '10') + ' 进制')
    } else assert.equal(await button(label).getAttribute('aria-pressed'), 'true', label)
  }
  const roundTrip = async (before, after) => {
    const original = await output()
    await direction(before)
    await swap.click()
    const flipped = await output()
    await direction(after)
    await input.press('ControlOrMeta+z')
    await direction(before)
    assert.ok(await output() === original, '撤销应还原结果和方向')
    await input.press('ControlOrMeta+Shift+z')
    await direction(after)
    assert.ok(await output() === flipped, '重做应还原结果和方向')
    await input.press('ControlOrMeta+z')
    await direction(before)
  }
  await button('返回工作区').click()
  await open('Base64 编解码')
  await load('msg.txt', 'aGVsbG8=')
  assert.equal(await output(), 'hello')
  await roundTrip('解码', '编码')
  assert.equal(await input.innerText(), 'aGVsbG8=')
  assert.equal(await output(), 'hello')
  // One side is paged, the other fits in a single CodeMirror document.
  const raw = 'hello\r\n'.repeat(31000)
  await load('large.log', Buffer.from(raw).toString('base64'))
  await page.getByLabel('输入所在段').waitFor()
  assert.ok(await output() === raw)
  await roundTrip('解码', '编码')
  assert.ok(await output() === raw)
  for (const [tool, before, after] of [
    ['CSV ↔ JSON', '转 JSON', '转 CSV'],
    ['Unicode 转换', '转义', '反转义'],
    ['进制转换', '10', '16'],
    ['URL 编解码', '编码', '解码'],
  ]) {
    await button('全部工具').click()
    await open(tool)
    await roundTrip(before, after)
  }
  // A swap can change only the direction, leaving the entire source identical.
  await input.press('ControlOrMeta+a')
  await page.keyboard.insertText('abc')
  assert.equal(await output(), 'abc')
  await roundTrip('编码', '解码')
  await input.press('ControlOrMeta+z')
  assert.notEqual(await input.innerText(), 'abc', '交换之前的输入仍能撤销')

  // A CSV tab can come from a multi-step JSON operation. The reverse
  // direction consumes CSV directly, while undo needs all the JSON steps.
  await button('极简模式').click()
  const quick = page.getByRole('textbox', { name: '输入内容', exact: true })
  await quick.fill(JSON.stringify('[{"id":"42"}]'))
  await button('选择操作').click()
  await page.getByRole('option', { name: 'JSON 字符串还原', exact: true }).click()
  await button('执行').click()
  await button('选择操作').click()
  await page.getByRole('option', { name: 'JSON 转 CSV', exact: true }).click()
  await button('在工作区打开').click()
  assert.equal((await output()).replaceAll('\r', ''), 'id\n42')
  await roundTrip('转 CSV', '转 JSON')
  assert.deepEqual(errors, [])
  console.log('五种双向工具的交换、撤销、重做、相同文本与分段跨阈值测试通过')
} finally {
  await browser.close()
}
