import { useEffect, useRef, useState } from 'react'
import { Check, RotateCcw, Search } from 'lucide-react'
import { mod, tools, type ToolId } from './catalog'
import type { ToolTab } from './useTabs'
import type { QuickWindow } from './draftStore'
import { Modal, ToolIcon } from './ui'

type Closed = { tab: ToolTab } | { quick: QuickWindow }

// Keep only a bounded, in-memory undo history. Never cache private windows,
// password generators, vault contents, generated values or native file handles.
export function useClosedWindows() {
  const [history, setHistory] = useState<Closed[]>([])
  function remember(entries: Closed[]) {
    const safe = entries.filter((entry) => {
      if ('tab' in entry) return !entry.tab.temporary && !['vault', 'password', 'uuid', 'time'].includes(entry.tab.id)
      return !!entry.quick.draft && !entry.quick.temporary && !entry.quick.generator
    })
    if (!safe.length) return
    safe.reverse()
    setHistory((old) => {
      const next = [...safe, ...old].slice(0, 8)
      let size = 0
      for (const [i, entry] of next.entries()) {
        if ('tab' in entry) size += entry.tab.draft.input.length
        else {
          const draft = entry.quick.draft
          size += draft?.input.length ?? 0
          for (const step of [...(draft?.steps ?? []), ...(draft?.future ?? [])]) size += step.input.length
        }
        if (i && size > 8 * 1024 * 1024) return next.slice(0, i)
      }
      return next
    })
  }
  return { last: history[0] as Closed | undefined, remember,
    pop: () => setHistory((old) => old.slice(1)), clear: () => setHistory([]) }
}

export function adjacent<K extends string>(keys: K[], current: string, previous: boolean) {
  const index = keys.findIndex((key) => key === current)
  if (index < 0) return keys[previous ? keys.length - 1 : 0]
  return keys[(index + (previous ? -1 : 1) + keys.length) % keys.length]
}

type Item = {
  key: string
  name: string
  suffix?: string
  filename?: string
  openedFilename?: string
  id: ToolId
  pending?: boolean
  select: () => void
  active: boolean
}
type Props = { items: Item[]; close: () => void; reopen?: () => void; pendingOnly?: boolean }
const normalize = (text: string) => text.normalize('NFKC').toLowerCase()
export default function WindowPicker({ items, close, reopen, pendingOnly }: Props) {
  const [query, setQuery] = useState('')
  const [index, setIndex] = useState(0)
  const input = useRef<HTMLInputElement>(null)
  const list = useRef<HTMLDivElement>(null)
  const terms = normalize(query).trim().split(/\s+/)
  const results = items.flatMap((item) => {
    if (pendingOnly && !item.pending) return []
    const { name, filename, openedFilename, id } = item
    const visible = normalize([name, filename, tools[id].name, item.pending ? '继续输入 未执行 草稿' : ''].join(' '))
    const other = terms.filter((term) => !visible.includes(term))
    if (!other.every((term) => normalize(openedFilename ?? '').includes(term))) return []
    // Only show the previous filename when it explains a search result.
    return [{ ...item, detail: other.length ? openedFilename : item.suffix ? undefined : filename }]
  })
  const selected = Math.min(index, results.length - 1)
  useEffect(() => {
    input.current?.focus()
  }, [])
  useEffect(() => {
    list.current?.children[selected]?.scrollIntoView({ block: 'nearest' })
  }, [selected, query])
  return (
    <Modal title={pendingOnly ? '继续输入' : '切换窗口'} close={close} className="window-picker">
      <label>
        <Search size={17} />
        <input ref={input} autoFocus aria-label="搜索窗口" placeholder="搜索窗口名、文件名或工具…"
          value={query} onChange={(event) => { setQuery(event.target.value); setIndex(0) }}
          onKeyDown={(event) => {
            if (event.nativeEvent.isComposing || !results.length) return
            if (event.key === 'Enter') {
              // A resumed textarea receives focus immediately. Don't deliver
              // the picker's Enter as a newline in that document.
              event.preventDefault()
              results[selected]?.select()
            } else if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
              event.preventDefault()
              setIndex((selected + results.length + (event.key === 'ArrowUp' ? -1 : 1)) % results.length)
            }
          }} />
      </label>
      <div className="window-matches" ref={list}>
        {results.map(({ key, name, filename, suffix, detail, id, select, active, pending }, i) => (
          <button key={key} onClick={select} aria-current={active || undefined}
            className={i === selected ? 'highlight' : ''}>
            <ToolIcon id={id} />
            {suffix
              ? <span className="quick-file-title" title={name}><b>{filename}</b>{suffix}</span>
              : <span title={name}>{name}</span>}
            {detail && name !== detail && <em title={detail}>{detail}</em>}
            {active && <Check size={15} />}
            <small>{pending ? '继续输入' : key.startsWith('tab-') ? '工作区' : '极简模式'}</small>
          </button>
        ))}
        {!results.length && <p>{pendingOnly ? '没有匹配的未执行输入' : items.length ? '没有匹配的窗口' : '还没有打开的窗口'}</p>}
      </div>
      {!pendingOnly && reopen && <button className="reopen-window" onClick={reopen}>
        <RotateCcw size={15} />恢复上次关闭的窗口<kbd>{mod} Shift T</kbd>
      </button>}
    </Modal>
  )
}
