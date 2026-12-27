import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { chromium } from 'playwright-core'
import { markdownHtml } from '../src/markdownPage.ts'

const browser = await chromium.launch(
  process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : { channel: 'chrome' },
)
try {
  const context = await browser.newContext()
  context.setDefaultTimeout(6500)
  await context.setOffline(true)
  await context.addInitScript(() => Object.defineProperty(navigator, 'clipboard', {
    value: { writeText: async text => { window.copied = text } },
  }))
  const page = await context.newPage()
  const errors = []
  page.on('pageerror', e => errors.push(e.message))
  const open = () => page.goto(new URL('../dist/index.html', import.meta.url).href)
  await open()
  const btn = (name, scope = page) => scope.getByRole('button', { name, exact: true })
  const show = () => btn('随手记').click()
  const notes = page.getByRole('dialog', { name: '随手记' })
  const trash = page.getByRole('dialog', { name: '最近删除' })
  const search = notes.getByLabel('搜索记录')
  const editor = notes.getByLabel('记录内容')
  const rows = notes.locator('li.note-row')
  const row = text => rows.filter({ hasText: text })
  const click = async (name, scope = notes) => {
    if (scope !== notes) await scope.hover()
    await btn(name, scope).click()
  }
  const download = async () => {
    const [file] = await Promise.all([page.waitForEvent('download'), click('导出 Markdown')])
    return readFile(await file.path(), 'utf8')
  }
  const write = async text => {
    await editor.fill(text)
    await click('保存')
    await page.waitForFunction(() => !document.querySelector('.notes-compose textarea').value)
  }
  const remove = async text => {
    const target = row(text)
    await click('删除', target)
    await target.waitFor({ state: 'detached' })
  }
  const bin = async () => {
    await click('更多操作')
    await click('最近删除')
    await trash.waitFor()
  }
  const tick = String.fromCharCode(96).repeat(3)
  const excerpt = 'GET /orders/<id> 返回 **ERR**\r\n' + tick + '\n- [ ] 代码'
  const source = page.getByRole('textbox', { name: '输入内容' })
  await source.evaluate((el, text) => {
    const clipboardData = new DataTransfer()
    clipboardData.setData('text/plain', 'x\r\n' + text + '\r\ny')
    el.dispatchEvent(new ClipboardEvent('paste', { clipboardData, bubbles: true, cancelable: true }))
  }, excerpt)
  await source.evaluate(el => el.setSelectionRange(2, el.value.length - 2))
  await source.dispatchEvent('contextmenu', { button: 2, clientX: 400, clientY: 250 })
  await page.getByRole('menuitem', { name: '添加到随手记' }).click()
  await show()
  const saved = row('GET /orders/')
  assert.equal(await saved.locator('.note-raw').textContent(), excerpt)
  assert.equal(await saved.locator('strong, [role=checkbox]').count(), 0)
  await click('复制', saved)
  assert.equal(await page.evaluate(() => window.copied), excerpt)
  const doc = await download()
  assert.ok(doc.includes(tick + String.fromCharCode(96) + '\n' + excerpt))
  const html = markdownHtml(doc, {}, false, false)
  assert.ok(html.includes('&lt;id&gt;') && !html.includes('<strong>') && !html.includes('data-task='))

  await click('记为笔记')
  const title = '**回归记录**'
  const long = title + '\n' + '联调已通过\n'.repeat(80) + '订单号 [ORD.123] 回调\n' + '再复查一次\n'.repeat(60)
  await write(long)
  await click('展开全文')
  await row('回归记录').locator('strong').waitFor()
  await search.fill('找不到')
  await notes.getByText('没有找到相关记录').waitFor()
  await search.fill('[ord.123] 回调')
  const hit = rows.locator('mark').first()
  assert.equal(await hit.innerText(), '[ORD.123]')
  assert.equal(await rows.locator('mark').count(), 2)
  assert.doesNotMatch(await rows.innerText(), /回归记录/)
  await click('展开全文')
  await page.waitForFunction(() => {
    const mark = document.querySelector('mark').getBoundingClientRect()
    const list = document.querySelector('.notes-list').getBoundingClientRect()
    return mark.top >= list.top && mark.bottom <= list.bottom
  })
  await search.clear()
  await row('回归记录').locator('strong').waitFor()
  await click('收起全文')

  const md = '**本周计划**\n- [ ] 发布\n\t- [x] 校验环境\n\t- [ ] 确认范围\n- [ ] 发布\n\n~~~\n- [ ] 假待办\n~~~'
  await write(md)
  await click('展开全文', row('本周计划'))
  const list = row('本周计划')
  const child = list.getByRole('checkbox').nth(2)
  await child.click()
  await list.locator('[role=checkbox][aria-checked=true]').nth(1).waitFor()
  await click('提取待办', list)
  await notes.getByText('已提取 3 条待办，已跳过重复项').waitFor()
  await click('提取待办', list)
  await notes.getByText('待办列表中已有这些记录').waitFor()
  await click('待办')
  await notes.locator('button.notes-done').click()
  assert.equal(await rows.count(), 3)
  assert.ok(await row('确认范围').getByRole('checkbox').isChecked())
  assert.ok(await row('校验环境').getByRole('checkbox').isChecked())
  assert.equal(await row('发布').getByRole('checkbox').isChecked(), false)
  await click('置顶', row('发布'))
  await remove('发布')
  await remove('确认范围')
  await click('撤销')
  await row('确认范围').waitFor()
  assert.equal(await row('发布').count(), 0)
  await click('撤销')
  await btn('取消置顶', row('发布')).waitFor()
  await remove('发布')
  await remove('确认范围')
  assert.doesNotMatch(await download(), /发布|确认范围/)
  await page.reload()
  await btn('恢复草稿').click()
  await show()
  await bin()
  const recycle = text => trash.locator('li').filter({ hasText: text })
  assert.equal(await trash.locator('li').count(), 2)
  await click('恢复', recycle('发布'))
  await recycle('发布').waitFor({ state: 'detached' })
  await page.keyboard.press('Escape')
  await btn('取消置顶', row('发布')).waitFor()
  assert.ok((await download()).includes(md.replace('[ ] 确认范围', '[x] 确认范围')))
  // Keep the app clock unchanged and backdate only the test record.
  await page.evaluate(async () => {
    const open = indexedDB.open('fxxkkit-notes')
    const db = await new Promise(resolve => { open.onsuccess = () => resolve(open.result) })
    const tx = db.transaction('notes', 'readwrite')
    const store = tx.objectStore('notes')
    const all = store.getAll()
    all.onsuccess = () => {
      const row = all.result.find(n => n.deletedAt)
      store.put({ ...row, deletedAt: Date.now() - 7 * 86400000 })
    }
    await new Promise(resolve => { tx.oncomplete = resolve })
    db.close()
  })
  await page.reload()
  await btn('恢复草稿').click()
  await show()
  await row('本周计划').waitFor()
  await bin()
  await trash.getByText('暂无最近删除的记录').waitFor()
  assert.deepEqual(errors, [])
  console.log('原文摘录、代码围栏、关键词定位、待办提取去重、连续撤销、跨重启恢复和 7 天清理通过')
} finally {
  await browser.close()
}
