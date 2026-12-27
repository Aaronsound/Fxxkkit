import { useState } from 'react'
import { sample, tools, type Draft, type ToolId } from './catalog'
import { continueDraft } from './draftStore'
import { copyFolds, type TreeView } from './treeView'

export type TabKey = `tab-${number}`
type Destination = TabKey | 'all' | 'opened'
type EditorSettings = { indent: string; wrap: boolean }
export type ToolTab = EditorSettings & TreeView & {
  key: TabKey
  id: ToolId
  number: number
  name: string
  renamed?: boolean
  temporary?: boolean
  draft: Draft
}

type Session = { tabs: ToolTab[]; current: Destination; nextKey: number }

// The original text is session-only. Keep it off the object written to
// IndexedDB, even when an edited file is duplicated or brought from quick mode.
const originals = new WeakMap<Partial<Draft>, string>()
export function withFileBaseline<T extends Partial<Draft>>(draft: T, text?: string) {
  if (draft.filename && text !== undefined) originals.set(draft, text)
  return draft
}

function openedDraft(draft: Draft, source?: Partial<Draft>) {
  // A restored, edited draft has no known original. Never treat its current
  // text as clean merely because it has a filename.
  return withFileBaseline(draft, draft.touched ? source && originals.get(source) : draft.input)
}

function editedDraft(previous: Draft, change: Partial<Draft>) {
  const draft = continueDraft(previous, { ...previous, ...change })
  const original = originals.get(previous)
  if (original !== undefined) {
    // Clear detaches the filename; undo can restore it. Both CodeMirror's
    // native undo and paged history come through this update.
    originals.set(draft, original)
    if (draft.filename && change.input !== undefined) draft.touched = draft.input !== original
  }
  return draft
}

export function numbered(tab: ToolTab) {
  return tab.number > 1 && tab.name === tools[tab.id].name + ' ' + tab.number
}

export function useTabs(defaults: EditorSettings) {
  const [{ tabs, current }, setSession] = useState<Session>({ tabs: [], current: 'all', nextKey: 1 })
  const active = tabs.find((tab) => tab.key === current)

  function select(key: Destination) {
    setSession((state) => ({ ...state, current: key }))
  }

  function restore(tabs: ToolTab[], current: string) {
    const selected = tabs.find((tab) => tab.key === current) ?? tabs[0]
    const nextKey = tabs.reduce((next, tab) => Math.max(next, Number(tab.key.slice(4)) + 1), 1)
    setSession({ tabs, current: selected?.key ?? 'all', nextKey })
  }

  function create(
    id: ToolId,
    initial?: Partial<Draft>,
    temporary = false,
    { original, placeholder, view = original, background }: {
      original?: ToolTab; placeholder?: ToolTab; view?: TreeView; background?: boolean
    } = {},
  ) {
    setSession((state) => {
      const same = state.tabs.filter((tab) => tab.id === id)
      if (id === 'vault' && same.length) return { ...state, current: same[0].key }

      const key: TabKey = `tab-${state.nextKey}`
      // Reuse the sidebar position, never the previous editor or its pending saves.
      // If the tab changed while the file was being read, open a separate one.
      if (!background && placeholder && state.current === placeholder.key && state.tabs.includes(placeholder)) {
        const next = { ...placeholder, key, treeFolds: undefined, draft: openedDraft({ ...placeholder.draft, ...initial }, initial) }
        return {
          tabs: state.tabs.map((tab) => tab === placeholder ? next : tab),
          current: key,
          nextKey: state.nextKey + 1,
        }
      }
      const draft = sample(id)
      if (same.length) draft.input = ''
      const number = same.reduce((max, tab) => Math.max(max, tab.number), 0) + 1
      const base = original ? original.name + ' 副本'
        : temporary ? '临时 · ' + tools[id].name : initial?.filename || tools[id].name
      let suffix = original || initial?.filename ? 1 : number
      let name = suffix === 1 ? base : base + ' ' + suffix
      while (state.tabs.some((tab) => tab.name === name)) {
        suffix++
        name = base + ' ' + suffix
      }
      const tab: ToolTab = {
        key,
        id,
        number,
        name,
        draft: openedDraft({ ...draft, ...initial }, original?.draft ?? initial),
        temporary,
        indent: original?.indent ?? defaults.indent,
        wrap: original?.wrap ?? defaults.wrap,
        tree: view?.tree,
        treeFolds: copyFolds(view?.treeFolds),
      }
      return { tabs: [...state.tabs, tab], current: background ? state.current : key, nextKey: state.nextKey + 1 }
    })
  }

  function reopen(original: ToolTab) {
    setSession((state) => {
      const key: TabKey = `tab-${state.nextKey}`
      let name = original.name
      let suffix = 1
      while (state.tabs.some((tab) => tab.name === name)) name = original.name + ' ' + ++suffix
      const tab = { ...original, key, name }
      return { tabs: [...state.tabs, tab], current: key, nextKey: state.nextKey + 1 }
    })
  }

  function closeOthers(key: TabKey) {
    setSession((state) => {
      const keep = state.tabs.find((tab) => tab.key === key)
      return keep ? { ...state, tabs: [keep], current: key } : state
    })
  }

  function close(key: TabKey) {
    setSession((state) => {
      const index = state.tabs.findIndex((tab) => tab.key === key)
      if (index === -1) return state
      const remaining = state.tabs.filter((tab) => tab.key !== key)
      let next = state.current
      if (!remaining.length) next = 'all'
      else if (next === key) next = remaining[Math.min(index, remaining.length - 1)].key
      return { ...state, tabs: remaining, current: next }
    })
  }

  function update(
    key: TabKey,
    change: Partial<EditorSettings & TreeView & { name: string; renamed: boolean; draft: Partial<Draft> }>,
  ) {
    setSession((state) => ({
      ...state,
      tabs: state.tabs.map((tab) =>
        tab.key === key
          ? { ...tab, ...change, draft: change.draft ? editedDraft(tab.draft, change.draft) : tab.draft }
          : tab,
      ),
    }))
  }

  // A save can finish after a rename. Read the current tab, not the title at
  // the time the OS picker opened, and keep custom names independent of files.
  function saved(key: TabKey, filename: string, content: string) {
    setSession((state) => {
      const tab = state.tabs.find((item) => item.key === key)
      if (!tab) return state
      let name = tab.name
      if (!tab.temporary && !tab.renamed) {
        name = filename
        let n = 1
        while (state.tabs.some((item) => item !== tab && item.name === name)) name = filename + ' ' + ++n
      }
      const draft = withFileBaseline({ ...tab.draft, filename, touched: tab.draft.input !== content }, content)
      const next = { ...tab, name, draft: continueDraft(tab.draft, draft) }
      return { ...state, tabs: state.tabs.map((item) => item === tab ? next : item) }
    })
  }

  function reorder([keys]: TabKey[][]) {
    setSession((state) => {
      const byKey = new Map(state.tabs.map((tab) => [tab.key, tab]))
      if (keys.length !== byKey.size || keys.some((key) => !byKey.has(key))) return state
      return { ...state, tabs: keys.map((key) => byKey.get(key)!) }
    })
  }

  function wrapAll(wrap: boolean) {
    setSession((state) => ({ ...state, tabs: state.tabs.map((tab) => ({ ...tab, wrap })) }))
  }

  return { tabs, current, active, select, create, reopen, close, closeOthers, update, saved, reorder, wrapAll, restore }
}
