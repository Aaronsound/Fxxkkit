import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { chromium } from 'playwright-core'

const browser = await chromium.launch(
  process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : { channel: 'chrome' },
)
try {
  const context = await browser.newContext()
  const page = await context.newPage()
  page.setDefaultTimeout(6000)
  await context.setOffline(true)
  const errors = []
  page.on('pageerror', e => errors.push(e.message))
  await page.addInitScript(() => Object.defineProperty(navigator, 'clipboard', {
    value: { writeText: async text => { window.copied = text } },
  }))
  await page.goto(new URL('../dist/index.html', import.meta.url).href)
  const button = (name, scope = page) => scope.getByRole('button', { name, exact: true })
  const dialog = page.getByRole('dialog', { name: '随手记' })
  const click = async (name, scope = dialog) => {
    if (scope !== dialog) await scope.hover()
    await button(name, scope).click()
  }
  const editor = dialog.getByLabel('记录内容', { exact: true })
  const search = dialog.getByLabel('搜索记录', { exact: true })
  const rows = dialog.locator('li.note-row')
  const row = text => rows.filter({ hasText: text })
  const completed = dialog.getByRole('button', { name: /^已完成/ })
  const input = page.getByLabel('输入内容', { exact: true })
  const download = async () => {
    const [file] = await Promise.all([page.waitForEvent('download'), click('导出 Markdown')])
    assert.ok(file.suggestedFilename().endsWith('.md'))
    return readFile(await file.path(), 'utf8')
  }
  const raw = '{"batch":42}'
  const task = '核对回调参数'
  const other = '整理联调数据'
  const memo = '**接口笔记**\n路径 /orders'
  const revised = memo + '/42'
  const draft = '还没写完的待办'

  // Opening a notebook from the action picker must preserve the current input and mode.
  await input.fill(raw)
  await button('选择操作').click()
  await page.getByLabel('搜索操作').fill('todo')
  await page.getByRole('option', { name: '打开随手记' }).click()
  await editor.fill(task)
  await editor.press('Enter')
  const checkbox = row(task).getByRole('checkbox')
  await checkbox.waitFor()
  assert.equal(await checkbox.isChecked(), false)
  await click('记为笔记')
  await editor.fill('**接口笔记**')
  await editor.press('Shift+Enter')
  await page.keyboard.insertText('路径 /orders')
  assert.equal(await editor.inputValue(), memo)
  await click('保存')
  const note = row('接口笔记')
  await note.waitFor()
  assert.equal(await note.locator('strong').innerText(), '接口笔记')
  assert.equal(await note.getByRole('checkbox').count(), 0)
  await click('编辑', note)
  assert.equal(await editor.inputValue(), memo)
  await editor.fill(revised)
  await click('关闭')
  await button('继续操作').click()
  assert.equal(await editor.inputValue(), revised)
  await click('保存修改')
  await row('/orders/42').waitFor()
  await click('复制', note)
  assert.equal(await page.evaluate(() => window.copied), revised)
  await click('置顶', note)
  await button('取消置顶', note).waitFor()
  await click('记为待办')
  await editor.fill(other)
  await click('保存')
  await row(other).waitFor()
  assert.match(await rows.first().innerText(), /接口笔记/)
  await click('关闭')
  assert.equal(await input.inputValue(), raw)
  assert.equal(await button('选择操作').innerText(), 'JSON 格式化')
  await input.fill('')

  await button('返回工作区').click()
  await button('随手记').click()
  await click('笔记')
  await note.waitFor()
  assert.equal(await rows.count(), 1)
  await click('删除', note)
  await note.waitFor({ state: 'hidden' })
  await click('撤销')
  await button('取消置顶', note).waitFor()
  await click('待办')
  await row(other).waitFor()
  assert.equal(await rows.count(), 2)
  await search.fill('回调 核对')
  await row(other).waitFor({ state: 'hidden' })
  const filtered = await download()
  assert.ok(filtered.includes('- [ ] ' + task))
  assert.ok(!filtered.includes(other) && !filtered.includes(revised))
  await search.clear()
  await click('全部')
  // The completed item moves to a different list after the local write commits.
  await checkbox.click()
  await completed.waitFor()
  const all = await download()
  assert.ok(all.includes(revised) && all.includes('- [x] ' + task) && all.includes('- [ ] ' + other))
  await click('关闭')
  await button('极简模式').click()
  await button('随手记').click()
  await row(other).waitFor()
  await editor.fill(draft)
  await page.keyboard.press('Escape')
  await dialog.waitFor({ state: 'hidden' })

  // Recreate the app with both persisted records and unfinished input.
  await page.reload()
  await button('随手记').waitFor()
  await page.keyboard.press('ControlOrMeta+Shift+m')
  await button('取消置顶', note).waitFor()
  await row(other).waitFor()
  assert.equal(await editor.inputValue(), draft)
  await completed.click()
  await checkbox.waitFor()
  assert.ok(await checkbox.isChecked())
  await checkbox.click()
  await completed.waitFor({ state: 'hidden' })
  assert.equal(await checkbox.isChecked(), false)
  await click('取消置顶', note)
  await button('置顶', note).waitFor()
  assert.equal(await rows.count(), 3)

  // Enter confirms an IME candidate before it can submit a new record.
  const accepted = await editor.evaluate(el => el.dispatchEvent(new KeyboardEvent('keydown', {
    code: 'Enter', key: 'Enter', bubbles: true, cancelable: true, isComposing: true,
  })))
  assert.ok(accepted)
  assert.equal(await editor.inputValue(), draft)

  // The other window can retain its edit without overwriting the newer text.
  const second = await context.newPage()
  second.setDefaultTimeout(6000)
  second.on('pageerror', e => errors.push(e.message))
  await second.goto(page.url())
  await button('随手记', second).click()
  const remote = second.getByRole('dialog', { name: '随手记' })
  await click('编辑', remote.locator('li.note-row').filter({ hasText: task }))
  const otherEditor = remote.getByLabel('记录内容')
  await otherEditor.fill('整理另一份回调参数')
  await click('编辑', row(task))
  await editor.fill('确认最新回调参数')
  await click('保存修改')
  await remote.getByText('确认最新回调参数').waitFor()
  await button('保存修改', remote).click()
  await remote.getByRole('alert').waitFor()
  assert.equal(await otherEditor.inputValue(), '整理另一份回调参数')
  await button('另存为新记录', remote).click()
  await row('整理另一份回调参数').waitFor()
  assert.ok(await row('确认最新回调参数').isVisible())
  assert.equal(await rows.count(), 4)
  await second.close()
  assert.deepEqual(errors, [])
  console.log('随手记双模式、快捷键、笔记编辑、待办勾选、搜索筛选、撤销、导出与重启恢复测试通过')
} finally {
  await browser.close()
}
