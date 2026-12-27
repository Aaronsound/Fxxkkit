import type { Branch } from './documentTree'
import { selectors, scalarKey } from './jsonPath'

function containsIdentity(object: Branch, key: string, identity: string): boolean {
  return !!object.children?.some((field) =>
    field.name === key && field.raw !== undefined && scalarKey(field.raw) === identity)
}

export function matches(root: Branch, search: string, embeddedOnly = false, literal = false) {
  if (!search) return
  const byPath = !literal && !root.xml && /^\$(?:$|\.|\[)/.test(search)
  // Accept the absolute XPath shown by the details pane as a literal address.
  // Other slash-prefixed text (URLs, file paths) still searches node values.
  const xpath = !literal && root.xml && (search === root.path || search.startsWith(root.path + '/'))
  const query = byPath || xpath ? '' : search.toLowerCase()
  const steps = byPath ? selectors(search) : undefined
  const hits: Branch[] = []
  const included = new Set<Branch>()
  let outerCount = 0
  let innerCount = 0
  function find(item: Branch, parentMatched: boolean, depth: number) {
    // The internal JSON root name is not a field. Its scalar value, a real
    // key named "root" and the actual XML document element remain searchable.
    const match = byPath ? depth === steps?.length : xpath ? item.path === search :
      ((item !== root || !!root.xml) && item.name.toLowerCase().includes(query)) ||
      (!item.children && item.value.toLowerCase().includes(query))
    // An encoded JSON string has its own root. Count matching relative
    // paths separately, never implicitly navigate into a different document.
    if (match && byPath) {
      if (item.inner) innerCount++
      else outerCount++
    }
    const hit = match && (!byPath || !!item.inner === embeddedOnly)
    if (hit) hits.push(item)
    // Keep ancestors of each match and all children of a matching object.
    let keep = hit || parentMatched
    const type = item.embedded || item.type
    // Copied paths inside encoded JSON are relative to that string's own root.
    const level = item.embedded ? 0 : depth
    const step = steps?.[level]
    for (const child of item.children ?? []) {
      const matched = step === '*' || (step?.parent === 'Match'
        ? type === 'Array' && child.type === 'Object' && containsIdentity(child, step.key, step.identity)
        : step?.parent === type && step?.key === child.name)
      if (find(child, hit || parentMatched, matched ? level + 1 : -1)) keep = true
    }
    if (keep) included.add(item)
    return keep
  }
  if (!byPath || steps) find(root, false, 0)
  const empty = xpath ? '没有匹配的 XPath' : !byPath ? '没有匹配的键名或值' :
    !steps ? '请输入有效的 JSONPath，如 $.items[0].id' :
    embeddedOnly ? '内嵌 JSON 中没有匹配的路径' :
    innerCount ? '当前文档无匹配，可切换到「内嵌 JSON」查看' : '没有匹配的 JSONPath'
  return { included, hits, query, empty, outerCount, innerCount, pathSearch: byPath || !!xpath }
}
