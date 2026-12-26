// Run after npm run build. No system clipboard or personal browser profile is used.
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { readFile } from 'node:fs/promises'
import { chromium } from 'playwright-core'

const browser = await chromium.launch(
  process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : { channel: 'chrome' },
)
try {
  for (const [platform, mod] of [
    ['MacIntel', 'Meta'],
    ['Win32', 'Control'],
  ]) {
    const page = await browser.newPage()
    page.setDefaultTimeout(5000)
    await page.addInitScript(
      (value) => Object.defineProperty(navigator, 'platform', { value }),
      platform,
    )
    await page.goto(new URL('../dist/index.html', import.meta.url).href)
    await page.getByRole('button', { name: '返回工作区' }).click()
    const button = (name) => page.getByRole('button', { name, exact: true })
    const open = (name, data) =>
      page
        .getByLabel('在工作区打开文件')
        .setInputFiles({ name, mimeType: 'text/plain', buffer: Buffer.from(data) })

    await page.locator('.open-card b').getByText('哈希计算', { exact: true }).click()
    const raw = '甲\r\n乙'
    const digest = createHash('sha256').update(raw).digest('hex')
    await open('windows.txt', raw)
    const output = page.locator('.output-pane:visible .cm-content')
    await output.getByText(digest, { exact: true }).waitFor()
    const input = page.locator('.input-pane:visible .cm-content')
    await input.press(mod + '+Enter')
    await page.locator('.toast').filter({ hasText: '已完成处理' }).waitFor()
    assert.equal(await output.textContent(), digest)
    assert.deepEqual(await input.locator('.cm-line').allTextContents(), ['甲', '乙'])
    assert.equal(await page.locator('.draft-dot').count(), 0)
    await input.press('x')
    const edited = createHash('sha256')
      .update('x' + raw)
      .digest('hex')
    await output.getByText(edited, { exact: true }).waitFor()
    await input.press(mod + '+z')
    await output.getByText(digest, { exact: true }).waitFor()

    const markdown = '第一行\r\n第二行\r\n第三行'
    await open('windows.md', markdown)
    const area = page.getByLabel('Markdown 源码')
    const download = page.waitForEvent('download')
    await button('保存').click()
    assert.equal(await readFile(await (await download).path(), 'utf8'), markdown)
    await area.evaluate((el) => {
      el.focus()
      el.setSelectionRange(el.value.indexOf('第三行'), el.value.length)
    })
    await button('加粗').click()
    assert.equal(await area.inputValue(), '第一行\n第二行\n**第三行**')
    await page.locator('.opened-list .tool-row').first().click()
    await output.getByText(digest, { exact: true }).waitFor()
    await button('windows.md').click()
    assert.equal(await area.inputValue(), '第一行\n第二行\n**第三行**')
    await page.close()
  }
  console.log('工作区快捷键、CRLF 原文和 Markdown 选区测试通过')
} finally {
  await browser.close()
}
