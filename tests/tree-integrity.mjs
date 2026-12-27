// Boundary depth is inclusive. Exercise the real worker, editor and virtual tree.
import assert from 'node:assert/strict'
import { chromium } from 'playwright-core'

const browser = await chromium.launch(
  process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : { channel: 'chrome' },
)
const errors = []
async function setup() {
  const page = await browser.newPage()
  await page.context().setOffline(true)
  page.setDefaultTimeout(8000)
  page.on('pageerror', e => errors.push(e.message))
  await page.addInitScript(() => Object.defineProperty(navigator, 'clipboard', {
    value: { writeText: async text => { window.copied = text } },
  }))
  await page.goto(new URL('../dist/index.html', import.meta.url).href)
  const click = name => page.getByRole('button', { name, exact: true }).click()
  const field = name => page.getByLabel(name, { exact: true })
  const tree = page.locator('.tree:visible')
  const count = text => tree.getByRole('status').getByText(text, { exact: true }).waitFor()
  const current = tree.locator('.tree-line[aria-current=true]')
  const input = field('输入内容')
  const search = field('搜索键名或值')
  const open = async text => {
    await input.fill(text)
    await input.press('Enter')
  }
  return { page, input, search, click, field, tree, count, current, open }
}

const source = '{"x":'.repeat(1024) + '"found"' + '}'.repeat(1024)
try {
  {
    const { page, input, search, click, field, tree, count, current, open } = await setup()
    await open(source)
    // Pretty printing this document exceeds the separate 2 MiB result limit.
    await click('JSON 操作')
    await click('压缩')
    await click('树形')
    const root = tree.locator('.tree-line b').getByText('JSON', { exact: true })
    await root.click({ button: 'right' })
    await click('复制为 JSON')
    assert.equal(await page.evaluate(() => window.copied), source)
    await search.fill('x')
    await count('1/1024')
    await search.fill('found')
    await count('1/1')
    await current.locator('mark').click({ button: 'right' })
    await click('编辑节点值')
    const fieldValue = field('节点值')
    assert.equal(await fieldValue.inputValue(), '"found"')
    await fieldValue.fill('{"tooDeep":1}')
    await click('应用修改')
    await page.getByRole('alert').getByText(/嵌套超过 1024 层/).waitFor()
    assert.equal(await input.inputValue(), source)
    await fieldValue.fill('9007199254740993')
    await click('应用修改')
    const changed = source.replace('"found"', '9007199254740993')
    assert.equal(await input.inputValue(), changed)
    await count('0')
    await search.press('Escape')
    await root.click({ button: 'right' })
    await click('编辑节点值')
    assert.equal(await fieldValue.inputValue(), changed)
    await fieldValue.fill('{"ok":true}')
    await click('应用修改')
    assert.equal(await input.inputValue(), '{"ok":true}')
    await page.close()
  }
  {
    const { page, click, field, open } = await setup()
    await open('{}')
    await click('JSON 操作')
    await click('JSON 对比')
    for (const [left, path] of [[source, '$' + '.x'.repeat(1024)],
      ['['.repeat(1024) + '"found"' + ']'.repeat(1024), '$' + '[0]'.repeat(1024)]]) {
      await field('原始 JSON').fill(left)
      await field('对比 JSON').fill(left.replace('found', 'other'))
      await click('开始对比')
      await page.locator('.diff-path').click()
      assert.equal(await page.evaluate(() => window.copied), path)
      await click('定位原文')
      assert.equal(await field('原始 JSON').evaluate(el => el.value.slice(el.selectionStart, el.selectionEnd)), '"found"')
      await page.locator('.diff-context .tree-line[aria-current=true]').getByText('"found"').waitFor()
      await page.keyboard.press('Escape')
    }
    await field('对比 JSON').fill('[' + source + ']')
    await click('开始对比')
    await page.getByText(/对比 JSON · 嵌套超过 1024 层/).waitFor()
    await page.close()
  }
  for (const xml of [false, true]) {
    const { page, click, search, tree, current, count } = await setup()
    const path = xml ? '/api/orders/1' : '$.orders[0].id'
    await page.getByLabel('在极简模式打开文件').setInputFiles(xml
      ? { name: 'a.xml', mimeType: 'application/xml', buffer: Buffer.from('<api><endpoint>' + path + '</endpoint></api>') }
      : { name: 'a.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify({ selector: path })) })
    await click('执行')
    await click('树形')
    await search.fill(path)
    await tree.getByText(xml ? '没有匹配的 XPath' : '没有匹配的 JSONPath').waitFor()
    await click('按普通文本搜索')
    await count('1/1')
    assert.equal(await current.locator('mark').innerText(), path)
    await click('代码')
    await click('树形')
    await count('1/1')
    await click('按路径搜索')
    await count('0')
    await page.close()
  }
  {
    const { page, input, search, click, tree, count, current, open } = await setup()
    const records = n => Array.from({ length: n }, (_, id) => ({ id }))
    await open(JSON.stringify(records(600)))
    await click('树形')
    await search.fill('id')
    await count('1/600')
    await click('折叠 [0]')
    await click('折叠 [1]')
    await search.press('Enter')
    await count('2/600')
    await tree.getByRole('button', { name: '展开 [0]', exact: true }).waitFor()
    await current.getByText('1', { exact: true }).waitFor()
    await search.press('Shift+Enter')
    await search.press('Shift+Enter')
    await count('600/600')
    await current.getByText('599', { exact: true }).waitFor()
    const insert = async n => {
      await input.evaluate(el => { el.focus(); el.setSelectionRange(1, 1) })
      await page.keyboard.insertText(JSON.stringify(records(n)).slice(1, -1) + ',')
    }
    await insert(550)
    await count('600/1150')
    await current.getByText('49', { exact: true }).waitFor()
    assert.ok(await current.evaluate(el => {
      const box = el.getBoundingClientRect()
      const viewport = el.closest('.tree-scroll').getBoundingClientRect()
      return box.top >= viewport.top - 1 && box.bottom <= viewport.bottom + 1
    }))
    const scroll = tree.locator('.tree-scroll')
    await scroll.evaluate(el => { el.scrollTop = 0 })
    await tree.getByText('JSON', { exact: true }).waitFor()
    await insert(10)
    await count('600/1160')
    assert.equal(await scroll.evaluate(el => el.scrollTop), 0, '手动滚离匹配后不强制跳回')
    await page.close()
  }
  assert.deepEqual(errors, [])
  console.log('深层 JSON 完整性、编辑边界与比较，路径转文本搜索、命中可见及局部折叠测试通过')
} finally {
  await browser.close()
}
