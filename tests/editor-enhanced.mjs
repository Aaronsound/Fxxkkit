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
  // The same 64 KiB boundaries are used in the editor and preview. The
  // document has a long fenced literal, a closing fence followed by real
  // Markdown, a GFM table, a numbered list and an unclosed final fence.
  const ticks = '`'.repeat(3)
  const literal = '# 字面标题 ' + 'x'.repeat(75) + '\r\n'
  const order = '1. 清单条目 ' + 's'.repeat(80) + '\r\n'
  const row = '| 订单行 | ' + 't'.repeat(80) + ' |\r\n'
  const text = [
    '# 首页\r\n\r\n', ticks + 'md\r\n', literal.repeat(1040), ticks + '\r\n\r\n',
    '# 正常标题\r\n\r\n', ticks + 'inline' + ticks + '\r\n\r\n',
    '| 列名 | <img onerror="throw 123">内容 |\r\n| --- | ---: |\r\n', row.repeat(1050),
    '\r\n', order.repeat(1220), '\r\n~~~~md\r\n~~~\r\n', literal.repeat(940),
  ].join('')
  for (const quick of [false, true]) {
    const page = await browser.newPage()
    page.on('pageerror', (error) => errors.push(error.message))
    await page.context().setOffline(true)
    page.setDefaultTimeout(6500)
    await page.goto(new URL('../dist/index.html', import.meta.url).href)
    const button = (name) => page.getByRole('button', { name, exact: true })
    const input = page.getByRole('textbox', { name: quick ? '输入内容' : 'Markdown 源码' })
    const preview = page.getByLabel('Markdown 预览').filter({ visible: true })
    const where = page.getByLabel('文档所在段').filter({ visible: true })
    const open = page.getByLabel(quick ? '在极简模式打开文件' : '在工作区打开文件')
    if (!quick) await button('返回工作区').click()
    await open.setInputFiles(file('pages.md', text))
    await input.waitFor()
    if (quick) {
      await page.getByLabel('输入所在段').waitFor()
      await input.press('Enter')
    } else await button('预览').click()
    await where.waitFor()
    await button('文档下一段').click()
    await preview.getByRole('heading', { name: '正常标题', exact: true }).waitFor()
    assert.ok((await preview.locator('pre code').innerText()).includes('# 字面标题'))
    assert.equal(await preview.locator('h1').count(), 1)
    assert.equal(await input.isVisible(), quick)
    if (!quick) assert.equal(await button('预览').getAttribute('aria-pressed'), 'true')
    await button('文档下一段').click()
    await preview.locator('thead').getByText('列名').waitFor()
    assert.equal(await preview.locator('img').count(), 0)
    assert.ok(await preview.locator('tbody tr').count() > 0)
    const firstList = await preview.locator('ol li').count()
    assert.ok(firstList > 0)
    await button('文档下一段').click()
    assert.equal(await preview.locator('ol').getAttribute('start'), String(firstList + 1))
    const last = String(await where.locator('option').count() - 1)
    await where.selectOption(last)
    await preview.locator('pre code').waitFor()
    assert.equal(await preview.locator('h1').count(), 0)
    await where.selectOption('0')
    await preview.getByRole('heading', { name: '首页' }).waitFor()
    if (!quick) {
      await button('编辑').click()
      await button('文档下一段').click()
      assert.equal(await button('编辑').getAttribute('aria-pressed'), 'true')
      assert.equal(await preview.isVisible(), false)
      await button('分栏').click()
    } else {
      // A local edit shifts the cut. The source and preview still agree on it.
      await input.press('ControlOrMeta+Home')
      await input.evaluate(el => { el.focus(); el.setSelectionRange(0, 0) })
      await page.keyboard.insertText('前言'.repeat(140) + '\n')
      await page.locator('.quick-preview[aria-busy=false]').waitFor()
      await button('输入下一段').click()
      assert.equal(await where.inputValue(), '1')
      const body = (await input.inputValue()).split(ticks)[0].trim()
      assert.equal((await preview.locator('pre code').innerText()).trim(), body)
    }
    const pending = page.waitForEvent('download')
    await input.press('ControlOrMeta+s')
    const saved = await readFile(await (await pending).path(), 'utf8')
    assert.ok(saved === (quick ? '前言'.repeat(140) + '\r\n' : '') + text)
    if (quick) {
      await input.evaluate(el => { el.focus(); el.setSelectionRange(2, 8) })
      const start = await input.getAttribute('data-start')
      await button('清空输入').click()
      await button('撤销').click()
      await page.waitForFunction(() => document.activeElement.selectionEnd === 8)
      assert.equal(await input.getAttribute('data-start'), start)
      await where.waitFor()
      assert.equal(await where.inputValue(), '1')
    } else {
      const begin = ticks + 'text\n'
      const longLine = begin + 'x'.repeat(65536 - begin.length) + ticks + '\n# 仍是原文\n' + ticks +
        '\n# 正文\n' + ticks + '行内代码' + ticks + '\n\n' + '一行较长的正文\n'.repeat(35000)
      await open.setInputFiles(file('long.md', longLine))
      await page.locator('.md-status:visible').getByText('long.md').waitFor()
      await button('文档下一段').click()
      await preview.getByRole('heading', { name: '正文', exact: true }).waitFor()
      assert.equal(await preview.locator('pre code').innerText(), ticks + '\n# 仍是原文\n')
      await where.selectOption(String(await where.locator('option').count() - 1))
      assert.equal(await preview.locator('pre').count(), 0)
    }
    await page.close()
  }
  assert.deepEqual(errors, [])
  console.log('两种模式分栏滚动、查找替换、跨段匹配、长文档围栏与列表和表格、CRLF、不可见字符和字号快捷键测试通过')
} finally {
  await browser.close()
}
