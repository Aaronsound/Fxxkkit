// A selected node belongs to its own view, even when a code switch rebuilds
// the tree, and even when two fields have identical JSONPaths.
import assert from 'node:assert/strict'
import { chromium } from 'playwright-core'

const browser = await chromium.launch(
  process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : { channel: 'chrome' },
)
try {
  for (const quick of [true, false]) {
    const page = await browser.newPage({ viewport: { width: 1280, height: 805 } })
    const errors = []
    page.on('pageerror', e => errors.push(e.message))
    page.setDefaultTimeout(6500)
    await page.context().setOffline(true)
    await page.addInitScript(() => Object.defineProperty(navigator, 'clipboard', {
      value: { writeText: async text => { window.copied = text } },
    }))
    await page.goto(new URL('../dist/index.html', import.meta.url).href)
    const button = name => page.getByRole('button', { name, exact: true })
    const click = name => button(name).click()
    const tree = page.locator('.tree:visible')
    const scroll = tree.locator('.tree-scroll')
    const node = name => scroll.locator('b').getByText(name, { exact: true })
    const current = scroll.locator('.tree-line[aria-current=true]')
    const selected = scroll.locator('.tree-line[data-selected]')
    const details = tree.locator('.tree-details-body')
    const search = tree.getByRole('textbox')
    const count = n => tree.getByRole('status').getByText(n, { exact: true }).waitFor()
    const tabs = page.locator(quick ? '.quick-tab:visible' : '.opened-list .tool-row:visible')
    const check = async (path, value) => {
      await details.getByText(path, { exact: true }).waitFor()
      await click('复制详情路径')
      assert.equal(await page.evaluate(() => window.copied), path)
      await click('复制详情值')
      assert.equal(await page.evaluate(() => window.copied), value)
    }
    const open = async (name, text, type) => {
      await page.locator(quick ? '.quick-mode:visible' : 'body')
        .getByLabel(quick ? '在极简模式打开文件' : '在工作区打开文件')
        .setInputFiles({ name, mimeType: 'application/' + type, buffer: Buffer.from(text) })
      if (quick) {
        await button('选择操作').getByText(type.toUpperCase() + ' 格式化').waitFor()
        await click('执行')
      } else await button(name).waitFor()
      await click('树形')
      await scroll.waitFor()
    }
    const remount = async () => {
      await click('代码')
      await tree.waitFor({ state: 'hidden' })
      await click('树形')
      await scroll.waitFor()
    }
    if (!quick) await click('返回工作区')
    const note = JSON.stringify('a'.repeat(4140) + 'END')
    await open('records.json', '{"root":true,"id":1,"id":2,"payload":' +
      JSON.stringify('{"id":3}') + ',"note":' + note + '}', 'json')
    await node('id').last().click()
    await remount()
    await selected.getByText('2', { exact: true }).waitFor()
    await check('$.id', '2')
    await search.fill('root')
    await count('1/1')
    await check('$.root', 'true')
    await search.fill('$')
    await current.getByText('JSON', { exact: true }).waitFor()
    await details.getByText('$', { exact: true }).waitFor()
    await search.press('Escape')
    await check('$.id', '2')
    await click('展开 payload')
    await node('id').last().click()
    await remount()
    await check('$.id', '3')
    await node('note').click()
    await click('查看完整值')
    await click('详情下一段')
    await remount()
    await details.locator('pre').getByText(/END/).waitFor()
    if (quick) await click('新建窗口')

    const rows = Array.from({ length: 800 }, (_, i) =>
      '<order id="' + i + '"><name>客户' + i + '</name><address><city>杭州</city></address></order>')
    await open('orders.xml', '<root><orders>' + rows.join('') + '</orders></root>', 'xml')
    assert.deepEqual(await scroll.locator('b').allTextContents(), ['root', 'orders'])
    await node('orders').click()
    await node('order').first().waitFor()
    assert.equal(await node('name').count(), 0)
    assert.equal(await scroll.locator('.tree-range').count(), 0)
    await click('展开 order[2]')
    assert.equal(await node('city').count(), 0)
    await node('@id').click()
    const path = '/root/orders/order[2]/@id'
    await check(path, '1')
    await remount()
    await check(path, '1')
    await tabs.first().click()
    await details.locator('pre').getByText(/END/).waitFor()
    await search.fill('$.missing')
    await count('0')
    await tabs.last().click()
    await check(path, '1')
    await search.fill('root')
    await count('1/1')
    await current.getByText('root', { exact: true }).waitFor()
    await search.fill('name')
    await count('1/800')
    await search.press('Shift+Enter')
    await count('800/800')
    await scroll.locator('.tree-index').getByText('[800]', { exact: true }).waitFor()
    await check('/root/orders/order[800]/name', '客户799')
    assert.ok(await current.evaluate(el => {
      const box = el.getBoundingClientRect()
      const pane = el.closest('.tree-scroll').getBoundingClientRect()
      return box.top >= pane.top - 1 && box.bottom <= pane.bottom + 1
    }))
    await remount()
    await check('/root/orders/order[800]/name', '客户799')
    await search.fill(path)
    await count('1/1')
    await check(path, '1')
    await search.press('Escape')
    await selected.getByText('@id', { exact: true }).waitFor()
    await check(path, '1')
    assert.equal(await node('city').count(), 0)
    if (quick) {
      await click('在工作区打开')
      await check(path, '1')
    }
    assert.deepEqual(errors, [])
    await page.close()
  }
  console.log('双模式节点记忆、重复键与内嵌路径、真实 root、XML 逐层展开、XPath 和虚拟行定位通过')
} finally {
  await browser.close()
}
