// Each view owns the search, match and scroll position, even with virtual rows.
import assert from 'node:assert/strict'
import { chromium } from 'playwright-core'

const browser = await chromium.launch(
  process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : { channel: 'chrome' },
)
try {
  const page = await browser.newPage({ viewport: { width: 1280, height: 805 } })
  await page.context().setOffline(true)
  const errors = []
  page.on('pageerror', e => errors.push(e.message))
  page.setDefaultTimeout(6500)
  await page.goto(new URL('../dist/index.html', import.meta.url).href)
  const button = name => page.getByRole('button', { name, exact: true })
  const click = name => button(name).click()
  const tree = page.locator('.tree:visible')
  const scroll = tree.locator('.tree-scroll')
  const search = tree.getByRole('textbox')
  const top = () => scroll.evaluate(el => el.scrollTop)
  const go = async y => {
    await scroll.evaluate((el, y) => { el.scrollTop = y }, y)
    await page.evaluate(() => new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r))))
    return top()
  }
  const check = async (y, delta = 1) => {
    await page.waitForFunction(y => [...document.querySelectorAll('.tree-scroll')]
      .some(el => el.clientHeight && Math.abs(el.scrollTop - y) <= 1), y)
    const actual = await top()
    assert.ok(Math.abs(actual - y) <= delta, 'expected ' + y + ', got ' + actual)
  }
  const orders = Array.from({length: 300}, (_, i) => ({
    id: 'ORD-' + (i + 1), status: 'paid', region: '苏州', detail: { count: i }
  }))
  const input = page.getByRole('textbox', { name: '输入内容' })
  const json = JSON.stringify({ payload: '{"status":"inside"}', status: 'outside', orders })
  await input.fill(json)
  await input.press('Enter')
  await click('树形')
  await click('全部展开')
  const browseY = await go(24567)
  assert.ok(browseY > 24000)
  const current = tree.locator('.tree-line[aria-current=true]')
  const query = '$.orders[*].id'
  const last = async () => {
    await current.getByText('"ORD-300"', { exact: true }).waitFor()
    assert.ok(await current.evaluate(el => {
      const row = el.getBoundingClientRect()
      const pane = el.closest('.tree-scroll').getBoundingClientRect()
      return row.top >= pane.top - 1 && row.bottom <= pane.bottom + 1
    }), '最后一个匹配应在滚动视区内')
    assert.equal(await search.inputValue(), query)
    assert.equal(await tree.getByRole('status').innerText(), '300/300')
  }

  for (const quick of [true, false]) {
    const tabs = page.locator(quick ? '.quick-tab:visible' : '.opened-list .tool-row:visible')
    if (!quick) {
      await click('在工作区打开')
      await last()
      await search.press('Escape')
      await check(browseY)
    }
    await click('代码')
    await tree.waitFor({ state: 'hidden' })
    await click('树形')
    await check(browseY)
    await search.fill(query)
    await current.getByText('"ORD-1"', { exact: true }).waitFor()
    await search.press('Shift+Enter')
    await last()
    const y = await top()
    assert.ok(y > 0)
    assert.ok(await scroll.evaluate(el => Math.abs(el.scrollHeight - el.clientHeight - el.scrollTop) <= 1),
      '最后一个订单应滚动到列表底部')
    await tabs.first().click({button:'right'})
    await page.getByRole('menuitem', { name:'复制窗口' }).click()
    await tabs.nth(1).waitFor()
    await last()
    await check(y)
    await search.fill('$.status')
    await click('内嵌 JSON')
    await current.getByText('"inside"').waitFor()
    await tabs.first().click()
    await last()
    await check(y)
    // The scroll position is independent of the highlighted result.
    await go(1045)
    await click('代码')
    await click('树形')
    await check(1045)
    assert.equal(await search.inputValue(), query)
    assert.equal(await tree.getByRole('status').innerText(), '300/300')
    await tabs.last().click()
    await current.getByText('"inside"').waitFor()
    assert.equal(await button('内嵌 JSON').getAttribute('aria-pressed'), 'true')
    await click('清空搜索')
    await check(browseY)
    await click('全部折叠')
    await tabs.first().click()
    await check(1045)
    await search.press('Enter')
    await current.getByText('"ORD-1"').waitFor()
    await search.press('Shift+Enter')
    await last()
  }
  await click('极简模式')
  await last()
  await search.press('Escape')
  await check(browseY)
  assert.deepEqual(errors, [])
  console.log('双模式树形滚动、搜索与作用域、代码切换、复制隔离、跨模式继承和虚拟行定位通过')
} finally {
  await browser.close()
}
