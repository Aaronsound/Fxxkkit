import assert from 'node:assert/strict'
import { chromium } from 'playwright-core'

const browser = await chromium.launch(
  process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : { channel: 'chrome' },
)
try {
  const page = await browser.newPage()
  page.setDefaultTimeout(6000)
  const errors = []
  page.on('pageerror', error => errors.push(error.message))
  await page.context().setOffline(true)
  await page.goto(new URL('../dist/index.html', import.meta.url).href)
  const button = name => page.getByRole('button', { name, exact: true })
  const master = page.getByLabel('主密码', { exact: true })
  async function fromQuick() {
    await button('选择操作').click()
    await page.getByRole('option', { name: '打开密码库' }).click()
    await master.waitFor()
    assert.equal(await page.locator('.opened-row').filter({ hasText: '密码库' }).count(), 0)
  }
  async function search(mode) {
    await page.keyboard.press('ControlOrMeta+p')
    const query = page.getByLabel('搜索窗口')
    await query.fill('密码库')
    const matches = page.locator('.window-matches button')
    assert.equal(await matches.count(), mode ? 1 : 0)
    if (mode) assert.equal(await matches.locator('small').textContent(), mode)
    await page.keyboard.press('Escape')
    await query.waitFor({ state: 'hidden' })
  }
  await fromQuick()
  await master.fill('test-070-local')
  await page.getByLabel('确认主密码').fill('test-070-local')
  await button('创建并解锁').click()
  await button('添加账号').waitFor()
  await search('极简模式')
  await button('返回工作区').click()
  await search('极简模式')
  await page.locator('.open-card b').getByText('密码库', { exact: true }).click()
  await button('解锁').waitFor()
  assert.equal(await master.inputValue(), '')
  assert.equal(await page.locator('.quick-row').filter({ hasText: '密码库' }).count(), 0)
  await search('工作区')
  await master.fill('test-070-local')
  await button('解锁').click()
  await button('添加账号').waitFor()
  await button('极简模式').click()
  await fromQuick()
  await button('解锁').waitFor()
  assert.equal(await master.inputValue(), '')
  await search('极简模式')
  await button('关闭密码库').click()
  await search()
  await button('返回工作区').click()
  await search()
  assert.deepEqual(errors, [])
  console.log('密码库跨模式唯一窗口、重新锁定和窗口搜索测试通过')
} finally {
  await browser.close()
}
