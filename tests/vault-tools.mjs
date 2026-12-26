// Synthetic accounts in a disposable browser with no access to the system clipboard.
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { chromium } from 'playwright-core'
import { planImport } from '../src/vaultStore.ts'

const legacy = { id: 'old', name: '', url: 'https://mail.example', username: 'demo', password: 'test' }
assert.equal(planImport([legacy], [{ ...legacy, note: '' }]).same, 1)
assert.deepEqual(planImport([legacy], [{ ...legacy, note: 'edited' }]).changes[0].fields, ['备注'])

const browser = await chromium.launch(
  process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : { channel: 'chrome' },
)
try {
  const page = await browser.newPage({ viewport: { width: 1240, height: 800 } })
  page.setDefaultTimeout(8000)
  const errors = []
  page.on('pageerror', (error) => errors.push(error.message))
  await page.context().setOffline(true)
  await page.addInitScript(() => {
    Object.defineProperty(navigator, 'clipboard', {
      value: { writeText: async () => { window.copied = true } },
    })
    window.fxxkkit = {
      onScreenLock(listener) {
        window.addEventListener('test-lock', listener)
        return () => window.removeEventListener('test-lock', listener)
      },
    }
  })
  const button = (name, scope = page) => scope.getByRole('button', { name, exact: true })
  const dialog = page.getByRole('dialog')
  const field = (name) => dialog.getByLabel(name, { exact: true })
  const filter = page.getByLabel('筛选分组')
  const oldMaster = 'demo-only-1234'
  let master = oldMaster
  const note = '测试环境专用\n仅限项目组使用'
  const search = page.getByLabel('搜索账号')
  const rows = page.locator('.va-row:not(.va-head)')
  const row = (name) => rows.filter({ hasText: name })
  const screenLock = () => page.evaluate(() => window.dispatchEvent(new Event('test-lock')))
  const lockSwitch = dialog.getByRole('switch', { name: '电脑锁屏时自动锁定' })
  async function preview(name) {
    if (!process.env.VAULT_PREVIEW) return
    await page.locator('.toast').waitFor({ state: 'hidden' })
    await page.screenshot({ path: join(process.env.VAULT_PREVIEW, name + '.png') })
  }
  async function enter(create = false) {
    await button('选择操作').click()
    await page.getByRole('option', { name: '打开密码库' }).click()
    await page.getByLabel('主密码', { exact: true }).fill(master)
    if (create) await page.getByLabel('确认主密码').fill(master)
    await button(create ? '创建并解锁' : '解锁').click()
    await button('添加账号').waitFor()
  }
  async function add(name, host, group) {
    await button('添加账号').click()
    await field('网站名称（选填）').fill(name)
    await field('分组（选填）').fill(group)
    await field('网址').fill(host)
    await field('用户名').fill('demo')
    await button('生成随机密码', dialog).click()
  }
  async function save(name = '保存') {
    await button(name, dialog).click()
    await dialog.waitFor({ state: 'hidden' })
  }
  await page.goto(new URL('../dist/index.html', import.meta.url).href)
  await enter(true)
  await add('企业邮箱', 'mail.example', '内部系统')
  const password = field('密码')
  const generated = await password.inputValue()
  assert.equal(generated.length, 20)
  assert.equal(await password.getAttribute('type'), 'password')
  await button('重新生成', dialog).click()
  assert.ok(generated !== await password.inputValue())
  assert.equal(await page.evaluate(() => !!window.copied), false)
  await field('备注（选填）').fill(note)
  await preview('vault-add')
  await save()
  await add('项目看板', 'tasks.example', '内部系统')
  await save()
  await add('代码仓库', 'git.example', '研发工具')
  await save()
  assert.doesNotMatch(await page.locator('.va').innerHTML(), /测试环境专用/)
  await search.fill('测试环境')
  assert.equal(await rows.count(), 1)
  await button('查看备注', row('企业邮箱')).click()
  assert.equal(await field('备注（选填）').inputValue(), note)
  assert.equal(await button('保存', dialog).isEnabled(), true)
  await save('取消')
  await search.fill('')
  await preview('vault-list')

  await filter.selectOption({ label: '内部系统' })
  await button('批量分组').click()
  await dialog.getByLabel('全选当前结果').check()
  assert.equal(await dialog.getByRole('checkbox', { checked: true }).count(), 3)
  await dialog.getByLabel('目标分组').selectOption('new')
  await field('新分组名称').fill('团队协作')
  await preview('vault-groups')
  await save('确认移动')
  assert.equal(await filter.inputValue(), 'group:团队协作')
  assert.equal(await rows.count(), 2)
  await button('批量分组').click()
  await dialog.getByLabel(/项目看板/).check()
  await dialog.getByLabel('目标分组').selectOption({ label: '未分组' })
  await save('确认移动')
  assert.equal(await rows.count(), 1)
  await filter.selectOption('')
  assert.match(await row('代码仓库').innerText(), /研发工具/)
  assert.match(await row('企业邮箱').innerText(), /团队协作/)

  await button('修改主密码').click()
  await preview('vault-backup')
  const download = page.waitForEvent('download')
  await button('导出加密备份', dialog).click()
  const buffer = await readFile(await (await download).path())
  assert.doesNotMatch(buffer.toString(), /demo-only-1234|测试环境|mail\.example/)
  await field('当前主密码').fill(oldMaster)
  master = 'demo-only-revised'
  await field('新主密码').fill(master)
  await field('确认新主密码').fill(master)
  await save('确认修改')
  await button('编辑账号', row('企业邮箱')).click()
  await field('备注（选填）').fill('更新后的备注')
  await save()
  await button('导入备份').click()
  await field('加密备份文件').setInputFiles({ name: 'demo.workkit', mimeType: 'application/json', buffer })
  await field('备份主密码').fill(oldMaster)
  await button('检查备份', dialog).click()
  await dialog.getByText('备注有变更').waitFor()
  assert.doesNotMatch(await dialog.innerHTML(), /测试环境|更新后的备注/)
  await dialog.getByRole('combobox').selectOption('backup')
  await save('确认导入')

  await add('备用邮箱', 'https://MAIL.example:443/', '团队协作')
  await dialog.getByRole('alert').waitFor()
  assert.equal(await button('保存', dialog).isEnabled(), false)
  await preview('vault-duplicate')
  await dialog.getByRole('checkbox').check()
  await field('用户名').fill(' demo ')
  assert.equal(await button('保存', dialog).isEnabled(), false)
  await dialog.getByRole('checkbox').check()
  await save()
  assert.equal(await rows.count(), 4)
  await button('安全设置').click()
  assert.equal(await lockSwitch.getAttribute('aria-checked'), 'true')
  await preview('vault-lock')
  await lockSwitch.click()
  await save('保存设置')
  await page.reload()
  await enter()
  await screenLock()
  await button('添加账号').waitFor()
  await page.evaluate(() => window.dispatchEvent(new Event('pagehide')))
  await page.getByLabel('主密码', { exact: true }).fill(master)
  await button('解锁').click()
  await button('安全设置').click()
  assert.equal(await lockSwitch.getAttribute('aria-checked'), 'false')
  await lockSwitch.click()
  await save('保存设置')
  await button('编辑账号', row('企业邮箱')).click()
  assert.equal(await field('备注（选填）').inputValue(), note)
  assert.equal(await button('保存', dialog).isEnabled(), true)
  await screenLock()
  await button('解锁').waitFor()
  assert.equal(await rows.count(), 0)
  assert.equal(await dialog.count(), 0)
  assert.doesNotMatch(await page.evaluate(() => JSON.stringify(localStorage)), /测试环境|mail\.example|研发工具/)
  assert.deepEqual(errors, [])
  console.log('密码库随机密码、重复提醒、备注、批量分组、改密前备份和桌面锁屏测试通过')
} finally {
  await browser.close()
}
