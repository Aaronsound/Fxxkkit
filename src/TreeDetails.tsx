import { useLayoutEffect, useMemo, useRef, useState } from 'react'
import { ChevronLeft, ChevronRight, Copy, PanelRightOpen, X } from 'lucide-react'
import { xmlMarkup, xmlPreview, type Branch } from './documentTree'
import type { positionOf } from './treeView'
import './tree-details.css'

type Props = {
  item?: Branch
  copy: (value: string) => void
  position: ReturnType<typeof positionOf>
}

const pageSize = 4096
// Keep surrogate pairs together at preview boundaries. Copy always uses the
// original token, including numeric precision, quotes and escape sequences.
function boundary(text: string, offset: number) {
  return /[\uDC00-\uDFFF]/.test(text[offset]) ? offset - 1 : offset
}

function Details({ item, copy, page: requestedPage, setPage }: Omit<Props, 'position'> & {
  page: number
  setPage: (page: number) => void
}) {
  const body = useRef<HTMLDivElement>(null)
  useLayoutEffect(() => {
    body.current?.scrollTo(0, 0)
  }, [item])
  const raw = useMemo(() => item?.xml?.textContent ?? item?.raw ?? item?.value ?? '', [item])
  const markup = xmlMarkup(item)
  const total = Math.ceil(raw.length / pageSize)
  const container = item?.type === 'Object' || item?.type === 'Array'
  const summary = container ? (item.xml ? '元素' : item.type === 'Object' ? '对象' : '数组') + ' (' + item.children!.length + ')'
    : raw.length > 96 ? raw.slice(0, boundary(raw, 96)) + '…' : raw
  const canPreview = container || summary !== raw
  // The source may have become shorter while the code view was visible.
  const page = canPreview ? Math.min(requestedPage, Math.max(0, total - 1)) : -1
  return (
    <div className="tree-details-body" ref={body}>
      <div className="tree-details-row tree-details-columns"><span>Key</span><span>Value</span></div>
      {!item ? <p>点击树形节点查看详情</p> : <>
        <div className="tree-details-row">
          <span>{item.path === '$' ? 'JSON' : item.name || '""'}</span>
          <span>{item.xml && !container ? xmlPreview(summary) : summary}</span>
        </div>
        <div className="tree-details-field">
          {item.xml ? 'XPath' : item.inner ? '内嵌 JSONPath' : 'JSONPath'}
          <button aria-label="复制详情路径" title={item.xml ? '复制 XPath' : '复制 JSONPath'} onClick={() => copy(item.path)}>
            <Copy size={13} />
          </button>
        </div>
        <code>{item.path}</code>
        <div className="tree-details-field">
          {canPreview ? (
            <button className="tree-details-preview" aria-expanded={page >= 0}
              onClick={() => setPage(page < 0 ? 0 : -1)}>
              {page < 0 ? '查看' : '收起'}{item.xml ? '原始值' : '完整值'}
            </button>
          ) : item.xml ? '原始值' : '节点值'}
          <button aria-label="复制详情值" title={item.xml ? '复制原始值' : '复制完整值'}
            onClick={() => copy(raw)}><Copy size={13} /></button>
        </div>
        {page >= 0 && <>
          {total > 1 && <div className="tree-details-pages">
            <button aria-label="详情上一段" title="上一段" disabled={!page} onClick={() => setPage(page - 1)}>
              <ChevronLeft size={14} />
            </button>
            {page + 1} / {total}
            <button aria-label="详情下一段" title="下一段" disabled={page + 1 >= total} onClick={() => setPage(page + 1)}>
              <ChevronRight size={14} />
            </button>
          </div>}
          <pre key={page}>{raw.slice(boundary(raw, page * pageSize), boundary(raw, (page + 1) * pageSize))}</pre>
        </>}
        {markup && <div className="tree-details-field">
          节点 XML
          <button aria-label="复制详情节点 XML" title="复制节点 XML" onClick={() => copy(markup())}>
            <Copy size={13} />
          </button>
        </div>}
      </>}
    </div>
  )
}

export default function TreeDetails({ item, copy, position }: Props) {
  const root = useRef<HTMLDivElement>(null)
  const previous = useRef(item)
  const [page, setPage] = useState(position.detailsPage ?? -1)
  function preview(n: number) {
    position.detailsPage = n
    setPage(n)
  }
  useLayoutEffect(() => {
    if (previous.current !== item) preview(-1)
    previous.current = item
  }, [item])
  const [space, setSpace] = useState(0)
  const [open, setOpen] = useState(position.detailsOpen ?? true)
  const [preferred, setPreferred] = useState(position.detailsWidth)
  useLayoutEffect(() => {
    const parent = root.current!.parentElement!
    const measure = () => setSpace(parent.clientWidth)
    measure()
    const observer = new ResizeObserver(measure)
    observer.observe(parent)
    return () => observer.disconnect()
  }, [])
  const narrow = space < 325
  const min = 145
  const max = space - 165
  const clamp = (n: number) => Math.max(min, Math.min(max, Math.round(n)))
  const width = clamp(preferred ?? Math.min(230, Math.max(170, space * .28)))
  function toggle(value: boolean) {
    position.detailsOpen = value
    setOpen(value)
  }
  function resize(value?: number) {
    position.detailsWidth = value === undefined ? undefined : clamp(value)
    setPreferred(position.detailsWidth)
  }
  return (
    <div className="tree-details" ref={root} style={{ width: open && !narrow ? width : 25 }}>
      {!open || narrow ? (
        <button aria-label="显示节点详情" disabled={narrow} onClick={() => toggle(true)}
          title={narrow ? '拉宽树形区域后可显示节点详情' : '显示节点详情'}><PanelRightOpen size={15} /></button>
      ) : <>
        <div className="tree-details-handle" role="separator" tabIndex={0} aria-orientation="vertical"
          aria-label="调整节点详情宽度" aria-valuemin={min} aria-valuemax={max} aria-valuenow={width}
          title="拖动调整节点详情宽度，双击还原" onDoubleClick={() => resize()}
          onPointerDown={e => e.currentTarget.setPointerCapture(e.pointerId)}
          onPointerMove={e => {
            if (e.currentTarget.hasPointerCapture(e.pointerId))
              resize(root.current!.getBoundingClientRect().right - e.clientX)
          }}
          onKeyDown={e => {
            if (e.key === 'ArrowLeft') resize(width + 12)
            else if (e.key === 'ArrowRight') resize(width - 12)
            else if (e.key === 'Home') resize()
            else return
            e.preventDefault()
          }} />
        <div className="tree-details-heading">节点详情
          <button aria-label="关闭节点详情" title="关闭节点详情" onClick={() => toggle(false)}><X size={14} /></button>
        </div>
        <Details item={item} copy={copy} page={page} setPage={preview} />
      </>}
    </div>
  )
}
