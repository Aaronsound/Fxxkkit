import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { chromium } from 'playwright-core'

const browser = await chromium.launch(
  process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : { channel: 'chrome' },
)
try {
  const context = await browser.newContext()
  await context.setOffline(true)
  context.setDefaultTimeout(6000)
  const errors = []
  const url = new URL('../dist/index.html', import.meta.url).href
  const button = (scope, name) => scope.getByRole('button', { name, exact: true })
  async function open() {
    const page = await context.newPage()
    page.on('pageerror', e => errors.push(e.message))
    page.on('dialog', d => d.accept())
    await page.goto(url)
    const notes = page.getByRole('dialog', { name: '随手记' })
    const input = notes.getByLabel('记录内容')
    const show = async () => {
      await button(page, '随手记').click()
      await input.waitFor()
    }
    const click = name => button(notes, name).click()
    const row = text => notes.locator('li.note-row').filter({ hasText: text })
    const edit = async text => {
      await row(text).hover()
      await button(row(text), '编辑').click()
    }
    const blocked = () => page.evaluate(() =>
      !window.dispatchEvent(new Event('beforeunload', { cancelable: true })))
    await show()
    return { page, notes, input, show, click, row, edit, blocked }
  }
  const { page, notes, input, show, click, row, edit, blocked } = await open()
  const original = '退款接口初稿'
  const revised = '退款接口已确认'
  const unsent = '尚未提交的新笔记'
  await click('记为笔记')
  await input.fill(original)
  await input.press('Enter')
  await row(original).waitFor()
  assert.ok(!await blocked())
  await input.fill(unsent)
  await edit(original)
  await input.fill(revised)
  assert.ok(await blocked(), 'dirty note must participate in the window close guard')
  await page.reload()
  await show()
  await row(original).waitFor()
  assert.equal(await input.inputValue(), revised)
  assert.ok(await blocked())
  await notes.getByText('已恢复上次修改，尚未保存').waitFor()

  // The native Save shortcut must not commit through an overlaid confirmation.
  await click('关闭')
  const confirm = page.getByRole('dialog', { name: '放弃修改？' })
  await confirm.waitFor()
  await page.keyboard.press('ControlOrMeta+s')
  await button(confirm, '放弃修改').click()
  await notes.waitFor({ state: 'detached' })
  await show()
  assert.equal(await input.inputValue(), unsent)
  await row(original).waitFor()
  assert.equal(await row(revised).count(), 0)
  assert.ok(!await blocked())
  await input.clear()

  await input.fill('隐藏的其他记录')
  await input.press('Enter')
  await row('隐藏的其他记录').waitFor()
  const search = notes.getByLabel('搜索记录')
  await search.fill('退款')
  await edit(original)
  await input.fill(revised)
  await click('导出 Markdown')
  const saveExport = page.getByRole('dialog', { name: '保存后导出？' })
  await saveExport.waitFor()
  await page.keyboard.press('Control+s')
  await button(saveExport, '继续编辑').click()
  assert.equal(await input.inputValue(), revised)
  await row(original).waitFor()
  await click('导出 Markdown')
  const [download] = await Promise.all([
    page.waitForEvent('download'), button(saveExport, '保存并导出').click(),
  ])
  const saved = await readFile(await download.path(), 'utf8')
  assert.ok(saved.includes(revised) && !saved.includes(original) && !saved.includes('其他记录'))
  await row(revised).waitFor()
  assert.equal(await search.inputValue(), '退款')
  assert.ok(!await blocked())

  // A changed record can leave the filtered list. Never broaden that export.
  await page.evaluate(() => {
    window.exportCount = 0
    window.fxxkkit = { saveMarkdown: async () => { window.exportCount++; return false } }
  })
  await edit(revised)
  await input.fill('核对订单')
  await click('导出 Markdown')
  await button(saveExport, '保存并导出').click()
  await notes.getByText('已保存，筛选后没有可导出的记录').waitFor()
  assert.equal(await page.evaluate(() => window.exportCount), 0)
  await search.clear()
  await row('核对订单').waitFor()
  await input.fill('准备联调')
  await click('导出 Markdown')
  await button(saveExport, '保存并导出').click()
  await notes.getByText('记录已保存，已取消导出').waitFor()
  assert.equal(await page.evaluate(() => window.exportCount), 1)
  await row('准备联调').waitFor()
  await page.evaluate(() => { delete window.fxxkkit })

  // A different tab can submit its own record without clearing either draft here.
  const second = await open()
  await second.input.fill('另一窗口待办')
  await input.fill(unsent)
  await edit('核对订单')
  await input.fill('编辑中的内容')
  await second.input.press('Enter')
  await row('另一窗口待办').waitFor()
  await second.edit('核对订单')
  await second.input.fill('另一窗口已改')
  await second.input.press('Enter')
  await row('另一窗口已改').waitFor()
  await page.reload()
  await show()
  assert.equal(await input.inputValue(), '编辑中的内容')
  await click('保存修改')
  await notes.getByRole('alert').waitFor()
  await click('另存为新记录')
  await row('另一窗口已改').waitFor()
  await row('编辑中的内容').waitFor()
  assert.equal(await input.inputValue(), unsent)
  await second.page.close()

  // A write failure must keep the input and both close guards, even for a new record.
  await input.clear()
  await page.evaluate(() => {
    const original = Storage.prototype.setItem
    Storage.prototype.setItem = function (key, value) {
      if (key.startsWith('fxxkkit.notes.composer')) throw new DOMException('QuotaExceededError')
      original.call(this, key, value)
    }
  })
  await input.fill('存储空间不足时的临时输入')
  await notes.getByRole('alert').waitFor()
  assert.ok(await blocked())
  await click('关闭')
  await button(confirm, '继续操作').click()
  assert.equal(await input.inputValue(), '存储空间不足时的临时输入')
  await click('保存')
  await row('存储空间不足时的临时输入').waitFor()
  assert.ok(!await blocked())
  assert.deepEqual(errors, [])
  console.log('随手记退出保护、编辑恢复、确认框快捷键、筛选导出、保存冲突、窗口暂存隔离和暂存失败保护通过')
} finally {
  await browser.close()
}
