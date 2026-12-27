// Search selection, copied data and horizontal positioning in both tree views.
import assert from 'node:assert/strict'
import { chromium } from 'playwright-core'

const browser = await chromium.launch(
  process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : { channel: 'chrome' },
)
const errors = []
try {
  const longKey = '列'.repeat(1250) + 'key-tail'
  const longValue = 'A'.repeat(1200) + 'failure-specific-code'
  const rows = Array.from({ length: 800 }, (_, i) => ({
    id: i + 1, message: (i === 799 ? 'B'.repeat(1500) : '') + 'match-row-' + i,
  }))
  const source = JSON.stringify({
    status: 'outer', payload: '{"status":"inner"}', message: longValue, [longKey]: 'key hit', rows,
  })
  for (const quick of [true, false]) {
    const page = await browser.newPage({ viewport: { width: 1280, height: 805 } })
    page.setDefaultTimeout(7000)
    await page.context().setOffline(true)
    page.on('pageerror', error => errors.push(error.message))
    await page.addInitScript(() => Object.defineProperty(navigator, 'clipboard', {
      value: { writeText: async text => { window.copied = text } },
    }))
    await page.goto(new URL('../dist/index.html', import.meta.url).href)
    const button = name => page.getByRole('button', { name, exact: true })
    const click = name => button(name).click()
    if (!quick) await click('返回工作区')
    await page.getByLabel(quick ? '在极简模式打开文件' : '在工作区打开文件').setInputFiles({
      name: 'search.json', mimeType: 'application/json', buffer: Buffer.from(source),
    })
    if (quick) await click('执行')
    await click('树形')
    const tree = page.locator('.tree:visible')
    const scroll = tree.locator('.tree-scroll')
    const current = scroll.locator('[aria-current=true]')
    const search = tree.getByRole('textbox')
    const details = tree.locator('.tree-details')
    const count = text => tree.getByRole('status').getByText(text, { exact: true }).waitFor()
    const copied = async name => {
      await page.evaluate(() => { window.copied = undefined })
      await click(name)
      return page.evaluate(() => window.copied)
    }
    const check = async (path, value) => {
      await details.getByText(path, { exact: true }).waitFor()
      assert.equal(await copied('复制详情路径'), path)
      assert.equal(await copied('复制详情值'), JSON.stringify(value))
    }
    const visible = async text => {
      const mark = current.locator('mark').getByText(text, { exact: true })
      await mark.waitFor()
      assert.ok(await mark.evaluate(el => {
        const box = el.getBoundingClientRect()
        const pane = el.closest('.tree-scroll')
        const { left, top } = pane.getBoundingClientRect()
        return box.left >= left - 1 && box.right <= left + pane.clientWidth + 1 &&
          box.top >= top - 1 && box.bottom <= top + pane.clientHeight + 1
      }), '匹配项应在可视范围内 ' + text)
    }

    await scroll.getByText('"outer"', { exact: true }).click()
    await search.fill('$.status')
    await click('内嵌 JSON')
    await current.getByText('"inner"', { exact: true }).waitFor()
    await check('$.status', 'inner')
    await click('当前文档')
    await check('$.status', 'outer')
    await search.fill('$.rows[*].id')
    await count('1/800')
    await current.getByText('1', { exact: true }).click()
    await click('下一个匹配')
    await count('2/800')
    await check('$.rows[1].id', 2)
    // A parent can be inspected manually, then navigation resumes at the hit.
    await scroll.locator('b').getByText('[1]', { exact: true }).click()
    assert.equal(await copied('复制详情路径'), '$.rows[1]')
    await search.press('Shift+Enter')
    await check('$.rows[0].id', 1)
    await search.fill('$.missing')
    await count('0')
    assert.equal(await details.getByRole('button', { name: '复制详情值' }).count(), 0)
    await search.press('Escape')
    await check('$.status', 'outer')

    const x = await scroll.evaluate(el => { el.scrollLeft = 120; return el.scrollLeft })
    assert.ok(x > 0)
    await search.fill('failure-specific-code')
    await visible('failure-specific-code')
    await check('$.message', longValue)
    await click('代码')
    await click('树形')
    await count('1/1')
    await page.evaluate(() => new Promise(resolve => requestAnimationFrame(resolve)))
    await visible('failure-specific-code')
    await scroll.evaluate(el => { el.scrollLeft = 0 })
    await search.press('Enter')
    await visible('failure-specific-code')
    await search.fill('key-tail')
    await visible('key-tail')
    assert.equal(await copied('复制详情路径'), '$["' + longKey + '"]')
    await search.fill('match-row-')
    await count('1/800')
    await search.press('Shift+Enter')
    await count('800/800')
    await visible('match-row-')
    await check('$.rows[799].message', rows[799].message)
    await search.press('Enter')
    await count('1/800')
    await visible('match-row-')
    await search.press('Escape')
    await scroll.getByText('"outer"', { exact: true }).waitFor()
    assert.equal(await scroll.evaluate(el => el.scrollLeft), x)
    await page.close()
  }
  assert.deepEqual(errors, [])
  console.log('双模式树形搜索详情、切换内嵌范围、复制、长键值及虚拟行横向定位测试通过')
} finally {
  await browser.close()
}
