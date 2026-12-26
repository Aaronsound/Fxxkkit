// Identical input in both windows rules out a fold cache keyed by the JSON text.
import assert from 'node:assert/strict'
import { chromium } from 'playwright-core'

const browser = await chromium.launch(
  process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : { channel: 'chrome' },
)
const source = JSON.stringify({
  status: 'paid',
  orders: [{ address: { city: '杭州' } }, { address: { city: '广州' } }],
  flags: { archived: false },
})
const errors = []
try {
  for (const quick of [true, false]) {
    const page = await browser.newPage()
    await page.context().setOffline(true)
    page.setDefaultTimeout(7000)
    page.on('dialog', dialog => dialog.accept())
    page.on('pageerror', error => errors.push(error.message))
    const button = name => page.getByRole('button', { name, exact: true })
    const click = name => button(name).click()
    const tabs = page.locator(quick ? '.quick-tab:visible' : '.opened-list .tool-row:visible')
    const tree = page.locator('.tree:visible')
    const label = name => tree.locator('.node-label b').getByText(name, { exact: true })
    const search = tree.getByRole('textbox', { name: '搜索键名或值' })
    const check = async names => {
      await tree.waitFor()
      assert.deepEqual(await tree.locator('.tree-line b').allTextContents(), names, quick ? '极简模式' : '工作区')
    }
    const initial = ['root', 'status', 'orders', 'flags']
    const first = ['root', 'status', 'orders', '[0]', 'address', 'city', '[1]', 'flags']
    const second = ['root', 'status', 'orders', '[0]', '[1]', 'address', 'city', 'flags', 'archived']
    const open = async (json = source, expected = initial) => {
      if (quick) {
        const input = page.getByRole('textbox', { name: '输入内容' })
        await input.fill(json)
        await input.press('Enter')
      } else {
        const input = page.locator('.input-pane:visible .cm-content')
        await input.click()
        await page.keyboard.press('ControlOrMeta+a')
        await page.keyboard.insertText(json)
        await page.locator('.output-pane:visible .cm-content').getByText(/"orders"/).first().waitFor()
      }
      await click('树形')
      await check(expected)
      assert.equal(await tree.locator('.tree-arrow[aria-expanded=true]').count(), 1)
    }
    await page.goto(new URL('../dist/index.html', import.meta.url).href)
    if (!quick) {
      await click('返回工作区')
      await page.locator('.open-card b').getByText('JSON 格式化', { exact: true }).click()
    }
    await open()
    assert.deepEqual(await tree.locator('.tree-size').allTextContents(), ['(2)', '(1)'])
    await label('orders').click()
    await check(['root', 'status', 'orders', '[0]', '[1]', 'flags'])
    await click('展开 [0]')
    await check(['root', 'status', 'orders', '[0]', 'address', '[1]', 'flags'])
    await label('address').click()
    await check(first)
    await click('折叠 orders')
    await check(initial)
    await click('展开 orders')
    await check(first)

    // Temporarily reveal a hidden hit without expanding the second order permanently.
    await search.fill('广州')
    await tree.locator('mark').getByText('广州').waitFor()
    await search.press('Escape')
    await button('展开 [1]').waitFor()
    await check(first)
    await click('代码')
    await tree.waitFor({ state: 'hidden' })
    await click('树形')
    await check(first)

    await click(quick ? '新建窗口' : '新建 JSON 格式化')
    await open()
    await click('全部展开')
    await click('折叠 [0]')
    await check(second)
    await tabs.first().click()
    await check(first)
    await tabs.last().click()
    await check(second)

    // Verify both the active and hidden draft. The second has a collapsed
    // exception to expand-all, the first has only individually opened branches.
    await page.reload()
    await click('恢复草稿')
    await tabs.nth(1).waitFor()
    await check(second)
    await tabs.first().click()
    await check(first)
    await click('全部折叠')
    await check(['root'])
    await tabs.last().click()
    await check(second)
    await tabs.first().click()
    await check(['root'])

    // A root array shows indices, with every object still collapsed.
    await click(quick ? '新建窗口' : '新建 JSON 格式化')
    await open('[' + source + ',' + source + ']', ['root', '[0]', '[1]'])
    await click('展开 [0]')
    await check(['root', '[0]', 'status', 'orders', 'flags', '[1]'])
    await page.close()
  }
  assert.deepEqual(errors, [])
  console.log('双模式 JSON 树逐层展开、搜索与代码视图切换、窗口隔离及草稿恢复测试通过')
} finally {
  await browser.close()
}
