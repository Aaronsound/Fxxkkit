import { useState } from 'react'
import { sample, tools, type Draft, type ToolId } from './catalog'

export type TabKey = `tab-${number}`
type Destination = TabKey | 'all' | 'opened'
type EditorSettings = { indent: string; wrap: boolean }
export type ToolTab = EditorSettings & {
  key: TabKey
  id: ToolId
  number: number
  name: string
  draft: Draft
}

type Session = { tabs: ToolTab[]; current: Destination; nextKey: number }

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

  function create(id: ToolId, initial?: Partial<Draft>) {
    setSession((state) => {
      const same = state.tabs.filter((tab) => tab.id === id)
      if (id === 'vault' && same.length) return { ...state, current: same[0].key }

      const key: TabKey = `tab-${state.nextKey}`
      const draft = sample(id)
      if (same.length) draft.input = ''
      const number = same.reduce((max, tab) => Math.max(max, tab.number), 0) + 1
      const base = initial?.filename || tools[id].name
      let suffix = initial?.filename ? 1 : number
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
        draft: { ...draft, ...initial },
        indent: defaults.indent,
        wrap: defaults.wrap,
      }
      return { tabs: [...state.tabs, tab], current: key, nextKey: state.nextKey + 1 }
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
    change: Partial<EditorSettings & { name: string; draft: Partial<Draft> }>,
  ) {
    setSession((state) => ({
      ...state,
      tabs: state.tabs.map((tab) =>
        tab.key === key
          ? { ...tab, ...change, draft: change.draft ? { ...tab.draft, ...change.draft } : tab.draft }
          : tab,
      ),
    }))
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

  return { tabs, current, active, select, create, close, update, reorder, wrapAll, restore }
}
