import assert from 'node:assert/strict'
import { chromium } from 'playwright-core'

const browser = await chromium.launch(
  process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : { channel: 'chrome' },
)
try {
  const page = await browser.newPage()
  await page.context().setOffline(true)
  page.setDefaultTimeout(6000)
  const errors = []
  page.on('pageerror', e => errors.push(e.message))
  const button = name => page.getByRole('button', { name, exact: true })
  const input = page.getByLabel('输入内容', { exact: true })
  const picker = button('选择操作')
  const search = page.getByLabel('搜索操作', { exact: true })
  const matches = page.getByRole('option')
  const dialog = page.getByRole('dialog', { name: 'JSON 对比' })
  const raw = '{"z":1,"a":2}'
  await page.goto(new URL('../dist/index.html', import.meta.url).href)
  await input.fill(raw)
  await picker.click()
  for (const [term, expected] of [
    ['JSON 对比', 'JSON 对比'], ['dIfF', 'JSON 对比'], ['JSON 排序', 'JSON 键名排序'],
    ['JSON排序', 'JSON 键名排序'], ['排序 json', 'JSON 键名排序'], ['json sort', 'JSON 键名排序'],
    ['时间戳 微秒', '时间戳转日期（微秒）'], ['微秒 时间戳', '时间戳转日期（微秒）'],
    ['１６转１０', '16 进制转 10 进制'], ['16->10', '16 进制转 10 进制'],
    ['十六进制转十进制', '16 进制转 10 进制'], ['10 转 16', '10 进制转 16 进制'],
    ['b64 解码', 'Base64 解码'], ['sha256', 'SHA-256'], ['MD', 'Markdown 预览'],
    ['随手记', '打开随手记'], ['笔记', '打开随手记'], ['待办', '打开随手记'],
    ['MeMo', '打开随手记'], ['note', '打开随手记'], ['To-Do', '打开随手记'],
  ]) {
    await search.fill(term)
    assert.equal(await matches.first().innerText(), expected, term)
  }
  await search.fill('无此操作')
  await search.press('Enter')
  assert.equal(await matches.count(), 0)
  await search.fill('diff')
  await search.press('Enter')
  await dialog.waitFor()
  assert.equal(await page.getByLabel('原始 JSON', { exact: true }).inputValue(), raw)
  await page.keyboard.press('Escape')
  assert.equal(await page.locator('.quick-tab:visible').count(), 0)
  assert.equal(await picker.innerText(), 'JSON 格式化')
  assert.equal(await input.inputValue(), raw)
  await picker.click()
  await search.fill('JSON 排序')
  await search.press('Enter')
  await input.press('Enter')
  const output = page.locator('.quick-output:visible')
  await output.getByText(/"a": 2/).waitFor()
  const sorted = await output.innerText()
  assert.ok(sorted.indexOf('"a"') < sorted.indexOf('"z"'))
  await picker.click()
  await search.fill('对比')
  await matches.first().click()
  await dialog.waitFor()
  const left = page.getByLabel('原始 JSON', { exact: true })
  assert.equal(await left.inputValue(), raw)
  await button('当前结果').click()
  assert.equal(await left.inputValue(), sorted)
  await page.keyboard.press('Escape')
  assert.equal(await picker.innerText(), 'JSON 键名排序')
  assert.equal(await input.inputValue(), raw)
  await button('新建窗口').click()
  await picker.click()
  await search.fill('时间戳 微秒')
  await search.press('ArrowDown')
  await search.press('Enter')
  assert.equal(await picker.innerText(), '日期转时间戳（微秒）')
  await picker.click()
  await search.fill('16转10')
  await search.press('Enter')
  await input.fill('10')
  await input.press('Enter')
  await output.getByText('16', { exact: true }).waitFor()
  assert.deepEqual(errors, [])
  console.log('极简搜索多关键词、别名、模糊匹配、键盘操作与原文对比入口测试通过')
} finally {
  await browser.close()
}
