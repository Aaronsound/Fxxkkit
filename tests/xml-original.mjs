// Source-sensitive XML must behave identically in both tools and both views.
import assert from 'node:assert/strict'
import { chromium } from 'playwright-core'

const order = '<order><buyer>钱</buyer><seller>孙</seller></order>'
const data = '<![CDATA[  <id> &\n  ]]>'
const exact = "<ref code='&gt; >'><a/>&#10;<b></b></ref>"
const xml = '\uFEFF\n<?xml version="1.0"?><doc>\n  ' + order +
  '<name>  甲 &amp; 乙  </name><blank>   </blank><lines>\n \t</lines>' +
  '<zone xml:space="preserve"><inner>\n <a/>\n</inner>' +
  '<reset xml:space="default">\n <b/>\n</reset></zone>' +
  exact + '<p><b>甲</b> <i>乙</i></p><raw id=" 2 ">' + data + '</raw>' +
  '<names xmlns:t="urn:demo"><t:tag>值</t:tag></names>\n</doc>'
const browser = await chromium.launch(
  process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : { channel: 'chrome' },
)
try {
  for (const quick of [true, false]) {
    const page = await browser.newPage({ viewport: { width: 1350, height: 870 } })
    page.setDefaultTimeout(6500)
    const errors = []
    page.on('pageerror', error => errors.push(error.message))
    await page.context().setOffline(true)
    await page.addInitScript(() => Object.defineProperty(navigator, 'clipboard', {
      value: { writeText: async text => { window.copied = text } },
    }))
    await page.goto(new URL('../dist/index.html', import.meta.url).href)
    const button = name => page.getByRole('button', { name, exact: true })
    const click = name => button(name).click()
    const tree = page.locator('.xml-tree:visible')
    const details = tree.locator('.tree-details')
    const label = name => tree.locator('.tree-line b').getByText(name, { exact: true })
    const copy = async (name, target) => {
      await page.evaluate(() => { window.copied = undefined })
      if (target) await target.click({ button: 'right' })
      await click(name)
      return page.evaluate(() => window.copied)
    }
    if (!quick) await click('返回工作区')
    await page.getByLabel(quick ? '在极简模式打开文件' : '在工作区打开文件').setInputFiles({
      name: 'original.xml', mimeType: 'application/xml', buffer: Buffer.from(xml),
    })
    if (quick) {
      await button('选择操作').getByText('XML 格式化').waitFor()
      await click('执行')
    } else await page.locator('.output-pane:visible .valid').waitFor()
    await click('树形')
    await label('order').waitFor()
    assert.equal(await label('#text').count(), 0, '普通缩进应隐藏')
    await click('全部展开')
    const rows = await tree.locator('.tree-line b').allTextContents()
    assert.deepEqual(rows.slice(rows.indexOf('inner'), rows.indexOf('ref')),
      ['inner', '#text', 'a', '#text', 'reset', '@xml:space', 'b'])
    assert.equal(await copy('复制原始值', label('name')), '  甲 & 乙  ')
    assert.equal(await copy('复制原始值', label('blank')), '   ')
    assert.equal(await copy('复制原始值', label('lines')), '\n \t')
    assert.equal(await copy('复制原始值', label('#text').first()), '\n ')
    assert.equal(await copy('复制 XPath', label('#text').nth(1)), '/doc/zone/inner/text()[2]')
    assert.equal(await copy('复制原始值', label('#text').nth(2)), '\n')
    assert.equal(await copy('复制节点 XML', label('ref')), exact)
    assert.equal(await copy('复制节点 XML', label('t:tag')), '<t:tag xmlns:t="urn:demo">值</t:tag>')
    assert.equal(await copy('复制原始值', label('#text').last()), ' ')
    assert.equal(await copy('复制原始值', label('@id')), ' 2 ')
    assert.equal(await copy('复制原始值', label('#cdata-section')), '  <id> &\n  ')
    assert.equal(await copy('复制节点 XML', label('#cdata-section')), data)
    assert.equal(await copy('复制节点 XML', label('raw')), '<raw id=" 2 ">' + data + '</raw>')
    const check = async () => {
      assert.equal(await copy('复制原始值', label('order')), '钱孙')
      assert.equal(await copy('复制节点 XML', label('order')), order)
      assert.equal(await copy('复制 XPath', label('order')), '/doc/order')
      await details.getByText('/doc/order', { exact: true }).waitFor()
      await click('查看原始值')
      assert.equal(await details.locator('pre').textContent(), '钱孙')
      await click('收起原始值')
      assert.equal(await copy('复制详情值'), '钱孙')
      assert.equal(await copy('复制详情节点 XML'), order)
      assert.equal(await copy('复制详情路径'), '/doc/order')
    }
    await check()
    await click('代码')
    if (quick) {
      await click('选择操作')
      await page.getByRole('option', { name: 'XML 压缩', exact: true }).click()
    } else {
      await click('压缩')
      await page.locator('.toast').filter({ hasText: '已压缩' }).waitFor()
    }
    await click('树形')
    await check()
    assert.deepEqual(errors, [])
    await page.close()
  }
  console.log('双模式 XML 空白、xml:space 继承与重置、CDATA、原始值、节点 XML 和 XPath 测试通过')
} finally {
  await browser.close()
}
