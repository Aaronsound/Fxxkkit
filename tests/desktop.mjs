// node tests/desktop.mjs "/path/to/Fxxkkit.app" or "C:\path\to\Fxxkkit.exe"
import assert from 'node:assert/strict'
import { chmod, mkdtemp, readFile, realpath, rm, stat, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { _electron as electron } from 'playwright-core'

const target = process.argv[2] || process.env.FXXKKIT_EXECUTABLE || '--dev'
const binary = target.endsWith('.app') ? path.join(target, 'Contents/MacOS/Fxxkkit') : target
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
  if (!dev) assert.equal(await desktop.evaluate(({ app }) => app.getName()), 'Fxxkkit')
  const page = await desktop.firstWindow({ timeout: 12000 })
  // Cold starts under Rosetta can delay the first render and input event.
  page.setDefaultTimeout(20000)
  // Electron's native close handler may already have dismissed Chromium's beforeunload dialog.
  page.on('dialog', (dialog) => dialog.dismiss().catch(() => {}))
  const button = (name) => page.getByRole('button', { name, exact: true })
  await page.locator('.quick-brand').getByText('Fxxkkit', { exact: true }).waitFor()
  assert.match(await page.title(), /Fxxkkit$/)
  await desktop.evaluate(({ Menu }) => Menu.getApplicationMenu().getMenuItemById('about').click())
  const about = page.getByRole('dialog', { name: '关于 Fxxkkit', exact: true })
  await about.getByText('hanwalter@163.com', { exact: true }).waitFor()
  await page.keyboard.press('Escape')
  await about.waitFor({ state: 'hidden' })
  await button('返回工作区').click()
  assert.match(page.url(), /^file:.*\/dist\/index\.html$/)
  assert.equal(await page.evaluate(() => typeof window.require), 'undefined')
  assert.equal(await page.evaluate(() => typeof window.process), 'undefined')

  // These workers and grammars must run offline from inside app.asar.
  const card = name => page.locator('.open-card b').getByText(name, { exact: true }).click()
  await card('SQL 格式化')
  await page.locator('.output-pane:visible .valid').waitFor()
  await button('文本对比').click()
  await page.locator('.tc-summary').waitFor()
  await page.keyboard.press('Escape')
  await button('全部工具').click()
  await card('JWT 解析')
  const encode = obj => Buffer.from(JSON.stringify(obj)).toString('base64url')
  await page.getByLabel('JWT 内容').fill(encode({ alg: 'HS256' }) + '.' + encode({ sub: 'offline-demo' }) + '.ZGVtbw')
  await page.getByLabel('Payload JSON').getByText('"offline-demo"', { exact: true }).waitFor()
  await page.keyboard.press('Escape')

  // Simulate the OS signal without locking the machine running this test.
  await page.evaluate(() => {
    window.lockCount = 0
    window.stopLock = window.fxxkkit.onScreenLock(() => window.lockCount++)
  })
  await desktop.evaluate(({ powerMonitor }) => powerMonitor.emit('lock-screen'))
  await page.waitForFunction(() => window.lockCount === 1)
  await page.evaluate(() => {
    window.stopLock()
    window.fxxkkit.onScreenLock(() => { window.secondLock = true })
  })
  await desktop.evaluate(({ powerMonitor }) => powerMonitor.emit('lock-screen'))
  await page.waitForFunction(() => window.secondLock)
  assert.equal(await page.evaluate(() => window.lockCount), 1)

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
  await button('清空输入').click()
  await button('撤销').waitFor()
  await input.press('ControlOrMeta+z')
  assert.equal(await input.inputValue(), '{"test":123}')
  await input.press('ControlOrMeta+Shift+h')
  await page.getByLabel('查找内容').fill('123')
  await page.getByLabel('替换为').fill('456')
  await button('全部替换').click()
  await button('关闭查找').click()
  assert.equal(await input.inputValue(), '{"test":456}')
  async function editCommand(id, expected) {
    await desktop.evaluate(({ Menu }, id) => Menu.getApplicationMenu().getMenuItemById(id).click(), id)
    await page.waitForFunction(expected => document.querySelector('.composer textarea').value === expected, expected)
  }
  await editCommand('undo', '{"test":123}')
  await editCommand('redo', '{"test":456}')
  await input.press('ControlOrMeta+z')
  assert.equal(await input.inputValue(), '{"test":123}')
  await input.press('ControlOrMeta+w')
  await button('关闭窗口').waitFor()
  await button('取消').click()
  assert.equal(await input.inputValue(), '{"test":123}')
  await button('压缩').dblclick()
  await page.getByLabel('处理结果').getByText('{"test":123}', { exact: true }).waitFor()
  await button('将结果用作输入').click()
  await button('替换输入').click()
  await button('选择操作').getByText('JSON 格式化', { exact: true }).waitFor()
  await page.getByLabel('处理结果').getByText(/"test": 123/).waitFor()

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
  if (process.platform !== 'win32') {
    assert.equal((await stat(filename)).mode & 0o777, 0o600)
    await chmod(filename, 0o664)
  }

  const second = path.join(profile, '另存文档.md')
  await desktop.evaluate(({ dialog }, [first, second]) => {
    const choices = [first, second]
    dialog.showSaveDialog = async () => {
      const filePath = choices.shift()
      return { filePath, canceled: !filePath }
    }
  }, [filename, second])
  const write = (text, handle) => page.evaluate(([content, handle]) =>
    window.fxxkkit.saveDocument('新文档.md', content, handle), [text, handle])
  const target = await write('第一次')
  assert.equal(target.name, '临时文档.md')
  assert.ok(target.handle && !target.handle.includes(profile))
  if (process.platform !== 'win32') {
    assert.equal((await stat(filename)).mode & 0o777, 0o664)
    await chmod(filename, 0o640)
  }
  assert.deepEqual(await write('第二次', target.handle), target)
  if (process.platform !== 'win32') assert.equal((await stat(filename)).mode & 0o777, 0o640)
  const another = await write('副本')
  assert.equal(another.name, '另存文档.md')
  assert.notEqual(another.handle, target.handle)
  assert.equal(await readFile(filename, 'utf8'), '第二次')
  assert.equal(await readFile(second, 'utf8'), '副本')

  // Send concurrent requests to the actual main process, bypassing the editor queue.
  const concurrent = await page.evaluate(([a, b]) => Promise.all([
    window.fxxkkit.saveDocument(a.name, '修订一', a.handle),
    window.fxxkkit.saveDocument(b.name, '修改副本', b.handle),
    window.fxxkkit.saveDocument(a.name, '修订二', a.handle),
  ]), [target, another])
  assert.deepEqual(concurrent, [target, another, target])
  assert.equal(await readFile(filename, 'utf8'), '修订二')
  assert.equal(await readFile(second, 'utf8'), '修改副本')
  await writeFile(second, '外部编辑')
  assert.equal(await write('过期内容', another.handle), null)
  assert.equal(await readFile(second, 'utf8'), '外部编辑')

  // A picker returning an invalid extension fails only its own job.
  await desktop.evaluate(({ dialog }, filePath) => {
    dialog.showSaveDialog = async () => ({ canceled: false, filePath })
  }, path.join(profile, 'invalid.txt'))
  const afterFailure = await page.evaluate(({ name, handle }) => Promise.allSettled([
    window.fxxkkit.saveDocument('无效.md', '无效目标'),
    window.fxxkkit.saveDocument(name, '独立保存', handle),
  ]).then((results) => results.map((result) => result.status)), target)
  assert.deepEqual(afterFailure, ['rejected', 'fulfilled'])
  assert.equal(await readFile(filename, 'utf8'), '独立保存')

  // Test the main process deadline without waiting or accessing the real clipboard.
  await desktop.evaluate(({ clipboard }) => {
    let value = ''
    const schedule = globalThis.setTimeout
    globalThis.setTimeout = (run, delay, ...args) => {
      if (delay !== 15000) return schedule(run, delay, ...args)
      globalThis.expireClipboard = run
      return 0
    }
    const methods = {
      writeText: (text) => { value = text },
      readText: () => value,
      clear: () => { value = '' },
    }
    for (const [method, fn] of Object.entries(methods)) {
      clipboard[method] = fn
      if (clipboard[method] !== fn) throw new Error('无法模拟剪贴板')
    }
  })
  for (const changed of [true, false]) {
    await page.evaluate(() => window.fxxkkit.copyPassword('test-only', 15))
    const after = await desktop.evaluate(({ clipboard }, changed) => {
      if (changed) clipboard.writeText('other')
      globalThis.expireClipboard()
      return clipboard.readText()
    }, changed)
    assert.equal(after, changed ? 'other' : '')
  }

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
  // Opening a file within clear-undo now preserves the previous editor in
  // a hidden Activity. Only the active window owns this input and picker.
  const activeQuick = reopened.locator('.quick-mode[data-active="true"]:visible')
  const quickInput = activeQuick.getByLabel('输入内容')
  assert.equal(await quickInput.inputValue(), '{"test":123}')
  await reopened.getByRole('button', { name: '上一步', exact: true }).click()
  await reopened.getByRole('button', { name: '选择操作' }).getByText('JSON 压缩', { exact: true }).waitFor()
  await reopened.getByRole('button', { name: '清空输入' }).click()
  const payload = JSON.stringify({ note: 'a'.repeat(3 * 1024 * 1024), id: 123 })
  await activeQuick.getByLabel('在极简模式打开文件').setInputFiles({
    name: 'desktop.json',
    mimeType: 'application/json',
    buffer: Buffer.from(payload),
  })
  await activeQuick.getByLabel('输入所在段').waitFor()
  await reopened.getByRole('button', { name: '执行', exact: true }).click()
  await activeQuick.getByLabel('输出所在段').waitFor()
  assert.ok((await activeQuick.getByLabel('处理结果').textContent()).startsWith('{\n  "note":'))
  await quickInput.waitFor()
  await reopened.getByRole('button', { name: '清空输入' }).click()

  // A five-second undo restores only this document's approved destination.
  // A later external change must still trigger the normal native conflict check.
  const notePath = path.join(profile, 'quick-note.md')
  await desktop.evaluate(({ dialog }, filePath) => {
    globalThis.savePickers = []
    let conflict
    globalThis.confirmConflict = new Promise(resolve => { conflict = resolve })
    dialog.showSaveDialog = async (_, options) => {
      globalThis.savePickers.push(options.title)
      if (globalThis.savePickers.length > 1) conflict(options.title)
      return { canceled: globalThis.savePickers.length > 1, filePath }
    }
  }, notePath)
  await activeQuick.getByLabel('在极简模式打开文件').setInputFiles({
    name: 'note.md', mimeType: 'text/markdown', buffer: Buffer.from('# 日志'),
  })
  await reopened.locator('.md-render:visible').getByText('日志', { exact: true }).waitFor()
  assert.equal(await quickInput.inputValue(), '# 日志')
  await quickInput.press('ControlOrMeta+s')
  const confirmed = reopened.locator('.toast').getByText('已保存 quick-note.md', { exact: true })
  await confirmed.waitFor()
  assert.equal(await readFile(notePath, 'utf8'), '# 日志')
  await reopened.getByRole('button', { name: '清空输入' }).click()
  await reopened.getByRole('button', { name: '撤销', exact: true }).click()
  assert.equal(await quickInput.inputValue(), '# 日志')
  await quickInput.fill('# 修改后的日志')
  await confirmed.waitFor({ state: 'hidden' })
  await quickInput.press('ControlOrMeta+s')
  await confirmed.waitFor()
  assert.equal(await readFile(notePath, 'utf8'), '# 修改后的日志')
  assert.equal(await desktop.evaluate(() => globalThis.savePickers.length), 1)
  await reopened.getByRole('button', { name: '清空输入' }).click()
  await writeFile(notePath, '# 来自其他程序的编辑')
  await quickInput.press('ControlOrMeta+z')
  await quickInput.press('ControlOrMeta+s')
  assert.match(await desktop.evaluate(() => Promise.race([
    globalThis.confirmConflict, new Promise(resolve => setTimeout(() => resolve(''), 5000)),
  ])), /其他位置更改/)
  assert.equal(await readFile(notePath, 'utf8'), '# 来自其他程序的编辑')

  // Confirm two real writes to the same path, separated by an automatic
  // switch to JSON. Undo must compare with the second write on disk.
  await reopened.getByRole('button', { name: '清空输入' }).click()
  const historyPath = path.join(profile, 'history.md')
  await desktop.evaluate(({ dialog }, filePath) => {
    dialog.showSaveDialog = async () => ({ canceled: false, filePath })
  }, historyPath)
  const pasteSource = async (text, action) => {
    await quickInput.evaluate((el, text) => {
      el.focus()
      el.select()
      const clipboardData = new DataTransfer()
      clipboardData.setData('text/plain', text)
      el.dispatchEvent(new ClipboardEvent('paste', { clipboardData, bubbles: true, cancelable: true }))
    }, text)
    await reopened.getByRole('button', { name: '选择操作' }).getByText(action, { exact: true }).waitFor()
  }
  const historySaved = reopened.locator('.toast').getByText('已保存 history.md', { exact: true })
  await quickInput.fill('# 第一版')
  await quickInput.press('ControlOrMeta+s')
  await historySaved.waitFor()
  assert.equal(await readFile(historyPath, 'utf8'), '# 第一版')
  await pasteSource('{"id":2}', 'JSON 格式化')
  const revised = '# 第二版\n\n- 修订'
  await pasteSource(revised, 'Markdown 预览')
  await historySaved.waitFor({ state: 'hidden' })
  await quickInput.press('ControlOrMeta+s')
  await historySaved.waitFor()
  await quickInput.press('ControlOrMeta+z')
  await quickInput.press('ControlOrMeta+z')
  assert.equal(await quickInput.inputValue(), '# 第一版')
  assert.equal(await readFile(historyPath, 'utf8'), revised)
  await quickInput.press('ControlOrMeta+w')
  await reopened.getByRole('dialog').getByRole('button', { name: '取消' }).click()
  await quickInput.press('ControlOrMeta+Shift+z')
  await quickInput.press('ControlOrMeta+Shift+z')
  assert.equal(await quickInput.inputValue(), revised)

  // Hold the first picker open, then replace the sample in its sidebar slot.
  // Both real writes must go to their own files inside this disposable profile.
  const samplePath = path.join(profile, 'sample.md')
  const importedPath = path.join(profile, 'imported.md')
  await desktop.evaluate(({ dialog }, [samplePath, importedPath]) => {
    let started
    globalThis.firstPicker = new Promise(resolve => { started = resolve })
    dialog.showSaveDialog = () => {
      dialog.showSaveDialog = async () => ({ canceled: false, filePath: importedPath })
      return new Promise(resolve => {
        globalThis.acceptSample = () => resolve({ canceled: false, filePath: samplePath })
        started()
      })
    }
  }, [samplePath, importedPath])
  await reopened.getByRole('button', { name: '返回工作区', exact: true }).click()
  await reopened.locator('.open-card b').getByText('Markdown 编辑', { exact: true }).click()
  const source = reopened.getByRole('textbox', { name: 'Markdown 源码' })
  const sample = await source.inputValue()
  await source.press('ControlOrMeta+s')
  await desktop.evaluate(() => globalThis.firstPicker)
  await reopened.getByLabel('在工作区打开文件').setInputFiles({
    name: 'imported.md', mimeType: 'text/markdown', buffer: Buffer.from('# 第二份文档'),
  })
  await reopened.locator('.md-render:visible').getByText('第二份文档').waitFor()
  await desktop.evaluate(() => globalThis.acceptSample())
  await source.fill('# 编辑后的第二份文档')
  await source.press('ControlOrMeta+s')
  await reopened.locator('.toast').getByText('已保存 imported.md', { exact: true }).waitFor()
  assert.equal(await readFile(samplePath, 'utf8'), sample)
  assert.equal(await readFile(importedPath, 'utf8'), '# 编辑后的第二份文档')
  console.log('桌面单实例、原生菜单、文档保存与冲突保护、剪贴板定时清理、退出确认、重启恢复与后台转换测试通过')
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
