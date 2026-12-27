import assert from 'node:assert/strict'
import { chromium } from 'playwright-core'

const browser = await chromium.launch(
  process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : { channel: 'chrome' },
)
const errors = []
try {
  for (const quick of [true, false]) {
    const page = await browser.newPage()
    page.on('pageerror', e => errors.push(e.message))
    page.setDefaultTimeout(6000)
    await page.context().setOffline(true)
    await page.goto(new URL('../dist/index.html', import.meta.url).href)
    const button = name => page.getByRole('button', { name, exact: true })
    const click = name => button(name).click()
    const payload = JSON.stringify({status:'inner',onlyInner:true,rows:[{id:1}]})
    const log = JSON.stringify({status:'log'})
    const value = { payload, log, status:'outer', rows:[{id:2}] }
    const original = JSON.stringify(value)
    const input = page.getByLabel('输入内容', { exact: true })
    if (quick) {
      await input.fill(original)
      await input.press('Enter')
    } else {
      await click('返回工作区')
      await page.getByLabel('在工作区打开文件').setInputFiles({
        name:'response.json', mimeType:'application/json', buffer:Buffer.from(original),
      })
    }
    await click('树形')
    const tree = page.locator('.tree:visible')
    const current = tree.locator('.tree-line[aria-current=true]')
    const hit = s => current.getByText(s, {exact:true}).waitFor()
    const count = text => tree.getByRole('status').getByText(text, {exact:true}).waitFor()
    const search = tree.getByRole('textbox')
    const edit = async (from, to) => {
      await current.click({button:'right'})
      await click('编辑节点值')
      const field = page.getByRole('textbox',{name:'节点值'})
      assert.equal(await field.inputValue(), JSON.stringify(from))
      await field.fill(JSON.stringify(to))
      await click('应用修改')
      await hit(JSON.stringify(to))
    }
    const read = () => quick ? input.inputValue() : page.locator('.input-pane:visible .cm-content').textContent()

    await search.fill('$.status')
    await hit('"outer"')
    await count('1/1')
    assert.equal(await button('当前文档').getAttribute('aria-pressed'), 'true')
    assert.equal(await tree.getByText('"inner"').count(), 0)
    await edit('outer', 'paid')
    assert.equal(await read(), JSON.stringify({...value,status:'paid'}))
    await click('内嵌 JSON')
    await count('1/2')
    await hit('"inner"')
    await click('下一个匹配')
    await hit('"log"')
    await edit('log','ok')
    assert.equal(await read(), JSON.stringify({...value,log:JSON.stringify({status:'ok'}),status:'paid'}))
    await click('当前文档')
    await hit('"paid"')
    await search.fill('$.onlyInner')
    await count('0')
    assert.equal(await current.count(),0)
    await click('内嵌 JSON')
    await hit('true')
    await search.fill('$.rows[*].id')
    await hit('2')
    await count('1/1')
    await click('内嵌 JSON')
    await hit('1')
    await search.fill('status')
    await count('1/3')
    assert.equal(await button('内嵌 JSON').count(),0)
    await search.press('Escape')
    await search.fill('$.status')
    await hit('"paid"')
    await page.close()
  }
  assert.deepEqual(errors, [])
  console.log('双模式 JSONPath 默认根路径、内嵌路径独立搜索、定位及编辑互不影响测试通过')
} finally {
  await browser.close()
}
