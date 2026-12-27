// File opens during the undo grace period must not overwrite that editor.
import assert from 'node:assert/strict'
import { chromium } from 'playwright-core'

const browser = await chromium.launch(
  process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : { channel: 'chrome' },
)
try {
  const page = await browser.newPage()
  await page.context().setOffline(true)
  await page.clock.install()
  page.setDefaultTimeout(6000)
  const errors = []
  page.on('pageerror', error => errors.push(error.message))
  await page.goto(new URL('../dist/index.html', import.meta.url).href)
  const button = name => page.getByRole('button', { name, exact: true })
  const click = name => button(name).click()
  const input = page.getByRole('textbox', { name: '输入内容', exact: true })
  const tabs = page.locator('.quick-tab:visible')
  const open = (name, text) => page.getByLabel('在极简模式打开文件').setInputFiles({
    name, mimeType: 'text/plain', buffer: Buffer.from(text),
  })
  const drop = (name, text) => input.evaluate((el, [name, text]) => {
    const dataTransfer = new DataTransfer()
    dataTransfer.items.add(new File([text], name, { type: 'text/plain' }))
    el.dispatchEvent(new DragEvent('drop', { dataTransfer, bubbles: true, cancelable: true }))
  }, [name, text])
  const clear = async () => {
    await click('清空输入')
    await button('撤销').waitFor()
    assert.equal(await input.inputValue(), '')
  }
  const dirty = () => page.evaluate(() => !window.dispatchEvent(new Event('beforeunload', { cancelable: true })))
  const first = '{"order":{"id":42}}'
  const second = '{"next":23}'

  // A submitted source keeps its tree state. A dropped file uses a clean
  // document and a fresh action, not the first document's operation chain.
  await input.fill(first)
  await input.press('Enter')
  await click('树形')
  await click('展开 order')
  await clear()
  await drop('new.json', second)
  await tabs.nth(1).getByText('new.json').waitFor()
  assert.equal(await input.inputValue(), second)
  assert.equal(await button('撤销').count(), 0)
  assert.equal(await dirty(), true)
  await tabs.first().getByText('可撤销清空').click()
  await input.press('ControlOrMeta+z')
  await button('折叠 order').waitFor()
  assert.equal(await input.inputValue(), first)
  await tabs.nth(1).click()
  assert.equal(await input.inputValue(), second)

  // An unsubmitted editor stays out of the tab list. Opening a file must
  // leave a discoverable route back to its original undo and expiry.
  await click('新建窗口')
  await input.fill('尚未执行的输入')
  await clear()
  await open('other.xml', '<other/>')
  await tabs.nth(2).getByText('other.xml').waitFor()
  await click('继续输入')
  await click('撤销')
  assert.equal(await input.inputValue(), '尚未执行的输入')
  assert.equal(await tabs.count(), 3)
  await clear()
  await open('last.json', second)
  await tabs.nth(3).getByText('last.json').waitFor()
  await button('继续输入').waitFor()
  await page.clock.fastForward(5100)
  await button('新建窗口').waitFor()
  await click('新建窗口')
  assert.equal(await button('撤销').count(), 0)

  // Temporary files inherit isolation even before the source is submitted.
  await click('新建窗口选项')
  await click('新建临时窗口')
  await input.fill('private-input')
  await clear()
  await drop('private-file.json', '{"private":true}')
  await tabs.nth(4).getByText(/临时窗口/).waitFor()
  assert.equal(await input.inputValue(), '{"private":true}')
  assert.doesNotMatch(await page.locator('.quick-sidebar').innerHTML(), /private/)
  await click('新建窗口选项')
  await click('继续临时输入')
  await click('撤销')
  assert.equal(await input.inputValue(), 'private-input')
  assert.equal(await tabs.count(), 5)
  await click('关闭临时窗口')
  await click('关闭窗口')

  // An invalid file neither creates an extra window nor cancels undo.
  await tabs.first().click()
  await clear()
  await open('invalid.txt', '\0')
  await page.getByRole('alert').filter({ hasText: 'UTF-8' }).waitFor()
  assert.equal(await tabs.count(), 5)
  await click('撤销')
  assert.equal(await input.inputValue(), first)

  // Check the deadline at the time of the gesture, not after file I/O.
  await page.evaluate(() => {
    const read = File.prototype.arrayBuffer
    File.prototype.arrayBuffer = function () {
      return new Promise(resolve => { window.finishRead = () => resolve(read.call(this)) })
    }
  })
  await clear()
  await open('delayed.json', second)
  await page.waitForFunction(() => !!window.finishRead)
  await page.clock.fastForward(5100)
  await page.evaluate(() => window.finishRead())
  await tabs.nth(5).getByText('delayed.json').waitFor()
  await tabs.first().click()
  assert.equal(await input.inputValue(), '')
  assert.equal(await button('撤销').count(), 0)
  assert.deepEqual(errors, [])
  console.log('清空后单文件选择、拖入、未执行输入、临时隔离、读取失败与原始撤销期限测试通过')
} finally {
  await browser.close()
}
