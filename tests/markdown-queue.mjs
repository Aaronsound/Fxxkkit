// Manually resolve the desktop bridge in an isolated page to make slow saves deterministic.
import assert from 'node:assert/strict'
import { chromium } from 'playwright-core'

const browser = await chromium.launch(
  process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : { channel: 'chrome' },
)
try {
  for (const quick of [true, false]) {
    const page = await browser.newPage()
    const errors = []
    page.setDefaultTimeout(6000)
    page.on('pageerror', (error) => errors.push(error.message))
    await page.addInitScript(() => {
      window.writes = []
      window.pending = []
      window.fxxkkit = {
        saveDocument(name, text, handle) {
          window.writes.push([name, text, handle ?? null])
          return new Promise((resolve, reject) => {
            window.pending.push((result) => result === 'fail' ? reject(new Error('Test write failure')) : resolve(result))
          })
        },
      }
    })
    await page.goto(new URL('../dist/index.html', import.meta.url).href)
    const button = (name) => page.getByRole('button', { name, exact: true })
    if (!quick) await button('返回工作区').click()
    await page.getByLabel(quick ? '在极简模式打开文件' : '在工作区打开文件')
      .setInputFiles({ name: 'demo.md', mimeType: 'text/markdown', buffer: Buffer.from('# 示例') })
    const input = page.getByRole('textbox', { name: quick ? '输入内容' : 'Markdown 源码' })
    await page.waitForFunction(() => document.querySelector('textarea[aria-label]')?.value === '# 示例')
    if (quick) await button('执行').click()
    const save = async (text, as = false) => {
      await input.fill(text)
      await input.press(as ? 'ControlOrMeta+Shift+s' : 'ControlOrMeta+s')
    }
    const release = (result) => page.evaluate((result) => window.pending.shift()(result), result)
    const writes = () => page.evaluate(() => window.writes)
    const toast = (text) => page.locator('.toast').filter({ hasText: text }).waitFor()
    const dirty = page.locator('.opened-row:visible .draft-dot')
    const first = { name: '文档.md', handle: 'first' }
    const second = { name: '副本.md', handle: 'second' }

    // Cancelling the initial picker must not approve the queued save.
    await save('# 取消')
    await save('# 取消前又保存')
    await release(null)
    assert.deepEqual(await writes(), [['demo.md', '# 取消', null]])

    // Only the latest queued snapshot needs to be written. Keep later unsaved edits intact.
    await save('# v1')
    await save('# v2')
    await save('# v3')
    assert.equal((await writes()).length, 2)
    await release(first)
    assert.deepEqual((await writes()).slice(1), [
      ['demo.md', '# v1', null], ['文档.md', '# v3', 'first'],
    ])
    await input.fill('# v4')
    await release(first)
    await toast('最新修改尚未保存')
    if (!quick) await dirty.waitFor()

    // A queued Save As must choose its own destination, then subsequent saves must use it.
    await save('# v4')
    await save('# v5', true)
    await save('# v6')
    await release(first)
    await release(second)
    await release(second)
    await toast('已保存 副本.md')
    assert.deepEqual((await writes()).slice(3), [
      ['文档.md', '# v4', 'first'],
      ['文档.md', '# v5', null],
      ['副本.md', '# v6', 'second'],
    ])
    if (!quick) await dirty.waitFor({ state: 'detached' })

    // A failed or cancelled Save As must not write pending edits to the previous file.
    for (const result of [null, 'fail']) {
      const count = (await writes()).length
      await save('# 另存', true)
      await save('# 后续更改')
      await release(result)
      await toast(result === null ? '已取消保存' : '保存失败')
      assert.equal((await writes()).length, count + 1)
      if (!quick) await dirty.waitFor()
    }
    await save('# 再次保存')
    await release(second)
    assert.deepEqual((await writes()).at(-1), ['副本.md', '# 再次保存', 'second'])
    await toast('已保存 副本.md')
    if (quick) {
      // A separate document can save while the previous queue finishes. No handles leak.
      const third = { name: '新文档.md', handle: 'third' }
      await save('# 原文档')
      await save('# 原文档修改')
      await button('清空输入').click()
      await save('# 新文档')
      assert.equal((await writes()).at(-1)[2], null)
      await release(second)
      assert.deepEqual((await writes()).at(-1), ['副本.md', '# 原文档修改', 'second'])
      await release(third)
      await release(second)
      await save('# 新文档修改')
      assert.deepEqual((await writes()).at(-1), ['新文档.md', '# 新文档修改', 'third'])
      await release(third)
    }
    assert.deepEqual(errors, [])
    await page.close()
  }
  console.log('极简模式和工作区 Markdown 连续保存、另存为、取消及失败重试测试通过')
} finally {
  await browser.close()
}
