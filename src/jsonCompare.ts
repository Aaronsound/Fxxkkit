import { parser } from '@lezer/json'
import type { SyntaxNode } from '@lezer/common'
import { largeJson } from './largeTransforms'

export function propertyPath(key: string) {
  return /^[a-zA-Z_][a-zA-Z0-9_]*$/.test(key) ? '.' + key : '[' + JSON.stringify(key) + ']'
}

export type CompareOptions = {
  ignoreFields: string[]
  arrayMode: 'index' | 'unordered' | 'key'
  arrayKey: string
  differencesOnly: boolean
}

export type Change = { path: string; kind: '新增' | '删除' | '修改' | '相同'; before?: string; after?: string }
type Node = { source: string; node: SyntaxNode }

function parse(text: string, label: string): Node {
  try {
    const source = largeJson(text, '')
    return { source, node: parser.parse(source).topNode.firstChild! }
  } catch (error) {
    throw new Error(label + ' · ' + (error instanceof Error ? error.message : '无法解析'))
  }
}

function raw(value: Node) {
  return value.source.slice(value.node.from, value.node.to)
}

// Preserve the exact decimal value, including integers outside the safe JS range.
function decimal(text: string) {
  const [base, power = '0'] = text.toLowerCase().split('e')
  const [whole, fraction = ''] = base.split('.')
  const digits = (whole.replace('-', '') + fraction).replace(/^0+/, '')
  if (!digits) return '0'
  const significant = digits.replace(/0+$/, '')
  const exponent = BigInt(power) + BigInt(digits.length - significant.length - fraction.length)
  return (whole.startsWith('-') ? '-' : '') + significant + 'e' + exponent
}

function fields({ node, source }: Node, path: string) {
  const values = new Map<string, Node>()
  for (let child = node.firstChild; child; child = child.nextSibling) {
    if (child.name !== 'Property') continue
    const key: string = JSON.parse(raw({ source, node: child.firstChild! }))
    if (values.has(key)) throw new Error('存在重复字段，请先检查 ' + path + propertyPath(key))
    values.set(key, { source, node: child.lastChild! })
  }
  return values
}

function* elements({ node, source }: Node) {
  for (let child = node.firstChild; child; child = child.nextSibling) {
    if (child.name !== '[' && child.name !== ']' && child.name !== ',') yield { source, node: child }
  }
}

function scalar(value: Node) {
  const text = raw(value)
  if (value.node.name === 'Number') return decimal(text)
  if (value.node.name === 'String') return JSON.stringify(JSON.parse(text))
  return text
}

export function compareJson(left: string, right: string, options: Partial<CompareOptions> = {}) {
  const { ignoreFields, arrayMode = 'index', arrayKey = 'id', differencesOnly = true } = options
  const ignored = new Set(ignoreFields)
  if (arrayMode === 'key') {
    if (!arrayKey) throw new Error('请填写用于匹配对象数组的字段名')
    if (ignored.has(arrayKey)) throw new Error('匹配字段不能同时设为忽略字段')
  }

  // Only normalize spelling and order for multiset matching. Display and export preserve
  // the original values, but omit ignored fields even inside a newly added object.
  function serialize(value: Node, path: string, canonical = false): string {
    const parts: string[] = []
    if (value.node.name === 'Object') {
      for (const [key, child] of fields(value, path)) {
        if (!ignored.has(key)) parts.push(JSON.stringify(key) + ':' + serialize(child, path + propertyPath(key), canonical))
      }
      if (canonical) parts.sort()
      return '{' + parts.join(',') + '}'
    }
    if (value.node.name === 'Array') {
      for (const child of elements(value)) parts.push(serialize(child, path + '[' + parts.length + ']', canonical))
      if (canonical) parts.sort()
      return '[' + parts.join(',') + ']'
    }
    return canonical ? scalar(value) : raw(value)
  }

  function* indexed(value: Node, path: string) {
    const seen = new Set<string>()
    let index = 0
    for (const item of elements(value)) {
      const at = path + '[' + index++ + ']'
      if (arrayMode === 'unordered') {
        yield { key: serialize(item, at, true), at, item }
      } else if (item.node.name === 'Object') {
        const field = fields(item, at).get(arrayKey)
        const selector = propertyPath(arrayKey)
        if (!field || !['String', 'Number', 'True', 'False'].includes(field.node.name))
          throw new Error(at + selector + ' 缺少有效的匹配值，请使用字符串、数字或布尔值')
        const key = scalar(field)
        if (seen.has(key)) throw new Error(at + selector + ' 匹配值重复，请选择唯一字段')
        seen.add(key)
        yield { key, at: path + '[?(@' + selector + '==' + raw(field) + ')]', item }
      } else {
        // Primitive arrays have no match field. Keep their normal positional comparison.
        yield { key: at, at, item }
      }
    }
  }

  function compareArrays(path: string, a: Node, b: Node) {
    if (arrayMode === 'index') {
      const before = elements(a)
      const after = elements(b)
      for (let i = 0; ; i++) {
        const first = before.next()
        const second = after.next()
        if (first.done && second.done) return i
        compare(path + '[' + i + ']', first.value ?? undefined, second.value ?? undefined)
      }
    }
    // Use a bucket per identity, so duplicate values in unordered arrays count individually.
    const remaining = new Map<string, { at: string; item: Node }[]>()
    for (const entry of indexed(b, path)) {
      const bucket = remaining.get(entry.key)
      if (bucket) bucket.push(entry)
      else remaining.set(entry.key, [entry])
    }
    let size = 0
    for (const { key, at, item } of indexed(a, path)) {
      const match = remaining.get(key)?.pop()
      if (!match || arrayMode === 'key' || !differencesOnly) compare(at, item, match?.item)
      size++
    }
    for (const bucket of remaining.values()) {
      for (const { at, item } of bucket) {
        compare(at, undefined, item)
        size++
      }
    }
    return size
  }

  const changes: Change[] = []
  let resultSize = 0
  function compare(path: string, a?: Node, b?: Node) {
    let same = false
    if (a && b && a.node.name === b.node.name) {
      const type = a.node.name
      if (type === 'Object') {
        const before = fields(a, path)
        const after = fields(b, path)
        let empty = true
        for (const [key, value] of before) {
          if (ignored.has(key)) continue
          compare(path + propertyPath(key), value, after.get(key))
          after.delete(key)
          empty = false
        }
        for (const [key, value] of after) {
          if (ignored.has(key)) continue
          compare(path + propertyPath(key), undefined, value)
          empty = false
        }
        if (!empty) return
        same = true
      } else if (type === 'Array') {
        if (compareArrays(path, a, b)) return
        same = true
      } else same = raw(a) === raw(b) || scalar(a) === scalar(b)
    }
    if (same && differencesOnly) return
    const before = a && serialize(a, path)
    const after = b && serialize(b, path)
    // Account for row metadata and repeated paths before cloning the result to the UI.
    resultSize += 80 + path.length + (before?.length ?? 0) + (after?.length ?? 0)
    if (resultSize > 48 * 1024 * 1024) throw new Error('对比结果过大，请只显示差异或分段处理')
    changes.push({ path, kind: same ? '相同' : !a ? '新增' : !b ? '删除' : '修改', before, after })
  }
  compare('$', parse(left, '原始 JSON'), parse(right, '对比 JSON'))
  return changes
}
