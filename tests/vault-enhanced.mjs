// Isolated local data and clipboard. No system credentials or clipboard access.
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { chromium } from 'playwright-core'
import { mergeImport, planImport } from '../src/vaultStore.ts'

const account = { id: 'a', url: 'https://test.example', name: 'Test', username: 'dev', password: 'old' }
const updated = { ...account, id: 'b', url: 'https://test.example/', password: 'new' }
const plan = planImport([account], [updated])
assert.equal(plan.changes.length, 1)
assert.deepEqual(plan.changes[0].fields, ['密码'])
assert.equal(mergeImport([account], plan, new Set())[0], account)
assert.equal(mergeImport([account], plan, new Set(['a']))[0].id, 'a')
assert.equal(planImport([account], [{ ...updated, password: 'old', group: '' }]).same, 1)
const second = { ...account, id: 'c', username: 'other' }
assert.equal(planImport([account, second], [{ ...updated, id: 'c' }]).ambiguous, 1)
assert.equal(planImport([account], [updated, { ...updated, id: 'c' }]).ambiguous, 2)

const browser = await chromium.launch(
  process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : { channel: 'chrome' },
)
try {
  const page = await browser.newPage()
  page.setDefaultTimeout(8000)
  const errors = []
  page.on('pageerror', (error) => errors.push(error.message))
  await page.clock.install()
  await page.addInitScript(() => {
    Object.defineProperty(navigator, 'clipboard', {
      value: {
        writeText: async (value) => { window.buffer = value },
        readText: async () => {
          if (window.deny) throw new Error('simulated permission denial')
          return window.buffer
        },
      },
    })
  })
  const button = (name, scope = page) => scope.getByRole('button', { name, exact: true })
  const dialog = page.getByRole('dialog')
  const master = 'test1234'
  const row = (id) => page.locator('.va-row').filter({ hasText: id + '.example' })
  const source = new URL('../dist/index.html', import.meta.url).href
  await page.goto(source)
  async function openVault() {
    await button('选择操作').click()
    await page.getByRole('option', { name: '打开密码库' }).click()
    await page.getByLabel('主密码', { exact: true }).fill(master)
  }
  async function add(id, password) {
    await button('添加账号').click()
    await dialog.getByLabel('网址').fill('https://' + id + '.example')
    await dialog.getByLabel('用户名').fill(id + '-user')
    await dialog.getByLabel('密码', { exact: true }).fill(password)
    await button('保存', dialog).click()
    await row(id).waitFor()
  }
  async function copy(id) {
    await button('复制密码', row(id)).click()
    return page.evaluate(() => window.buffer)
  }
  await openVault()
  await page.getByLabel('确认主密码').fill(master)
  await button('创建并解锁').click()
  for (const id of ['ops', 'mail', 'hr', 'dev']) await add(id, id + '-backup-secret')
  const download = page.waitForEvent('download')
  await button('加密备份').click()
  const buffer = await readFile(await (await download).path())
  assert.ok(!buffer.includes('backup-secret'))
  await button('编辑账号', row('ops')).click()
  await dialog.getByLabel('密码', { exact: true }).fill('ops-local-secret')
  await button('保存', dialog).click()
  await dialog.waitFor({ state: 'hidden' })

  // A login recreated on a second computer will have a different record ID.
  for (const id of ['mail', 'dev']) {
    await button('删除账号', row(id)).click()
    await button('确认删除', dialog).click()
    await row(id).waitFor({ state: 'hidden' })
  }
  await add('mail', 'mail-local-secret')
  async function review() {
    await button('导入备份').click()
    await dialog.getByLabel('加密备份文件').setInputFiles({
      name: 'backup.workkit', mimeType: 'application/json', buffer,
    })
    await dialog.getByLabel('备份主密码').fill(master)
    await button('检查备份', dialog).click()
    await dialog.locator('.vault-totals').waitFor()
    assert.doesNotMatch(await dialog.innerHTML(), /-secret|test1234/)
  }
  await review()
  assert.deepEqual(await dialog.locator('.vault-totals b').allTextContents(), ['1', '1', '2'])
  const choices = dialog.getByRole('combobox')
  for (const choice of await choices.all()) assert.equal(await choice.inputValue(), 'local')
  await dialog.getByLabel(/选择导入版本 .*mail.example/).selectOption('backup')
  await dialog.getByText('将新增 1 个账号，替换 1 个本机账号。').waitFor()
  await button('确认导入', dialog).click()
  await row('dev').waitFor()
  assert.equal(await copy('mail'), 'mail-backup-secret')
  assert.equal(await copy('ops'), 'ops-local-secret')
  await review()
  assert.deepEqual(await dialog.locator('.vault-totals b').allTextContents(), ['0', '3', '1'])
  assert.equal(await button('确认导入', dialog).isEnabled(), false)
  await choices.selectOption('backup')
  assert.equal(await button('确认导入', dialog).isEnabled(), true)
  await button('取消', dialog).click()
  assert.equal(await copy('ops'), 'ops-local-secret')

  await button('安全设置').click()
  const idle = dialog.getByLabel('闲置自动锁定')
  const clear = dialog.getByLabel('复制密码后自动清除')
  assert.equal(await idle.inputValue(), '5')
  assert.equal(await clear.inputValue(), '0')
  await idle.selectOption('1')
  await clear.selectOption('15')
  await button('保存设置').click()
  await page.reload()
  await openVault()
  await button('解锁').click()
  await button('安全设置').click()
  assert.equal(await idle.inputValue(), '1')
  assert.equal(await clear.inputValue(), '15')
  await button('取消', dialog).click()
  const success = page.getByText(/已复制密码，15 秒/)
  await copy('mail')
  await success.waitFor()
  await page.evaluate(() => { window.buffer = 'more recent value' })
  await page.clock.fastForward(16500)
  await page.evaluate(() => new Promise((resolve) => requestAnimationFrame(resolve)))
  assert.equal(await page.evaluate(() => window.buffer), 'more recent value')
  await copy('ops')
  await success.waitFor()
  await button('锁定').click()
  await page.clock.fastForward(16500)
  await page.waitForFunction(() => window.buffer === '')
  await page.getByLabel('主密码', { exact: true }).fill(master)
  await button('解锁').click()
  await button('复制用户名', row('mail')).click()
  await page.clock.fastForward(16500)
  assert.equal(await page.evaluate(() => window.buffer), 'mail-user')
  await page.evaluate(() => { window.deny = true })
  await copy('ops')
  await success.waitFor()
  await page.clock.fastForward(16500)
  await page.getByText(/无法自动清除密码/).waitFor()
  await page.evaluate(() => {
    window.fxxkkit = { copyPassword: async (value, seconds) => { window.nativeCall = [value, seconds] } }
  })
  await copy('ops')
  assert.deepEqual(await page.evaluate(() => window.nativeCall), ['ops-local-secret', 15])
  await page.clock.fastForward(61000)
  await button('解锁').waitFor()
  assert.equal(await page.locator('.va-row').count(), 0)
  assert.deepEqual(errors, [])
  console.log('密码库备份冲突预览、逐条替换、安全设置、锁定和剪贴板清理测试通过')
} finally {
  await browser.close()
}
