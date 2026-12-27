import assert from 'node:assert/strict'
import { chromium } from 'playwright-core'

const browser = await chromium.launch(
  process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : { channel: 'chrome' },
)
try {
  for (const quick of [true, false]) {
    const page = await browser.newPage()
    page.setDefaultTimeout(7000)
    await page.context().setOffline(true)
    const errors = []
    page.on('pageerror', error => errors.push(error.message))
    await page.addInitScript(() => {
      window.fxxkkit = {
        async saveDocument(name, text) {
          window.saved = text
          return { name, handle: name }
        },
      }
    })
    await page.goto(new URL('../dist/index.html', import.meta.url).href)
    const button = name => page.getByRole('button', { name, exact: true })
    const area = page.getByRole('textbox', { name: quick ? '输入内容' : 'Markdown 源码', exact: true })
    const open = (name, text) => page.getByLabel(quick ? '在极简模式打开文件' : '在工作区打开文件')
      .setInputFiles({ name, mimeType: 'text/markdown', buffer: Buffer.from(text) })
    const select = text => area.evaluate((el, text) => {
      const start = el.value.indexOf(text)
      if (start < 0) throw new Error('找不到选区')
      el.focus()
      el.setSelectionRange(start, start + text.length, 'backward')
    }, text)
    const save = async expected => {
      await area.press('ControlOrMeta+s')
      assert.ok(await page.evaluate(expected => window.saved === expected, expected), '保存应保留原始换行和其他分段')
    }
    if (!quick) await button('返回工作区').click()
    const block = '```json\r\n{\n  "id": 42\r\n}\r\n```'
    const original = '说明  \r\n' + block + '\n正文\r\n'
    await open('sample.md', original)
    if (quick) {
      await button('选择操作').getByText('Markdown 预览').waitFor()
      await button('执行').click()
    }
    await page.locator('.md-render:visible pre').waitFor()
    const normal = original.replaceAll('\r\n', '\n')
    const bold = () => quick ? area.press('ControlOrMeta+b') : button('加粗').click()
    for (const word of ['json', 'id', '{\n  "id": 42\n}', '}\n``']) {
      await select(word)
      await bold()
      assert.equal(await area.inputValue(), normal)
    }
    await select('42')
    await area.press('ArrowLeft')
    await area.press('ControlOrMeta+i')
    assert.equal(await area.inputValue(), normal)
    await select(normal.slice(normal.indexOf('{')).trimEnd())
    await bold()
    assert.equal(await area.inputValue(), normal.replace('正文', '**正文**'))
    assert.equal(await area.evaluate(el => el.selectionDirection), 'backward')
    await save(original.replace('正文', '**正文**'))
    await bold()
    assert.equal(await area.inputValue(), normal)
    await select(normal.slice(0, normal.indexOf('42')))
    await area.press('ControlOrMeta+i')
    assert.equal(await area.inputValue(), normal.replace('说明', '*说明*'))
    await area.press('ControlOrMeta+z')
    assert.equal(await area.inputValue(), normal)
    await save(original)

    // The first visible tildes on page two continue a long line. The next
    // fence is too short, and a quoted marker is part of the code. Only
    // the longer standalone fence ends this block.
    const head = '~~~~json\r\n'
    const across = head + 'x'.repeat(65536 - head.length) +
      '~~~~\n~~~\r\n> ~~~~\n代码\n~~~~~\r\n段落\n~~~\n' + 'y'.repeat(200000) + '\n~~~'
    await open('paged.md', across)
    await page.getByLabel(quick ? '输入所在段' : '文档所在段', { exact: true })
      .filter({ visible: true }).selectOption('1')
    await select('代码\n~~~~~\n段落')
    await area.press('ControlOrMeta+i')
    assert.ok((await area.inputValue()).startsWith('~~~~\n~~~\n> ~~~~\n代码\n~~~~~\n*段落*'))
    await save(across.replace('段落', '*段落*'))
    await area.press('ControlOrMeta+i')
    await save(across)
    assert.deepEqual(errors, [])
    await page.close()
  }
  console.log('双模式 Markdown 跨代码围栏加粗和斜体、选区、撤销与分段全文保存测试通过')
} finally {
  await browser.close()
}
