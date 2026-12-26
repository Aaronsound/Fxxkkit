import { parser } from '@lezer/json'
import type { SyntaxNode } from '@lezer/common'
import { largeJson } from './largeTransforms'

export function propertyPath(key: string) {
  return /^[a-zA-Z_][a-zA-Z0-9_]*$/.test(key) ? '.' + key : '[' + JSON.stringify(key) + ']'
}

export type Change = { path: string; kind: '新增' | '删除' | '修改'; before?: string; after?: string }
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

function children({ node, source }: Node, path: string) {
  const values = new Map<string, Node>()
  for (let child = node.firstChild; child; child = child.nextSibling) {
    if (child.name === 'Property') {
      const key = propertyPath(JSON.parse(raw({ source, node: child.firstChild! })))
      if (values.has(key)) throw new Error('存在重复字段，请先检查 ' + path + key)
      values.set(key, { source, node: child.lastChild! })
    } else if (node.name === 'Array' && !['[', ']', ','].includes(child.name)) {
      values.set('[' + values.size + ']', { source, node: child })
    }
  }
  return values
}

export function compareJson(left: string, right: string) {
  const changes: Change[] = []
  function compare(path: string, a?: Node, b?: Node) {
    if (a && b && a.node.name === b.node.name) {
      const type = a.node.name
      if (type === 'Object' || type === 'Array') {
        const before = children(a, path)
        const after = children(b, path)
        for (const [key, value] of before) {
          compare(path + key, value, after.get(key))
          after.delete(key)
        }
        for (const [key, value] of after) compare(path + key, undefined, value)
        return
      }
      const first = raw(a)
      const second = raw(b)
      if (first === second) return
      if (type === 'String' && JSON.parse(first) === JSON.parse(second)) return
      if (type === 'Number' && decimal(first) === decimal(second)) return
    }
    changes.push({
      path,
      kind: !a ? '新增' : !b ? '删除' : '修改',
      before: a && raw(a),
      after: b && raw(b),
    })
  }
  compare('$', parse(left, '原始 JSON'), parse(right, '对比 JSON'))
  return changes
}
