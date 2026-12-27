import assert from 'node:assert/strict'
import { chromium } from 'playwright-core'
import { expandsTable, expandsXml } from '../src/conversionSize.ts'
import { csv, readCsv } from '../src/transforms.ts'

const limit = 256 * 1024
const sparse = JSON.stringify(Array.from({ length: 5000 }, (_, i) => ({ ['col' + i]: i })))
const repeated = 'a'.repeat(700) + ',value\r\n' + '1,2\r\n'.repeat(500)
const xml = '<row>'.repeat(400) + 'item' + '</row>'.repeat(400)
assert.ok([sparse, repeated, xml].every(input => input.length < limit))
assert.ok(expandsTable(sparse, true, limit))
assert.ok(expandsTable(repeated, false, limit))
assert.ok(expandsXml(xml, '  ', limit))
const attributes = '<level a="/>">'.repeat(300) + '<child/>'.repeat(3200) + '</level>'.repeat(300)
assert.ok(expandsXml(attributes, '  ', limit))
assert.equal(expandsXml('<r><![CDATA[' + attributes + ']]></r>', '  ', limit), false)
assert.equal(expandsTable(JSON.stringify(Array(4000).fill({ a: { b: 'a,b\\c' } })), true, limit), false)
assert.equal(expandsTable('"title\r\nA",b\r\n"1""2",3', false, 100), false)
assert.equal(expandsXml('<doc>' + '<item/>'.repeat(1200) + '</doc>', '  ', limit), false)

// In the sparse fast path, keep source order, empty rows, nested values and quoted cells.
const head = Object.fromEntries(Array.from({ length: 80 }, (_, i) => ['k' + i, i]))
const records = [head, { k79: 4, k0: 'a,"b', k2: null, k30: { foo: true } }, {}, { k2: 'x\ny', k79: 0 }]
const { rows, keys } = readCsv(csv(JSON.stringify(records), false))
assert.deepEqual(keys, Object.keys(head))
assert.deepEqual(rows, records.map(row => keys.map(key => {
  const value = row[key]
  return value == null ? '' : typeof value === 'object' ? JSON.stringify(value) : String(value)
})))

const browser = await chromium.launch(
  process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : { channel: 'chrome' },
)
try {
  const page = await browser.newPage()
  await page.context().setOffline(true)
  page.setDefaultTimeout(10000)
  const errors = []
  page.on('pageerror', e => errors.push(e.message))
  await page.addInitScript(() => {
    const send = Worker.prototype.postMessage
    window.conversions = []
    window.hold = true
    Worker.prototype.postMessage = function (job, ...rest) {
      if (job.kind === 'convert') {
        window.conversions.push(job.id)
        if (window.hold) return
      }
      return send.call(this, job, ...rest)
    }
    Object.defineProperty(navigator, 'clipboard', {
      value: { writeText: async text => { window.copied = text } },
    })
  })
  await page.goto(new URL('../dist/index.html', import.meta.url).href)
  const click = name => page.getByRole('button', { name, exact: true }).click()
  const source = page.getByLabel('输入内容', { exact: true })
  await click('选择操作')
  await page.getByRole('option', { name: 'JSON 转 CSV', exact: true }).click()
  await source.fill(sparse)
  await source.press('Enter')
  await page.waitForFunction(() => window.conversions.includes('csv'))
  await click('取消')
  assert.equal(await source.inputValue(), sparse)
  await page.evaluate(() => { window.hold = false })
  await click('重新执行')
  await click('复制结果')
  assert.deepEqual(await page.evaluate(() => {
    const lines = window.copied.split('\n')
    return [lines.length, lines[1], lines[2501], lines.at(-1)]
  }), [5001, '0' + ','.repeat(4999), ','.repeat(2500) + '2500' + ','.repeat(2499), ','.repeat(4999) + '4999'])

  await click('返回工作区')
  const open = (name, text) => page.getByLabel('在工作区打开文件').setInputFiles({
    name, mimeType: 'text/plain', buffer: Buffer.from(text),
  })
  await page.evaluate(() => { window.hold = true })
  await open('fields.csv', repeated)
  await page.waitForFunction(() => window.conversions.length === 3)
  await click('取消')
  await page.getByText(/已取消处理/).filter({ visible: true }).waitFor()
  await page.evaluate(() => { window.hold = false })
  await open('rows.xml', xml)
  await page.locator('.output-pane:visible .valid').waitFor()
  await click('复制结果')
  assert.ok(await page.evaluate(() => window.copied.length > 256 * 1024 && window.copied.includes('item')))
  await open('small.csv', 'id,title\n1,example')
  await page.locator('.output-pane:visible .valid').waitFor()
  assert.deepEqual(await page.evaluate(() => window.conversions), ['csv', 'csv', 'csv', 'xml'])
  assert.deepEqual(errors, [])
  console.log('双模式稀疏表、重复表头、深层 XML 后台转换、主动取消和完整重试测试通过')
} finally {
  await browser.close()
}
