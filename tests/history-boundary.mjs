import assert from 'node:assert/strict'
import { chromium } from 'playwright-core'

const browser = await chromium.launch(
  process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : { channel: 'chrome' },
)
try {
  const page = await browser.newPage()
  const errors = []
  page.on('pageerror', error => errors.push(error.message))
  page.setDefaultTimeout(8000)
  await page.context().setOffline(true)
  await page.addInitScript(() => Object.defineProperty(navigator, 'clipboard', {
    value: { writeText: async text => { window.copied = text } },
  }))
  await page.goto(new URL('../dist/index.html', import.meta.url).href)
  const button = name => page.getByRole('button', { name, exact: true })
  const editor = page.locator('.input-pane:visible .cm-content')
  const pages = page.getByLabel('输入所在段').filter({ visible: true })
  const open = async (name, text) => {
    await page.getByLabel('在工作区打开文件').setInputFiles({
      name, mimeType: 'text/plain', buffer: Buffer.from(text),
    })
    await page.locator('.heading:visible .filename').getByText(name, { exact: true }).waitFor()
    await button('编码').click()
  }
  const paste = async text => {
    await editor.press('ControlOrMeta+End')
    await editor.evaluate((el, text) => {
      const clipboardData = new DataTransfer()
      clipboardData.setData('text/plain', text)
      el.dispatchEvent(new ClipboardEvent('paste', { clipboardData, bubbles: true, cancelable: true }))
    }, text)
    await pages.waitFor()
  }
  const verify = async (text, direction = '编码') => {
    assert.equal(await button(direction).getAttribute('aria-pressed'), 'true')
    await button('复制结果').click()
    const result = await page.evaluate(() => window.copied)
    assert.ok((direction === '编码' ? Buffer.from(result, 'base64').toString() : result) === text)
  }
  const undo = () => editor.press('ControlOrMeta+z')
  const redo = () => editor.press('ControlOrMeta+Shift+z')
  await button('返回工作区').click()
  await page.locator('.open-card b').getByText('Base64 编解码', { exact: true }).click()

  // Leave the page that contained the paste. Undo must reach the native
  // typing group even after the original EditorView has been destroyed.
  await open('small.log', 'testA')
  await editor.press('ControlOrMeta+End')
  await page.keyboard.type('B')
  const block = 'x'.repeat(290000)
  await paste(block)
  await pages.selectOption('1')
  await undo()
  assert.equal(await editor.textContent(), 'testAB')
  await undo()
  assert.equal(await editor.textContent(), 'testA')
  await redo()
  assert.equal(await editor.textContent(), 'testAB')
  await redo()
  await verify('testAB' + block)
  await undo()
  await undo()
  await editor.press('ControlOrMeta+End')
  await page.keyboard.type('C')
  await redo()
  assert.equal(await editor.textContent(), 'testAC')
  await paste(block)
  await undo()
  assert.equal(await editor.textContent(), 'testAC')
  await undo()
  assert.equal(await editor.textContent(), 'testA')

  // Undo a large paste, an earlier native swap (including direction and
  // mixed line endings), then typing. Redo through the same steps.
  const original = 'order\r\n商品\n末行\rtest'
  await open('mixed.log', original)
  await editor.press('ControlOrMeta+End')
  await page.keyboard.type('B')
  await button('交换输入与输出').click()
  await paste(block)
  await undo()
  await verify(original + 'B', '解码')
  await undo()
  await verify(original + 'B')
  await undo()
  await verify(original)
  await redo()
  await redo()
  await verify(original + 'B', '解码')

  // A toolbar swap can itself cross the threshold outside the editor.
  const medium = 'order info\r\n'.repeat(17000)
  await open('medium.log', medium)
  await editor.press('ControlOrMeta+End')
  await page.keyboard.type('B')
  await button('交换输入与输出').click()
  await pages.waitFor()
  await undo()
  await verify(medium + 'B')
  await undo()
  await verify(medium)
  await redo()
  await redo()
  await verify(medium + 'B', '解码')
  assert.deepEqual(errors, [])
  console.log('工作区跨分段连续撤销重做、分支编辑、混合换行和交换方向测试通过')
} finally {
  await browser.close()
}
