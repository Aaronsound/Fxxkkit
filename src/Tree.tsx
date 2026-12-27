import { memo, useDeferredValue, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import {
  Braces, ChevronDown, ChevronUp, ChevronsDownUp, ChevronsUpDown, CodeXml,
  Box, Brackets, Copy, Diamond, Ellipsis, FileJson, Pencil, Search, SquareArrowOutUpRight, SquareMinus, SquarePlus, X,
} from 'lucide-react'
import { branchAt, jsonEdit, jsonTree, routeTo, xmlMarkup, xmlPreview, xmlTree, type Branch } from './documentTree'
import { matches } from './treeSearch'
import { changeFolds, positionOf, type Expansion, type TreeFolds } from './treeView'
import TreeDetails from './TreeDetails'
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
export type { TreeFolds, TreeView } from './treeView'
type Row = { item: Branch; depth: number; open: boolean; id: string; defaultOpen: boolean; parent?: Row; last: boolean }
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

// JSON keys survive edits and sorting. The occurrence distinguishes duplicate
// keys, and the parent route disambiguates identical embedded documents.
function foldId(item: Branch, prefix: string, occurrence: number) {
  return !item.children ? '' : item.xml ? item.path : prefix + JSON.stringify([item.name, item.type, occurrence])
}

// Navigating to a hidden match must not undo folds on unrelated branches.
function openPath(root: Branch, target: Branch, folds: TreeFolds): TreeFolds {
  const toggles = new Map(folds.toggles)
  let parent = root
  let id = foldId(parent, '', 0)
  for (const step of routeTo(root, target)) {
    if (folds.mode === 'all') toggles.delete(id)
    else toggles.set(id, true)
    parent = branchAt(parent, [step])!
    id = foldId(parent, id, step.occurrence)
  }
  return { mode: folds.mode, toggles }
}

// Keep the matching ancestors and the tree's original order even when the
// matching field is in a closed group or an encoded document.
function rowsOf(
  root: Branch,
  included: Set<Branch> | undefined,
  { mode, toggles }: TreeFolds,
  ancestors?: Set<Branch>,
) {
  const rows: Row[] = []
  function visit(item: Branch, depth: number, parent?: Row, occurrence = 0) {
    if (included && !included.has(item)) return
    const id = foldId(item, parent?.id ?? '', occurrence)
    const show = ancestors ? ancestors.has(item) : depth === 0
    const defaultOpen = mode === 'all' || (mode === 'initial' && show)
    const open = toggles.get(id) ?? defaultOpen
    const row: Row = { item, depth, open, id, defaultOpen, parent, last: false }
    rows.push(row)
    if (!open || !item.children?.length) return
    const seen = !item.xml && item.children.some(child => child.rawKey && child.children)
      ? new Map<string, number>() : undefined
    let last: Row | undefined
    item.children.forEach(child => {
      const n = seen?.get(child.name) ?? 0
      seen?.set(child.name, n + 1)
      const at = rows.length
      visit(child, depth + 1, row, n)
      if (rows.length > at) last = rows[at]
    })
    if (last) last.last = true
  }
  visit(root, 0)
  return rows
}

// Only build connector paths for mounted rows. Ancestors ending at this
// branch should not draw a dotted line through all its descendants.
function Guides({ row }: { row: Row }) {
  const width = (row.depth + 1) * 18
  const x = width - 9
  let path = row.depth ? 'M' + x + ' 0v' + (row.last ? 9 : 18) + 'M' + x + ' 9h10' : ''
  for (let p = row.parent; p?.depth; p = p.parent) {
    if (!p.last) path += 'M' + (p.depth * 18 + 9) + ' 0v18'
  }
  return <svg className="tree-guides" viewBox={'0 0 ' + width + ' 18'} aria-hidden="true"
    style={{ width: row.depth + 1 + 'lh' }}>
    <path d={path} fill="none" stroke="currentColor" strokeDasharray="1 2" />
  </svg>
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
  const markup = xmlMarkup(item)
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
      <button onClick={() => pick(item.path)}>
        <Braces size={15} />{item.xml ? '复制 XPath' : '复制 JSONPath'}
      </button>
      <button onClick={() => pick(item.xml?.textContent ?? item.raw ?? '')}>
        <Copy size={15} />{item.xml ? '复制原始值' : '复制字段值'}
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
      {markup && (
        <button onClick={() => pick(markup())}>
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
  const [invalid, setInvalid] = useState('')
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
    } catch (error) {
      setInvalid(error instanceof SyntaxError || !(error instanceof Error)
        ? '请输入有效的 JSON 值，字符串需要用双引号包裹。' : error.message)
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
          aria-invalid={!!invalid} onChange={(event) => { setValue(event.target.value); setInvalid('') }}
          onKeyDown={(event) => {
            if (event.key === 'Enter' && (event.metaKey || event.ctrlKey) && !event.nativeEvent.isComposing) {
              event.preventDefault()
              apply()
            }
          }} />
        {invalid ? <p role="alert">{invalid}</p>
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

export const Tree = memo(function Tree(props: Props) {
  // Attach a distinct state even when the user searches before opening a node.
  const folds = useMemo(() => props.treeFolds ?? { ...initial }, [props.treeFolds])
  useLayoutEffect(() => {
    if (!props.treeFolds) props.onTreeFolds?.(folds)
  }, [folds, props.treeFolds, props.onTreeFolds])
  const position = positionOf(folds)
  return <TreePanel key={position.id} {...props} position={position} />
})

function TreePanel({ source, language, copy, onOpenJson, originalJson, onEditJson,
  focusPath, treeFolds, onTreeFolds, position }: Props & { position: ReturnType<typeof positionOf> }) {
  const [search, setSearchText] = useState(position.search ?? '')
  const [embeddedOnly, setEmbeddedOnly] = useState(!!position.embeddedOnly)
  const [literal, setLiteral] = useState(!!position.literal)
  function setSearch(text: string) {
    if (!query && text.trim() && scroller.current) remember(scroller.current)
    setInspected(undefined)
    position.search = text
    setEmbeddedOnly(false)
    setLiteral(false)
    setSearchText(text)
  }
  function switchScope(embedded: boolean) {
    setInspected(undefined)
    setEmbeddedOnly(embedded)
    input.current?.focus()
  }
  function switchLiteral(next: boolean) {
    setLiteral(next)
    switchScope(false)
  }
  const requested = search.trim()
  const query = useDeferredValue(requested)
  const [cursor, setCursor] = useState(position.cursor ?? 0)
  const [editing, setEditing] = useState<{ item: Branch; original: string; root: Branch }>()
  const pendingEdit = useRef<{ text: string; hit: number } | undefined>(undefined)
  // Searching temporarily expands matching paths. Esc restores the original view.
  const [local, setLocal] = useState(initial)
  const [results, setResults] = useState(position.results ?? expanded)
  const json = language === 'json'
  const folds = query ? results : treeFolds ?? local
  function setFolds(next: TreeFolds) {
    if (query) setResults(next)
    else if (onTreeFolds && treeFolds) onTreeFolds(changeFolds(treeFolds, next))
    else setLocal(next)
  }
  const [selection, setSelection] = useState<Selection>()
  const [browseRoute, setBrowseRoute] = useState(position.selected)
  const [inspected, setInspected] = useState(position.inspected)
  const input = useRef<HTMLInputElement>(null)
  const scroller = useRef<HTMLDivElement>(null)
  const [first, setFirst] = useState(() => Math.floor((query ? position.match : position.browse)?.row ?? 0))
  const { tree, failure } = useMemo(() => {
    try {
      return { tree: language === 'xml' ? xmlTree(source) : jsonTree(source) }
    } catch (error) {
      return { failure: error instanceof Error && error.message.startsWith('嵌套超过')
        ? error.message : '无法展开当前结构，请切换到代码视图。' }
    }
  }, [source, language])
  const filtered = useMemo(() => tree && matches(tree, query, embeddedOnly, literal), [tree, query, embeddedOnly, literal])
  const focus = useMemo(() => tree && focusPath ? locate(tree, focusPath) : undefined, [tree, focusPath])
  const hits = filtered?.hits
  const current = focus?.target ?? hits?.[cursor]
  // Search owns the detail pane until Esc. A click on a non-hit (e.g. its
  // parent) overrides it only until the next navigation or search.
  const route = query ? inspected : browseRoute
  const remembered = useMemo(() => {
    const item = tree && route ? branchAt(tree, route) : undefined
    return item && (!filtered || filtered.included.has(item)) ? item : undefined
  }, [tree, route, filtered])
  const selected = focusPath || requested !== query ? undefined :
    query ? current && (remembered ?? current) : remembered
  function select(item: Branch) {
    if (!tree) return
    if (!query) return setBrowseRoute(routeTo(tree, item))
    const index = hits?.indexOf(item) ?? -1
    if (index >= 0) setCursor(index)
    setInspected(index < 0 ? routeTo(tree, item) : undefined)
  }
  const term = filtered?.query ?? ''
  const rows = useMemo(
    () => tree ? rowsOf(tree, filtered?.included, folds, focus?.ancestors) : [],
    [tree, filtered, folds, focus],
  )
  const currentIndex = useMemo(() => current ? rows.findIndex(row => row.item === current) : -1, [rows, current])
  useLayoutEffect(() => {
    setLocal(old => old.toggles.size ? { ...old, toggles: new Map() } : old)
  }, [focusPath])
  useLayoutEffect(() => setEditing(undefined), [tree, originalJson])
  useLayoutEffect(() => {
    position.selected = browseRoute
    position.inspected = inspected
  }, [position, browseRoute, inspected])
  function visible(el: HTMLDivElement, index: number, height: number) {
    return index >= 0 && index * height >= el.scrollTop - 1 &&
      (index + 1) * height <= el.scrollTop + el.clientHeight + 1
  }
  function remember(el: HTMLDivElement, index = currentIndex) {
    if (!el.clientHeight) return
    const height = parseFloat(getComputedStyle(el).lineHeight)
    const row = el.scrollTop / height
    const bottom = el.scrollTop > 0 && el.scrollHeight - el.clientHeight - el.scrollTop < 1
    const hitVisible = current ? visible(el, index, height) : undefined
    position[query ? 'match' : 'browse'] = { row, left: el.scrollLeft, bottom, hitVisible }
    if (virtual) setFirst(Math.floor(row))
  }
  const pendingMark = useRef<Branch | null>(null)
  function revealMark() {
    const el = scroller.current
    if (!el || !pendingMark.current || pendingMark.current !== current) return
    const line = el.querySelector('.tree-line[aria-current=true]')
    if (!line) return
    pendingMark.current = null
    const mark = line.querySelector('mark')
    if (!mark) return
    const box = mark.getBoundingClientRect()
    const left = box.left - el.getBoundingClientRect().left
    if (left < 0 || left + box.width > el.clientWidth) {
      el.scrollLeft += left - Math.max(0, (el.clientWidth - box.width) / 2)
      remember(el)
    }
  }
  // A jump can land outside the mounted virtual range. Measure only after
  // the correct row is mounted, never on an ordinary user scroll.
  useLayoutEffect(revealMark, [current, first])
  function reveal(target = current) {
    const el = scroller.current
    if (!el || !target) return
    const index = target === current ? currentIndex : rows.findIndex(({ item }) => item === target)
    if (index < 0) return
    const height = parseFloat(getComputedStyle(el).lineHeight)
    el.scrollTop = index * height - (el.clientHeight - height) / 2
    el.scrollLeft = Math.max(0, (rows[index].depth + 3) * height - el.clientWidth / 2)
    remember(el, index)
    pendingMark.current = term ? target : null
    revealMark()
  }
  // Activity resumes layout effects when switching windows. A resume is not
  // a new search: restore the user's viewport, even if they scrolled away
  // from the hit. Escape returns to the independent unfiltered viewport.
  const lastQuery = useRef(query)
  const moving = useRef(false)
  useLayoutEffect(() => {
    setSelection(undefined)
    const fresh = query !== lastQuery.current || embeddedOnly !== !!position.embeddedOnly || literal !== !!position.literal
    lastQuery.current = query
    position.embeddedOnly = embeddedOnly
    position.literal = literal
    if (fresh) {
      position.match = undefined
      setResults(expanded)
    }
    const pending = pendingEdit.current
    pendingEdit.current = undefined
    const edited = pending && originalJson === pending.text
    const index = fresh ? 0 : edited ? pending.hit : cursor
    const next = Math.max(0, Math.min(index, (hits?.length ?? 0) - 1))
    setCursor(next)
    const el = scroller.current
    if (!el) return
    const offset = query ? position.match : position.browse
    if (focus || (hits?.length && (edited || !offset || next !== cursor))) {
      moving.current = fresh && results !== expanded
      reveal(focus?.target ?? hits?.[next])
      return
    }
    const height = parseFloat(getComputedStyle(el).lineHeight)
    el.scrollTop = offset?.bottom ? el.scrollHeight : (offset?.row ?? 0) * height
    el.scrollLeft = offset?.left ?? 0
    // Appending results while looking at the last hit changes where the
    // bottom is. Keep a previously visible hit in view, but respect a manual
    // scroll away or a deliberately collapsed parent.
    if (current && offset?.hitVisible !== false && !visible(el, currentIndex, height)) {
      if (currentIndex < 0 && tree) {
        moving.current = true
        setResults(openPath(tree, current, results))
      } else reveal()
      return
    }
    remember(el)
    // On remount the details pane measures its width in a layout effect.
    // Retry a clamped horizontal offset once the final viewport is known.
    if (offset && el.scrollLeft < offset.left) {
      const frame = requestAnimationFrame(() => {
        el.scrollLeft = offset.left
        remember(el)
      })
      return () => cancelAnimationFrame(frame)
    }
  }, [tree, query, embeddedOnly, literal, focus])
  useLayoutEffect(() => {
    position.cursor = cursor
    position.results = results
    if (moving.current) {
      moving.current = false
      reveal()
    } else if (query && scroller.current) remember(scroller.current)
  }, [cursor, results])
  function move(by: number) {
    if (!tree || !hits?.length) return
    setInspected(undefined)
    const next = (cursor + by + hits.length) % hits.length
    moving.current = true
    if (!rows.some(({ item }) => item === hits[next])) setResults(openPath(tree, hits[next], results))
    else if (next === cursor) {
      moving.current = false
      reveal()
    }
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
  const end = virtual ? Math.min(rows.length, start + 72 + Math.ceil(innerHeight / 16)) : rows.length
  function expand(mode: Expansion) {
    setFolds({ mode, toggles: new Map() })
    if (scroller.current) {
      scroller.current.scrollTo(0, 0)
      remember(scroller.current)
    }
    setFirst(0)
  }
  if (!tree) return <div className="error">{failure}</div>
  const searchHint = json ? '搜索键名、值或 JSONPath' : '搜索节点名、值或完整 XPath'
  return (
    <div className={'tree tree-panel ' + (json ? 'json-tree' : 'xml-tree')}>
      {!focusPath && <div className="tree-bar">
        <div className="tree-search" title={searchHint + (json ? '，如 $.items[0].id' : '，如 /orders/order[1]/@id') + ' (' + mod + ' F)'}>
          <Search size={14} />
          <input ref={input} aria-label="搜索键名或值" placeholder={searchHint} value={search}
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
      {literal && <div className="tree-scope">
        普通文本搜索
        <button onClick={() => switchLiteral(false)}>按路径搜索</button>
      </div>}
      {filtered && (filtered.innerCount > 0 || embeddedOnly) && (
        <div className="tree-scope" role="group" aria-label="JSONPath 搜索范围">
          <button aria-label="当前文档" aria-pressed={!embeddedOnly} onClick={() => switchScope(false)}>
            当前文档 <span>{filtered.outerCount}</span>
          </button>
          <button aria-label="内嵌 JSON" aria-pressed={embeddedOnly} onClick={() => switchScope(true)}
            title="在内嵌 JSON 中按相对路径查找">
            内嵌 JSON <span>{filtered.innerCount}</span>
          </button>
        </div>
      )}
      <div className="tree-body">
        <div className="tree-scroll" ref={scroller} onScroll={(event) => {
          setSelection(undefined)
          remember(event.currentTarget)
        }}>
          {!rows.length && <div className="tree-empty">
            <div>{filtered?.empty}</div>
            {filtered?.pathSearch && <button onClick={() => switchLiteral(true)}>按普通文本搜索</button>}
          </div>}
          <div style={{ paddingTop: start + 'lh', paddingBottom: rows.length - end + 'lh' }}>
            {rows.slice(start, end).map((row, index) => {
              const { item, depth, open, id, defaultOpen } = row
              // Keep the internal root key stable for existing draft fold paths.
              const name = json && !depth ? 'JSON' : item.name || '""'
              const ordinal = item.xmlIndex ? '[' + item.xmlIndex + ']' : ''
              const folder = !!item.children?.length
              const collection = item.type === 'Object' || item.type === 'Array'
              const toggle = () => {
                const toggles = new Map(folds.toggles)
                if (open === defaultOpen) toggles.set(id, !open)
                else toggles.delete(id)
                setFolds({ mode: folds.mode, toggles })
              }
              const Kind = item.type === 'Array' ? Brackets : item.type === 'Object' ? Box : Diamond
              const ToggleIcon = open ? SquareMinus : SquarePlus
              const label = <><b>{json && !depth ? name : highlight(name, term)}</b>
                {ordinal && <span className="tree-index">{ordinal}</span>}
                {collection ? (!open || !folder) && <span className="tree-size">({item.value.slice(1, -1)})</span>
                  : !item.embedded && <>
                    <span className="tree-colon">:</span>
                    <span className={'tree-' + item.type}>{item.children ? item.value :
                      highlight(item.xml ? xmlPreview(item.value) : item.value, term)}</span>
                  </>}</>
              return (
                <div key={start + index} className={'tree-line' + (folder ? '' : ' leaf')}
                  aria-current={current === item ? 'true' : undefined}
                  data-selected={selected === item || undefined}
                  onClick={!focusPath ? () => select(item) : undefined}
                  onDoubleClick={folder ? event => {
                    if (!(event.target as Element).closest('button')) toggle()
                  } : undefined}
                  onContextMenu={(event) => {
                    event.preventDefault()
                    event.stopPropagation()
                    if (!focusPath) select(item)
                    const target = event.currentTarget.querySelector<HTMLButtonElement>('.node-label')!
                    setSelection({ item, target, point: { x: event.clientX, y: event.clientY } })
                  }}>
                  <Guides row={row} />
                  {folder && (
                    <button className="tree-arrow" aria-expanded={open} onClick={event => { event.stopPropagation(); toggle() }}
                      aria-label={(open ? '折叠 ' : '展开 ') + name + ordinal}>
                      <ToggleIcon size={14} />
                    </button>
                  )}
                  <button className="node-label" title={collection && folder ? '点击展开或折叠，右键查看节点操作' :
                    focusPath ? '查看节点操作' : '点击查看节点详情，右键查看操作'}
                    aria-expanded={collection && folder ? open : undefined}
                    onClick={(event) => {
                      if (collection && folder) {
                        if (event.detail < 2) toggle()
                      } else if (focusPath) setSelection({ item, target: event.currentTarget })
                    }}>
                    <Kind size={collection ? 14 : 11} className={'tree-kind kind-' + item.type} aria-hidden="true" />
                    {label}
                  </button>
                  <button className="tree-more" title="节点操作" aria-label={'节点操作 ' + name + ordinal}
                    onClick={(event) => setSelection({ item, target: event.currentTarget })}><Ellipsis size={15} /></button>
                  {item.embedded && (folder ? (
                    <button className="tree-embedded" aria-expanded={open} title={open ? '折叠内嵌 JSON' : '展开内嵌 JSON'}
                      onClick={toggle}>{item.value}</button>
                  ) : <span className="tree-embedded">{item.value}</span>)}
                </div>
              )
            })}
          </div>
        </div>
        {!focusPath && <TreeDetails item={selected} copy={copy} position={position} />}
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
}
