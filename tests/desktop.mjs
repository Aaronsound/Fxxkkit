// node tests/desktop.mjs "/path/to/fxxkkit.app" or "C:\path\to\fxxkkit.exe"
import assert from 'node:assert/strict'
import { mkdtemp, readFile, realpath, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { _electron as electron } from 'playwright-core'

const target = process.argv[2] || process.env.FXXKKIT_EXECUTABLE || '--dev'
const binary = target.endsWith('.app') ? path.join(target, 'Contents/MacOS/fxxkkit') : target
const root = fileURLToPath(new URL('..', import.meta.url))
const profile = await mkdtemp(path.join(tmpdir(), 'fxxkkit-smoke-'))
const args = ['--user-data-dir=' + profile]
const dev = target === '--dev'
if (dev) args.unshift(path.join(root, 'desktop/main.cjs'))
const env = { ...process.env, HOME: profile, APPDATA: profile, LOCALAPPDATA: profile }
delete env.ELECTRON_RUN_AS_NODE
const launch = () =>
  electron.launch({
    ...(dev ? {} : { executablePath: path.resolve(binary) }),
    cwd: root,
    args,
    env,
    // A cold launch of the packaged Intel build through Rosetta can exceed 20 s.
    timeout: 60000,
  })
let desktop
try {
  desktop = await launch()
  const dataDir = await desktop.evaluate(({ app }) => app.getPath('userData'))
  assert.equal(await realpath(dataDir), await realpath(profile))
  assert.equal(await desktop.evaluate(({ app }) => app.hasSingleInstanceLock()), true)
  assert.equal(await desktop.evaluate(({ app }) => app.isPackaged), !dev)
  if (!dev) assert.equal(await desktop.evaluate(({ app }) => app.getName()), 'fxxkkit')
  const page = await desktop.firstWindow({ timeout: 12000 })
  // Cold starts under Rosetta can delay the first render and input event.
  page.setDefaultTimeout(20000)
  // Electron's native close handler may already have dismissed Chromium's beforeunload dialog.
  page.on('dialog', (dialog) => dialog.dismiss().catch(() => {}))
  const button = (name) => page.getByRole('button', { name, exact: true })
  await page.locator('.quick-brand').getByText('fxxkkit', { exact: true }).waitFor()
  assert.match(await page.title(), /fxxkkit$/)
  await button('返回工作区').click()
  assert.match(page.url(), /^file:.*\/dist\/index\.html$/)
  assert.equal(await page.evaluate(() => typeof window.require), 'undefined')
  assert.equal(await page.evaluate(() => typeof window.process), 'undefined')

  // Intercept the chooser in the test window. Do not open real system dialogs.
  await page.evaluate(() => {
    document.addEventListener(
      'click',
      (event) => {
        if (!event.target.matches('input[type=file]')) return
        event.preventDefault()
        event.target.dataset.clicked = 'yes'
      },
      true,
    )
  })
  async function checkOpen(label) {
    await desktop.evaluate(({ Menu }) => Menu.getApplicationMenu().getMenuItemById('open-file').click())
    await page
      .locator('input[aria-label="' + label + '"][data-clicked=yes]')
      .waitFor({ state: 'attached' })
  }
  await checkOpen('在工作区打开文件')
  await button('极简模式').click()
  await checkOpen('在极简模式打开文件')
  const input = page.getByLabel('输入内容')
  await input.fill('{"test":123}')
  await button('执行').click()
  assert.deepEqual(JSON.parse(await page.getByLabel('处理结果').innerText()), { test: 123 })

  // Exercise the actual main-frame bridge, including cancellation and UTF-8 output.
  const filename = path.join(profile, '临时文档.md')
  await desktop.evaluate(({ dialog }, filename) => {
    let cancel = true
    dialog.showSaveDialog = async () => {
      const canceled = cancel
      cancel = false
      return { canceled, filePath: canceled ? '' : filename }
    }
  }, filename)
  const content = '# 订单记录\r\n\r\n示例 ✨'
  const save = () => page.evaluate((text) => window.fxxkkit.saveMarkdown('临时文档.md', text), content)
  assert.equal(await save(), false)
  assert.equal(await save(), true)
  assert.equal(await readFile(filename, 'utf8'), content)

  const prompt = await desktop.evaluate(({ BrowserWindow, dialog }) => {
    return new Promise((resolve) => {
      const timer = setTimeout(() => resolve(''), 3000)
      dialog.showMessageBoxSync = (_, options) => {
        clearTimeout(timer)
        resolve(options.message)
        return 0
      }
      BrowserWindow.getAllWindows()[0].close()
    })
  })
  assert.match(prompt, /未保存/)
  assert.equal(page.isClosed(), false)
  // Exit the disposable app without running its unload hooks. Relaunch on the same local profile.
  await page.waitForTimeout(600)
  const closed = desktop.waitForEvent('close', { timeout: 12000 })
  await desktop.evaluate(({ app }) => {
    setImmediate(() => app.exit(0))
  })
  await closed
  desktop = await launch()
  const reopened = await desktop.firstWindow({ timeout: 12000 })
  reopened.on('dialog', (dialog) => dialog.dismiss().catch(() => {}))
  reopened.setDefaultTimeout(20000)
  await reopened.getByRole('button', { name: '恢复草稿' }).click()
  await reopened.getByRole('dialog').waitFor({ state: 'detached' })
  assert.equal(await reopened.getByLabel('输入内容').inputValue(), '{"test":123}')
  await reopened.getByRole('button', { name: '清空输入' }).click()
  const payload = JSON.stringify({ note: 'a'.repeat(3 * 1024 * 1024), id: 123 })
  await reopened.getByLabel('在极简模式打开文件').setInputFiles({
    name: 'desktop.json',
    mimeType: 'application/json',
    buffer: Buffer.from(payload),
  })
  await reopened.getByLabel('输入所在段').waitFor()
  await reopened.getByRole('button', { name: '执行', exact: true }).click()
  await reopened.getByLabel('输出所在段').waitFor()
  assert.ok((await reopened.getByLabel('处理结果').textContent()).startsWith('{\n  "note":'))
  await reopened.getByLabel('输入内容').waitFor()
  await reopened.getByRole('button', { name: '清空输入' }).click()
  console.log('桌面单实例、原生菜单、文档保存、退出确认、重启恢复与后台转换测试通过')
} finally {
  if (desktop) {
    await desktop
      .evaluate(({ dialog }) => {
        dialog.showMessageBoxSync = () => 1
      })
      .catch(() => {})
    await desktop.close().catch(() => {})
  }
  await rm(profile, { recursive: true, force: true })
}
