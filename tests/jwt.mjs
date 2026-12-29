import assert from 'node:assert/strict'
import { chromium } from 'playwright-core'
import { jwtTimeStatus, looksLikeJwt, readJwt } from '../src/jwt.ts'

// Synthetic, offline fixtures only. No real tokens, keys or clipboard.
const encode = value => Buffer.from(value).toString('base64url')
const head = '{"alg":"RS256","typ":"JWT"}'
const body = '{"label":"测试 🐳","order":9007199254740993123,"iat":0,"nbf":60,"exp":120}'
const token = (payload = body, header = head) => [encode(header), encode(payload), 'test'].join('.')
const sample = token()
const encrypted = [encode('{"alg":"dir","enc":"A256GCM"}'), '', 'AAAA', 'BBBB', 'CCCC'].join('.')
const prefixes = ['', 'Bearer ', 'Authorization: bearer ']
for (const prefix of prefixes) {
  const input = ' ' + prefix + sample + '\n'
  assert.ok(looksLikeJwt(input))
  assert.deepEqual(readJwt(input), { header: head, payload: body, times: { iat: 0, nbf: 60000, exp: 120000 } })
}
for (const plain of ['abc.def.ghi', 'www.example.com', 'hello', '{}', 'Bearer value', 'https://docs.example.com'])
  assert.equal(looksLikeJwt(plain), false)
assert.ok(looksLikeJwt(encrypted))
assert.match(readJwt(encrypted).error, /JWE/)
for (const bad of [token('[]'), token('{}', '{}'), token('{"exp":"1"}'), token('{"iat":1e999}'),
  token('{"private":"secret"} invalid'), 'garbage', 'bad.!.$', encode(head) + '._w.test', sample + '.extra',
  token('null'), token('{}', '{"alg":"x","enc":"test"}')]) {
  assert.ok(readJwt(bad).error)
  assert.doesNotMatch(readJwt(bad).error, /secret|garbage/)
}
const { times } = readJwt(sample)
assert.equal(jwtTimeStatus(times, 59999), '尚未生效')
assert.equal(jwtTimeStatus(times, 60000), '未过期')
assert.equal(jwtTimeStatus(times, 120000), '已过期')
assert.equal(jwtTimeStatus({}, 0), '未设置过期时间')
assert.equal(jwtTimeStatus({ nbf: 1, exp: 0 }, 0), '时间范围异常')

const browser = await chromium.launch(
  process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : { channel: 'chrome' },
)
try {
  const page = await browser.newPage({ timezoneId: 'UTC' })
  page.setDefaultTimeout(6000)
  await page.context().setOffline(true)
  const errors = []
  page.on('pageerror', error => errors.push(error.message))
  page.on('request', request => { if (/^https?:/i.test(request.url())) errors.push('意外的网络请求') })
  await page.addInitScript(() => {
    Object.defineProperty(navigator, 'clipboard', { value: { writeText: async value => { window.copied = value } } })
  })
  await page.goto(new URL('../dist/index.html', import.meta.url).href)
  const button = (name, scope = page) => scope.getByRole('button', { name, exact: true })
  const input = page.getByLabel('输入内容', { exact: true })
  const dialog = page.getByRole('dialog', { name: 'JWT 解析' })
  const editor = dialog.getByLabel('JWT 内容')
  const paste = text => input.evaluate((el, text) => {
    el.focus()
    el.select()
    const clipboardData = new DataTransfer()
    clipboardData.setData('text/plain', text)
    if (el.dispatchEvent(new ClipboardEvent('paste', { clipboardData, bubbles: true, cancelable: true })))
      document.execCommand('insertText', false, text)
  }, text)
  const close = async () => {
    await page.keyboard.press('Escape')
    await dialog.waitFor({ state: 'detached' })
  }
  const fromPicker = async () => {
    await button('选择操作').click()
    await page.getByLabel('搜索操作').fill('bearer')
    await page.getByRole('option', { name: 'JWT 解析' }).click()
    await dialog.waitFor()
  }

  await fromPicker()
  assert.equal(await editor.inputValue(), '')
  await dialog.getByText('未验证签名').waitFor()
  await editor.fill(sample)
  await dialog.getByText('已过期').waitFor()
  assert.deepEqual(await dialog.locator('time').allTextContents(), [
    '1970-01-01 00:00:00', '1970-01-01 00:01:00', '1970-01-01 00:02:00',
  ])
  for (const name of ['Header', 'Payload']) {
    const source = await dialog.getByLabel(name + ' JSON').textContent()
    assert.ok(source.includes('\n  "'))
    if (name === 'Payload') assert.match(source, /"order": 9007199254740993123/)
    await button('复制 ' + name).click()
    assert.equal(await page.evaluate(() => window.copied), source)
  }
  await editor.fill(token('{"label":"<img src=https://example.invalid/ />","nbf":4102444800}'))
  await dialog.getByText('尚未生效').waitFor()
  assert.equal(await dialog.locator('img,a').count(), 0)
  await editor.fill(encrypted)
  assert.match(await dialog.getByRole('alert').innerText(), /JWE/)
  assert.equal(await dialog.locator('pre').count(), 0)
  await editor.fill('private-garbage')
  assert.doesNotMatch(await dialog.getByRole('alert').innerText(), /private-garbage/)
  await button('清空', dialog).click()
  assert.equal(await editor.inputValue(), '')
  assert.equal(await dialog.locator('pre, [role=alert]').count(), 0)
  await close()

  // A full paste opens the viewer directly, without creating or rewriting
  // the quick editor window, result or operation.
  await paste(sample)
  await dialog.waitFor()
  await close()
  assert.equal(await input.inputValue(), '')
  assert.equal(await page.locator('.quick-tab:visible').count(), 0)
  const original = '{"order":123}'
  await input.fill(original)
  await button('执行').click()
  const output = page.locator('.quick-output:visible')
  const before = await output.textContent()
  for (const prefix of prefixes) {
    await paste(prefix + sample)
    await dialog.waitFor()
    assert.equal(await editor.inputValue(), prefix + sample)
    await dialog.getByText('已过期').waitFor()
    await close()
    assert.equal(await input.inputValue(), original)
    assert.equal(await output.textContent(), before)
    assert.equal(await button('选择操作').innerText(), 'JSON 格式化')
    assert.equal(await page.locator('.quick-tab:visible').count(), 1)
  }

  await button('返回工作区').click()
  await button('全部工具').click()
  await button('更多功能').click()
  await page.getByRole('menuitem', { name: '切换到深色' }).click()
  await page.locator('.open-card b').getByText('JWT 解析', { exact: true }).click()
  assert.equal(await editor.inputValue(), '')
  await editor.fill(sample)
  await page.setViewportSize({ width: 360, height: 640 })
  assert.ok(await dialog.evaluate(el => el.scrollWidth <= el.clientWidth))
  await button('复制 Payload').click()
  await close()
  await page.setViewportSize({ width: 1280, height: 800 })
  await button('极简模式').click()
  await button('设置').click()
  await button('关闭识别').click()
  await page.keyboard.press('Escape')
  await paste(sample)
  assert.equal(await dialog.count(), 0)
  assert.equal(await input.inputValue(), sample)
  await fromPicker()
  assert.equal(await editor.inputValue(), sample)
  await close()
  // Flush the ordinary draft writer before checking the isolated profile.
  const persisted = await page.evaluate(async () => {
    window.dispatchEvent(new Event('pagehide'))
    const db = await new Promise(resolve => {
      const pending = indexedDB.open('workkit-drafts')
      pending.onsuccess = () => resolve(pending.result)
    })
    const bodies = db.transaction('bodies').objectStore('bodies').getAll()
    const data = await new Promise(resolve => { bodies.onsuccess = () => resolve(bodies.result) })
    db.close()
    return JSON.stringify([localStorage, sessionStorage, data])
  })
  assert.ok(!persisted.includes(sample) && !persisted.includes('9007199254740993123'))
  await page.clock.install({ time: new Date('2026-01-01T00:00:00Z') })
  await fromPicker()
  await editor.fill(token('{"nbf":1767225660,"exp":1767225720}'))
  await dialog.getByText('尚未生效').waitFor()
  await page.clock.fastForward(60001)
  await dialog.getByText('未过期').waitFor()
  await page.clock.fastForward(60001)
  await dialog.getByText('已过期').waitFor()
  assert.deepEqual(errors, [])
  console.log('JWT 离线解析、时间状态、无损复制、无效输入、两种入口、窗口与草稿隔离通过')
} finally {
  await browser.close()
}
