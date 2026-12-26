import type { Branch } from './documentTree'

type Step = { key: string; parent: 'Array' | 'Object' } | '*'

// Parse child selectors only. Never evaluate a path as code or a regular expression.
function selectors(path: string): Step[] | undefined {
  const steps: Step[] = []
  const token = /\.(\*|[\p{L}_$][\p{L}\p{N}_$]*)|\[\s*(\*|0|[1-9]\d*|"(?:[^"\\]|\\.)*"|'(?:[^'\\]|\\.)*')\s*\]/uy
  token.lastIndex = 1
  while (token.lastIndex < path.length) {
    const match = token.exec(path)
    if (!match) return
    const [, dot, bracket] = match
    if (dot === '*' || bracket === '*') steps.push('*')
    else if (dot) steps.push({ key: dot, parent: 'Object' })
    else if (/^\d/.test(bracket)) steps.push({ key: '[' + bracket + ']', parent: 'Array' })
    else {
      try {
        const quoted = bracket.startsWith("'")
          ? '"' + bracket.slice(1, -1).replace(/\\.|"/g, (c) => c === "\\'" ? "'" : c === '"' ? '\\"' : c) + '"'
          : bracket
        steps.push({ key: JSON.parse(quoted), parent: 'Object' })
      } catch {
        return
      }
    }
  }
  return steps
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
      const next = child.type === 'Range' ? level :
        step === '*' || (step?.parent === type && step?.key === child.name) ? level + 1 : -1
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
