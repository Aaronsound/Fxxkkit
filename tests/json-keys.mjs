import assert from 'node:assert/strict'
import { chromium } from 'playwright-core'

const browser = await chromium.launch(
  process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : { channel: 'chrome' },
)
try {
  const page = await browser.newPage()
  page.setDefaultTimeout(8000)
  await page.context().setOffline(true)
  const errors = []
  page.on('pageerror', error => errors.push(error.message))
  await page.goto(new URL('../dist/index.html', import.meta.url).href)
  const click = name => page.getByRole('button', { name, exact: true }).click()
  const input = page.getByRole('textbox', { name: '输入内容', exact: true })
  const output = page.locator('.quick-output:visible')
  const keys = async expected => {
    const text = JSON.stringify(expected, null, 2)
    await output.getByText(text, { exact: true }).waitFor()
    assert.equal(await output.textContent(), text)
  }

  // The implicit format preview must not change the source or re-sort its keys.
  const rows = ' \n\uFEFF[{"商品":"键盘","10":12,"\\u0032":8},{"2":4,"0":3,"规格":{"id":1}},{"01":7}]'
  await input.fill(rows)
  await input.press('Enter')
  await click('JSON 操作')
  await click('JSON 键名列表')
  await keys(['商品', '10', '2', '0', '规格', '01'])
  assert.equal(await input.inputValue(), rows)

  await click('新建窗口')
  await click('选择操作')
  await page.getByRole('option', { name: 'JSON 键名列表', exact: true }).click()
  // Only the leading BOM may be removed. Decode escapes before deduplicating.
  const obj = '\uFEFF{"\uFEFFid" : 1,"8":[{"4":0}],"a\\":}":"{\\"key\\":1}","0":2,"\\u0038":3,"":0,"__proto__":1}'
  await input.fill(obj)
  await input.press('Enter')
  await keys(['\uFEFFid', '8', 'a":}', '0', '', '__proto__'])
  assert.equal(await input.inputValue(), obj)
  await input.fill('[{},{}]')
  await keys([])
  await input.fill('[{"a":1},null]')
  await page.getByRole('alert').getByText(/请输入 JSON 对象或由对象组成的数组/).waitFor()
  await input.fill('[]')
  await keys([])
  await input.fill('{"key":')
  await page.getByRole('alert').getByText(/请输入 JSON 对象或由对象组成的数组/).waitFor()

  // Exercise the same projection in the background worker.
  await input.fill('\uFEFF[{"note":"' + 'x'.repeat(280000) + '","10":0},{"1":0}]')
  await keys(['note', '10', '1'])
  assert.deepEqual(errors, [])
  console.log('JSON 键名原始顺序、BOM、转义与去重、无效输入和后台提取测试通过')
} finally {
  await browser.close()
}
