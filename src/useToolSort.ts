import { useState, type DragEvent, type KeyboardEvent } from 'react'
import { groups, ids, type ToolId } from './catalog'

// Keep each tool once, including any newly added since the order was saved.
export function readOrder(saved: unknown): ToolId[][] {
  const missing = new Set(ids)
  const order = groups.map((_, column) => {
    const items = Array.isArray(saved) ? saved[column] : undefined
    return Array.isArray(items) ? items.filter((id): id is ToolId => missing.delete(id)) : []
  })
  groups.forEach((group, column) => {
    order[column].push(...group.ids.filter((id) => missing.has(id)))
  })
  return order
}

type Position = { column: number; index: number }

// Each list accepts drops between its items, including on its heading and empty space.
export function useToolSort<Key extends string>(lists: Key[][], commit: (next: Key[][]) => void) {
  const [dragging, setDragging] = useState<Key>()
  const [target, setTarget] = useState<Position>()

  function move(id: Key, { column, index }: Position) {
    const previous = lists[column].indexOf(id)
    if (previous !== -1 && previous < index) index--
    if (previous === index) return
    const next = lists.map((list) => list.filter((item) => item !== id))
    next[column].splice(index, 0, id)
    commit(next)
  }

  function clear() {
    setDragging(undefined)
    setTarget(undefined)
  }

  function placement(event: DragEvent<HTMLElement>, column: number, id: Key) {
    const items = event.currentTarget.querySelectorAll<HTMLElement>('[data-sort-id]')
    let index = 0
    let nearest = Infinity
    const source = lists[column].indexOf(id)
    items.forEach((item, i) => {
      const rect = item.getBoundingClientRect()
      const dy = event.clientY - rect.top - rect.height / 2
      const distance = Math.abs(dy) + Math.abs(event.clientX - rect.left - rect.width / 2)
      if (distance >= nearest) return
      nearest = distance
      // At the center, move in the direction of the drag.
      const after = Math.abs(dy) < 4 ? source !== -1 && source < i : dy > 0
      index = after ? i + 1 : i
    })
    return { column, index }
  }

  function list(column: number) {
    return {
      'data-empty-drop': (target?.column === column && !lists[column].length) || undefined,
      onDragOver(event: DragEvent<HTMLElement>) {
        if (!dragging) return
        event.preventDefault()
        event.dataTransfer.dropEffect = 'move'
        const next = placement(event, column, dragging)
        if (target?.column !== column || target.index !== next.index) setTarget(next)
      },
      onDragLeave(event: DragEvent<HTMLElement>) {
        if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setTarget(undefined)
      },
      onDrop(event: DragEvent<HTMLElement>) {
        if (!dragging) return
        event.preventDefault()
        event.stopPropagation()
        move(dragging, placement(event, column, dragging))
        clear()
      },
    }
  }

  function item(id: Key, column: number) {
    const items = lists[column]
    const index = items.indexOf(id)
    let edge: 'before' | 'after' | undefined
    if (
      target?.column === column &&
      items[target.index] !== dragging &&
      items[target.index - 1] !== dragging
    ) {
      if (target.index === index) edge = 'before'
      else if (target.index === items.length && index === items.length - 1) edge = 'after'
    }
    return {
      draggable: true,
      'data-sort-id': id,
      'data-dragging': dragging === id || undefined,
      'data-drop': edge,
      onDragStart(event: DragEvent<HTMLElement>) {
        event.dataTransfer.setData('application/x-fxxkkit-tool', id)
        event.dataTransfer.effectAllowed = 'move'
        setDragging(id)
      },
      onDragEnd: clear,
      onKeyDown(event: KeyboardEvent<HTMLElement>) {
        if (!event.altKey || !['ArrowUp', 'ArrowDown'].includes(event.key)) return
        event.preventDefault()
        const up = event.key === 'ArrowUp'
        const button = event.currentTarget.querySelector('button')
        if (up ? index === 0 : index === items.length - 1) return
        move(id, { column, index: up ? index - 1 : index + 2 })
        requestAnimationFrame(() => {
          button?.focus({ preventScroll: true })
          button?.scrollIntoView({ block: 'nearest' })
        })
      },
    }
  }

  return { item, list }
}
