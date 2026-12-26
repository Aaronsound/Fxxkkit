import { memo, useDeferredValue, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { Braces, ChevronRight, ChevronsDownUp, ChevronsUpDown, CodeXml, Copy, Search, X } from 'lucide-react'
import { jsonTree, xmlTree, type Branch } from './documentTree'
import { mod } from './catalog'
import './tree.css'

type Props = { source: string; language: string; copy: (value: string) => void }
type Expansion = 'initial' | 'all' | 'none'
type Folds = { mode: Expansion; toggles: Map<Branch, boolean> }
type Row = { item: Branch; depth: number; open: boolean }
type Selection = { item: Branch; target: HTMLElement }
const initial: Folds = { mode: 'initial', toggles: new Map() }
const expanded: Folds = { mode: 'all', toggles: new Map() }

function matches(root: Branch, query: string) {
  if (!query) return
  const included = new Set<Branch>()
  let count = 0
  function find(item: Branch, parentMatched = false) {
    const hit = item.type !== 'Range' && (item.name.toLowerCase().includes(query) ||
      (!item.children && item.value.toLowerCase().includes(query)))
    if (hit) count++
    // A matching object key should still expose the corresponding value.
    let keep = hit || parentMatched
    for (const child of item.children ?? []) {
      if (find(child, hit || parentMatched)) keep = true
    }
    if (keep) included.add(item)
    return keep
  }
  find(root)
  return { included, count }
}

// Keep the matching ancestors and the tree's original order even when the
// matching field is in a closed group or an encoded document.
function rowsOf(
  root: Branch,
  included: Set<Branch> | undefined,
  { mode, toggles }: Folds,
) {
  const rows: Row[] = []
  function visit(item: Branch, depth: number, index: number) {
    if (included && !included.has(item)) return
    const show = depth <= 3 && !item.embedded && (item.type !== 'Range' || index === 0)
    const open = toggles.get(item) ?? (mode === 'all' || (mode === 'initial' && show))
    rows.push({ item, depth, open })
    if (open) item.children?.forEach((child, i) => visit(child, depth + 1, i))
  }
  visit(root, 0, 0)
  return rows
}

function highlight(text: string, query: string) {
  const at = query ? text.toLowerCase().indexOf(query) : -1
  // Keep very long values scrollable. The copy commands always use the full source.
  const start = text.length > 1000 ? Math.max(0, at - 80) : 0
  const end = Math.max(start + 1000, at + query.length)
  const suffix = end < text.length ? '…' : ''
  if (at < 0) return text.slice(0, end) + suffix
  return <>{start > 0 && '…'}{text.slice(start, at)}<mark>{text.slice(at, at + query.length)}</mark>
    {text.slice(at + query.length, end)}{suffix}</>
}

function NodeMenu({ selection, copy, close }: {
  selection: Selection
  copy: Props['copy']
  close: () => void
}) {
  const { item, target } = selection
  const menu = useRef<HTMLDivElement>(null)
  useLayoutEffect(() => {
    const popup = menu.current!
    const rect = target.getBoundingClientRect()
    popup.showPopover()
    popup.style.left = Math.max(8, Math.min(rect.left, window.innerWidth - popup.offsetWidth - 8)) + 'px'
    popup.style.top = (rect.bottom + popup.offsetHeight + 8 > window.innerHeight
      ? rect.top - popup.offsetHeight - 4 : rect.bottom + 4) + 'px'
    popup.querySelector('button')?.focus({ preventScroll: true })
    return () => popup.hidePopover()
  }, [target])
  function pick(value: string) {
    close()
    copy(value)
    target.focus({ preventScroll: true })
  }
  return (
    <div ref={menu} className="menu node-menu" popover="auto"
      onToggle={(e) => { if (!e.currentTarget.matches(':popover-open')) close() }}>
      {item.inner && <small>相对于内嵌 JSON</small>}
      <button onClick={() => pick(item.path!)}>
        <Braces size={15} />{item.xml ? '复制 XPath' : '复制 JSONPath'}
      </button>
      <button onClick={() => pick(item.xml?.textContent ?? item.raw ?? '')}>
        <Copy size={15} />{item.xml ? '复制节点值' : '复制字段值'}
      </button>
      {item.xml instanceof Element && (
        <button onClick={() => pick(new XMLSerializer().serializeToString(item.xml!))}>
          <CodeXml size={15} />复制节点 XML
        </button>
      )}
    </div>
  )
}

export const Tree = memo(function Tree({ source, language, copy }: Props) {
  const [search, setSearch] = useState('')
  const query = useDeferredValue(search.trim().toLowerCase())
  // Searching temporarily expands matching paths. Esc restores the original view.
  const [normal, setNormal] = useState(initial)
  const [results, setResults] = useState(expanded)
  const folds = query ? results : normal
  const setFolds = query ? setResults : setNormal
  const [selection, setSelection] = useState<Selection>()
  const input = useRef<HTMLInputElement>(null)
  const scroller = useRef<HTMLDivElement>(null)
  const [first, setFirst] = useState(0)
  const tree = useMemo(() => {
    try {
      return language === 'xml' ? xmlTree(source) : jsonTree(source)
    } catch {
      return null
    }
  }, [source, language])
  const filtered = useMemo(() => tree && matches(tree, query), [tree, query])
  const rows = useMemo(
    () => tree ? rowsOf(tree, filtered?.included, folds) : [],
    [tree, filtered, folds],
  )
  useLayoutEffect(() => setNormal((old) => old.toggles.size ? { ...old, toggles: new Map() } : old), [tree])
  useLayoutEffect(() => {
    setSelection(undefined)
    setResults(expanded)
    if (scroller.current) scroller.current.scrollTop = 0
    setFirst(0)
  }, [tree, query])
  useEffect(() => {
    function focus(event: KeyboardEvent) {
      if (event.defaultPrevented || event.isComposing || !(event.metaKey || event.ctrlKey) ||
          event.key.toLowerCase() !== 'f' || document.querySelector('dialog[open]') ||
          !input.current || input.current.closest('[inert]') || (event.target as Element)?.closest?.('.cm-editor')) return
      event.preventDefault()
      input.current.select()
    }
    window.addEventListener('keydown', focus)
    return () => window.removeEventListener('keydown', focus)
  }, [])

  // An expanded collection can contain tens of thousands of rows. Keep only
  // the viewport and a buffer mounted, using the same row height as the CSS.
  const virtual = rows.length > 650
  const start = virtual ? Math.max(0, Math.min(first, rows.length - 1) - 36) : 0
  const end = virtual ? Math.min(rows.length, start + 72 + Math.ceil(innerHeight / 20)) : rows.length
  function expand(mode: Expansion) {
    setFolds({ mode, toggles: new Map() })
    if (scroller.current) scroller.current.scrollTop = 0
    setFirst(0)
  }
  if (!tree) return <div className="error">无法展开当前结构，请切换到代码视图。</div>
  return (
    <div className="tree tree-panel">
      <div className="tree-bar">
        <label className="tree-search" title={'搜索键名或值 (' + mod + ' F)'}>
          <Search size={14} />
          <input ref={input} aria-label="搜索键名或值" placeholder="搜索键名或值" value={search}
            spellCheck={false} onChange={(event) => setSearch(event.currentTarget.value)}
            onKeyDown={(event) => {
              if (event.key === 'Escape' && !event.nativeEvent.isComposing && search) {
                event.preventDefault()
                setSearch('')
              }
            }} />
          {search && (
            <>
              <span role="status">{filtered?.count}</span>
              <button title="清空搜索" aria-label="清空搜索" onClick={() => { setSearch(''); input.current?.focus() }}>
                <X size={14} />
              </button>
            </>
          )}
        </label>
        <button className="icon-button" title="全部展开" aria-label="全部展开" onClick={() => expand('all')}>
          <ChevronsUpDown size={16} />
        </button>
        <button className="icon-button" title="全部折叠" aria-label="全部折叠" onClick={() => expand('none')}>
          <ChevronsDownUp size={16} />
        </button>
      </div>
      <div className="tree-scroll" ref={scroller} onScroll={(event) => {
        setSelection(undefined)
        if (virtual) {
          const el = event.currentTarget
          setFirst(Math.floor(el.scrollTop / parseFloat(getComputedStyle(el).lineHeight)))
        }
      }}>
        {!rows.length && <div className="tree-empty">没有匹配的键名或值</div>}
        <div style={{ paddingTop: start * 1.95 + 'em', paddingBottom: (rows.length - end) * 1.95 + 'em' }}>
          {rows.slice(start, end).map(({ item, depth, open }, index) => {
            const folder = !!item.children?.length
            const toggle = () => setFolds((old) => ({ ...old, toggles: new Map(old.toggles).set(item, !open) }))
            const label = <><b>{highlight(item.name || '""', query)}</b>
              {!item.embedded && <span className={'tree-' + item.type}>{item.children ? item.value : highlight(item.value, query)}</span>}</>
            return (
              <div key={start + index} className={'tree-line' + (folder ? '' : ' leaf')}>
                <span className="tree-guides" style={{ width: depth * 1.5 + 'em' }} />
                {folder && (
                  <button className="tree-arrow" aria-expanded={open} onClick={toggle}
                    aria-label={(open ? '折叠 ' : '展开 ') + item.name}>
                    <ChevronRight size={14} />
                  </button>
                )}
                {item.path ? (
                  <button className="node-label" title={item.xml ? '复制 XPath 或节点值' : '复制路径或字段值'}
                    onClick={(event) => setSelection({ item, target: event.currentTarget })}>{label}</button>
                ) : <button className="tree-range" onClick={toggle}>{label}</button>}
                {item.embedded && (folder ? (
                  <button className="tree-embedded" aria-expanded={open} title={open ? '折叠内嵌 JSON' : '展开内嵌 JSON'}
                    onClick={toggle}>{item.value}</button>
                ) : <span className="tree-embedded">{item.value}</span>)}
              </div>
            )
          })}
        </div>
      </div>
      {selection && <NodeMenu selection={selection} copy={copy} close={() => setSelection(undefined)} />}
    </div>
  )
})
