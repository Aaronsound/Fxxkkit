import assert from 'node:assert/strict'
import { chromium } from 'playwright-core'
import { compareText, copyReport } from '../src/lineDiff.ts'

const left = '开头\n订单-11\n删除行\n保留\n结尾'
const right = '开头\n订单-12\n保留\n新增行\n结尾'
const compare = (left, right, ignoreSpaces = false) => compareText({ left, right, ignoreSpaces })
const result = compare(left, right)
assert.deepEqual(result.groups, [1, 4])
assert.deepEqual(result.counts, { 新增: 1, 删除: 1, 修改: 1 })
assert.deepEqual(result.rows.map(row => [row.left?.number, row.right?.number]),
  [[1, 1], [2, 2], [3, undefined], [4, 3], [undefined, 4], [5, 5]])
assert.equal(compare('x\r\n', 'x\n').groups.length, 0)
assert.equal(compare('x', 'x\n').counts.新增, 1)
assert.equal(compare('', '文\n本').counts.新增, 2)
assert.equal(compare('x\t y', 'xy', true).groups.length, 0)
assert.equal(compare('x\t y', 'xy', true).rows[0].left.text, 'x\t y')
const highlights = line => line.parts.filter(part => part.changed).map(part => part.value)
assert.deepEqual(highlights(compare('a b1', 'ab2').rows[0].left), [' ', '1'])
const mixed = compare('a b1', 'ab2', true)
assert.deepEqual(highlights(mixed.rows[0].left), ['1'])
assert.deepEqual(highlights(mixed.rows[0].right), ['2'])
assert.equal(copyReport(mixed), '@@ -1 +1 @@\n- a b1\n+ ab2')
const unicode = compare(' 🐳\t甲 乙', '🐳丙\u3000丁 ', true).rows[0]
assert.deepEqual(highlights(unicode.left), ['甲', '乙'])
assert.deepEqual(highlights(unicode.right), ['丙', '丁'])
for (const line of [unicode.left, unicode.right]) {
  assert.equal(line.parts.map(part => part.value).join(''), line.text)
}
assert.throws(() => compare('\n'.repeat(50001), ''), /5 万行/)
for (const text of ['A\nB\nA\nC', '😀\n 😀\nA', '\n\n\n', '']) {
  for (const ignoreSpaces of [true, false]) {
    const rows = compare(text, 'A\nA\nB\n😀\n', ignoreSpaces).rows
    for (const side of ['left', 'right']) {
      const lines = rows.flatMap(row => row[side] ? [row[side].text] : [])
      assert.equal(lines.join('\n'), side === 'left' ? text : 'A\nA\nB\n😀\n')
    }
  }
}

const browser = await chromium.launch(
  process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : { channel: 'chrome' },
)
try {
  const page = await browser.newPage()
  await page.context().setOffline(true)
  page.setDefaultTimeout(7500)
  const errors = []
  page.on('pageerror', e => errors.push(e.message))
  await page.addInitScript(() => Object.defineProperty(navigator, 'clipboard', {
    value: { writeText: async text => { window.copied = text } },
  }))
  await page.goto(new URL('../dist/index.html', import.meta.url).href)
  const button = name => page.getByRole('button', { name, exact: true })
  const click = name => button(name).click()
  const field = name => page.getByLabel(name, { exact: true })
  const dialog = page.getByRole('dialog', { name: '文本对比', exact: true })
  const original = field('原始文本')
  const other = field('对比文本')
  const source = field('输入内容')
  await source.fill(left)
  await click('选择操作')
  await page.getByRole('option', { name: '文本对比', exact: true }).click()
  assert.equal(await original.inputValue(), left)
  await other.fill(right)
  await click('开始对比')
  await dialog.getByText('1 / 2 处').waitFor()
  assert.deepEqual(await dialog.locator('.tc-counts span').allTextContents(), ['新增 1', '删除 1', '修改 1'])
  assert.deepEqual(await dialog.locator('mark').allTextContents(), ['1', '2'])
  await click('下一处')
  await dialog.locator('.tc-row[aria-current=true]').getByText('新增行').waitFor()
  await click('上一处')
  await dialog.getByText('1 / 2 处').waitFor()
  await click('复制差异')
  assert.equal(await page.evaluate(() => window.copied), copyReport(result))
  await click('交换')
  assert.equal(await original.inputValue(), right)
  await click('复制对比文本')
  assert.equal(await page.evaluate(() => window.copied), left)
  await original.fill(left.replace('订单-11', ' 订\t单-12'))
  await field('忽略空白').check()
  await dialog.getByText('1 / 1 处').waitFor()
  assert.deepEqual(await dialog.locator('mark').allTextContents(), ['2', '1'])
  await original.fill(left.replace('订单', ' 订\t单'))
  await dialog.getByText('两份文本内容一致').waitFor()
  assert.equal(await button('复制差异').isDisabled(), true)
  await field('打开原始文本文件').setInputFiles({ name: 'file.txt', mimeType: 'text/plain', buffer: Buffer.from(right) })
  await click('取消')
  assert.equal(await original.inputValue(), left.replace('订单', ' 订\t单'))
  await page.keyboard.press('Escape')
  await click('继续编辑')
  await page.keyboard.press('Escape')
  await click('放弃修改')
  await dialog.waitFor({ state: 'hidden' })
  assert.equal(await source.inputValue(), left)
  await click('返回工作区')
  await page.locator('.open-card b').getByText('文本对比', { exact: true }).click()
  assert.equal(await original.inputValue(), '')
  const lines = Array.from({ length: 350 }, (_, i) => 'line ' + i)
  for (const [name, data] of [['原始文本', lines], ['对比文本', lines.map((s, i) => i === 0 || i === 349 ? 'new ' + i : s)]]) {
    await field('打开' + name + '文件').setInputFiles({ name: name + '.txt', mimeType: 'text/plain', buffer: Buffer.from(data.join('\r\n')) })
  }
  await click('开始对比')
  await dialog.getByText('1 / 2 处').waitFor()
  await click('上一处')
  await dialog.getByText('2 / 2 处').waitFor()
  assert.equal(await dialog.locator('.tc-row[aria-current=true] code').last().textContent(), 'new 349')
  await page.setViewportSize({ width: 390, height: 730 })
  assert.ok(await dialog.evaluate(el => el.scrollWidth <= el.clientWidth + 1))
  await page.keyboard.press('Escape')
  await dialog.waitFor({ state: 'hidden' })
  await page.setViewportSize({ width: 1280, height: 780 })
  await page.locator('.open-card b').getByText('文本处理', { exact: true }).click()
  const editor = page.locator('.input-pane:visible .cm-content')
  await editor.click()
  await page.keyboard.press('ControlOrMeta+a')
  await page.keyboard.insertText('abc\nabc\nxyz')
  await page.locator('.output-pane:visible .cm-content').getByText('xyz', { exact: true }).waitFor()
  await click('文本对比')
  await dialog.getByText('删除 1').waitFor()
  assert.equal(await original.inputValue(), 'abc\nabc\nxyz')
  assert.equal(await other.inputValue(), 'abc\nxyz')
  await page.keyboard.press('Escape')
  await dialog.waitFor({ state: 'hidden' })
  assert.deepEqual(errors, [])
  console.log('文本对比逐行对齐、字符高亮、空白处理、双入口、跨页导航、读取和复制测试通过')
} finally {
  await browser.close()
}
