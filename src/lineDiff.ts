import { diffArrays, diffChars, type Change } from 'diff'

export type TextComparison = { left: string; right: string; ignoreSpaces: boolean }
type Part = { value: string; changed: boolean }
type Line = { number: number; text: string; parts?: Part[] }
export type TextRow = { left?: Line; right?: Line; kind: '新增' | '删除' | '修改' | '相同'; group?: number }

function lines(text: string) {
  if (!text) return []
  // Editor line endings are normalized, but a final newline remains visible.
  const values = text.split(/\r\n?|\n/, 50001)
  if (values.length > 50000) throw new Error('每侧最多对比 5 万行，请分段处理')
  return values
}

function lineParts(text: string, key: string, parts: Change[], mark: 'added' | 'removed'): Part[] {
  if (text === key) return parts.map(part => ({ value: part.value, changed: part[mark] }))
  // diffChars counts Unicode code points. Ignored whitespace stays in the
  // source but consumes no position in the normalized diff.
  const flags = parts.flatMap(part => Array<boolean>(part.count).fill(part[mark]))
  const result: Part[] = []
  let index = 0
  for (const value of text) {
    const changed = !/\s/u.test(value) && flags[index++]
    const last = result.at(-1)
    if (last?.changed === changed) last.value += value
    else result.push({ value, changed })
  }
  return result
}

export function compareText({ left, right, ignoreSpaces }: TextComparison) {
  const before = lines(left)
  const after = lines(right)
  // Compare normalized keys only. Rendering and copying always use the source.
  const keys = (values: string[]) => ignoreSpaces ? values.map(value => value.replace(/\s+/gu, '')) : values
  const beforeKeys = keys(before)
  const afterKeys = keys(after)
  const changes = diffArrays(beforeKeys, afterKeys, { timeout: 1800, maxEditLength: 6000 })
  if (!changes) throw new Error('两份文本的差异过多，请分段对比')
  const rows: TextRow[] = []
  const groups: number[] = []
  const counts = { 新增: 0, 删除: 0, 修改: 0 }
  let a = 0
  let b = 0
  let charBudget = 100000
  const nextLeft = (): Line => ({ text: before[a], number: ++a })
  const nextRight = (): Line => ({ text: after[b], number: ++b })
  for (let i = 0; i < changes.length;) {
    const part = changes[i]
    if (!part.removed && !part.added) {
      for (let n = 0; n < part.count; n++) rows.push({ left: nextLeft(), right: nextRight(), kind: '相同' })
      i++
      continue
    }
    // Pair the removed and inserted runs within ONE contiguous change only.
    // Unpaired lines get a blank opposite cell, never a fabricated line number.
    let removed = 0
    let added = 0
    while (i < changes.length && (changes[i].removed || changes[i].added)) {
      const change = changes[i++]
      if (change.removed) removed += change.count
      else added += change.count
    }
    const group = groups.length
    groups.push(rows.length)
    for (let n = 0; n < Math.max(added, removed); n++) {
      const left = n < removed ? nextLeft() : undefined
      const right = n < added ? nextRight() : undefined
      const kind = !left ? '新增' : !right ? '删除' : '修改'
      if (left && right) {
        const size = left.text.length + right.text.length
        if (size <= Math.min(2048, charBudget)) {
          charBudget -= size
          const leftKey = beforeKeys[left.number - 1]
          const rightKey = afterKeys[right.number - 1]
          const parts = diffChars(leftKey, rightKey, { maxEditLength: 120 })
          if (parts) {
            left.parts = lineParts(left.text, leftKey, parts.filter(p => !p.added), 'removed')
            right.parts = lineParts(right.text, rightKey, parts.filter(p => !p.removed), 'added')
          }
        }
      }
      counts[kind]++
      rows.push({ kind, left, right, group })
    }
  }
  return { rows, groups, counts }
}

export type TextResult = ReturnType<typeof compareText>

// A compact human-readable report with 1-based source line numbers. Group
// deletions before insertions, including on runs spanning multiple UI pages.
export function copyReport({ rows, groups }: TextResult) {
  const report: string[] = []
  groups.forEach((start, group) => {
    const block: TextRow[] = []
    for (let i = start; rows[i]?.group === group; i++) block.push(rows[i])
    const { left, right } = rows[start]
    report.push('@@ -' + (left?.number ?? '—') + ' +' + (right?.number ?? '—') + ' @@')
    for (const row of block) if (row.left) report.push('- ' + row.left.text)
    for (const row of block) if (row.right) report.push('+ ' + row.right.text)
  })
  return report.join('\n')
}
