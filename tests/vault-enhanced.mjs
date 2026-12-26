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
assert.equal(mergeImport([account], plan, new Map())[0], account)
assert.equal(mergeImport([account], plan, new Map([['b', account]]))[0].id, 'a')
assert.equal(planImport([account], [{ ...updated, password: 'old', group: '' }]).same, 1)
const second = { ...account, id: 'c', username: 'other' }
assert.equal(planImport([account, second], [{ ...updated, id: 'c' }]).ambiguous, 1)
assert.equal(planImport([account], [updated, { ...updated, id: 'c' }]).ambiguous, 2)

const grouped = [{ ...updated, group: '研发' }, { ...updated, id: 'c', group: '运维' }]
const empty = planImport([], grouped)
assert.deepEqual(empty.additions, grouped)
assert.equal(empty.ambiguous, 0)
assert.equal(planImport(mergeImport([], empty, new Map()), grouped).same, 2)

// Foreign IDs can be matched to a local login at most once.
const competing = planImport([account], grouped)
assert.equal(competing.changes.length, 2)
assert.throws(() => mergeImport([account], competing, new Map([['b', account], ['c', account]])))
const resolved = mergeImport([account], competing, new Map([['b', account], ['c', 'new']]))
assert.deepEqual(resolved, [grouped[1], { ...grouped[0], id: 'a' }])
assert.equal(planImport(resolved, grouped).same, 2)
const overlap = planImport([account, second], [grouped[1]])
assert.deepEqual(overlap.changes[0].targets, [second])
assert.throws(() => mergeImport([account, second], overlap, new Map([['c', account]])))
const claimed = planImport([account], [updated, account])
assert.equal(claimed.same, 1)
assert.deepEqual(claimed.changes[0].targets, [])

// A separately saved variant of an existing ID must remain unlockable and idempotent.
const changed = [{ ...updated, id: 'a' }]
const separate = mergeImport([account], planImport([account], changed), new Map([['a', 'new']]))
assert.notEqual(separate[0].id, account.id)
assert.equal(separate[1], account)
assert.equal(planImport(separate, changed).same, 1)
assert.equal(planImport([account], [updated, { ...account, id: 'd' }]).same, 1)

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
  async function add(id, password, group = '', duplicate = false) {
    await button('添加账号').click()
    if (group) await dialog.getByLabel('分组（选填）').fill(group)
    await dialog.getByLabel('网址').fill('https://' + id + '.example')
    await dialog.getByLabel('用户名').fill(id + '-user')
    await dialog.getByLabel('密码', { exact: true }).fill(password)
    if (duplicate) await dialog.getByRole('checkbox').check()
    await button('保存', dialog).click()
    await dialog.waitFor({ state: 'hidden' })
    await row(id).first().waitFor()
  }
  async function copy(id) {
    await button('复制密码', row(id)).click()
    return page.evaluate(() => window.buffer)
  }
  await openVault()
  await page.getByLabel('确认主密码').fill(master)
  await button('创建并解锁').click()
  await add('duplicate', 'alpha-secret', '研发')
  await add('duplicate', 'beta-secret', '运维', true)
  const groupedDownload = page.waitForEvent('download')
  await button('加密备份').click()
  const groupedBackup = await readFile(await (await groupedDownload).path())
  const duplicates = row('duplicate')
  async function removeDuplicates() {
    while (await duplicates.count()) {
      await button('删除账号', duplicates.first()).click()
      await button('确认删除', dialog).click()
      await dialog.waitFor({ state: 'hidden' })
    }
  }
  await removeDuplicates()
  await review(groupedBackup)
  assert.deepEqual(await dialog.locator('.vault-totals b').allTextContents(), ['2', '0', '0'])
  await button('确认导入', dialog).click()
  await dialog.waitFor({ state: 'hidden' })
  assert.equal(await duplicates.count(), 2)
  for (const group of ['研发', '运维']) assert.equal(await duplicates.filter({ hasText: group }).count(), 1)
  await review(groupedBackup)
  assert.deepEqual(await dialog.locator('.vault-totals b').allTextContents(), ['0', '2', '0'])
  assert.equal(await button('确认导入', dialog).isEnabled(), false)
  await button('取消', dialog).click()
  // Keep both versions of the same ID and check the vault can be unlocked again.
  await button('编辑账号', duplicates.filter({ hasText: '运维' })).click()
  await dialog.getByLabel('密码', { exact: true }).fill('beta-local-secret')
  await button('保存', dialog).click()
  await dialog.waitFor({ state: 'hidden' })
  await review(groupedBackup)
  await dialog.getByRole('combobox').selectOption('new')
  await dialog.getByText('将新增 1 个账号，替换 0 个本机账号。').waitFor()
  await button('确认导入', dialog).click()
  await dialog.waitFor({ state: 'hidden' })
  await button('锁定').click()
  await page.getByLabel('主密码', { exact: true }).fill(master)
  await button('解锁').click()
  await duplicates.first().waitFor()
  assert.equal(await duplicates.count(), 3)
  await review(groupedBackup)
  assert.deepEqual(await dialog.locator('.vault-totals b').allTextContents(), ['0', '2', '0'])
  await button('取消', dialog).click()
  await removeDuplicates()
  await add('duplicate', 'local-secret')
  await review(groupedBackup)
  const alpha = dialog.getByLabel(/选择导入版本 .*研发/)
  const beta = dialog.getByLabel(/选择导入版本 .*运维/)
  assert.equal(await button('确认导入', dialog).isEnabled(), false)
  await alpha.selectOption('backup')
  assert.equal(await beta.locator('option[value=backup]').isDisabled(), true)
  await beta.selectOption('new')
  await dialog.getByText('将新增 1 个账号，替换 1 个本机账号。').waitFor()
  const warning = page.getByRole('dialog', { name: '放弃修改？' })
  const resume = button('继续操作')
  await page.keyboard.press('Escape')
  await warning.getByText(/已为 2 个账号选择导入方式/).waitFor()
  assert.equal(await resume.evaluate(el => el === document.activeElement), true)
  await page.keyboard.press('Enter')
  await warning.waitFor({ state: 'detached' })
  assert.equal(await alpha.inputValue(), 'backup')
  assert.equal(await beta.inputValue(), 'new')
  await dialog.getByText('将新增 1 个账号，替换 1 个本机账号。').waitFor()
  await button('确认导入', dialog).click()
  await dialog.waitFor({ state: 'hidden' })
  assert.equal(await duplicates.count(), 2)
  await review(groupedBackup)
  assert.deepEqual(await dialog.locator('.vault-totals b').allTextContents(), ['0', '2', '0'])
  await button('取消', dialog).click()
  await removeDuplicates()
  // When there are multiple candidates the user must name the replacement.
  await add('duplicate', 'one-secret', '一组')
  await add('duplicate', 'two-secret', '二组', true)
  await review(groupedBackup)
  await alpha.selectOption({ label: '替换 2 · 一组' })
  assert.equal(await beta.locator('option').filter({ hasText: '一组' }).isDisabled(), true)
  await button('确认导入', dialog).click()
  await dialog.waitFor({ state: 'hidden' })
  assert.equal(await duplicates.filter({ hasText: '二组' }).count(), 1)
  assert.equal(await duplicates.filter({ hasText: '研发' }).count(), 1)
  await removeDuplicates()

  // Identical-looking local choices need their real numbers, not row indices.
  await add('duplicate', 'first-secret')
  await add('duplicate', 'second-secret', '', true)
  const refs = await duplicates.locator('.va-reference').allTextContents()
  await review(groupedBackup)
  for (const ref of refs) assert.ok((await alpha.innerText()).includes(ref))
  await alpha.selectOption('1')
  assert.ok((await dialog.locator('.vault-change[data-selected=true] small').first().innerText()).includes(refs[1]))
  assert.equal(await beta.locator('option[value="1"]').isDisabled(), true)
  await button('确认导入', dialog).click()
  await dialog.waitFor({ state: 'hidden' })
  await button('复制密码', duplicates.filter({ hasNotText: '研发' })).click()
  assert.equal(await page.evaluate(() => window.buffer), 'second-secret')
  await removeDuplicates()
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
  async function review(backup = buffer) {
    await button('导入备份').click()
    await dialog.getByLabel('加密备份文件').setInputFiles({
      name: 'backup.workkit', mimeType: 'application/json', buffer: backup,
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
  await button('关闭', dialog).click()
  await resume.click()
  assert.equal(await choices.inputValue(), 'backup')
  // Restoring all original choices restores one-step dismissal as well.
  await choices.selectOption('local')
  await page.keyboard.press('Escape')
  await dialog.waitFor({ state: 'hidden' })
  await review()
  await choices.selectOption('new')
  await button('取消', dialog).click()
  await button('放弃修改').click()
  await dialog.waitFor({ state: 'hidden' })
  assert.equal(await copy('ops'), 'ops-local-secret')
  assert.equal(await row('ops').count(), 1)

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
