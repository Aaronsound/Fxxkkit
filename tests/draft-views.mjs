// Count actual IndexedDB writes in the built app, including pagehide flushes.
import assert from 'node:assert/strict'
import { chromium } from 'playwright-core'

const browser = await chromium.launch(
  process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : { channel: 'chrome' },
)
const errors = []
try {
  for (const quick of [true, false]) {
    const page = await browser.newPage()
    page.setDefaultTimeout(10000)
    await page.context().setOffline(true)
    page.on('dialog', dialog => dialog.accept())
    page.on('pageerror', error => errors.push(error.message))
    await page.addInitScript(() => {
      window.writes = []
      const put = IDBObjectStore.prototype.put
      IDBObjectStore.prototype.put = function (value, ...args) {
        if (this.transaction.db.name === 'workkit-drafts') {
          const text = JSON.stringify(value, (_, v) => v instanceof Map ? [...v] : v)
          window.writes.push({ store: this.name, size: text.length })
        }
        return put.call(this, value, ...args)
      }
    })
    const flush = () => page.evaluate(async () => {
      window.dispatchEvent(new Event('pagehide'))
      const read = req => new Promise((resolve, reject) => {
        req.onsuccess = () => resolve(req.result)
        req.onerror = () => reject(req.error)
      })
      const db = await read(indexedDB.open('workkit-drafts', 1))
      const count = await read(db.transaction('bodies').objectStore('bodies').count())
      db.close()
      return { count, writes: window.writes.splice(0) }
    })
    const button = name => page.getByRole('button', { name, exact: true })
    const click = name => button(name).click()
    const editor = quick ? page.getByLabel('输入内容', { exact: true })
      : page.locator('.input-pane:visible .cm-content')
    const json = JSON.stringify({ orders: [{ address: { city: '杭州' } }, ...Array(100).fill(null)], pad: 'x'.repeat(1_000_000) })
    await page.goto(new URL('../dist/index.html', import.meta.url).href)
    if (!quick) await click('返回工作区')
    await page.getByLabel(quick ? '在极简模式打开文件' : '在工作区打开文件')
      .setInputFiles({ name: 'orders.json', mimeType: 'application/json', buffer: Buffer.from(json) })
    await page.getByLabel('输入所在段').waitFor()
    if (quick) await click('执行')
    await click('树形')
    await click('展开 orders')
    assert.deepEqual(await flush(), { count: 0, writes: [] })
    await click('折叠 orders')
    await editor.press('ControlOrMeta+Home')
    await editor.press('Space')
    await button('展开 orders').waitFor()
    const initial = await flush()
    assert.equal(initial.count, 1)
    assert.ok(initial.writes.some(w => w.store === 'bodies' && w.size > 1_000_000))
    for (const name of ['展开 orders', '展开 [0]', '展开 address', '代码', '树形']) {
      await click(name)
      const { count, writes } = await flush()
      assert.equal(count, 1)
      assert.ok(writes.length && writes.every(w => w.store === 'sessions' && w.size < 1024), name)
    }
    const city = page.locator('.tree:visible').getByText('"杭州"', { exact: true })
    await city.waitFor()
    // Search is session-only, including when a draft is flushed mid-search.
    await page.locator('.tree:visible input').fill('private-search-1042')
    await page.locator('.tree:visible .tree-empty').waitFor()
    assert.ok((await flush()).writes.every(w => w.store === 'sessions'))
    await page.reload()
    // Recreate the previous release's inline tree metadata, then make sure
    // changing the folds after recovery supersedes that legacy copy.
    await button('恢复草稿').waitFor()
    await page.evaluate(async () => {
      const read = req => new Promise((resolve, reject) => {
        req.onsuccess = () => resolve(req.result)
        req.onerror = () => reject(req.error)
      })
      const db = await read(indexedDB.open('workkit-drafts', 1))
      const tx = db.transaction(['sessions', 'bodies'], 'readwrite')
      const index = tx.objectStore('sessions')
      const docs = tx.objectStore('bodies')
      const [session] = await read(index.getAll())
      const view = JSON.stringify(session.views, (_, v) => v instanceof Map ? [...v] : v)
      if (view.includes('private-search-1042')) throw new Error('搜索词不应进入草稿')
      const key = session.keys[0]
      const doc = await read(docs.get([session.id, key]))
      if ('tree' in doc || 'treeFolds' in doc) throw new Error('树视图状态不应重复保存到正文')
      Object.assign(doc, session.views.get(key))
      const group = '["[0 … 99]","Range",0]'
      const path = '["root","Object",0]["orders","Array",0]'
      const old = new Map([[path + group, true]])
      for (const [id, open] of doc.treeFolds.toggles)
        old.set(id.startsWith(path) && id !== path ? path + group + id.slice(path.length) : id, open)
      doc.treeFolds.toggles = old
      delete session.views
      await read(docs.put(doc, [session.id, key]))
      await read(index.put(session))
      db.close()
    })
    await click('恢复草稿')
    await city.waitFor()
    await flush()
    await click('全部折叠')
    assert.ok((await flush()).writes.every(w => w.store === 'sessions'))
    await page.reload()
    await click('恢复草稿')
    await button('展开 JSON').waitFor()
    await page.close()
  }
  assert.deepEqual(errors, [])
  console.log('双模式百万字符 JSON 只读不保存、树视图切换与展开仅写索引、新旧草稿恢复测试通过')
} finally {
  await browser.close()
}
