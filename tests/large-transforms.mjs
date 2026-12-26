// No DOM available here, just as in the web worker. Pass --full to exercise 20 MiB.
import assert from 'node:assert/strict'
import { largeJson, largeXml } from '../src/largeTransforms.ts'

const raw = '{"id":9007199254740993,"id":-1.2300E+24,"text":"a, \\"{}\\n\\u4E2D","v":[true,{},[],null]}'
const pretty = largeJson(' \uFEFF' + raw + '\r\n', '  ')
assert.match(pretty, /"id": 9007199254740993,\n  "id": -1.2300E\+24/)
assert.equal(largeJson(pretty, ''), raw)
assert.equal(largeJson(' { "a": [false, -0] }', '\t'), '{\n\t"a": [\n\t\tfalse,\n\t\t-0\n\t]\n}')
assert.equal(largeJson('"\\uD834\\uDD1E"', ''), '"\\uD834\\uDD1E"')
assert.throws(() => largeJson('[\r\n  12,\r\n  ]', '  '), /第 3 行，第 3 列/)
for (const invalid of [
  '',
  '[',
  '[1,]',
  '{"a":1,}',
  'true false',
  '00',
  '1.',
  '2e-',
  '"\\x"',
  '"\\u12"',
  '"\\',
  '"bad\n"',
  '{a:1}',
  '{"a"}',
  '{"key":}',
  '[1}',
  '[[],[]',
  '{"key":"value"}[]',
]) {
  assert.throws(() => largeJson(invalid, ''), /JSON 格式错误/, invalid)
}

const declaration = '<?xml version="1.0"?>'
const segments = [
  '<!-- 属性中有 > 和注释中的 < -->',
  '<a:tag lang="zh" label="&gt; >">🙂 &amp; 你好</a:tag>',
  '<line>    </line>',
  '<empty></empty>',
  '<p><b>粗体</b> <i/> 之后的正文</p>',
  '<p><![CDATA[<tag>  \n]]> <other/></p>',
  '<p xml:space="preserve">  <q><c/></q> \n <r/> </p>',
  '<?note body?>',
]
const root = '<root xmlns:a="urn:demo">'
const compact = declaration + root + segments.join('') + '</root>'
const formatted = declaration + '\n' + root + '\n  ' + segments.join('\n  ') + '\n</root>'
assert.equal(largeXml('\uFEFF\r\n' + compact, '  '), formatted)
assert.equal(largeXml(formatted, ''), compact)
assert.equal(largeXml('<d><a><b/></a></d>', '\t'), '<d>\n\t<a>\n\t\t<b/>\n\t</a>\n</d>')
assert.equal(largeXml('<!DOCTYPE a>\r\n<a/>', ''), '<!DOCTYPE a><a/>')
// Inline gaps and character references carry content, unlike surrounding indentation.
for (const gap of [' ', '  ', '\t', '&#32;', '&#x20;', '&#10;', '\n&#x20;\n', ' &amp; ', '<![CDATA[ ]]>']) {
  const inline = '<p><b>A</b>' + gap + '<i>B</i></p>'
  const input = '<doc>\r\n\t' + inline + '\r\n\t<next/>\r\n</doc>'
  const pretty = '<doc>\n  ' + inline + '\n  <next/>\n</doc>'
  assert.equal(largeXml(input, '  '), pretty)
  assert.equal(largeXml(pretty, ''), '<doc>' + inline + '<next/></doc>')
}
assert.throws(() => largeXml('<r>\r\n  <item>🙂</items>\r\n</r>', ''), /第 2 行，第 18 列/)
for (const invalid of ['<r><x></r>', '<x/><z/>', '<s a="1" a="2"/>', '<r>&unknown;</r>', '<x:a/>']) {
  assert.throws(() => largeXml(invalid, ''), /XML 格式错误/, invalid)
}
assert.throws(() => largeJson('['.repeat(1025) + ']'.repeat(1025), '  '), /嵌套/)
assert.throws(() => largeXml('<a>'.repeat(1025) + '</a>'.repeat(1025), '  '), /嵌套/)
assert.throws(
  () => largeJson('['.repeat(1024) + '1,'.repeat(13000) + '0' + ']'.repeat(1024), '    '),
  /过大/,
)

const size = (process.argv.includes('--full') ? 20 : 3) * 1024 * 1024
for (const [run, start, row, end] of [
  [largeJson, '[', raw + ',', '{}]'],
  [largeXml, '<rows>', '<row id="901"><p><b>A</b> <i>B</i></p><p><b>A</b>&#32;<i>B</i></p></row>', '</rows>'],
]) {
  const data = start + row.repeat(Math.floor((size - start.length - end.length) / row.length)) + end
  const formatted = run(data, '  ')
  assert.ok(run(formatted, '') === data)
}
console.log('大文件 JSON、XML 格式化、压缩与边界测试通过')
