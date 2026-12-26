import type { Branch } from './documentTree'
import { selectors, scalarKey } from './jsonPath'

function containsIdentity(object: Branch, key: string, identity: string): boolean {
  return !!object.children?.some((field) => field.type === 'Range'
    ? containsIdentity(field, key, identity)
    : field.name === key && field.raw !== undefined && scalarKey(field.raw) === identity)
}

export function matches(root: Branch, search: string) {
  if (!search) return
  const byPath = !root.xml && /^\$(?:$|\.|\[)/.test(search)
  const query = byPath ? '' : search.toLowerCase()
  const steps = byPath ? selectors(search) : undefined
  const hits: Branch[] = []
  const included = new Set<Branch>()
  function find(item: Branch, parentMatched: boolean, depth: number, parent?: string) {
    const hit = item.type !== 'Range' && (byPath ? depth === steps?.length :
      item.name.toLowerCase().includes(query) || (!item.children && item.value.toLowerCase().includes(query)))
    if (hit) hits.push(item)
    // Keep ancestors of each match and all children of a matching object.
    let keep = hit || parentMatched
    const type = item.embedded || (item.type === 'Range' ? parent : item.type)
    // Copied paths inside encoded JSON are relative to that string's own root.
    const level = item.embedded ? 0 : depth
    const step = steps?.[level]
    for (const child of item.children ?? []) {
      const matched = step === '*' || (step?.parent === 'Match'
        ? type === 'Array' && child.type === 'Object' && containsIdentity(child, step.key, step.identity)
        : step?.parent === type && step?.key === child.name)
      const next = child.type === 'Range' ? level : matched ? level + 1 : -1
      if (find(child, hit || parentMatched, next, type)) keep = true
    }
    if (keep) included.add(item)
    return keep
  }
  if (!byPath || steps) find(root, false, 0)
  const empty = !byPath ? '没有匹配的键名或值' :
    steps ? '没有匹配的 JSONPath' : '请输入有效的 JSONPath，如 $.items[0].id'
  return { included, hits, query, empty }
}
