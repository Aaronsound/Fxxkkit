// Run with Node.js 22.18+ using node tests/csv.mjs.
import assert from 'node:assert/strict'
import { csv, readCsv } from '../src/transforms.ts'

const source = String.raw`[
  {
    "id": 9007199254740993, "amount": 123456789.012345678901234500, "rate": -5.60E-8,
    "meta": { "order": 12345678901234567890, "items": [null, true, 1e500, "a, \"b\""] },
    "values": [ { "n": -0 }, " { } [ ] : , ", 0.0000000000000000001 ],
    "note": "正文,\n\"001\"", "active": false, "empty": null
  },
  { "id": "0012", "active": true, "extra": "text" }
]`
const result = csv('\uFEFF' + source, false)
assert.deepEqual(readCsv(result), {
  keys: ['id', 'amount', 'rate', 'meta', 'values', 'note', 'active', 'empty', 'extra'],
  rows: [
    [
      '9007199254740993',
      '123456789.012345678901234500',
      '-5.60E-8',
      String.raw`{"order":12345678901234567890,"items":[null,true,1e500,"a, \"b\""]}`,
      '[{"n":-0}," { } [ ] : , ",0.0000000000000000001]',
      '正文,\n"001"',
      'false',
      '',
      '',
    ],
    ['0012', '', '', '', '', '', 'true', '', 'text'],
  ],
})

assert.equal(csv('[{"name":"Alice","age":42},{"name":"Bob"}]', false), 'name,age\nAlice,42\nBob,')
assert.equal(csv('[{"a,b":"say \\"yes\\"","empty":null}]', false), '"a,b",empty\n"say ""yes""",')
assert.equal(csv('[{"__proto__":3, "a":1, "\\u0061":2},{}]', false), '__proto__,a\n3,2\n,')
assert.throws(() => csv('[{"a":1},]', false), /JSON 格式错误/)
assert.throws(() => csv('[{"a":1},[]]', false), /JSON 对象数组/)
assert.throws(() => csv('[{}]', false), /没有可转换的字段/)
assert.deepEqual(JSON.parse(csv('a,b\n001,"x,y"', true)), [{ a: '001', b: 'x,y' }])
console.log('CSV 转换与数字精度测试通过')
