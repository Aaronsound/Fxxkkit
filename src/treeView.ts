import type { routeTo } from './documentTree'

export type Expansion = 'initial' | 'all' | 'none'
export type TreeFolds = { mode: Expansion; toggles: ReadonlyMap<string, boolean> }
export type TreeView = { tree?: boolean; treeFolds?: TreeFolds }

type Offset = { row: number; left: number; bottom: boolean; hitVisible?: boolean }
type Navigation = {
  id: number
  detailsOpen?: boolean
  detailsWidth?: number
  detailsPage?: number
  selected?: ReturnType<typeof routeTo>
  inspected?: ReturnType<typeof routeTo>
  browse?: Offset
  match?: Offset
  search?: string
  embeddedOnly?: boolean
  literal?: boolean
  cursor?: number
  results?: TreeFolds
}

// Search strings can contain sensitive data. Keep them and scroll offsets
// outside both React's draft updates and IndexedDB. A document owns its
// navigation until the last view / undo entry for it is released.
const positions = new WeakMap<TreeFolds, Navigation>()
let nextId = 0
export function positionOf(folds: TreeFolds) {
  let position = positions.get(folds)
  if (!position) {
    position = { id: ++nextId }
    positions.set(folds, position)
  }
  return position
}

export function changeFolds(previous: TreeFolds, next: TreeFolds) {
  positions.set(next, positionOf(previous))
  return next
}

// Fold maps and offset snapshots are immutable. Only the navigation object
// needs a new identity when duplicating a window or moving to the workspace.
export function copyFolds(folds?: TreeFolds) {
  if (!folds) return
  const copy = { ...folds }
  positions.set(copy, { ...positions.get(folds), id: ++nextId })
  return copy
}
