import assert from 'node:assert/strict'
import { chromium } from 'playwright-core'

const browser = await chromium.launch(
  process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : { channel: 'chrome' },
)
const errors = []
try {
  for (const quick of [true, false]) {
    const page = await browser.newPage()
    await page.context().setOffline(true)
    page.setDefaultTimeout(6500)
    page.on('pageerror', e => errors.push(e.message))
    await page.addInitScript(() => Object.defineProperty(navigator, 'clipboard', {
      value: { readText: async () => window.testClipboard },
    }))
    await page.goto(new URL('../dist/index.html', import.meta.url).href)
    const click = name => page.getByRole('button', { name, exact: true }).click()
    const input = quick ? page.getByRole('textbox', { name: '输入内容' })
      : page.locator('.input-pane:visible .cm-content')
    const tree = page.locator('.tree:visible')
    const search = tree.getByRole('textbox')
    const first = '{"tag":"old","orders":[{"address":{"city":"杭州"}}]}'
    const second = '{"tag":"new","orders":[{"address":{"city":"广州"}}]}'
    const verify = async (tag, city) => {
      await tree.getByText('"' + tag + '"', { exact: true }).waitFor()
      if (city) await tree.getByText('"' + city + '"', { exact:true }).waitFor()
      else {
        assert.equal(await search.inputValue(), '')
        assert.deepEqual(await tree.locator('.tree-line b').allTextContents(), ['JSON', 'tag', 'orders'])
      }
    }
    const paste = async text => {
      await input.press('ControlOrMeta+a')
      await input.evaluate((el, text) => {
        const clipboardData = new DataTransfer()
        clipboardData.setData('text/plain', text)
        el.dispatchEvent(new ClipboardEvent('paste', { clipboardData, bubbles:true, cancelable:true }))
      }, text)
    }
    if (!quick) await click('返回工作区')
    await page.getByLabel(quick ? '在极简模式打开文件' : '在工作区打开文件').setInputFiles({
      name: 'orders.json', mimeType:'application/json', buffer: Buffer.from(first),
    })
    if (quick) await click('执行')
    await click('树形')
    await verify('old')
    for (const node of ['orders', '[0]', 'address']) await click('展开 ' + node)
    await verify('old', '杭州')
    // Edit a single character without replacing the entire source.
    await input.press('ControlOrMeta+a')
    await input.press('ArrowLeft')
    for (let i = 0; i < first.indexOf('old'); i++) await input.press('ArrowRight')
    await input.press('Shift+ArrowRight')
    await input.press('g')
    await verify('gld', '杭州')
    // Adding/removing a sibling must not affect the existing branches.
    await input.press('ControlOrMeta+a')
    await input.press('ArrowRight')
    await input.press('ArrowLeft')
    await page.keyboard.insertText(',"extra":1')
    await tree.getByText('extra', { exact: true }).waitFor()
    await verify('gld', '杭州')
    await input.press('ControlOrMeta+z')
    await tree.getByText('extra', { exact: true }).waitFor({state:'detached'})
    await verify('gld', '杭州')
    await click('全部展开')
    await search.fill('杭州')
    await tree.locator('mark').getByText('杭州').waitFor()
    await paste(second)
    await verify('new')
    await input.press('ControlOrMeta+z')
    await tree.locator('mark').getByText('杭州').waitFor()
    assert.equal(await search.inputValue(), '杭州')
    await input.press('ControlOrMeta+Shift+z')
    await verify('new')
    await click('全部展开')
    await click('清空输入')
    if (!quick) await click('继续')
    await tree.waitFor({ state:'hidden' })
    await paste(first)
    await verify('old')
    await click('全部展开')
    await input.press('ControlOrMeta+a')
    await page.keyboard.insertText(second)
    await verify('new')
    if (!quick) {
      await click('全部展开')
      await page.evaluate(value => { window.testClipboard = value }, first)
      await click('粘贴')
      await click('继续')
      await verify('old')
    }
    await page.close()
  }
  assert.deepEqual(errors, [])
  console.log('双模式树形局部编辑保留、完整替换与清空重置、撤销/重做及工具栏粘贴测试通过')
} finally {
  await browser.close()
}
