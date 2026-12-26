import assert from 'node:assert/strict'
import { chromium } from 'playwright-core'

const browser = await chromium.launch(
  process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : { channel: 'chrome' },
)
try {
  const page = await browser.newPage()
  page.setDefaultTimeout(6500)
  const errors = []
  page.on('pageerror', error => errors.push(error.message))
  await page.context().setOffline(true)
  const url = new URL('../dist/index.html', import.meta.url).href
  await page.goto(url)
  const button = name => page.getByRole('button', { name, exact: true })
  const input = page.getByRole('textbox', { name: '输入内容', exact: true })
  const selected = name => button('选择操作').getByText(name, { exact: true }).waitFor()
  const choose = async name => {
    await button('选择操作').click()
    await page.getByRole('option', { name, exact: true }).click()
  }
  const paste = text => input.evaluate((el, value) => {
    el.focus()
    el.select()
    const clipboardData = new DataTransfer()
    clipboardData.setData('text/plain', value)
    const event = new ClipboardEvent('paste', { clipboardData, bubbles: true, cancelable: true })
    if (el.dispatchEvent(event)) document.execCommand('insertText', false, value)
  }, text)
  const settings = async (current, next) => {
    await button('设置').click()
    assert.equal(await button(current).getAttribute('aria-pressed'), 'true')
    await button(next).click()
    await page.keyboard.press('Escape')
  }
  const undo = () => page.keyboard.press('ControlOrMeta+z')
  const redo = () => page.keyboard.press('ControlOrMeta+Shift+z')
  const json = '{"order":123}'
  const xml = '<order>123</order>'
  await settings('智能识别', '手动优先')
  await page.reload()
  await settings('手动优先', '手动优先')
  await choose('Base64 编码')
  await paste(json)
  await selected('Base64 编码')
  await input.press('Enter')
  await page.locator('.quick-output:visible').getByText(Buffer.from(json).toString('base64')).waitFor()
  await button('新建窗口').click()
  await paste(xml)
  await selected('XML 格式化')
  await input.press('Enter')
  await paste(json)
  await selected('JSON 格式化')
  await undo()
  await selected('XML 格式化')
  assert.equal(await input.inputValue(), xml)
  await redo()
  await selected('JSON 格式化')
  assert.equal(await input.inputValue(), json)
  await page.locator('.quick-tab').first().click()
  await paste(xml)
  await selected('Base64 编码')
  await button('已固定当前操作，点击恢复自动识别').click()
  await paste(json)
  await selected('JSON 格式化')
  await settings('手动优先', '智能识别')
  await choose('JSON 压缩')
  const large = '<order>' + 'x'.repeat(270000) + '</order>'
  await paste(large)
  await selected('XML 格式化')
  await undo()
  await selected('JSON 压缩')
  assert.equal(await input.inputValue(), json)
  await redo()
  await selected('XML 格式化')
  await page.getByLabel('输入所在段').waitFor()
  await undo()
  await settings('智能识别', '手动优先')
  await paste(xml)
  await selected('JSON 压缩')
  await settings('手动优先', '关闭识别')
  await paste(json)
  await selected('JSON 压缩')
  await page.close()

  const old = await browser.newPage()
  await old.addInitScript(() => localStorage.setItem('workkit.preferences', JSON.stringify({ autoDetectPaste: false })))
  await old.goto(url)
  await old.getByRole('button', { name: '设置', exact: true }).click()
  assert.equal(await old.getByRole('button', { name: '关闭识别' }).getAttribute('aria-pressed'), 'true')
  assert.deepEqual(errors, [])
  console.log('识别策略、旧设置迁移、跨窗口固定操作和大文件粘贴撤销重做测试通过')
} finally {
  await browser.close()
}
