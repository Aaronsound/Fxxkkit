import assert from 'node:assert/strict'
import { chromium } from 'playwright-core'

const browser = await chromium.launch(
  process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : { channel: 'chrome' },
)
try {
  for (const quick of [true, false]) {
    const page = await browser.newPage()
    const errors = []
    const requests = []
    page.setDefaultTimeout(6000)
    await page.context().setOffline(true)
    page.on('pageerror', error => errors.push(error.message))
    page.on('request', request => {
      if (request.resourceType() === 'image' || /^https?:/.test(request.url())) requests.push(request.url())
    })
    await page.addInitScript(() => {
      window.fxxkkit = {
        async saveDocument(name, content) {
          window.saved = content
          return { name, handle: 'notes' }
        },
      }
    })
    await page.goto(new URL('../dist/index.html', import.meta.url).href)
    const button = name => page.getByRole('button', { name, exact: true })
    const source = page.getByRole('textbox', { name: quick ? '输入内容' : 'Markdown 源码' })
    const preview = page.locator('.md-render:visible')
    const open = (name, text) => page.getByLabel(quick ? '在极简模式打开文件' : '在工作区打开文件')
      .setInputFiles({ name, buffer: Buffer.from(text), mimeType: 'text/markdown' })
    const ignoresBold = async isComposing => {
      assert.equal(await source.evaluate((el, isComposing) => el.dispatchEvent(new KeyboardEvent('keydown', {
        key: 'b', code: 'KeyB', bubbles: true, cancelable: true, ctrlKey: true, isComposing,
      })), isComposing), true)
    }
    if (quick) await ignoresBold(false)
    if (!quick) await button('返回工作区').click()
    const sample = [
      '# 联调任务', '', '- [x] 核对支付状态', '- [ ] 验证退款', '', '- [X] **确认**订单',
      '', '![订单 *状态*](./images/order.png)', '', '![](https://images.example/demo.png)',
      '', '!["示例" & <b>图片</b>](https://images.example/escaped.png)',
      '', '<input type="checkbox"><img onerror="throw 1">', '',
    ].join('\r\n')
    await open('order.md', sample)
    await source.waitFor()
    if (quick) await button('执行').click()
    const tasks = preview.getByRole('checkbox')
    await tasks.first().waitFor()
    assert.deepEqual(await tasks.evaluateAll(els => els.map(el => el.ariaChecked)), ['true', 'false', 'true'])
    await tasks.first().click()
    assert.equal(await tasks.first().getAttribute('aria-checked'), 'false')
    assert.equal(await source.inputValue(), sample.replaceAll('\r\n', '\n').replace('[x]', '[ ]'))
    await tasks.first().click()
    assert.equal(await tasks.first().getAttribute('aria-checked'), 'true')
    assert.equal(await source.inputValue(), sample.replaceAll('\r\n', '\n'))
    assert.deepEqual(await preview.getByRole('img').allTextContents(),
      ['订单 状态', '图片未加载', '"示例" & <b>图片</b>'])
    assert.equal(await preview.locator('img,input,b').count(), 0)
    assert.doesNotMatch(await preview.innerHTML(), /images\.example|onerror/)
    assert.deepEqual(requests, [])
    await source.evaluate(el => { el.focus(); el.setSelectionRange(2, 6) })
    await ignoresBold(true)
    const normal = sample.replaceAll('\r\n', '\n')
    await source.press('ControlOrMeta+b')
    assert.equal(await source.inputValue(), normal.replace('联调任务', '**联调任务**'))
    await source.press('ControlOrMeta+b')
    assert.equal(await source.inputValue(), normal)
    await source.press('ControlOrMeta+i')
    assert.equal(await source.inputValue(), normal.replace('联调任务', '*联调任务*'))
    await source.press('x')
    assert.equal(await source.inputValue(), normal.replace('联调任务', '*x*'))
    await source.press('ControlOrMeta+z')
    assert.equal(await source.inputValue(), normal.replace('联调任务', '*联调任务*'))
    await source.press('ControlOrMeta+z')
    assert.equal(await source.inputValue(), normal)
    // Headings, blank paragraphs and task list markers are not inline text.
    const end = normal.indexOf('\n\n- [X]')
    await source.evaluate((el, end) => el.setSelectionRange(2, end), end)
    for (const [key, marker, tag] of [['b', '**', 'strong'], ['i', '*', 'em']]) {
      await source.press('ControlOrMeta+' + key)
      const words = ['联调任务', '核对支付状态', '验证退款']
      const expected = words.reduce((text, word) => text.replace(word, marker + word + marker), normal)
      assert.equal(await source.inputValue(), expected)
      await preview.locator(tag).filter({ hasText: '验证退款' }).waitFor()
      assert.deepEqual((await preview.locator(tag).allTextContents()).slice(0, 3), words)
      assert.equal(await tasks.count(), 3)
      await source.press('ControlOrMeta+' + key)
      assert.equal(await source.inputValue(), normal)
    }
    if (quick) {
      await button('清空输入').click()
      await button('撤销').waitFor()
      await ignoresBold(false)
      await source.press('ControlOrMeta+z')
      assert.equal(await source.inputValue(), normal)
    } else {
      const select = async (word, content) => {
        if (content) await source.fill(content)
        await source.evaluate((el, word) => {
          const start = el.value.indexOf(word)
          if (start < 0) throw new Error('找不到选区')
          el.focus()
          el.setSelectionRange(start, start + word.length)
        }, word)
      }
      const check = async (action, expected) => {
        if (action.startsWith('+')) await source.press('ControlOrMeta' + action)
        else await button(action).click()
        assert.equal(await source.inputValue(), expected)
      }
      const save = async expected => {
        await source.press('ControlOrMeta+s')
        assert.equal(await page.evaluate(() => window.saved), expected)
      }
      const original = '第一行\r\n# 标题\n末尾\r\n'
      await open('mixed.md', original)
      await preview.getByText('标题', { exact: true }).waitFor()
      await select('标题')
      await check('二级标题', '第一行\n## 标题\n末尾\n')
      await save(original.replace('# ', '## '))
      await check('二级标题', '第一行\n标题\n末尾\n')
      await save(original.replace('# ', ''))
      await check('+z', '第一行\n## 标题\n末尾\n')
      await check('+z', '第一行\n# 标题\n末尾\n')
      await save(original)

      await select('订单', '我的订单记录')
      await check('加粗', '我的**订单**记录')
      await check('加粗', '我的订单记录')
      await check('+i', '我的*订单*记录')
      await check('+b', '我的***订单***记录')
      await check('+i', '我的**订单**记录')
      await check('+b', '我的订单记录')
      await check('插入链接', '我的[订单](https://)记录')
      await check('插入链接', '我的订单记录')
      await select('**标题**', '**标题**')
      await check('加粗', '标题')
      await select('支付\n退款\n', '支付\n退款\n保留')
      await check('无序列表', '- 支付\n- 退款\n保留')
      await check('有序列表', '1. 支付\n2. 退款\n保留')
      await check('有序列表', '支付\n退款\n保留')
      await check('引用', '> 支付\n> 退款\n保留')
      await check('引用', '支付\n退款\n保留')

      const ticks = String.fromCharCode(96)
      const body = ['内容', ticks.repeat(3), '完整保留', ticks.repeat(5), '末尾'].join('\n')
      const fence = ticks.repeat(6)
      const wrapped = [fence, body, fence, ''].join('\n')
      await open('fence.md', (body + '\n').replaceAll('\n', '\r\n'))
      await page.locator('.md-status:visible').getByText('fence.md').waitFor()
      await select(body + '\n')
      await check('代码块', wrapped)
      assert.equal(await preview.locator('pre code').textContent(), body + '\n')
      await save(wrapped.replaceAll('\n', '\r\n'))
      await check('代码块', body + '\n')
      await check('+z', wrapped)
      await check('+Shift+z', body + '\n')
      await save((body + '\n').replaceAll('\n', '\r\n'))

      const inline = '开头\r\n我的订单记录\n末尾\r'
      const plain = inline.replace(/\r\n?/g, '\n')
      await open('inline.md', inline)
      await page.locator('.md-status:visible').getByText('inline.md').waitFor()
      const code = ['我的', ticks.repeat(3), '订单', ticks.repeat(3), '记录'].join('\n')
      await select('订单')
      await check('代码块', plain.replace('我的订单记录', code))
      await check('代码块', plain)
      await save(inline)
      // Unwrapping a pre-existing block leaves its surrounding breaks intact.
      await select('订单', code)
      await check('代码块', '我的\n订单\n记录')
      const paragraphs = '第一段  \n\n' + code + '\n\n第二段'
      await select(paragraphs, paragraphs)
      await check('加粗', '**第一段**  \n\n' + code.replace('我的', '**我的**').replace('记录', '**记录**') + '\n\n**第二段**')
      await check('加粗', paragraphs)

      const line = '订单明细和支付状态。'.repeat(10) + '\r\n\r\n'
      await open('long.md', line.repeat(3000))
      const segment = page.getByLabel('文档所在段').filter({ visible: true })
      await segment.selectOption('2')
      const frames = () => page.evaluate(() => new Promise(resolve =>
        requestAnimationFrame(() => requestAnimationFrame(() => resolve()))))
      const read = () => source.evaluate(el =>
        [el.selectionStart, el.selectionEnd, el.selectionDirection, el.scrollTop])
      await source.evaluate(el => {
        el.focus()
        el.setSelectionRange(26514, 26520, 'backward')
        el.scrollTop = (el.scrollHeight - el.clientHeight) * 0.41
      })
      await frames()
      const before = await read()
      assert.ok(before[3] > 0)
      for (const view of ['预览', '编辑']) {
        await button(view).click()
        await frames()
        assert.ok(await (view === '编辑' ? source : preview).evaluate(el => el.scrollTop > 0))
        await button('分栏').click()
        await frames()
        assert.equal(await segment.inputValue(), '2')
        const after = await read()
        assert.deepEqual(after.slice(0, 3), before.slice(0, 3))
        assert.ok(Math.abs(after[3] - before[3]) < 3)
        assert.ok(await preview.evaluate(el => el.scrollTop > 0))
      }
      // A search can open the source pane without a toolbar click. Keep
      // receiving subsequent characters in Find, never in the document.
      await button('预览').click()
      await page.keyboard.press('ControlOrMeta+f')
      const find = page.getByLabel('查找内容')
      await find.fill('订单')
      await source.waitFor()
      assert.equal(await find.evaluate(el => el === document.activeElement), true)
    }
    assert.deepEqual(errors, [])
    await page.close()
  }
  console.log('Markdown 格式切换、动态代码围栏、原始换行、撤销重做及两种模式的离线图片说明和任务状态测试通过')
} finally {
  await browser.close()
}
