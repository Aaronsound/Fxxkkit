import assert from 'node:assert/strict'
import { chromium } from 'playwright-core'

const browser = await chromium.launch(
  process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : { channel: 'chrome' },
)
try {
  const page = await browser.newPage()
  await page.context().setOffline(true)
  page.setDefaultTimeout(6000)
  const errors = []
  page.on('pageerror', error => errors.push(error.message))
  const field = name => page.getByLabel(name, { exact: true })
  const button = name => page.getByRole('button', { name, exact: true })
  const open = (side, value) => field('打开' + side + ' JSON文件').setInputFiles({
    name: 'order.json', mimeType: 'application/json', buffer: Buffer.from(value),
  })
  const first = field('原始 JSON')
  const second = field('对比 JSON')
  const prompt = page.getByRole('dialog', { name: '替换对比 JSON？' })
  const original = '{"status":"pending"}'
  const typed = '{"status":"draft-only"}'
  const file = '{"status":"paid"}'
  await page.goto(new URL('../dist/index.html', import.meta.url).href)
  await field('输入内容').fill(original)
  await button('执行').click()
  await button('JSON 操作').click()
  await button('JSON 对比').click()
  const result = await first.inputValue()
  assert.equal(result, JSON.stringify(JSON.parse(original), null, 2))
  await second.focus()
  await page.keyboard.insertText(typed)
  await button('开始对比').click()
  await button('修改 1').waitFor()

  // A cancelled file open must preserve the exact text and the report.
  for (const cancel of [() => button('取消').click(), () => page.keyboard.press('Escape')]) {
    await open('对比', file)
    await prompt.waitFor()
    assert.equal(await second.inputValue(), typed)
    await cancel()
    await prompt.waitFor({ state: 'detached' })
    assert.equal(await second.inputValue(), typed)
    await button('修改 1').waitFor()
  }
  await open('对比', Buffer.from([0xff]))
  await page.getByRole('alert').filter({ hasText: '文件编码' }).waitFor()
  assert.equal(await second.inputValue(), typed)
  await open('对比', file)
  await button('确认替换').click()
  await button('撤销替换对比 JSON').waitFor()
  assert.equal(await second.inputValue(), file)
  assert.equal(await button('修改 1').count(), 0)
  assert.equal(await first.inputValue(), result)
  await page.keyboard.press('ControlOrMeta+z')
  assert.equal(await second.inputValue(), typed)
  await page.keyboard.press('ControlOrMeta+Shift+z')
  assert.equal(await second.inputValue(), file)

  // Undo typing natively first, then use the same menu events as Electron.
  await second.press('End')
  await page.keyboard.type('!')
  await second.press('ControlOrMeta+z')
  assert.equal(await second.inputValue(), file)
  const menu = command => page.evaluate(name =>
    window.dispatchEvent(new Event('fxxkkit-' + name, { cancelable: true })), command)
  assert.equal(await menu('undo'), false)
  await button('重做替换对比 JSON').waitFor()
  assert.equal(await second.inputValue(), typed)
  assert.equal(await menu('redo'), false)
  await button('撤销替换对比 JSON').waitFor()
  assert.equal(await second.inputValue(), file)

  // A snapshot belongs to the source, not the left/right position. Changing
  // variants must preserve edits to the other one and its decode preference.
  await button('原始内容').click()
  const escaped = JSON.stringify(typed)
  await first.fill(escaped)
  await field('原始 JSON 还原后对比').uncheck()
  await open('原始', file)
  await button('确认替换').click()
  await button('当前结果').click()
  assert.equal(await first.inputValue(), result)
  assert.equal(await button('撤销替换原始 JSON').count(), 0)
  await button('交换两份 JSON').click()
  await button('撤销替换原始 JSON').click()
  assert.equal(await first.inputValue(), typed)
  await button('原始内容').click()
  await button('撤销替换对比 JSON').click()
  assert.equal(await second.inputValue(), escaped)
  assert.equal(await field('对比 JSON 还原后对比').isChecked(), false)
  await page.keyboard.press('Escape')
  await button('放弃修改').click()

  // A clean side can open files without extra clicks or persistent history.
  await button('JSON 操作').click()
  await button('JSON 对比').click()
  await open('对比', file)
  await page.waitForFunction(text => document.querySelector('textarea[aria-label="对比 JSON"]').value === text, file)
  assert.equal(await button('撤销替换对比 JSON').count(), 0)
  assert.deepEqual(errors, [])
  console.log('JSON 对比打开文件前确认、取消与撤销重做、交换和来源切换测试通过')
} finally {
  await browser.close()
}
