import { useCallback, useEffect, useMemo, useState } from 'react'
import { continueDraft, hasQuickInput, type QuickDraft, type QuickWindow } from './draftStore'
import { copyFolds, type TreeView } from './treeView'

function copyStep<T extends TreeView>(step: T) {
  return { ...step, treeFolds: copyFolds(step.treeFolds) }
}

const first = { key: 'quick-1' }
function unfinished(item: WindowItem) {
  return !item.submitted && !item.temporary && !item.generator &&
    !!(item.clearedUntil || item.draft?.filename || hasQuickInput(item.draft))
}
// Only used when mounting a generator. Neither its parameters nor its output
// belong in the document draft, recovery history or a duplicated generator.
type WindowItem = QuickWindow & {
  launch?: { origin: string; option: string }
  // Even an unmodified file needs a way back to its undo, but it must
  // never count as an unsaved document or require a close confirmation.
  clearedUntil?: number
}
type Windows = { items: WindowItem[]; current: string; next: number }

// Allocate display suffixes in creation order so dragging a window cannot
// swap two filenames. Keep the actual filename and user titles untouched.
function fileSuffixes(items: WindowItem[]) {
  const files = items.flatMap(({ key, draft, temporary, generator }) =>
    !temporary && !generator && draft?.filename && !draft.name ? [{ key, filename: draft.filename }] : [])
  const used = new Set(items.map(item => item.draft?.name))
  const next = new Map<string, number>()
  const suffixes = new Map<string, string>()
  files.sort((a, b) => Number(a.key.slice(6)) - Number(b.key.slice(6)))
  for (const { key, filename } of files) {
    let index = next.get(filename) ?? 1
    let title = index === 1 ? filename : filename + ' ' + index
    while (used.has(title)) title = filename + ' ' + ++index
    used.add(title)
    next.set(filename, index + 1)
    if (index > 1) suffixes.set(key, ' ' + index)
  }
  return suffixes
}

export function useQuickWindows() {
  const [state, setState] = useState<Windows>({ items: [first], current: first.key, next: 2 })
  const [vault, setVault] = useState<'closed' | 'active' | 'locked'>('closed')

  function select(current: string) {
    setVault((old) => old === 'active' ? 'locked' : old)
    setState((old) => ({ ...old, current }))
  }

  function create(temporary = false) {
    setVault((old) => old === 'active' ? 'locked' : old)
    setState((old) => {
      // Private input has its own resume command and never enters the picker.
      // Remount empty ordinary editors to reset their action, history and focus.
      const pending = temporary && old.items.find(item => item.temporary && !item.submitted)
      if (pending) return { ...old, current: pending.key }
      const items = temporary ? old.items :
        old.items.filter(item => item.submitted || item.temporary || unfinished(item))
      const key = 'quick-' + old.next
      return { items: [...items, { key, temporary }], current: key, next: old.next + 1 }
    })
  }

  function recover(draft: QuickDraft) {
    setVault(old => old === 'active' ? 'locked' : old)
    setState(old => {
      const current = 'quick-' + old.next
      // A recovered input may never have been run. Keep any other unfinished
      // input intact and let the window picker reach both without executing.
      const submitted = draft.submitted ?? !!draft.name
      return { current, next: old.next + 1, items: [...old.items, { key: current, draft, submitted }] }
    })
  }

  function openFiles(drafts: QuickDraft[], temporary: boolean) {
    if (!drafts.length) return
    setVault((old) => old === 'active' ? 'locked' : old)
    setState((old) => {
      const opened = drafts.map((draft, i) => ({
        key: 'quick-' + (old.next + i),
        draft: continueDraft(draft, { ...draft, submitted: true }),
        temporary,
        submitted: true,
      }))
      return {
        items: [...old.items, ...opened],
        current: opened[0].key,
        next: old.next + opened.length,
      }
    })
  }

  function generate(origin: string, generator: string, option: string) {
    setState((old) => {
      const source = old.items.find((item) => item.key === origin)
      if (!source || old.current !== origin) return old
      const key = 'quick-' + old.next
      const item = { key, temporary: source.temporary, submitted: true, generator,
        draft: { label: generator, input: '' }, launch: { origin, option } }
      return { items: [...old.items, item], current: key, next: old.next + 1 }
    })
  }

  function duplicate(key: string) {
    setVault((old) => old === 'active' ? 'locked' : old)
    setState((old) => {
      const at = old.items.findIndex((item) => item.key === key)
      if (at < 0) return old
      const original = old.items[at]
      const current = 'quick-' + old.next
      // Duplicate a generator with default parameters and no result.
      const source: QuickDraft | undefined = original.generator
        ? { label: original.generator, input: '' }
        : original.draft
      if (!source) return old
      const label = original.draft?.name ||
        (original.temporary ? '临时窗口 ' + key.slice(6) : source.filename || source.label)
      const base = label.slice(0, 56) + ' 副本'
      let name = base
      let suffix = 1
      while (old.items.some((item) => item.draft?.name === name)) name = base + ' ' + ++suffix
      // A second view of a clean file must not copy its contents to disk.
      // No write handle is transferred to the new editor.
      const draft = { ...copyStep(source), steps: source.steps?.map(copyStep), future: source.future?.map(copyStep),
        name, submitted: true }
      const items = [...old.items]
      items.splice(at + 1, 0, { ...original, key: current, draft, launch: undefined,
        clearUndo: undefined, clearedUntil: undefined })
      return { items, current, next: old.next + 1 }
    })
  }

  function reorder([keys]: string[][]) {
    setState((old) => {
      const byKey = new Map(old.items.filter((item) => item.submitted).map((item) => [item.key, item]))
      if (keys.length !== byKey.size || keys.some((key) => !byKey.has(key))) return old
      let index = 0
      const items = old.items.map((item) => item.submitted ? byKey.get(keys[index++])! : item)
      return { ...old, items }
    })
  }

  function closeOthers(key: string) {
    setVault(key === 'vault' ? 'active' : 'closed')
    setState((old) => {
      // Only close visible windows. Unsubmitted inputs are still reachable through Resume.
      const items = old.items.filter((item) => !item.submitted || item.key === key)
      if (!items.length) {
        const current = 'quick-' + old.next
        return { items: [{ key: current }], current, next: old.next + 1 }
      }
      return { ...old, items, current: key === 'vault' ? items[0].key : key }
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
      const source = old.items[index]?.generator && old.items[index].launch?.origin
      const adjacent = items.find((item) => item.key === source) ??
        items.slice(index).find((item) => item.submitted) ??
        items.slice(0, index).reverse().find((item) => item.submitted) ??
        items.find((item) => !item.temporary) ?? items[0]
      const current = key === old.current ? adjacent.key : old.current
      return { ...old, items, current }
    })
  }

  // Hidden editors suspend their effects. Retire their close snapshots even
  // when the user never switches back to the cleared tab.
  const deadline = state.items.reduce((at, item) => Math.min(at, item.clearedUntil ?? Infinity), Infinity)
  useEffect(() => {
    if (!Number.isFinite(deadline)) return
    const timer = window.setTimeout(() => {
      const now = Math.max(Date.now(), deadline)
      setState(old => ({ ...old, items: old.items.map(item => item.clearedUntil && item.clearedUntil <= now
        ? { ...item, clearUndo: undefined, clearedUntil: undefined } : item) }))
    }, Math.max(0, deadline - Date.now()))
    return () => clearTimeout(timer)
  }, [deadline])

  const update = useCallback((key: string, draft: QuickDraft, generator?: string,
    clearUndo?: QuickWindow['clearUndo'], clearedUntil?: number) => {
    setState((old) => {
      const item = old.items.find((item) => item.key === key)
      if (!item) return old
      const unchanged = item.draft?.input === draft.input && item.draft?.label === draft.label &&
        item.draft?.filename === draft.filename && item.draft?.openedFilename === draft.openedFilename &&
        item.draft?.bom === draft.bom &&
        item.draft?.manual === draft.manual && item.draft?.steps === draft.steps && item.draft?.jsonSteps === draft.jsonSteps &&
        item.draft?.tree === draft.tree && item.draft?.treeFolds === draft.treeFolds && item.draft?.paused === draft.paused &&
        item.draft?.folded === draft.folded && item.draft?.detecting === draft.detecting &&
        item.draft?.saved === draft.saved && item.draft?.future === draft.future && item.draft?.edited === draft.edited
      if (item.generator === generator && item.clearUndo === clearUndo &&
          item.clearedUntil === clearedUntil && (generator || unchanged)) return old
      const next = {
        ...item,
        draft: generator ? item.draft : continueDraft(item.clearUndo?.draft ?? item.draft,
          { ...draft, name: item.draft?.name, submitted: item.submitted }),
        generator,
        clearUndo,
        clearedUntil,
        launch: generator ? item.launch : undefined,
      }
      return { ...old, items: old.items.map((item) => item.key === key ? next : item) }
    })
  }, [])

  // A native write can finish after Activity has paused this editor's effects.
  // Apply only its metadata, checking the currently stored source for later edits.
  const saved = useCallback((key: string, filename: string, content: string) => {
    setState((old) => ({
      ...old,
      items: old.items.map((item) => {
        const draft = item.draft
        if (item.key !== key || !draft || draft.label !== 'Markdown 预览') return item
        const saved = draft.input === content
        return { ...item, draft: continueDraft(draft, { ...draft, filename, saved }) }
      }),
    }))
  }, [])

  const submit = useCallback((key: string) => {
    setState((old) => ({
      ...old,
      items: old.items.map((item) => {
        if (item.key !== key || item.submitted) return item
        const draft = item.draft && !item.generator
          ? continueDraft(item.draft, { ...item.draft, submitted: true }) : item.draft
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
        return { ...item, draft: continueDraft(draft, { ...draft, name: name || undefined }) }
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

  const pending = state.items.filter(unfinished)
  const suffixes = useMemo(() => fileSuffixes(state.items), [state.items])
  return {
    ...state, pending, fileSuffixes: suffixes,
    vault, setVault, select, create, close, update, saved, submit, rename, restore, recover,
    openFiles, duplicate, reorder, closeOthers, generate,
  }
}
