// Run after npm run build. All account data lives in a disposable browser context.
import assert from 'node:assert/strict'
import { chromium } from 'playwright-core'

const browser = await chromium.launch({
  headless: true,
  ...(process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : { channel: 'chrome' }),
})
try {
  const context = await browser.newContext()
  context.setDefaultTimeout(5000)
  const master = 'test-only-123'
  const button = (scope, name) => scope.getByRole('button', { name, exact: true })
  async function openVault() {
    const page = await context.newPage()
    await page.goto(new URL('../dist/index.html', import.meta.url).href)
    await button(page, '返回工作区').click()
    await page.locator('.open-card b').getByText('密码库', { exact: true }).click()
    return page
  }
  async function unlock(page) {
    await page.getByLabel('主密码', { exact: true }).fill(master)
    await button(page, '解锁').click()
    await button(page, '加密备份').waitFor()
  }

  const first = await openVault()
  const downloads = []
  first.on('download', (file) => downloads.push(file.suggestedFilename()))
  await first.getByLabel('主密码', { exact: true }).fill(master)
  await first.getByLabel('确认主密码').fill(master)
  await button(first, '创建并解锁').click()
  await button(first, '添加账号').click()
  const form = first.getByRole('dialog')
  await form.getByLabel('网址').fill('https://example.com')
  await form.getByLabel('用户名').fill('demo')
  await form.getByLabel('密码', { exact: true }).fill('test-old')
  await button(form, '保存').click()
  await button(first, '编辑账号').click()
  const password = form.getByLabel('密码', { exact: true })
  await password.fill('test-new')
  await button(form, '显示密码').click()
  assert.equal(await password.getAttribute('type'), 'text')
  assert.equal(await first.locator('.va-secret span').textContent(), '••••••••')
  await button(form, '取消').click()

  const second = await openVault()
  await unlock(second)
  await button(second, '编辑账号').click()
  await second.getByLabel('用户名', { exact: true }).fill('updated')
  await button(second, '保存').click()
  await second.getByText('updated', { exact: true }).waitFor()
  await button(first, '加密备份').click()
  await first.getByText('密码库已在其他窗口更新，请重新解锁。').waitFor()
  await unlock(first)
  await first.getByText('updated', { exact: true }).waitFor()

  // Lock in the same event loop turn, before the asynchronous storage read returns.
  await first.locator('.vault-controls').evaluate((controls) => {
    const [backup, lock] = controls.querySelectorAll('button')
    backup.click()
    lock.click()
  })
  await unlock(first)
  assert.deepEqual(downloads, [], '过期或已锁定的会话不应导出备份')
  const downloaded = first.waitForEvent('download')
  await button(first, '加密备份').click()
  const file = await downloaded
  assert.match(file.suggestedFilename(), /^Fxxkkit-密码库-.*\.fxxkkit$/)
  assert.equal(await file.failure(), null)
  await context.close()
  console.log('密码库显示、并发更新、锁定与备份测试通过')
} finally {
  await browser.close()
}
