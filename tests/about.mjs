import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { chromium } from 'playwright-core'

const { version, author, homepage } = JSON.parse(await readFile(new URL('../package.json', import.meta.url), 'utf8'))
const browser = await chromium.launch(
  process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : { channel: 'chrome' },
)
try {
  const page = await browser.newPage()
  await page.context().setOffline(true)
  page.setDefaultTimeout(6000)
  const errors = []
  page.on('pageerror', error => errors.push(error.message))
  await page.addInitScript(() => {
    Object.defineProperty(navigator, 'clipboard', { value: { writeText: async text => { window.copied = text } } })
  })
  await page.goto(new URL('../dist/index.html', import.meta.url).href)
  const button = name => page.getByRole('button', { name, exact: true })
  const group = page.getByRole('group', { name: '常用功能' })
  const menu = page.getByRole('menu', { name: '更多功能' })
  const more = button('更多功能')
  const dialog = page.getByRole('dialog', { name: '关于 Fxxkkit' })
  const input = page.getByLabel('输入内容', { exact: true })
  await input.fill('未执行的内容')
  await more.click()
  await menu.waitFor()
  await more.click()
  await menu.waitFor({ state: 'hidden' })
  await more.press('Enter')
  await menu.waitFor()
  await page.keyboard.press('Escape')
  assert.ok(await more.evaluate(node => node === document.activeElement))
  await more.press('Enter')
  await menu.waitFor()
  await page.keyboard.press('End')
  await page.keyboard.press('Enter')
  await dialog.waitFor()
  await dialog.getByText('v' + version, { exact: true }).waitFor()
  const meaning = dialog.getByRole('region', { name: '图标寓意' })
  assert.match(await meaning.innerText(), /f> 工具已就绪，等待你的下一条指令。/)
  assert.match(await meaning.innerText(), /f 代表 Fxxkkit.*> 取自命令行提示符/)
  await dialog.getByText(author.email, { exact: true }).waitFor()
  assert.ok((await dialog.innerText()).includes(author.name))
  const links = await dialog.getByRole('link').evaluateAll(nodes => nodes.map(node => node.href))
  assert.deepEqual(links, [author.url, homepage, homepage + '/releases', homepage + '/issues'])
  for (const [name, value] of [['复制邮箱', author.email], ['复制项目地址', homepage]]) {
    await button(name).click()
    assert.equal(await page.evaluate(() => window.copied), value)
  }
  await page.keyboard.press('Escape')
  assert.equal(await input.inputValue(), '未执行的内容')
  await button('返回工作区').click()
  await more.click()
  await menu.getByRole('menuitem', { name: '切换到深色' }).click()
  await page.setViewportSize({ width: 360, height: 640 })
  for (const target of ['极简模式', '返回工作区']) {
    assert.equal(await group.getByRole('button').count(), 4)
    await more.click()
    await menu.getByRole('menuitem', { name: '关于 Fxxkkit' }).click()
    assert.ok(await dialog.evaluate(el => el.scrollWidth <= el.clientWidth))
    await button('关闭').click()
    await button(target).click()
  }
  assert.deepEqual(errors, [])
  console.log('常用入口、更多菜单、键盘操作、关于信息、离线复制和窄屏切换测试通过')
} finally {
  await browser.close()
}
