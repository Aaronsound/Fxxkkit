// Exercise the same panel in quick mode and the workspace, with no real clipboard access.
import assert from 'node:assert/strict'
import { chromium } from 'playwright-core'

const browser = await chromium.launch(
  process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : { channel: 'chrome' },
)
const errors = []
try {
  for (const quick of [true, false]) {
    const page = await browser.newPage({ viewport: { width: 1280, height: 805 } })
    page.setDefaultTimeout(6500)
    await page.context().setOffline(true)
    page.on('pageerror', error => errors.push(error.message))
    await page.addInitScript(() => Object.defineProperty(navigator, 'clipboard', {
      value: { writeText: async text => { window.copied = text } },
    }))
    await page.goto(new URL('../dist/index.html', import.meta.url).href)
    const button = name => page.getByRole('button', { name, exact: true })
    const click = name => button(name).click()
    const tree = page.locator('.tree:visible')
    const details = tree.locator('.tree-details')
    const node = name => tree.locator('.node-label b').getByText(name, { exact: true })
    const handle = tree.getByRole('separator', { name: '调整节点详情宽度' })
    const width = async () => Number(await handle.getAttribute('aria-valuenow'))
    const copied = async name => {
      await click(name)
      return page.evaluate(() => window.copied)
    }
    // Place a surrogate pair across the first preview boundary, including the opening quote.
    const raw = JSON.stringify('a'.repeat(4094) + '📦' + 'b'.repeat(4100))
    const source = '{"orders":[{"id":9007199254740993,"note":' + raw + '}]}'
    if (quick) {
      const area = page.getByRole('textbox', { name: '输入内容' })
      await area.fill(source)
      await area.press('Enter')
    } else {
      await click('返回工作区')
      await page.getByLabel('在工作区打开文件').setInputFiles({
        name: 'orders.json', mimeType: 'application/json', buffer: Buffer.from(source),
      })
    }
    await click('树形')
    const empty = details.getByText('点击树形节点查看详情')
    await empty.waitFor()
    assert.deepEqual(await details.locator('.tree-details-columns span').allTextContents(), ['Key', 'Value'])
    await click('展开 orders')
    await empty.waitFor()
    await node('[0]').click()
    await details.getByText('对象 (2)', { exact: true }).waitFor()
    assert.equal(await copied('复制详情路径'), '$.orders[0]')
    assert.equal(await details.locator('pre').count(), 0)
    await node('id').click()
    assert.equal(await copied('复制详情值'), '9007199254740993')
    assert.equal(await copied('复制详情路径'), '$.orders[0].id')
    await node('note').click()
    await click('查看完整值')
    const preview = details.locator('pre')
    assert.ok(await button('详情上一段').isDisabled())
    const first = await preview.textContent()
    assert.ok(first.endsWith('a'))
    await click('详情下一段')
    const second = await preview.textContent()
    assert.ok(second.startsWith('📦'))
    assert.equal(await copied('复制详情值'), raw)
    await click('详情下一段')
    assert.ok(await button('详情下一段').isDisabled())
    assert.equal(first + second + await preview.textContent(), raw)
    await click('详情上一段')
    assert.equal(await preview.textContent(), second)
    await node('id').click()
    assert.equal(await preview.count(), 0)

    const initial = await width()
    await handle.press('ArrowLeft')
    assert.ok(await width() > initial)
    await handle.press('ArrowRight')
    assert.equal(await width(), initial)
    const box = await handle.boundingBox()
    const x = box.x + box.width / 2
    const y = box.y + box.height / 2
    await page.mouse.move(x, y)
    await page.mouse.down()
    await page.mouse.move(x - 50, y, { steps: 4 })
    await page.mouse.up()
    const resized = await width()
    assert.ok(Math.abs(resized - initial - 50) <= 2)
    await click('关闭节点详情')
    await click('代码')
    await click('树形')
    assert.equal(await handle.count(), 0)
    await click('显示节点详情')
    assert.equal(await width(), resized)
    // A narrow output pane must not erase the user's preference.
    const split = page.getByRole('separator', { name: '调整左右宽度' })
    for (let i = 0; i < 9; i++) await split.press('ArrowRight')
    await button('显示节点详情').waitFor()
    assert.ok(await button('显示节点详情').isDisabled())
    await split.press('Home')
    await handle.waitFor()
    assert.equal(await width(), resized)
    await handle.dblclick()
    assert.equal(await width(), initial)
    await page.close()
  }
  assert.deepEqual(errors, [])
  console.log('双模式节点详情、无损复制、长值分段、宽度调整、收起与自动恢复测试通过')
} finally {
  await browser.close()
}
