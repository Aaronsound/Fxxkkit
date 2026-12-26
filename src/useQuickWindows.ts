import { useCallback, useState } from 'react'
import type { QuickDraft, QuickWindow } from './draftStore'

const first = { key: 'quick-1' }
type Windows = { items: QuickWindow[]; current: string; next: number }

export function useQuickWindows() {
  const [state, setState] = useState<Windows>({ items: [first], current: first.key, next: 2 })
  const [vault, setVault] = useState<'closed' | 'active' | 'locked'>('closed')

  function select(current: string) {
    setVault((old) => old === 'active' ? 'locked' : old)
    setState((old) => ({ ...old, current }))
  }

  function create() {
    setVault((old) => old === 'active' ? 'locked' : old)
    setState((old) => {
      // An unfinished input stays accessible via 新建窗口 without becoming a tab.
      const pending = old.items.find((item) => !item.submitted)
      if (pending) return { ...old, current: pending.key }
      const key = 'quick-' + old.next
      return { items: [...old.items, { key }], current: key, next: old.next + 1 }
    })
  }

  function close(key: string) {
    setState((old) => {
      const index = old.items.findIndex((item) => item.key === key)
      const items = old.items.filter((item) => item.key !== key)
      if (!items.length) {
        const current = 'quick-' + old.next
        return { items: [{ key: current }], current, next: old.next + 1 }
      }
      const current = key === old.current ? items[Math.min(index, items.length - 1)].key : old.current
      return { ...old, items, current }
    })
  }

  const update = useCallback((key: string, draft: QuickDraft, generator?: string) => {
    setState((old) => {
      const item = old.items.find((item) => item.key === key)
      if (!item) return old
      const unchanged = item.draft?.input === draft.input && item.draft?.label === draft.label
      if (item.generator === generator && (generator || unchanged)) return old
      const next = {
        ...item,
        draft: generator ? item.draft : { ...draft, name: item.draft?.name, submitted: item.submitted },
        generator,
      }
      return { ...old, items: old.items.map((item) => item.key === key ? next : item) }
    })
  }, [])

  const submit = useCallback((key: string) => {
    setState((old) => ({
      ...old,
      items: old.items.map((item) => {
        if (item.key !== key || item.submitted) return item
        const draft = item.draft && !item.generator ? { ...item.draft, submitted: true } : item.draft
        return { ...item, submitted: true, draft }
      }),
    }))
  }, [])

  function rename(key: string, name: string) {
    setState((old) => ({
      ...old,
      items: old.items.map((item) => {
        if (item.key !== key) return item
        const draft = item.draft ?? { label: '', input: '' }
        return { ...item, draft: { ...draft, name: name || undefined } }
      }),
    }))
  }

  function restore(items: QuickWindow[], saved: string) {
    if (!items.length) return
    const current = items.find((item) => item.key === saved)?.key ?? items[0].key
    const next = items.reduce((max, item) => Math.max(max, Number(item.key.slice(6)) + 1), 1)
    setVault('closed')
    setState({ items, current, next })
  }

  return { ...state, vault, setVault, select, create, close, update, submit, rename, restore }
}
