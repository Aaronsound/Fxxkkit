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
  const end = tree.getByText('[1000 … 1001]', { exact: true })
  await end.waitFor()
  // The root array exposes ranges first. Opening one range reveals only
  // its direct members. Expand those objects to check all their fields.
  assert.equal(await tree.locator('.tree-line').count(), 12)
  assert.equal(await tree.locator('.leaf').count(), 0)
  await tree.getByText('[0 … 99]', { exact: true }).click()
  const members = tree.getByRole('button', { name: /^展开 \[\d+\]$/ })
  assert.equal(await members.count(), 100)
  assert.equal(await tree.locator('.leaf').count(), 0)
  // Each toggle inserts two new rows. Resolve the next button after that render.
  for (let i = 0; i < 100; i++) {
    await tree.locator(`button[aria-label="展开 [${i}]"]`).evaluate(el => el.click())
  }
  await tree.getByText('"row-99"', { exact: true }).waitFor()
  assert.equal(await tree.locator('.leaf').count(), 200)
  await end.click()
  await button('展开 [1000]').click()
  await tree.getByText('"row-1000"', { exact: true }).waitFor()
  await end.click()
  await tree.getByText('"row-1000"', { exact: true }).waitFor({ state: 'detached' })
  await end.click()
  await tree.getByText('"row-1000"', { exact: true }).waitFor()
  await button('展开 [1001]').waitFor()
  await button('JSON 格式化').click()
  assert.equal(await input.textContent(), draft)
  console.log('多开、拖放、粘贴保护、文件编码与树形视图测试通过')
} finally {
  await browser.close()
}
