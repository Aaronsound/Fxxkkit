import assert from 'node:assert/strict'
import { chromium } from 'playwright-core'

const browser = await chromium.launch(
  process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : { channel: 'chrome' },
)
try {
  const page = await browser.newPage()
  page.setDefaultTimeout(6000)
  // Stand-in clipboard only. Tests don't read or overwrite the user's clipboard.
  await page.addInitScript(() => {
    Object.defineProperty(navigator, 'clipboard', { value: { readText: async () => '{"new":1}' } })
  })
  await page.goto(new URL('../dist/index.html', import.meta.url).href)
  const button = (name) => page.getByRole('button', { name, exact: true })
  await button('返回工作区').click()
  const input = page.locator('.input-pane:visible .cm-content')
  const upload = page.getByLabel('在工作区打开文件')
  const invalid = { name: 'invalid.json', mimeType: 'text/plain', buffer: Buffer.from([0xc4, 0xe3]) }
  await page.locator('.open-card b').getByText('JSON 格式化', { exact: true }).click()
  await input.click()
  await page.keyboard.press('ControlOrMeta+a')
  const draft = '{"draft":12}'
  await page.keyboard.insertText(draft)
  await button('粘贴').click()
  await button('取消').click()
  assert.equal(await input.textContent(), draft)

  // Dropping a second document directly onto the editor must not insert it twice.
  await input.evaluate((editor) => {
    const dataTransfer = new DataTransfer()
    dataTransfer.items.add(new File(['{"order":2}'], 'order.json'))
    const { x, y } = editor.getBoundingClientRect()
    editor.dispatchEvent(
      new DragEvent('drop', {
        dataTransfer,
        clientX: x + 5,
        clientY: y + 5,
        bubbles: true,
        cancelable: true,
      }),
    )
  })
  await button('order.json').waitFor()
  assert.equal(await input.textContent(), '{"order":2}')
  await button('JSON 格式化').click()
  assert.equal(await input.textContent(), draft)
  await upload.setInputFiles(invalid)
  await page.locator('.toast').filter({ hasText: 'UTF-8' }).waitFor()
  assert.equal(await input.textContent(), draft)
  await button('极简模式').click()
  const quick = page.getByLabel('输入内容')
  await quick.fill('保留')
  await page.getByLabel('在极简模式打开文件').setInputFiles(invalid)
  await page.getByRole('alert').filter({ hasText: 'UTF-8' }).waitFor()
  assert.equal(await quick.inputValue(), '保留')
  await button('返回工作区').click()

  const rows = Array.from({ length: 1002 }, (_, id) => ({ id, name: 'row-' + id }))
  await upload.setInputFiles({
    name: 'rows.json',
    mimeType: 'application/json',
    buffer: Buffer.from(JSON.stringify(rows)),
  })
  await button('rows.json').waitFor()
  await page.locator('.output-pane:visible .valid').waitFor()
  await button('树形').click()
  const tree = page.locator('.tree:visible')
  // A root array lists its members directly. Only the viewport and a
  // buffer should be mounted, even before any member has been opened.
  const scroll = tree.locator('.tree-scroll')
  await button('展开 [0]').waitFor()
  assert.equal(await scroll.locator('.tree-range').count(), 0)
  assert.equal(await scroll.locator('.leaf').count(), 0)
  assert.ok(await scroll.locator('.tree-line').count() < 650)
  await button('展开 [0]').click()
  await scroll.getByText('"row-0"', { exact: true }).waitFor()
  assert.equal(await scroll.locator('.leaf').count(), 2)
  await scroll.evaluate(el => { el.scrollTop = el.scrollHeight })
  await button('展开 [1000]').click()
  await scroll.getByText('"row-1000"', { exact: true }).waitFor()
  await button('展开 [1001]').waitFor()
  await scroll.evaluate(el => { el.scrollTop = 0 })
  await scroll.getByText('"row-0"', { exact: true }).waitFor()
  await button('折叠 JSON').click()
  assert.equal(await scroll.locator('.tree-line').count(), 1)
  await button('展开 JSON').click()
  await scroll.evaluate(el => { el.scrollTop = el.scrollHeight })
  await scroll.getByText('"row-1000"', { exact: true }).waitFor()
  await button('JSON 格式化').click()
  assert.equal(await input.textContent(), draft)
  console.log('多开、拖放、粘贴保护、文件编码与树形视图测试通过')
} finally {
  await browser.close()
}
