import { useEffect, useRef, useState } from 'react'
import { ArrowUpRight, FolderClock, RotateCcw, Search, Trash2 } from 'lucide-react'
import { tools } from './catalog'
import { actions } from './quickActions'
import type { DraftRow } from './draftStore'
import { Modal, ToolIcon } from './ui'
import './draft-manager.css'

type Props = {
  enabled: boolean
  ready: boolean
  failed: boolean
  inspect: () => Promise<DraftRow[]>
  manage: (row: DraftRow, discard: boolean) => Promise<void>
  close: () => void
}

function describe(row: DraftRow) {
  const id = row.tool ?? actions.find(item => item.label === row.action)?.id ?? 'text'
  const label = row.action || tools[id].name
  const title = row.name || row.filename || row.preview.slice(0, 90).trim().replace(/^#{1,6}\s+/, '').replace(/\s+/g, ' ') || label
  const mode = row.tool ? '工作区' : '极简模式'
  const time = new Date(row.savedAt).toLocaleString('zh-CN', {
    month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit',
  })
  return { row, id, title, label, mode, time }
}

export default function DraftManager({ enabled, ready, failed, inspect, manage, close }: Props) {
  const [rows, setRows] = useState<DraftRow[]>()
  const [selected, setSelected] = useState<DraftRow>()
  const [query, setQuery] = useState('')
  const [confirm, setConfirm] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [retry, setRetry] = useState(0)
  const search = useRef<HTMLInputElement>(null)
  useEffect(() => {
    if (!enabled || !ready) return
    let alive = true
    inspect().then(list => {
      if (alive) setRows(list)
    }).catch(() => {
      if (alive) setError('读取草稿失败，请重试')
    })
    return () => { alive = false }
  }, [enabled, ready, inspect, retry])

  const list = (rows ?? []).map(describe).filter(({ title, label, mode, row }) =>
    [title, label, mode, row.filename, row.preview].some(s => s?.toLowerCase().includes(query.trim().toLowerCase())))
  const item = list.find(entry => entry.row === selected) ?? list[0]
  const row = item?.row
  const empty = !enabled ? '自动保存已关闭，可在设置中开启。'
    : !ready && failed ? '无法读取本机草稿' : !rows ? '正在读取草稿…'
    : !rows.length ? '暂无草稿' : '没有匹配的草稿'

  async function run(discard: boolean) {
    if (busy || !row) return
    setBusy(true)
    try {
      await manage(row, discard)
      if (discard) {
        setSelected(list[list.indexOf(item) + 1]?.row ?? list[list.indexOf(item) - 1]?.row)
        setRows(old => old?.filter(entry => entry !== row))
      }
    } catch (err) {
      setError(err instanceof Error && !(err instanceof DOMException) ? err.message : '草稿处理失败，请刷新后重试')
    } finally {
      setBusy(false)
      setConfirm(false)
    }
  }

  return (
    <Modal title="草稿箱" className="draft-manager" close={() => {
      if (!busy) confirm ? setConfirm(false) : close()
    }}>
      {enabled && !!rows?.length && (
        <label className="draft-filter">
          <Search size={16} />
          <input ref={search} type="search" autoFocus placeholder="搜索名称、工具或预览内容" aria-label="搜索草稿"
            disabled={confirm || busy} value={query} onChange={e => { setQuery(e.target.value); setSelected(undefined) }} />
          <span>{list.length} 份</span>
        </label>
      )}
      {error ? <div className="draft-empty" role="alert">
        {error}
        <button className="button" onClick={() => { setError(''); setRows(undefined); setRetry(retry + 1) }}>刷新</button>
      </div> : !enabled || !row ? (
        <div className="draft-empty" role="status">
          <FolderClock size={29} />
          <strong>{empty}</strong>
          {enabled && rows && (rows.length ?
            <button className="button" onClick={() => { setQuery(''); search.current?.focus() }}>清空搜索</button> :
            <small>普通窗口中未保存的编辑会出现在这里。</small>)}
        </div>
      ) : <>
        <div className="draft-panes">
          <div className="draft-list" aria-label="本机草稿">
            {list.map(({ row: doc, id, title, time, mode }) => (
              <button key={doc.id + '/' + doc.key} disabled={busy || confirm} aria-current={doc === row}
                title={title} onClick={() => setSelected(doc)}>
                <ToolIcon id={id} size={17} />
                <span><strong>{title}</strong><small>{doc.live ? '编辑中' : mode} · {time}</small></span>
              </button>
            ))}
          </div>
          <section className="draft-preview" aria-label="原文预览">
            <div><strong title={item.title}>{item.title}</strong>
              <small>{item.mode} · {item.label} · {row.length.toLocaleString()} 字符</small>
            </div>
            <pre key={row.id + '/' + row.key}>{row.preview || '（原文为空）'}</pre>
            {row.preview.length < row.length && <small>仅预览前 4,096 个字符</small>}
          </section>
        </div>
        <footer>
          {confirm ? <>
            <span role="alert">{row.live ? '仅删除本机副本。窗口内容保留，再次编辑后会自动保存。' : '删除这份草稿后无法恢复。'}</span>
            <button className="button" disabled={busy} onClick={() => setConfirm(false)} autoFocus>取消</button>
            <button className="primary danger" disabled={busy} onClick={() => run(true)}>确认删除</button>
          </> : <>
            <button className="subtle delete-copy" disabled={busy} onClick={() => setConfirm(true)}>
              <Trash2 size={15} />删除草稿
            </button>
            <button className="primary" disabled={busy} onClick={() => run(false)}>
              {row.live ? <><ArrowUpRight size={16} />前往窗口</> : <><RotateCcw size={15} />恢复草稿</>}
            </button>
          </>}
        </footer>
      </>}
    </Modal>
  )
}
