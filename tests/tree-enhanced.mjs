import assert from 'node:assert/strict'
import { chromium } from 'playwright-core'

const browser = await chromium.launch(
  process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : { channel: 'chrome' },
)
try {
  const page = await browser.newPage({ viewport: { width: 1280, height: 800 } })
  page.setDefaultTimeout(7000)
  const errors = []
  page.on('pageerror', (error) => errors.push(error.message))
  await page.addInitScript(() => {
    Object.defineProperty(navigator, 'clipboard', {
      value: { writeText: async (value) => { window.copied = value } },
    })
  })
  await page.goto(new URL('../dist/index.html', import.meta.url).href)
  const button = (name) => page.getByRole('button', { name, exact: true })
  const area = page.getByRole('textbox', { name: '输入内容' })
  const tree = page.locator('.tree:visible')
  const search = tree.getByRole('textbox', { name: '搜索键名或值' })
  const label = (name) => tree.locator('b').getByText(name, { exact: true })
  const copy = async (node, action) => {
    await node.click({ button: 'right' })
    await button(action).click()
    return page.evaluate(() => window.copied)
  }

  const string = '{"request":{"user.id":9007199254740993}}'
  const source = JSON.stringify({ name: 'Alice', metadata: string, text: '{description}' })
  await area.fill(source)
  await area.press('Enter')
  await button('树形').click()
  assert.equal(await copy(label('metadata'), '复制字段值'), JSON.stringify(string))
  await tree.getByTitle('展开内嵌 JSON').click()
  assert.equal(await label('user.id').count(), 0)
  await button('展开 request').click()
  assert.equal(await copy(label('user.id'), '复制 JSONPath'), '$.request["user.id"]')
  assert.equal(await copy(label('user.id'), '复制字段值'), '9007199254740993')
  await button('全部折叠').click()
  assert.equal(await tree.locator('.tree-line').count(), 1)
  await page.keyboard.press('ControlOrMeta+f')
  assert.ok(await search.evaluate((field) => field === document.activeElement))
  await search.fill('USER.ID')
  await tree.locator('mark').getByText('user.id', { exact: true }).waitFor()
  assert.equal(await label('name').count(), 0)
  await search.fill('metadata')
  await tree.locator('mark').getByText('metadata').waitFor()
  await label('user.id').waitFor()
  await search.fill('alice')
  await tree.locator('mark').getByText('Alice', { exact: true }).waitFor()
  await search.fill('不存在的值')
  await tree.getByText('没有匹配的键名或值').waitFor()
  await search.press('Escape')
  await tree.getByRole('button', { name: '展开 JSON', exact: true }).waitFor()
  assert.equal(await tree.locator('.tree-line').count(), 1)
  await button('全部展开').click()
  await label('user.id').waitFor()
  assert.equal(await area.inputValue(), source)

  await button('代码').click()
  const input = String.raw`{"z":[{"y":-1.2300e+21,"a":-0},2],"x":1,"\u0078":2,"a":9007199254740993}`
  await area.fill(input)
  await button('JSON 操作').click()
  await button('JSON 键名排序').click()
  await button('复制结果').click()
  const sorted = await page.evaluate(() => window.copied)
  assert.equal(sorted.replace(/\s/g, ''),
    String.raw`{"a":9007199254740993,"x":1,"\u0078":2,"z":[{"a":-0,"y":-1.2300e+21},2]}`)
  assert.equal(await area.inputValue(), input)
  await area.fill('{"a":1,}')
  await page.getByRole('alert').getByText(/JSON 格式错误/).waitFor()

  // Feed a multi-page input to the worker and search a field in the final range.
  const many = Array.from({ length: 11001 }, (_, i) => ({ title: 'item-' + i, id: i }))
  await area.fill(JSON.stringify(many))
  await button('复制结果').click()
  const values = JSON.parse(await page.evaluate(() => window.copied))
  assert.deepEqual(Object.keys(values[0]), ['id', 'title'])
  assert.equal(values[11000].title, 'item-11000')
  await button('树形').click()
  await button('全部展开').click()
  assert.ok(await tree.locator('.tree-line').count() < 650)
  await tree.locator('.tree-scroll').evaluate((el) => { el.scrollTop = el.scrollHeight })
  await tree.getByText('"item-11000"', { exact: true }).waitFor()
  await search.fill('item-11000')
  await tree.locator('mark').getByText('item-11000').waitFor()
  assert.equal(await copy(label('title'), '复制 JSONPath'), '$[11000].title')

  const xml = '<orders><order id="10"><name>Alice</name></order><order id="11"><name>Bob</name></order>' +
    '<p:state xmlns:p="urn:orders">已付款</p:state></orders>'
  const file = { name: 'orders.xml', mimeType: 'application/xml', buffer: Buffer.from(xml) }
  await button('新建窗口').click()
  await page.locator('.quick-mode:visible').getByLabel('在极简模式打开文件').setInputFiles(file)
  await button('选择操作').getByText('XML 格式化').waitFor()
  await button('执行').click()
  await page.getByRole('group', { name: 'XML 视图' }).getByText('树形').click()
  assert.equal(await label('@id').count(), 0)
  await label('order').last().click()
  assert.equal(await copy(label('@id').last(), '复制 XPath'), '/orders/order[2]/@id')

  await button('返回工作区').click()
  const upload = page.getByLabel('在工作区打开文件')
  await upload.setInputFiles({
    name: 'unsorted.json', mimeType: 'application/json', buffer: Buffer.from(input),
  })
  await button('JSON 键名排序').click()
  await button('复制结果').click()
  assert.equal(await page.evaluate(() => window.copied), sorted)
  assert.equal(await page.locator('.input-pane:visible .cm-content').textContent(), input)
  await upload.setInputFiles(file)
  await button('orders.xml').waitFor()
  await page.locator('.output-pane:visible .valid').waitFor()
  await button('树形').click()
  assert.equal(await label('@id').count(), 0)
  await label('order').last().click()
  assert.equal(await copy(label('@id').last(), '复制 XPath'), '/orders/order[2]/@id')
  assert.equal(await copy(label('@id').last(), '复制节点值'), '11')
  await search.fill('bob')
  await tree.locator('mark').getByText('Bob').waitFor()
  assert.equal(await copy(label('name'), '复制 XPath'), '/orders/order[2]/name')
  assert.equal(await copy(label('name'), '复制节点值'), 'Bob')
  assert.equal(await copy(label('name'), '复制节点 XML'), '<name>Bob</name>')
  await button('清空搜索').click()
  const path = await copy(label('p:state'), '复制 XPath')
  const value = await page.evaluate(({ xml, path }) => {
    const doc = new DOMParser().parseFromString(xml, 'application/xml')
    return doc.evaluate(path, doc, null, XPathResult.FIRST_ORDERED_NODE_TYPE).singleNodeValue?.textContent
  }, { xml, path })
  assert.equal(value, '已付款')
  assert.deepEqual(errors, [])
  console.log('树形搜索、折叠展开、内嵌 JSON、无损排序、XML 节点与 XPath 测试通过')
} finally {
  await browser.close()
}
