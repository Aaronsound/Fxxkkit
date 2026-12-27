import { jsonDocument, type JsonRange } from './largeTransforms'
import { selectors, scalarKey } from './jsonPath'

export function propertyPath(key: string) {
  return /^[a-zA-Z_][a-zA-Z0-9_]*$/.test(key) ? '.' + key : '[' + JSON.stringify(key) + ']'
}

export type CompareOptions = {
  ignoreFields: string[]
  arrayMode: 'index' | 'unordered' | 'key'
  arrayKey: string
  arrayRules?: { path: string; key: string }[]
  differencesOnly: boolean
}

export type Location = { path: string; from: number; to: number }
export type Change = {
  path: string
  kind: '新增' | '删除' | '修改' | '相同'
  before?: string
  after?: string
  left?: Location
  right?: Location
}
type Node = { source: string; node: JsonRange; path: string }

function locate({ path, node }: Node): Location {
  return { path, from: node.from, to: node.to }
}

function parse(text: string, label: string): Node {
  try {
    // Offsets must address the textarea's actual LF-normalized text, not a
    // minified copy. Keep the width of any leading byte order mark.
    const source = text.replace(/\r\n?/g, '\n').replace(/^\s*\uFEFF/, (s) => ' '.repeat(s.length))
    return { source, node: jsonDocument(source), path: '$' }
  } catch (error) {
    throw new Error(label + ' · ' + (error instanceof Error ? error.message : '无法解析'))
  }
}

function raw(value: Pick<Node, 'source' | 'node'>) {
  return value.source.slice(value.node.from, value.node.to)
}

function fields({ node, source, path: actual }: Node, path: string) {
  const values = new Map<string, Node>()
  for (const { rawKey, node: child } of node.children()) {
    const key: string = JSON.parse(rawKey!)
    if (values.has(key)) throw new Error('存在重复字段，请先检查 ' + path + propertyPath(key))
    values.set(key, { source, node: child, path: actual + propertyPath(key) })
  }
  return values
}

function* elements({ node, source, path }: Node) {
  let index = 0
  for (const { node: child } of node.children())
    yield { source, node: child, path: path + '[' + index++ + ']' }
}

function scalar(value: Node) {
  return scalarKey(raw(value))
}

export function compareJson(left: string, right: string, options: Partial<CompareOptions> = {}) {
  const { ignoreFields, arrayMode = 'index', arrayKey = 'id', differencesOnly = true } = options
  const ignored = new Set(ignoreFields)
  const rules = new Map<string, string>()
  if (arrayMode === 'key') {
    for (const { path, key } of options.arrayRules ?? []) {
      const steps = path.startsWith('$') && selectors(path)
      if (!steps || steps.some((step) => step !== '*' && step.parent !== 'Object'))
        throw new Error('请输入数组路径，如 $.orders 或 $.orders[*].items，数组下标请用 [*]')
      const pattern = '$' + steps.map((step) => step === '*' ? '[*]' : propertyPath(step.key)).join('')
      if (rules.has(pattern)) throw new Error(pattern + ' 重复配置了匹配规则')
      if (!key) throw new Error('请填写 ' + pattern + ' 的匹配字段')
      if (ignored.has(key)) throw new Error(pattern + ' 的匹配字段不能同时设为忽略字段')
      rules.set(pattern, key)
    }
    if (!arrayKey && !rules.size) throw new Error('请填写用于匹配对象数组的字段名')
    if (ignored.has(arrayKey)) throw new Error('匹配字段不能同时设为忽略字段')
  }
  const unused = new Set(rules.keys())

  // Only normalize spelling and order for multiset matching. Display and export preserve
  // the original values, but omit ignored fields even inside a newly added object.
  function serialize(value: Node, path: string, canonical = false, pattern = path): string {
    const parts: string[] = []
    if (value.node.name === 'Object') {
      for (const [key, child] of fields(value, path)) {
        const segment = propertyPath(key)
        if (!ignored.has(key)) parts.push(JSON.stringify(key) + ':' + serialize(child, path + segment, canonical, pattern + segment))
      }
      if (canonical) parts.sort()
      return '{' + parts.join(',') + '}'
    }
    if (value.node.name === 'Array') {
      // A whole added/removed object can contain a configured array that was
      // never traversed pairwise. Validate it against the same rule.
      const key = rules.get(pattern)
      if (key) {
        unused.delete(pattern)
        for (const { item, at } of indexed(value, path, key)) parts.push(serialize(item, at, canonical, pattern + '[*]'))
      } else {
        for (const child of elements(value))
          parts.push(serialize(child, path + '[' + parts.length + ']', canonical, pattern + '[*]'))
      }
      if (canonical) parts.sort()
      return '[' + parts.join(',') + ']'
    }
    return canonical ? scalar(value) : raw(value)
  }

  function* indexed(value: Node, path: string, fieldName: string) {
    const seen = new Set<string>()
    let index = 0
    for (const item of elements(value)) {
      const at = path + '[' + index++ + ']'
      if (arrayMode === 'unordered') {
        yield { key: serialize(item, at, true), at, item }
      } else if (item.node.name === 'Object') {
        const field = fields(item, at).get(fieldName)
        const selector = propertyPath(fieldName)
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

  function hasKey(array: Node, field: string) {
    for (const item of elements(array)) {
      if (item.node.name === 'Object' && fields(item, item.path).has(field)) return true
    }
    return false
  }

  // Suspend a parent as soon as a child pair is ready. This keeps comparison
  // order without nesting two JS calls per array level or buffering all rows.
  type Pair = [path: string, a: Node | undefined, b: Node | undefined, pattern: string, nested: boolean]
  function* compareArrays(path: string, a: Node, b: Node, pattern: string, nested: boolean): Generator<Pair, number> {
    unused.delete(pattern)
    const field = rules.get(pattern) ?? arrayKey
    // A nested collection can have a different identity (e.g. orders vs.
    // line items). Only fall back if neither side uses the default key at all.
    // Explicit rules and partially missing keys remain strict.
    const byIndex = arrayMode === 'index' || (arrayMode === 'key' && (!field ||
      (nested && !rules.has(pattern) && !hasKey(a, field) && !hasKey(b, field))))
    const childPattern = pattern + '[*]'
    if (byIndex) {
      const before = elements(a)
      const after = elements(b)
      for (let i = 0; ; i++) {
        const first = before.next()
        const second = after.next()
        if (first.done && second.done) return i
        yield [path + '[' + i + ']', first.value ?? undefined, second.value ?? undefined, childPattern, true]
      }
    }
    // Use a bucket per identity, so duplicate values in unordered arrays count individually.
    const remaining = new Map<string, { at: string; item: Node }[]>()
    for (const entry of indexed(b, path, field)) {
      const bucket = remaining.get(entry.key)
      if (bucket) bucket.push(entry)
      else remaining.set(entry.key, [entry])
    }
    let size = 0
    for (const { key, at, item } of indexed(a, path, field)) {
      const match = remaining.get(key)?.pop()
      if (!match || arrayMode === 'key' || !differencesOnly) yield [at, item, match?.item, childPattern, true]
      size++
    }
    for (const bucket of remaining.values()) {
      for (const { at, item } of bucket) {
        yield [at, undefined, item, childPattern, true]
        size++
      }
    }
    return size
  }

  const changes: Change[] = []
  let resultSize = 0
  function* compare(path: string, a: Node | undefined, b: Node | undefined, pattern: string, nested: boolean): Generator<Pair> {
    let same = false
    if (a && b && a.node.name === b.node.name) {
      const type = a.node.name
      if (type === 'Object') {
        const before = fields(a, path)
        const after = fields(b, path)
        let empty = true
        for (const [key, value] of before) {
          if (ignored.has(key)) continue
          yield [path + propertyPath(key), value, after.get(key), pattern + propertyPath(key), nested]
          after.delete(key)
          empty = false
        }
        for (const [key, value] of after) {
          if (ignored.has(key)) continue
          yield [path + propertyPath(key), undefined, value, pattern + propertyPath(key), nested]
          empty = false
        }
        if (!empty) return
        same = true
      } else if (type === 'Array') {
        if (yield* compareArrays(path, a, b, pattern, nested)) return
        same = true
      } else same = raw(a) === raw(b) || scalar(a) === scalar(b)
    }
    if (same && differencesOnly) return
    const before = a && serialize(a, path, false, pattern)
    const after = b && serialize(b, path, false, pattern)
    // Account for row metadata and repeated paths before cloning the result to the UI.
    resultSize += 136 + path.length + (before?.length ?? 0) + (after?.length ?? 0) +
      (a?.path.length ?? 0) + (b?.path.length ?? 0)
    if (resultSize > 48 * 1024 * 1024) throw new Error('对比结果过大，请只显示差异或分段处理')
    changes.push({ path, kind: same ? '相同' : !a ? '新增' : !b ? '删除' : '修改', before, after,
      left: a && locate(a), right: b && locate(b) })
  }
  const stack = [compare('$', parse(left, '原始 JSON'), parse(right, '对比 JSON'), '$', false)]
  while (stack.length) {
    const next = stack[stack.length - 1].next()
    if (next.done) stack.pop()
    else stack.push(compare(...next.value))
  }
  if (unused.size) throw new Error('未找到数组 ' + unused.values().next().value + '，请检查路径和忽略字段')
  return changes
}
