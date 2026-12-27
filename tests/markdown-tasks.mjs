// Markdown previews apply individual task edits to their own source, including paged files.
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
    await page.context().setOffline(true)
    page.on('pageerror', error => errors.push(error.message))
    await page.addInitScript(() => {
      window.fxxkkit = {
        async saveDocument(name, text) {
          window.saved = text
          return { name, handle: 'list' }
        },
      }
    })
    await page.goto(new URL('../dist/index.html', import.meta.url).href)
    const button = name => page.getByRole('button', { name, exact: true })
    const click = name => button(name).click()
    const key = keys => page.keyboard.press('ControlOrMeta+' + keys)
    const source = page.getByRole('textbox', { name: quick ? '输入内容' : 'Markdown 源码' })
    const preview = page.locator('.md-render:visible')
    const tasks = preview.getByRole('checkbox')
    const dirty = () => page.evaluate(() => !window.dispatchEvent(new Event('beforeunload', { cancelable: true })))
    const open = async (name, text) => {
      await page.getByLabel(quick ? '在极简模式打开文件' : '在工作区打开文件')
        .setInputFiles({ name, mimeType: 'text/markdown', buffer: Buffer.from(text) })
      await source.waitFor()
    }
    if (!quick) await click('返回工作区')

    const original = [
      '核对 **订单**', '', '```md', '- [ ] 重复项', '```', '', '- [ ] 重复项',
      '  - [X] 子任务', '- [ ] 重复项', '', '> 1. [ ] 引用任务', '',
      '<span data-task="3" tabindex="0">不能触发修改</span>', '',
    ].join('\r\n') + '\n+ [ ] **末尾任务**\r'
    const changed = original.replace('- [ ] 重复项\r\n\r\n>', '- [x] 重复项\r\n\r\n>')
    const normal = text => text.replace(/\r\n?/g, '\n')
    await open('tasks.md', original)
    // Opening a second file from this named document creates its own submitted tab.
    if (quick) await click('执行')
    await tasks.nth(4).waitFor()
    assert.equal(await tasks.count(), 5)
    assert.equal(await dirty(), false)
    await preview.getByText('不能触发修改').click()
    assert.equal(await dirty(), false)
    await source.evaluate(el => { el.focus(); el.setSelectionRange(2, 5) })
    await tasks.nth(2).click()
    assert.equal(await source.inputValue(), normal(changed))
    assert.deepEqual(await source.evaluate(el => [el.selectionStart, el.selectionEnd]), [2, 5])
    assert.equal(await tasks.nth(2).getAttribute('aria-checked'), 'true')
    assert.equal(await dirty(), true)
    await key('z')
    assert.equal(await source.inputValue(), normal(original))
    assert.equal(await dirty(), false)
    await key('Shift+z')
    assert.equal(await source.inputValue(), normal(changed))
    if (!quick) await click('预览')
    await tasks.nth(1).press('Space')
    await tasks.nth(3).press('Enter')
    await tasks.nth(4).click()
    const complete = changed.replace('[X]', '[ ]').replace('1. [ ]', '1. [x]').replace('+ [ ]', '+ [x]')
    await key('s')
    assert.equal(await page.evaluate(() => window.saved), complete)
    assert.equal(await dirty(), false)
    if (!quick) await click('分栏')
    assert.equal(await source.inputValue(), normal(complete))
    await tasks.nth(4).click()
    assert.equal(await dirty(), true)
    await key('z')
    assert.equal(await dirty(), false)
    await open('large.md', '```\n' + '一段说明文字\n'.repeat(9750) +
      '- [ ] 示例\n```\n\n- [ ] 第二页任务\n\n' + '说明\n'.repeat(73000))
    const segment = page.getByLabel('文档所在段').filter({ visible: true })
    await segment.selectOption('1')
    await tasks.first().waitFor()
    assert.equal(await tasks.count(), 1)
    await tasks.first().click()
    assert.equal(await segment.inputValue(), '1')
    assert.ok((await source.inputValue()).includes('- [x] 第二页任务'))
    await key('s')
    assert.ok(await page.evaluate(() => window.saved.includes('- [ ] 示例\n```\n\n- [x] 第二页任务')))
    if (quick) {
      await click('新建窗口选项')
      await click('新建临时窗口')
      await source.evaluate(el => {
        el.focus()
        const clipboardData = new DataTransfer()
        clipboardData.setData('text/plain', '- [ ] 提交测试\n- [x] 准备数据\n- [ ]')
        el.dispatchEvent(new ClipboardEvent('paste', { clipboardData, bubbles: true, cancelable: true }))
      })
      await button('选择操作').getByText('Markdown 预览', { exact: true }).waitFor()
      await source.press('Enter')
      await tasks.first().click()
      assert.equal(await source.inputValue(), '- [x] 提交测试\n- [x] 准备数据\n- [ ]')
      await tasks.nth(2).click()
      assert.equal(await source.inputValue(), '- [x] 提交测试\n- [x] 准备数据\n- [x]')
      await key('z')
      await key('z')
      assert.equal(await source.inputValue(), '- [ ] 提交测试\n- [x] 准备数据\n- [ ]')
    }
    assert.deepEqual(errors, [])
    await page.close()
  }
  console.log('Markdown 待办自动识别、双向勾选、代码块保护、分段、文件保存与撤销重做测试通过')
} finally {
  await browser.close()
}
