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
    const input = page.getByRole('textbox', { name: quick ? '输入内容' : 'Markdown 源码' })
    const open = (name, text) => page.getByLabel(quick ? '在极简模式打开文件' : '在工作区打开文件')
      .setInputFiles({ name, mimeType: 'text/markdown', buffer: Buffer.from(text) })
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

    // A save may finish after another document has opened. Quick mode
    // retains the first file as an unsubmitted input with its own handle.
    if (quick) {
      await open('origin.md', '# 原文')
      await page.waitForFunction(() => document.querySelector('textarea[aria-label]')?.value === '# 原文')
      await input.fill('# 原文修改')
    } else {
      await button('返回工作区').click()
      await page.locator('.open-card b').getByText('Markdown 编辑', { exact: true }).click()
    }
    await input.press('ControlOrMeta+s')
    assert.equal((await writes()).length, 1)
    if (quick) assert.deepEqual((await writes())[0], ['origin.md', '# 原文修改', null])
    await open('demo.md', '# 示例')
    await page.waitForFunction(() => document.querySelector('textarea[aria-label]')?.value === '# 示例')
    await release({ name: 'origin.md', handle: 'original' })
    if (quick) {
      const next = page.locator('.quick-tab:visible').getByText('demo.md', { exact: true })
      await next.waitFor()
      await button('继续输入').click()
      assert.equal(await input.inputValue(), '# 原文修改')
      await save('# 再次修改原文')
      assert.deepEqual((await writes()).at(-1), ['origin.md', '# 再次修改原文', 'original'])
      await release({ name: 'origin.md', handle: 'original' })
      await next.click()
      assert.equal(await input.inputValue(), '# 示例')
    } else {
      assert.equal(await page.locator('.opened-row:visible').count(), 1)
      assert.equal(await dirty.count(), 0)
    }
    await page.evaluate(() => { window.writes.length = 0 })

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

      // Worker-based detection must discard the Markdown destination on an action
      // change, just like the synchronous paste path for short text.
      const pasteLarge = async (text, action) => {
        await input.evaluate((el, text) => {
          el.select()
          const clipboardData = new DataTransfer()
          clipboardData.setData('text/plain', text)
          el.dispatchEvent(new ClipboardEvent('paste', { clipboardData, bubbles: true, cancelable: true }))
        }, text)
        await button('选择操作').getByText(action, { exact: true }).waitFor()
      }
      const long = 'a'.repeat(263000)
      await pasteLarge(JSON.stringify({ data: long }), 'JSON 格式化')
      await input.fill('x')
      await page.getByLabel('输入所在段').waitFor({ state: 'detached' })
      await pasteLarge('# 新文章\n' + long, 'Markdown 预览')
      await input.press('ControlOrMeta+s')
      assert.equal((await writes()).at(-1)[2], null)
      await release({ name: 'new.md', handle: 'new' })
    } else {
      // A blank tab is also a reusable placeholder. Saving an imported file before
      // the blank document's write finishes must start an independent queue.
      await button('文件').click()
      await button('新建文档').click()
      assert.equal(await input.inputValue(), '')
      await input.press('ControlOrMeta+s')
      await open('new.md', '# 新文件')
      await page.locator('.md-render:visible').getByText('新文件').waitFor()
      await save('# 第一次保存')
      assert.deepEqual((await writes()).at(-1), ['new.md', '# 第一次保存', null])
      await release({ name: 'blank.md', handle: 'empty' })
      await release({ name: 'new.md', handle: 'new' })
      await save('# 再次修改')
      assert.deepEqual((await writes()).at(-1), ['new.md', '# 再次修改', 'new'])
      await release({ name: 'new.md', handle: 'new' })
      assert.equal(await page.locator('.opened-row:visible').count(), 2)
    }
    assert.deepEqual(errors, [])
    await page.close()
  }
  console.log('极简模式和工作区 Markdown 跨文件隔离、连续保存、另存为、取消及失败重试测试通过')
} finally {
  await browser.close()
}
