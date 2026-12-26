// Isolated browser profile, generated JSON and an in-memory clipboard.
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { chromium } from 'playwright-core'

const browser = await chromium.launch(
  process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : { channel: 'chrome' },
)
try {
  const page = await browser.newPage()
  page.setDefaultTimeout(8000)
  const errors = []
  page.on('pageerror', (error) => errors.push(error.message))
  await page.addInitScript(() => {
    Object.defineProperty(navigator, 'clipboard', { value: { writeText: async (text) => { window.copied = text } } })
  })
  await page.goto(new URL('../dist/index.html', import.meta.url).href)
  const button = (name) => page.getByRole('button', { name, exact: true })
  const label = (name) => page.getByLabel(name, { exact: true })
  const compare = async (a, b) => {
    await label('原始 JSON').fill(a)
    await label('对比 JSON').fill(b)
    await button('开始对比').click()
  }
  const exportRows = async () => {
    const saved = page.waitForEvent('download')
    await button('导出结果').click()
    const file = await saved
    assert.equal(file.suggestedFilename(), 'JSON 对比结果.json')
    return JSON.parse(await readFile(await file.path(), 'utf8'))
  }
  const left = '{"timestamp":1,"orders":[{"id":1,"status":"paid"},{"id":2,"status":"paid"}]}'
  const right = '{"timestamp":2,"orders":[{"id":2,"status":"shipped","requestId":"x"},{"id":1,"status":"paid"}]}'
  const input = page.getByRole('textbox', { name: '输入内容' })
  await input.fill(left)
  await button('执行').click()
  await button('JSON 操作').click()
  await button('JSON 对比').click()
  assert.equal(await label('原始 JSON').inputValue(), left)
  await label('对比 JSON').fill(right)
  await button('开始对比').click()
  await button('修改 4').waitFor()
  await button('新增 1').waitFor()
  await button('对比设置').click()
  assert.ok(await label('只显示差异').isChecked())
  await label('忽略字段').fill(' timestamp， requestId, timestamp ')
  assert.equal(await button('导出结果').count(), 0)
  await label('数组比较').selectOption('key')
  assert.equal(await label('匹配字段').inputValue(), 'id')
  await button('开始对比').click()
  await button('修改 1').waitFor()
  await button('全部 1').waitFor()
  await page.locator('.diff-path').click()
  assert.equal(await page.evaluate(() => window.copied), '$.orders[?(@.id==2)].status')
  await label('只显示差异').uncheck()
  await button('相同 3').waitFor()
  await button('全部 4').waitFor()
  const report = await exportRows()
  assert.deepEqual(report.options.ignoreFields, ['timestamp', 'requestId'])
  assert.deepEqual(report.changes.find((row) => row.kind === '修改'), {
    path: '$.orders[?(@.id==2)].status', kind: '修改', before: '"paid"', after: '"shipped"',
  })
  await label('只显示差异').check()
  await button('全部 1').waitFor()

  // Match exact identifiers, independent of object key order and number spelling.
  await label('匹配字段').fill('user.id')
  const big = '9007199254740993'
  await compare('[{"user.id":9007199254740992,"n":0},{"user.id":' + big + ',"n":' + big + '}]',
    '[{"n":9007199254740992,"user.id":' + big + '.0},{"user.id":9007199254740992,"n":0}]')
  await button('修改 1').waitFor()
  assert.deepEqual((await exportRows()).changes, [
    { path: '$[?(@["user.id"]==' + big + ')].n', kind: '修改', before: big, after: '9007199254740992' },
  ])
  await compare('[{"user.id":1},{"user.id":1e0}]', '[]')
  await page.getByRole('alert').filter({ hasText: '匹配值重复' }).waitFor()
  await compare('[{"wrong":1}]', '[]')
  await page.getByRole('alert').filter({ hasText: '缺少有效的匹配值' }).waitFor()
  await compare('[{"user.id":1,"x":[1,2]}]', '[{"user.id":1,"x":[1,3]}]')
  await button('修改 1').waitFor()

  await label('数组比较').selectOption('unordered')
  await compare('[1,1.0,{"a":[2,3],"b":"abc","timestamp":123}]', '[{"b":"\\u0061bc","a":[3,2]},1e0,1]')
  await page.getByText('两份 JSON 内容一致').waitFor()
  assert.deepEqual((await exportRows()).changes, [])
  await compare('[1,1,2]', '[2,1,{"x":3,"timestamp":99,"child":{"requestId":"secret"}}]')
  await button('删除 1').waitFor()
  await button('新增 1').waitFor()
  const changed = await exportRows()
  assert.equal(changed.changes.find((row) => row.kind === '新增').after, '{"x":3,"child":{}}')
  await compare('[]', '[{"a":1,"\\u0061":2}]')
  await page.getByRole('alert').filter({ hasText: '存在重复字段' }).waitFor()
  await compare('[1,2]', '[1,]')
  await page.getByRole('alert').filter({ hasText: '对比 JSON' }).waitFor()

  // Pagination only affects the display. Export every row of the current filter.
  await label('数组比较').selectOption('index')
  await label('只显示差异').uncheck()
  const many = Array.from({ length: 5000 }, (_, index) => 'row-' + index + '-' + 'a'.repeat(55))
  await compare(JSON.stringify([...many, {}, [], 'old']), JSON.stringify([...many, {}, [], 'new']))
  await button('相同 5002').click()
  await button('下一页').click()
  assert.equal(await page.locator('.diff-path code').first().textContent(), '$[100]')
  const allPages = await exportRows()
  assert.equal(allPages.filter, '相同')
  assert.equal(allPages.changes.length, 5002)
  assert.equal(allPages.changes.at(-1).after, '[]')
  await button('修改 1').click()
  assert.equal((await exportRows()).changes[0].after, '"new"')
  await page.keyboard.press('Escape')
  assert.equal(await input.inputValue(), left)
  assert.deepEqual(errors, [])
  console.log('JSON 对比规则、精确数字、相同行、重复项和分页导出测试通过')
} finally {
  await browser.close()
}
