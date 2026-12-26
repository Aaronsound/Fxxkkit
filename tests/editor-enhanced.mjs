import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { chromium } from 'playwright-core'

const browser = await chromium.launch(
  process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : { channel: 'chrome' },
)
const file = (name, text) => ({ name, mimeType: 'text/plain', buffer: Buffer.from(text) })
const errors = []
try {
  for (const quick of [true, false]) {
    const page = await browser.newPage()
    page.setDefaultTimeout(6500)
    page.on('pageerror', (error) => errors.push(error.message))
    const button = (name) => page.getByRole('button', { name, exact: true })
    const field = (name) => page.getByLabel(name, { exact: true })
    const source = field(quick ? '输入内容' : 'Markdown 源码')
    const preview = field('Markdown 预览')
    const open = quick ? page.locator('.quick-mode:visible').getByLabel('在极简模式打开文件') : field('在工作区打开文件')
    const save = async () => {
      const pending = page.waitForEvent('download')
      await source.press('ControlOrMeta+s')
      return readFile(await (await pending).path(), 'utf8')
    }
    await page.goto(new URL('../dist/index.html', import.meta.url).href)
    if (!quick) await button('返回工作区').click()
    const markdown = '# 收货记录\r\n\r\n订单\t待发货\r\n\r\n' + '## 收货人\r\n\r\n张三\r\n\r\n'.repeat(90) + '待发货'
    await open.setInputFiles(file('demo.md', markdown))
    await page.waitForFunction(() => Array.from(document.querySelectorAll('textarea')).some((el) => el.value.includes('收货记录')))
    if (quick) await source.press('Enter')
    await preview.waitFor()
    async function scroll(from, to, ratio) {
      await from.evaluate((el, p) => { el.scrollTop = (el.scrollHeight - el.clientHeight) * p }, ratio)
      await page.waitForFunction(([el, ratio]) =>
        Math.abs(el.scrollTop / (el.scrollHeight - el.clientHeight) - ratio) < 0.01, [await to.elementHandle(), ratio])
    }
    await scroll(source, preview, 0.45)
    await scroll(preview, source, 0.85)
    await source.press('ControlOrMeta+Shift+h')
    await field('查找内容').fill('待发货')
    await field('替换为').fill('已发货')
    await page.locator('.text-mirror mark').waitFor()
    await button('下一处').click()
    assert.ok(await source.evaluate((el) => el.scrollTop > el.scrollHeight * 0.8))
    await button('上一处').click()
    await button('替换').click()
    assert.equal((await source.inputValue()).split('待发货').length, 2)
    await button('全部替换').click()
    await button('关闭查找').click()
    await source.evaluate((el) => { el.focus(); el.setSelectionRange(el.value.length, el.value.length) })
    await source.press('x')
    const after = await save()
    assert.equal(after, markdown.replaceAll('待发货', '已发货') + 'x')
    await button('设置').click()
    await field('显示不可见字符').click()
    await page.keyboard.press('Escape')
    await page.locator('.text-mirror .tab').waitFor()
    await page.locator('.text-mirror .space').first().waitFor()
    await source.press('ControlOrMeta+=')
    assert.equal(await source.evaluate((el) => getComputedStyle(el).fontSize), '15px')
    await source.press('ControlOrMeta+0')
    assert.equal(await source.evaluate((el) => getComputedStyle(el).fontSize), '14px')
    assert.equal(await save(), after)
    if (!quick) {
      await open.setInputFiles(file('data.json', '{"n": 99}'))
      const input = page.locator('.input-pane:visible .cm-content')
      await input.locator('.cm-highlightSpace').first().waitFor()
      await input.press('ControlOrMeta+Shift+h')
      await field('查找内容').fill('99')
      await field('查找内容').press('End')
      await field('替换为').fill('123')
      await field('替换为').press('End')
      await button('全部替换').click()
      assert.equal(await input.textContent(), '{"n": 123}')
    } else {
      await button('设置').click()
      await field('显示不可见字符').click()
      await page.keyboard.press('Escape')
      await button('新建窗口').click()
      const large = 'A\r\n'.repeat(95000) + '在最后一段'
      await open.setInputFiles(file('large.md', large))
      await field('输入所在段').waitFor()
      await source.press('Control+h')
      await field('查找内容').fill('最后')
      await field('替换为').fill('末尾')
      await page.locator('.text-mirror mark').getByText('最后').waitFor()
      assert.ok(Number(await field('输入所在段').inputValue()) > 1)
      await button('替换').click()
      await button('关闭查找').click()
      assert.equal(await save(), large.replace('最后', '末尾'))
    }
    await page.close()
  }
  assert.deepEqual(errors, [])
  console.log('两种模式分栏滚动、查找替换、跨段匹配、CRLF、不可见字符和字号快捷键测试通过')
} finally {
  await browser.close()
}
