import { memo, useDeferredValue, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import {
  Braces, ChevronDown, ChevronRight, ChevronUp, ChevronsDownUp, ChevronsUpDown, CodeXml,
  Box, Brackets, Copy, Ellipsis, FileJson, Pencil, Search, SquareArrowOutUpRight, SquareMinus, SquarePlus, X,
} from 'lucide-react'
import { jsonEdit, jsonTree, xmlTree, type Branch } from './documentTree'
import { matches } from './treeSearch'
import { DiscardChanges, Modal } from './ui'
import { mod } from './catalog'
import './tree.css'

type Props = {
  source: string
  language: string
  copy: (value: string) => void
  onOpenJson?: (json: string) => void
  originalJson?: string
  onEditJson?: (newInput: string) => void
  focusPath?: string
  treeFolds?: TreeFolds
  onTreeFolds?: (folds: TreeFolds) => void
}
type Expansion = 'initial' | 'all' | 'none'
export type TreeFolds = { mode: Expansion; toggles: ReadonlyMap<string, boolean> }
export type TreeView = { tree?: boolean; treeFolds?: TreeFolds }
type Row = { item: Branch; depth: number; open: boolean; id: string; defaultOpen: boolean }
type Selection = { item: Branch; target: HTMLElement; point?: { x: number; y: number } }
const initial: TreeFolds = { mode: 'initial', toggles: new Map() }
const expanded: TreeFolds = { mode: 'all', toggles: new Map() }

// A comparison points at a concrete node in the outer document. An embedded
// JSON string may have the same relative path, but must never steal focus.
function locate(root: Branch, path: string) {
  const ancestors = new Set<Branch>()
  function visit(item: Branch): Branch | undefined {
    if (item.path === path) return item
    if (item.embedded || (item.path && !path.startsWith(item.path))) return
    for (const child of item.children ?? []) {
      const target = visit(child)
      if (target) {
        ancestors.add(item)
        return target
      }
    }
  }
  return { target: visit(root), ancestors }
}

// Keep the matching ancestors and the tree's original order even when the
// matching field is in a closed group or an encoded document.
function rowsOf(
  root: Branch,
  included: Set<Branch> | undefined,
  { mode, toggles }: TreeFolds,
  json: boolean,
  ancestors?: Set<Branch>,
) {
  const rows: Row[] = []
  function visit(item: Branch, depth: number, index: number, prefix: string, occurrence = 0) {
    if (included && !included.has(item)) return
    // JSON keys survive edits and sorting. The occurrence distinguishes duplicate
    // keys, and the parent route disambiguates identical embedded documents.
    const id = !item.children ? '' : json
      ? prefix + JSON.stringify([item.name, item.type, occurrence])
      : prefix + index + '/'
    const show = ancestors ? ancestors.has(item) :
      json ? depth === 0 : depth <= 3 && (item.type !== 'Range' || index === 0)
    const defaultOpen = mode === 'all' || (mode === 'initial' && show)
    const open = toggles.get(id) ?? defaultOpen
    rows.push({ item, depth, open, id, defaultOpen })
    if (!open || !item.children?.length) return
    const seen = json && item.children.some(child => child.rawKey && child.children)
      ? new Map<string, number>() : undefined
    item.children.forEach((child, i) => {
      const n = seen?.get(child.name) ?? 0
      seen?.set(child.name, n + 1)
      visit(child, depth + 1, i, id, n)
    })
  }
  visit(root, 0, 0, '')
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

function NodeMenu({ selection, copy, close, onOpenJson, edit }: {
  onOpenJson?: Props['onOpenJson']
  edit?: () => void
  selection: Selection
  copy: Props['copy']
  close: () => void
}) {
  const { item, target, point } = selection
  const menu = useRef<HTMLDivElement>(null)
  useLayoutEffect(() => {
    const popup = menu.current!
    const rect = target.getBoundingClientRect()
    popup.showPopover()
    popup.style.left = Math.max(8, Math.min(point?.x ?? rect.left, window.innerWidth - popup.offsetWidth - 8)) + 'px'
    const below = point?.y ?? rect.bottom
    const above = point?.y ?? rect.top
    popup.style.top = Math.max(8, below + popup.offsetHeight + 8 > window.innerHeight
      ? above - popup.offsetHeight - 4 : below + 4) + 'px'
    popup.querySelector('button')?.focus({ preventScroll: true })
    return () => popup.hidePopover()
  }, [target, point])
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
      {!item.xml && <>
        <button onClick={() => pick(item.rawKey ? '{' + item.rawKey + ': ' + item.raw + '}' : item.raw!)}>
          <FileJson size={15} />复制为 JSON
        </button>
        {onOpenJson && <button onClick={() => {
          close()
          onOpenJson(item.embedded ? JSON.parse(item.raw!).trim() : item.raw!)
        }}>
          <SquareArrowOutUpRight size={15} />在新窗口打开
        </button>}
        {edit && <button onClick={() => { close(); edit() }}>
          <Pencil size={15} />编辑节点值
        </button>}
      </>}
      {item.xml instanceof Element && (
        <button onClick={() => pick(new XMLSerializer().serializeToString(item.xml!))}>
          <CodeXml size={15} />复制节点 XML
        </button>
      )}
    </div>
  )
}

function EditNode({ original, root, item, save, close }: {
  original: string
  root: Branch
  item: Branch
  save: (text: string) => void
  close: () => void
}) {
  const [edit] = useState(() => {
    try {
      return jsonEdit(original, root, item)
    } catch {
      return null
    }
  })
  const [value, setValue] = useState(edit?.value ?? '')
  const [invalid, setInvalid] = useState(false)
  const [discarding, setDiscarding] = useState(false)
  const field = useRef<HTMLTextAreaElement>(null)
  useEffect(() => { field.current?.select() }, [])
  function requestClose() {
    if (!edit || value === edit.value) return close()
    setDiscarding(true)
  }
  function resume() {
    setDiscarding(false)
    requestAnimationFrame(() => field.current?.focus({ preventScroll: true }))
  }
  function apply() {
    if (!edit) return
    let text: string
    try {
      text = edit.replace(value.trim())
    } catch {
      setInvalid(true)
      field.current?.focus()
      return
    }
    close()
    save(text)
  }
  return (
    <Modal title="编辑节点值" close={requestClose} className="node-edit">
      <code>{item.inner && '内嵌 JSON · '}{item.path}</code>
      {!edit ? <p role="alert">节点已变化，请重新选择。</p> : <>
        <textarea ref={field} aria-label="节点值" spellCheck={false} value={value}
          aria-invalid={invalid} onChange={(event) => { setValue(event.target.value); setInvalid(false) }}
          onKeyDown={(event) => {
            if (event.key === 'Enter' && (event.metaKey || event.ctrlKey) && !event.nativeEvent.isComposing) {
              event.preventDefault()
              apply()
            }
          }} />
        {invalid ? <p role="alert">请输入有效的 JSON 值，字符串需要用双引号包裹。</p>
          : <p>使用 JSON 语法，字符串请加双引号。确认后同步修改原文。</p>}
      </>}
      <footer>
        <button className="button" onClick={requestClose}>取消</button>
        <button className="primary" disabled={!edit} title={mod + ' Enter'} onClick={apply}>应用修改</button>
      </footer>
      {discarding && <DiscardChanges message="节点值尚未应用。放弃后会丢失本次编辑，原文保持不变。"
        cancel={resume} discard={close} />}
    </Modal>
  )
}

export const Tree = memo(function Tree({ source, language, copy, onOpenJson, originalJson, onEditJson,
  focusPath, treeFolds, onTreeFolds }: Props) {
  const [search, setSearch] = useState('')
  const query = useDeferredValue(search.trim())
  const [cursor, setCursor] = useState(0)
  const [editing, setEditing] = useState<{ item: Branch; original: string; root: Branch }>()
  const pendingEdit = useRef<{ text: string; hit: number } | undefined>(undefined)
  // Searching temporarily expands matching paths. Esc restores the original view.
  const [local, setLocal] = useState(initial)
  const [results, setResults] = useState(expanded)
  const json = language === 'json'
  const folds = query ? results : treeFolds ?? local
  const setFolds = query ? setResults : onTreeFolds ?? setLocal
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
  const focus = useMemo(() => tree && focusPath ? locate(tree, focusPath) : undefined, [tree, focusPath])
  const hits = filtered?.hits
  const current = focus?.target ?? hits?.[cursor]
  const term = filtered?.query ?? ''
  const rows = useMemo(
    () => tree ? rowsOf(tree, filtered?.included, folds, json, focus?.ancestors) : [],
    [tree, filtered, folds, json, focus],
  )
  useLayoutEffect(() => {
    setLocal(old => old.toggles.size ? { ...old, toggles: new Map() } : old)
  }, [tree, focus])
  useLayoutEffect(() => {
    setSelection(undefined)
    const pending = pendingEdit.current
    pendingEdit.current = undefined
    if (pending && originalJson === pending.text) {
      setCursor(Math.max(0, Math.min(pending.hit, (hits?.length ?? 0) - 1)))
      return
    }
    setCursor(0)
    setResults(expanded)
    if (scroller.current) scroller.current.scrollTop = 0
    setFirst(0)
  }, [tree, query])
  useLayoutEffect(() => setEditing(undefined), [tree, originalJson])
  function reveal() {
    const el = scroller.current
    if (!el || !current) return
    const index = rows.findIndex(({ item }) => item === current)
    if (index < 0) return
    const height = parseFloat(getComputedStyle(el).lineHeight)
    el.scrollTop = index * height - (el.clientHeight - height) / 2
    setFirst(Math.floor(el.scrollTop / height))
    el.scrollLeft = Math.max(0, (rows[index].depth * 1.5 + 5) * height / 1.95 - el.clientWidth / 2)
  }
  useLayoutEffect(reveal, [current, rows])
  function move(by: number) {
    if (!hits?.length) return
    const next = (cursor + by + hits.length) % hits.length
    if (!rows.some(({ item }) => item === hits[next])) setResults(expanded)
    else if (next === cursor) reveal()
    setCursor(next)
  }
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
      {!focusPath && <div className="tree-bar">
        <div className="tree-search" title={(language === 'xml' ? '搜索键名或值' : '搜索键名或值，或输入 JSONPath，如 $.items[0].id') + ' (' + mod + ' F)'}>
          <Search size={14} />
          <input ref={input} aria-label="搜索键名或值" placeholder={language === 'xml' ? '搜索键名或值' : '搜索键名、值或 JSONPath'} value={search}
            spellCheck={false} onChange={(event) => setSearch(event.currentTarget.value)}
            onKeyDown={(event) => {
              if (event.nativeEvent.isComposing) return
              if (event.key === 'Enter' && search) {
                event.preventDefault()
                move(event.shiftKey ? -1 : 1)
              }
              if (event.key === 'Escape' && search) {
                event.preventDefault()
                setSearch('')
              }
            }} />
          {search && (
            <>
              <span role="status">{hits?.length ? (cursor + 1) + '/' + hits.length : '0'}</span>
              <button title="上一个匹配 (Shift Enter)" aria-label="上一个匹配" disabled={!hits?.length} onClick={() => move(-1)}>
                <ChevronUp size={15} />
              </button>
              <button title="下一个匹配 (Enter)" aria-label="下一个匹配" disabled={!hits?.length} onClick={() => move(1)}>
                <ChevronDown size={15} />
              </button>
              <button title="清空搜索" aria-label="清空搜索" onClick={() => { setSearch(''); input.current?.focus() }}>
                <X size={14} />
              </button>
            </>
          )}
        </div>
        <button className="icon-button" title="全部展开" aria-label="全部展开" onClick={() => expand('all')}>
          <ChevronsUpDown size={16} />
        </button>
        <button className="icon-button" title="全部折叠" aria-label="全部折叠" onClick={() => expand('none')}>
          <ChevronsDownUp size={16} />
        </button>
      </div>}
      <div className="tree-scroll" ref={scroller} onScroll={(event) => {
        setSelection(undefined)
        if (virtual) {
          const el = event.currentTarget
          setFirst(Math.floor(el.scrollTop / parseFloat(getComputedStyle(el).lineHeight)))
        }
      }}>
        {!rows.length && <div className="tree-empty">{filtered?.empty}</div>}
        <div style={{ paddingTop: start * 1.95 + 'em', paddingBottom: (rows.length - end) * 1.95 + 'em' }}>
          {rows.slice(start, end).map(({ item, depth, open, id, defaultOpen }, index) => {
            const folder = !!item.children?.length
            const collection = json && (item.type === 'Object' || item.type === 'Array')
            const toggle = () => {
              const toggles = new Map(folds.toggles)
              if (open === defaultOpen) toggles.set(id, !open)
              else toggles.delete(id)
              setFolds({ mode: folds.mode, toggles })
            }
            const FolderIcon = item.type === 'Array' ? Brackets : Box
            const ToggleIcon = json ? open ? SquareMinus : SquarePlus : ChevronRight
            const label = <><b>{highlight(item.name || '""', term)}</b>
              {collection ? (!open || !folder) && <span className="tree-size">({item.value.slice(1, -1)})</span>
                : !item.embedded && <span className={'tree-' + item.type}>{item.children ? item.value : highlight(item.value, term)}</span>}</>
            return (
              <div key={start + index} className={'tree-line' + (folder ? '' : ' leaf')}
                aria-current={current === item ? 'true' : undefined}
                onContextMenu={(event) => {
                  if (!item.path) return
                  event.preventDefault()
                  event.stopPropagation()
                  const target = event.currentTarget.querySelector<HTMLButtonElement>('.node-label')!
                  setSelection({ item, target, point: { x: event.clientX, y: event.clientY } })
                }}>
                <span className="tree-guides" style={{ width: depth * 1.5 + 'em' }} />
                {folder && (
                  <button className="tree-arrow" aria-expanded={open} onClick={toggle}
                    aria-label={(open ? '折叠 ' : '展开 ') + item.name}>
                    <ToggleIcon size={14} />
                  </button>
                )}
                {item.path ? (
                  <button className="node-label" title={collection && folder ? '点击展开或折叠，右键查看节点操作' :
                    item.xml ? '复制 XPath 或节点值' : '点击或右键查看节点操作'}
                    aria-expanded={collection && folder ? open : undefined}
                    onClick={(event) => collection && folder ? toggle() : setSelection({ item, target: event.currentTarget })}>
                    {collection && <FolderIcon size={14} className={'tree-kind tree-' + item.type} aria-hidden="true" />}
                    {label}
                  </button>
                ) : <button className="tree-range" onClick={toggle}>{label}</button>}
                {collection && folder && <button className="tree-more" title="节点操作" aria-label={'节点操作 ' + item.name}
                  onClick={(event) => setSelection({ item, target: event.currentTarget })}><Ellipsis size={15} /></button>}
                {item.embedded && (folder ? (
                  <button className="tree-embedded" aria-expanded={open} title={open ? '折叠内嵌 JSON' : '展开内嵌 JSON'}
                    onClick={toggle}>{item.value}</button>
                ) : <span className="tree-embedded">{item.value}</span>)}
              </div>
            )
          })}
        </div>
      </div>
      {selection && <NodeMenu selection={selection} copy={copy} onOpenJson={onOpenJson}
        edit={onEditJson && originalJson !== undefined
          ? () => setEditing({ item: selection.item, original: originalJson, root: tree }) : undefined}
        close={() => setSelection(undefined)} />}
      {editing && editing.root === tree && editing.original === originalJson && onEditJson &&
        <EditNode {...editing} close={() => setEditing(undefined)} save={(text) => {
          if (text === originalJson) return
          pendingEdit.current = { text, hit: hits?.indexOf(editing.item) ?? -1 }
          onEditJson(text)
        }} />}
    </div>
  )
})
