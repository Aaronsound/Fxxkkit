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
assert.equal(csv('[{"__proto__":3, "\\u0061":2},{}]', false), '__proto__,a\n3,2\n,')

const names = '[{"name":"A"},{"name":""}]'
assert.equal(csv(names, false), 'name\nA\n""')
assert.deepEqual(JSON.parse(csv(csv(names, false), true)), JSON.parse(names))
assert.equal(csv('[{"x":null},{},{"x":""}]', false), 'x\n""\n""\n""')
assert.deepEqual(readCsv(csv('[{"x":null},{},{"x":""}]', false)).rows, [[''], [''], ['']])
assert.throws(() => csv('[{"status":"paid","status":"shipped"}]', false), /第 1 条记录.*"status".*重复/)
assert.throws(() => csv('[{},{"a":1,"\\u0061":2}]', false), /第 2 条记录.*"a".*重复/)
assert.throws(() => csv('[{"x":{"a":2}},{"x":[],"x":3}]', false), /第 2 条记录.*"x".*重复/)
assert.deepEqual(readCsv(csv('[{"x":{"x":1,"x":2}},{"x":3}]', false)).rows, [['{"x":1,"x":2}'], ['3']])
assert.throws(() => csv('[{"a":1},]', false), /JSON 格式错误/)
assert.throws(() => csv('[{"a":1},[]]', false), /JSON 对象数组/)
assert.throws(() => csv('[{}]', false), /没有可转换的字段/)
assert.deepEqual(JSON.parse(csv('a,b\n001,"x,y"', true)), [{ a: '001', b: 'x,y' }])

// Validate only field names that become headers, including late columns.
assert.throws(() => csv('[{"":1,"name":"A"}]', false), /第 1 条记录.*第 1 个字段名为空/)
assert.throws(() => csv('[{"id":1},{"id":2," \\t\\u3000":3}]', false), /第 2 条记录.*第 2 个字段名为空/)
assert.throws(() => csv('name, \nA,B', true), /首行填写列名/)
assert.deepEqual(readCsv(csv('[{"meta":{"":1,"10":2,"2":3}}]', false)).rows, [['{"":1,"10":2,"2":3}']])
assert.deepEqual(readCsv(csv('[{"\\uFEFFid":1,"id":2}]', false)).keys, ['\uFEFFid', 'id'])

// Compare the serialized text, since JS object enumeration itself reorders indices.
const mixed = '[{"name":"A","10":9007199254740993,"\\u0032":"02"},{"2":"b","0":"z","name":"B","01":"x"}]'
assert.equal(csv(mixed, false), 'name,10,2,0,01\nA,9007199254740993,02,,\nB,,b,z,x')
const ordered = 'name,10,2,0,01,__proto__\nA,9007199254740993,02,z,x,safe'
const orderedJson = csv(ordered, true)
assert.equal(orderedJson, [
  '[', '  {', '    "name": "A",', '    "10": "9007199254740993",', '    "2": "02",',
  '    "0": "z",', '    "01": "x",', '    "__proto__": "safe"', '  }', ']',
].join('\n'))
assert.equal(csv(orderedJson, false), ordered)
console.log('CSV 转换、表头校验、列顺序、空记录、重复字段与数字精度测试通过')
