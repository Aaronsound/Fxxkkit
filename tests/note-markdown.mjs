import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { chromium } from 'playwright-core'
import { markdownHtml, markdownTasks } from '../src/markdownPage.ts'
import { noteFormat, notesMarkdown } from '../src/noteStore.ts'

const xml = '<order id="100"><user name="张三"/></order>'
const path = 'GET /orders/<id> 返回 **ERR**'
const numbered = '- [ ] 核对金额\n- [ ] 1. 确认支付\n- [x] 2. 确认退款'
const expected = [
  { text: '核对金额', done: false },
  { text: '1. 确认支付', done: false },
  { text: '2. 确认退款', done: true },
]
assert.deepEqual(markdownTasks(numbered), expected)
assert.deepEqual(markdownTasks('1. [ ] 1) 标题\r\n   折行\r\n   - [x] 2. 子项\r\n\r\n~~~\n- [ ] 3. 示例\n~~~'), [
  { text: '1) 标题\n折行', done: false }, { text: '2. 子项', done: true },
])
assert.deepEqual(markdownTasks('- [ ] \n  - [ ] 子项'), [{ text: '子项', done: false }])
const nested = '- [ ] 01. **核对退款金额**\n  - [x] 2) 核对明细'
const nestedHtml = markdownHtml(nested, {}, false, false)
assert.match(nestedHtml, /<\/span> 01\. <strong>核对退款金额<\/strong><ul>/)
assert.match(nestedHtml, /<\/span> 2\) 核对明细/)
assert.deepEqual(markdownTasks(nested), [
  { text: '01. **核对退款金额**', done: false }, { text: '2) 核对明细', done: true },
])
for (const excerpt of [true, false, undefined]) {
  assert.equal(noteFormat({ text: xml, excerpt }), 'plain')
  assert.equal(noteFormat({ text: path, excerpt }), 'plain')
}
const backticks = String.fromCharCode(96).repeat(3)
const base = { kind: 'note', createdAt: Date.now() }
for (const fence of [backticks, '~~~~']) {
  const text = '调试日志\r\n' + fence + 'json\r\n{"id":1}\r\n' + fence.slice(1)
  const next = { ...base, kind: 'task', text: '核对后续结果' }
  const data = notesMarkdown([{ ...base, text }, next])
  assert.ok(data.includes(text + '\n' + fence))
  const html = markdownHtml(data, {}, false, false)
  assert.match(html, /<\/pre>[\s\S]+data-task=[\s\S]+核对后续结果/)
  const closed = text + '\n' + fence + fence[0]
  assert.ok(notesMarkdown([{ ...base, text: closed }]).endsWith(closed + '\n'))
}
const asTask = notesMarkdown([{ ...base, kind: 'task', text: path, excerpt: true }])
assert.match(markdownHtml(asTask, {}, false, false), /data-task=[\s\S]+&lt;id&gt; 返回 \*\*ERR\*\*/)

const browser = await chromium.launch(
  process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : { channel: 'chrome' },
)
try {
  const page = await browser.newPage()
  await page.context().setOffline(true)
  page.setDefaultTimeout(6000)
  const errors = []
  page.on('pageerror', e => errors.push(e.message))
  await page.goto(new URL('../dist/index.html', import.meta.url).href)
  const notes = page.getByRole('dialog', { name: '随手记' })
  const btn = (name, root = notes) => root.getByRole('button', { name, exact: true })
  const open = () => btn('随手记', page).click()
  const composer = notes.locator('.notes-compose')
  const area = composer.getByLabel('记录内容')
  const rows = notes.locator('li.note-row')
  const search = notes.getByLabel('搜索记录')
  const write = async text => {
    await area.fill(text)
    await btn('保存').click()
    await page.waitForFunction(() => !document.querySelector('.notes-compose textarea').value)
  }
  const download = async () => {
    const [file] = await Promise.all([page.waitForEvent('download'), btn('导出 Markdown').click()])
    return readFile(await file.path(), 'utf8')
  }
  await open()
  await btn('记为笔记').click()
  await write(xml)
  assert.equal(await rows.first().locator('.note-raw').textContent(), xml)
  await write(path)
  assert.equal(await rows.first().locator('.note-raw').textContent(), path)
  assert.ok((await download()).includes(backticks + '\n' + path + '\n' + backticks))
  await btn('原文', composer).click()
  await write('**保留星号**')
  const raw = rows.filter({ hasText: '保留星号' })
  await raw.locator('.note-raw').waitFor()
  await btn('切换为 Markdown', raw).click()
  await raw.locator('strong').waitFor()
  await raw.hover()
  await btn('编辑', raw).click()
  await btn('原文', composer).click()
  await btn('保存修改').click()
  await raw.locator('.note-raw').waitFor()
  await page.reload()
  await open()
  await raw.locator('.note-raw').waitFor()

  await btn('记为笔记').click()
  const source = '**付款计划**\n' + numbered
  await write(source)
  await search.fill('付款计划 确认')
  await rows.locator('strong mark').waitFor()
  assert.equal(await rows.locator('mark').count(), 3)
  assert.equal(await rows.getByRole('checkbox').count(), 3)
  const payment = rows.getByRole('checkbox', { name: '1. 确认支付' })
  const check = await payment.boundingBox()
  const label = await rows.locator('li mark').first().boundingBox()
  assert.ok(Math.abs(check.y - label.y) < 5 && check.x < label.x)
  await payment.click()
  await rows.locator('[role=checkbox][aria-checked=true]').nth(1).waitFor()
  assert.equal(await rows.locator('mark').count(), 3)
  await btn('提取待办').click()
  await notes.getByText('已提取 3 条待办').waitFor()
  await search.clear()
  await btn('待办').click()
  await notes.locator('.notes-done').click()
  for (const [index, item] of expected.entries())
    assert.equal(await rows.filter({ hasText: item.text }).getByRole('checkbox').isChecked(), index > 0)

  await btn('笔记').click()
  const long = '日志\n'.repeat(100) + '- [ ] **核对签名**\n' + '明细\n'.repeat(50)
  await write(long)
  await search.fill('核对签名')
  await rows.locator('strong mark').waitFor()
  await rows.getByRole('checkbox').press('Space')
  await rows.locator('[aria-checked=true]').waitFor()
  assert.ok((await download()).includes(long.replace('[ ]', '[x]')))
  await btn('展开全文').click()
  await rows.locator('strong mark').waitFor()
  await search.clear()
  await write(nested)
  await rows.first().getByRole('checkbox', { name: '2) 核对明细' }).click()
  await rows.first().locator('[role=checkbox][aria-checked=false]').nth(1).waitFor()
  assert.ok((await download()).includes(nested.replace('[x]', '[ ]')))
  const large = '**超长笔记**' + '内容'.repeat(16000) + '尾部关键词'
  await area.fill(large)
  await composer.getByText('超过 32,000 字符，仅预览原文').waitFor()
  assert.equal(await btn('Markdown', composer).count(), 0)
  await btn('保存').click()
  await rows.first().locator('.note-raw').waitFor()
  assert.ok(await rows.first().locator('.note-symbol').isDisabled())
  await search.fill('尾部关键词')
  await rows.locator('mark').waitFor()
  await btn('展开全文').click()
  assert.equal(await rows.locator('.note-raw').textContent(), large)
  await search.clear()
  await write('调试日志\n~~~json\n{"status":"ok"}')
  const doc = await download()
  assert.match(doc, /"ok"}\n~~~\n\n## 笔记/)
  await rows.first().hover()
  await btn('编辑', rows.first()).click()
  assert.equal(await area.inputValue(), '调试日志\n~~~json\n{"status":"ok"}')
  assert.deepEqual(errors, [])
  console.log('随手记原文与 Markdown 切换、编号待办提取、搜索勾选与导出代码块隔离通过')
} finally {
  await browser.close()
}
