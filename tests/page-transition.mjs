// Type across the paging threshold using real consecutive key events. Never
// refocus between keys – doing so would hide dropped input after a remount.
import assert from 'node:assert/strict'
import { chromium } from 'playwright-core'

const browser = await chromium.launch(
  process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : { channel: 'chrome' },
)
const file = (name, text) => ({ name, mimeType: 'text/plain', buffer: Buffer.from(text) })
const limit = 256 * 1024
const line = 'line ' + 'x'.repeat(73) + '\r\n'
const original = line.repeat(Math.floor((limit - 1) / line.length)).padEnd(limit - 1, 'q')
const errors = []
try {
  for (const kind of ['quick', 'markdown', 'code']) {
    const page = await browser.newPage()
    page.setDefaultTimeout(6000)
    page.on('pageerror', e => errors.push(e.message))
    await page.context().setOffline(true)
    await page.addInitScript(() => {
      Object.defineProperty(navigator, 'clipboard', {
        value: { writeText: async text => { window.copied = text } },
      })
      window.fxxkkit = { saveDocument: async (name, text) => {
        window.saved = text
        return { name, handle: 'paging' }
      } }
    })
    const quick = kind === 'quick'
    const code = kind === 'code'
    const button = name => page.getByRole('button', { name, exact: true })
    const editor = code ? page.locator('.input-pane:visible .cm-content')
      : page.getByRole('textbox', { name: quick ? '输入内容' : 'Markdown 源码', exact: true })
    const where = page.getByLabel(kind === 'markdown' ? '文档所在段' : '输入所在段').filter({ visible: true })
    const assertFocused = async () => assert.ok(await editor.evaluate(el => document.activeElement === el), kind)
    const verify = async text => {
      if (code) {
        await button('复制结果').click()
        const encoded = await page.evaluate(() => window.copied)
        assert.ok(Buffer.from(encoded, 'base64').toString() === text, kind)
      } else {
        await page.evaluate(() => { window.saved = null })
        await page.keyboard.press('ControlOrMeta+s')
        await page.waitForFunction(() => window.saved !== null)
        assert.ok(await page.evaluate(() => window.saved) === text, kind)
      }
    }
    await page.goto(new URL('../dist/index.html', import.meta.url).href)
    if (!quick) await button('返回工作区').click()
    if (code) {
      await page.locator('.open-card b').getByText('Base64 编解码', { exact: true }).click()
      await button('编码').click()
    }
    await page.getByLabel(quick ? '在极简模式打开文件' : '在工作区打开文件')
      .setInputFiles(file(code ? 'paging.log' : 'paging.md', original))
    if (code) {
      await page.locator('.heading:visible .filename').getByText('paging.log').waitFor()
      await editor.press('ControlOrMeta+End')
    } else {
      await page.waitForFunction(() => document.querySelector('textarea')?.value.endsWith('qqq'))
      if (quick) await button('执行').click()
      await editor.evaluate(el => { el.focus(); el.setSelectionRange(el.value.length, el.value.length) })
    }
    await page.keyboard.type('XYZ')
    await where.waitFor()
    await assertFocused()
    const last = String(await where.locator('option').count() - 1)
    assert.equal(await where.inputValue(), last, kind)
    const counter = page.locator('.md-status:visible')
    if (kind === 'markdown') assert.match(await counter.innerText(), /本段 [\d,]+ 字符/)
    if (quick) {
      await page.locator('.quick-preview[aria-busy=false]').waitFor()
      assert.equal(await page.getByLabel('文档所在段').inputValue(), last)
    }
    await verify(original + 'XYZ')
    await editor.focus()
    for (let i = 0; i < 4; i++) await page.keyboard.press('Backspace')
    await where.waitFor({ state: 'hidden' })
    await assertFocused()
    if (kind === 'markdown') assert.doesNotMatch(await counter.innerText(), /本段/)
    await page.keyboard.type('!')
    const changed = original.slice(0, -1) + '!'
    await verify(changed)
    if (!code) {
      // A formatting command has its own post-edit selection. Exercise it
      // away from EOF where file offsets and LF editor positions differ.
      const at = 140010
      const selected = changed.replaceAll('\r\n', '\n').slice(at, at + 4)
      await editor.evaluate((el, at) => { el.focus(); el.setSelectionRange(at, at + 4) }, at)
      await page.keyboard.press('ControlOrMeta+b')
      await where.waitFor()
      assert.equal(await where.inputValue(), '2')
      assert.equal(await editor.evaluate(el =>
        el.value.slice(el.selectionStart - 2, el.selectionEnd + 2)), '**' + selected + '**')
      await page.keyboard.press('ControlOrMeta+b')
      await where.waitFor({ state: 'hidden' })
      assert.deepEqual(await editor.evaluate(el => [el.selectionStart, el.selectionEnd]), [at, at + 4])
      await page.keyboard.press('ControlOrMeta+z')
      await where.waitFor()
      assert.equal(await where.inputValue(), '2')
      await page.keyboard.press('ControlOrMeta+Shift+z')
      await where.waitFor({ state: 'hidden' })
      await assertFocused()
      await verify(changed)
    }
    await page.close()
  }
  assert.deepEqual(errors, [])
  console.log('极简模式、Markdown 和工作区代码编辑器进入和退出分段时连续输入及全文保存测试通过')
} finally {
  await browser.close()
}
