import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { chromium } from 'playwright-core'
import { markdownTasks } from '../src/markdownPage.ts'

const bom = '\uFEFF'
const original = [
  '# 核对清单', '', '- [ ] 上级', '\t- [ ] 同名', '\t\t- [X] 孙项', '- [x] 同名', '',
  '> 1. [ ] 引用', '> \t* [x] 引用缩进', '', '~~~md', '- [ ] 示例', '~~~', '',
  '    - [ ] 缩进代码', '', '行内 - [ ] 示例', '',
].join('\r\n') + '\n正文\r'
const changed = original.replace('\t- [ ]', '\t- [x]').replace('[X]', '[ ]').replace('* [x]', '* [ ]')
const normalize = text => text.replace(/\r\n?/g, '\n')
assert.deepEqual(markdownTasks(original + '\n\n- [ ]'), [
  { text: '上级', done: false }, { text: '同名', done: false }, { text: '孙项', done: true },
  { text: '同名', done: true }, { text: '引用', done: false }, { text: '引用缩进', done: true },
])
assert.deepEqual(markdownTasks('- [ ] 确认回调\r\n  检查金额\r\n  - [x] 签名\r\n  ~~~\r\n  - [ ] 示例\r\n  ~~~'), [
  { text: '确认回调\n检查金额', done: false }, { text: '签名', done: true },
])

const browser = await chromium.launch(
  process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : { channel: 'chrome' },
)
try {
  for (const quick of [true, false]) {
    const page = await browser.newPage()
    page.setDefaultTimeout(8000)
    await page.context().setOffline(true)
    const errors = []
    page.on('pageerror', error => errors.push(error.message))
    await page.addInitScript(() => {
      window.fxxkkit = {
        async saveDocument(name, text) {
          window.saved = text
          return { name, handle: name }
        },
      }
    })
    await page.goto(new URL('../dist/index.html', import.meta.url).href)
    const click = name => page.getByRole('button', { name, exact: true }).click()
    const source = page.getByRole('textbox', { name: quick ? '输入内容' : 'Markdown 源码', exact: true })
    const preview = page.locator('.md-render:visible')
    const tasks = preview.getByRole('checkbox')
    const file = (name, text) => ({ name, mimeType: 'text/markdown', buffer: Buffer.from(text) })
    const picker = quick ? page.locator('.quick-mode:visible').getByLabel('在极简模式打开文件')
      : page.getByLabel('在工作区打开文件')
    const save = async (expected, as = false) => {
      await page.evaluate(() => { window.saved = null })
      await page.keyboard.press(as ? 'ControlOrMeta+Shift+s' : 'ControlOrMeta+s')
      assert.ok(await page.evaluate(value => window.saved === value, expected), '保存原始 BOM 和混合换行')
      assert.equal(await page.evaluate(() => window.dispatchEvent(new Event('beforeunload', { cancelable: true }))), true)
    }
    if (!quick) await click('返回工作区')
    await picker.setInputFiles(file('清单.markdown', bom + original))
    if (quick) await click('执行')
    await preview.getByRole('heading', { name: '核对清单' }).waitFor()
    assert.equal(await source.inputValue(), normalize(original))
    assert.equal(await tasks.count(), 6)
    await save(bom + original)
    await tasks.nth(1).click()
    await tasks.nth(2).press('Space')
    await tasks.nth(5).press('Enter')
    assert.equal(await source.inputValue(), normalize(changed))
    await save(bom + changed, true)
    await source.evaluate(el => { el.focus(); el.setSelectionRange(2, 2) })
    await source.press('a')
    const revised = bom + changed.replace('# ', '# a')
    await save(revised)
    if (quick) {
      await click('清空输入')
      await click('撤销')
      await save(revised)
      await click('在工作区打开')
      await page.getByLabel('Markdown 源码').waitFor()
      await save(revised)
      await click('极简模式')
    }

    // Batch imports decode large files in a worker. Each document keeps its
    // own signature, including when the browser falls back to downloading.
    const large = bom + '# 长文\r\n\r\n' + 'a'.repeat(270000) + '\r\n'
    const plain = '# 无签名\n'
    await picker.setInputFiles([file('large.md', large), file('plain.md', plain)])
    if (quick) await page.locator('.quick-tab:visible').filter({ hasText: 'plain.md' }).click()
    await preview.getByRole('heading', { name: '无签名' }).waitFor()
    await save(plain)
    await page.locator(quick ? '.quick-tab:visible' : '.opened-row:visible').filter({ hasText: 'large.md' }).click()
    await preview.getByRole('heading', { name: '长文' }).waitFor()
    await page.evaluate(() => { delete window.fxxkkit })
    const [download] = await Promise.all([page.waitForEvent('download'), source.press('ControlOrMeta+s')])
    assert.ok((await readFile(await download.path())).equals(Buffer.from(large)))
    assert.deepEqual(errors, [])
    await page.close()
  }
  console.log('Markdown 双模式 Tab 子任务、UTF-8 BOM、混合换行、另存为与大文件下载测试通过')
} finally {
  await browser.close()
}
