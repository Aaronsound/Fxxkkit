// Exercise the standalone store with actual IndexedDB and BroadcastChannel.
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { chromium } from 'playwright-core'
import { transformWithEsbuild } from 'vite'
import { markdownHtml } from '../src/markdownPage.ts'
import { noteFilename, notesMarkdown } from '../src/noteStore.ts'

const task = {
  id: 'first', kind: 'task', done: false, pinned: true, text: '核对订单金额\n确认回调',
  createdAt: Date.now(), updatedAt: Date.now(),
}
const note = { ...task, id: 'second', kind: 'note', pinned: false, text: '### 调试记录\n\n**接口** `/orders`' }
const finished = { ...task, id: 'third', text: '回归完成', done: true, completedAt: Date.now() }
const exported = notesMarkdown([task, note, finished])
assert.match(noteFilename(), /^Fxxkkit-随手记-\d{4}-\d{2}-\d{2}\.md$/)
assert.match(exported, /置顶/)
assert.ok(exported.includes('- [ ] 核对订单金额\n  确认回调'))
assert.ok(exported.indexOf(note.text) > exported.indexOf('核对订单金额'))
assert.ok(exported.indexOf('- [x] 回归完成') > exported.indexOf(note.text))
assert.ok(!notesMarkdown([note]).includes('回归完成'))
const html = markdownHtml(exported, {}, false, false)
assert.equal(html.match(/data-task=/g).length, 2)
assert.match(html, /aria-checked="false"/)
assert.match(html, /aria-checked="true"/)
assert.match(html, /<strong>接口<\/strong>/)

const source = await readFile(new URL('../src/noteStore.ts', import.meta.url), 'utf8')
const { code } = await transformWithEsbuild(source, 'noteStore.ts', { format: 'esm' })
const browser = await chromium.launch(
  process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : { channel: 'chrome' },
)
try {
  const context = await browser.newContext()
  context.setDefaultTimeout(5000)
  await context.setOffline(true)
  await context.route('https://notes.test/**', route => route.fulfill({
    contentType: 'text/html', body: '<!doctype html><title>Notes</title>',
  }))
  async function openStore(blocked = false) {
    const page = await context.newPage()
    await page.goto('https://notes.test/')
    await page.evaluate(async ({ code, blocked }) => {
      if (blocked) Object.defineProperty(window, 'indexedDB', { get() { throw new DOMException('blocked') } })
      const module = await import(URL.createObjectURL(new Blob([code], { type: 'text/javascript' })))
      window.store = new module.NoteStore()
      window.changes = 0
      window.unsubscribe = window.store.subscribe(() => window.changes++)
    }, { code, blocked })
    return page
  }
  const save = (page, next, previous) => page.evaluate(({ next, previous }) => window.store.save(next, previous), { next, previous })
  const remove = (page, previous) => page.evaluate(item => window.store.remove(item), previous)
  const list = page => page.evaluate(() => window.store.list())
  const a = await openStore()
  const b = await openStore()
  assert.deepEqual(await list(a), [])
  await save(a, task)
  await b.waitForFunction(() => window.changes === 1)
  assert.deepEqual(await list(b), [task])
  await assert.rejects(save(b, task), /其他窗口/)
  assert.equal(await a.evaluate(() => window.changes), 0)
  await save(b, note)
  await a.waitForFunction(() => window.changes === 1)
  await b.evaluate(() => window.unsubscribe())

  // Equal update timestamps must not allow a concurrent edit to slip through.
  const edited = { ...task, text: '核对进度' }
  const done = { ...task, done: true, completedAt: task.updatedAt }
  const writes = await Promise.allSettled([save(a, edited, task), save(b, done, task)])
  assert.equal(writes.filter(row => row.status === 'fulfilled').length, 1)
  const winner = writes[0].status === 'fulfilled' ? edited : done
  await assert.rejects(remove(a, task), /其他窗口/)
  assert.deepEqual(await list(a), [winner, note])
  await remove(b, winner)
  await assert.rejects(save(a, task, winner), /其他窗口/)
  assert.deepEqual(await list(b), [note])
  await save(a, winner)
  await a.evaluate(() => window.store.close())
  await a.close()
  const fresh = await openStore()
  assert.deepEqual(await list(fresh), [winner, note])
  assert.deepEqual(await fresh.evaluate(async () => (await indexedDB.databases()).map(db => db.name)), ['fxxkkit-notes'])
  assert.equal(await b.evaluate(() => window.changes), 1)
  const extract = (page, original) => page.evaluate(note => window.store.extract(note, [
    { text: '复查签名', done: true }, { text: '复查签名', done: false }, { text: '同步结果', done: false },
  ]), original)
  const extracted = await Promise.all([extract(b, note), extract(fresh, note)])
  assert.equal(extracted.flat().length, 2)
  assert.equal(extracted.flat()[0].done, true)
  assert.equal((await list(fresh)).length, 4)
  const deleted = { ...note, deletedAt: Date.now() }
  await save(b, deleted, note)
  await assert.rejects(extract(fresh, note), /其他窗口/)
  await assert.rejects(save(fresh, { ...note, text: '旧版本' }, note), /其他窗口/)
  await save(fresh, note, deleted)
  await assert.rejects(save(b, note, deleted), /其他窗口/)
  const expired = { ...note, deletedAt: Date.now() - 7 * 86400000 }
  await save(b, expired, note)
  await assert.rejects(save(fresh, note, expired), /其他窗口/)
  assert.equal((await list(fresh)).length, 3)
  await save(b, note)
  const blocked = await openStore(true)
  await assert.rejects(list(blocked), /本地存储不可用/)
  await assert.rejects(save(blocked, finished), /本地存储不可用/)
  console.log('随手记独立存储、跨窗口通知、并发冲突、删除恢复、存储失败和 Markdown 导出测试通过')
} finally {
  await browser.close()
}
