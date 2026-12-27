import { useEffect, useMemo, useRef, useState } from 'react'
import {
  ChevronRight, Copy, CornerDownLeft, Download, FileText, HardDrive, NotebookPen,
  Pencil, Pin, PinOff, Search, SquareCheckBig, Trash2, X,
} from 'lucide-react'
import { download, mod } from './catalog'
import { MarkdownPreview } from './Markdown'
import { NoteConflict, noteFilename, notesMarkdown, type Note, type NoteKind } from './noteStore'
import { IconButton, usePendingOperation } from './ui'
import { noteError, type useNotes } from './useNotes'
import './notes.css'

type Notebook = ReturnType<typeof useNotes>
type Input = Pick<Note, 'text' | 'kind'>
type Filter = NoteKind | 'all'
type Props = { notebook: Notebook; close: () => void; copy: (text: string) => Promise<boolean> }

const inputKey = 'fxxkkit.notes.composer'
const filters = { all: '全部', task: '待办', note: '笔记' }
const clock = new Intl.DateTimeFormat('zh-CN', { hour: '2-digit', minute: '2-digit', hourCycle: 'h23' })

function initialInput(): Input {
  try {
    const saved = JSON.parse(localStorage.getItem(inputKey) || 'null')
    if (typeof saved?.text === 'string' && ['note', 'task'].includes(saved.kind)) return saved
  } catch { /* The composer can still be used without localStorage. */ }
  return { text: '', kind: 'task' }
}

function dateLabel(time: number) {
  const date = new Date(time)
  const now = new Date()
  const year = date.getFullYear() === now.getFullYear() ? '' : date.getFullYear() + ' 年 '
  if (date.toDateString() === now.toDateString()) return '今天'
  now.setDate(now.getDate() - 1)
  if (date.toDateString() === now.toDateString()) return '昨天'
  return year + (date.getMonth() + 1) + ' 月 ' + date.getDate() + ' 日'
}

function listNotes(notes: Note[], filter: Filter, query: string) {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean)
  const active: Note[] = []
  const done: Note[] = []
  for (const note of notes) {
    if (filter !== 'all' && note.kind !== filter) continue
    if (words.length) {
      const text = note.text.toLowerCase()
      if (!words.every(word => text.includes(word))) continue
    }
    if (note.done) done.push(note)
    else active.push(note)
  }
  active.sort((a, b) => Number(b.pinned) - Number(a.pinned) || b.createdAt - a.createdAt)
  done.sort((a, b) => (b.completedAt ?? b.updatedAt) - (a.completedAt ?? a.updatedAt))
  return { active, done }
}

function Body({ note, update }: { note: Note; update: (text: string) => void }) {
  const preview = useRef<HTMLElement>(null)
  const editor = useRef<HTMLTextAreaElement>(null)
  const [full, setFull] = useState(false)
  const { text } = note
  // Keep structured snippets readable verbatim, and bound Markdown work for large selections.
  const raw = /^\s*(?:<|\{|\[\s*(?:\{|\[|"|\d|\]))/.test(text) || text.length > 32000
  const long = text.length > 260 || text.split('\n', 7).length > 6
  const value = long && !full ? text.slice(0, 260).split('\n', 6).join('\n') + '…' : text
  return (
    <div className="note-body">
      {note.kind === 'task' || raw || value !== text
        ? <div className={raw ? 'note-raw' : 'note-plain'}>{value}</div>
        : <MarkdownPreview className="md-render note-markdown" ref={preview} editor={editor}
            source={text} value={text} start={0} onChange={update} />}
      {long && <button className="note-more" aria-expanded={full} onClick={() => setFull(!full)}>
        {full ? '收起全文' : '展开全文'}
      </button>}
    </div>
  )
}

export default function Notes({ notebook, close, copy }: Props) {
  const { notes, ready, error, refresh } = notebook
  const dialog = useRef<HTMLDialogElement>(null)
  const area = useRef<HTMLTextAreaElement>(null)
  const search = useRef<HTMLInputElement>(null)
  const list = useRef<HTMLDivElement>(null)
  const [draft, setDraft] = useState(initialInput)
  const [edit, setEdit] = useState<{ original: Note; input: Input; conflict?: boolean }>()
  const [filter, setFilter] = useState<Filter>('all')
  const [query, setQuery] = useState('')
  const [completed, setCompleted] = useState(false)
  const [limit, setLimit] = useState(50)
  const [doneLimit, setDoneLimit] = useState(50)
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState('')
  const [failure, setFailure] = useState('')
  const [deleted, setDeleted] = useState<Note>()
  const [draftFailed, setDraftFailed] = useState(false)
  const { text, kind } = edit?.input ?? draft
  const dirty = edit && (text !== edit.original.text || kind !== edit.original.kind)
  const { requestClose, confirmation } = usePendingOperation(close, busy,
    dirty ? '正在编辑的记录还没有保存修改。' : draftFailed && draft.text ? '输入的内容未能暂存，关闭后会丢失。' : '')
  const { active, done } = useMemo(() => listNotes(notes, filter, query), [notes, filter, query])
  const count = active.length + done.length
  const pending = useMemo(() => notes.filter(n => n.kind === 'task' && !n.done).length, [notes])

  useEffect(() => {
    dialog.current!.showModal()
    area.current?.focus()
  }, [])
  useEffect(() => {
    if (!message) return
    const id = window.setTimeout(() => setMessage(''), 2600)
    return () => clearTimeout(id)
  }, [message])
  useEffect(() => {
    if (!deleted) return
    const id = window.setTimeout(() => setDeleted(undefined), 8000)
    return () => clearTimeout(id)
  }, [deleted])
  useEffect(() => {
    list.current?.scrollTo(0, 0)
    setLimit(50)
    setDoneLimit(50)
    setCompleted(!!query.trim())
  }, [query, filter])

  function update(input: Input) {
    if (edit) return setEdit({ ...edit, input })
    setDraft(input)
    try {
      if (input.text) localStorage.setItem(inputKey, JSON.stringify(input))
      else localStorage.removeItem(inputKey)
      setDraftFailed(false)
    } catch { setDraftFailed(true) }
  }
  function select(next: Filter) {
    setFilter(next)
    if (!edit && !text && next !== 'all') setDraft({ text: '', kind: next })
  }
  async function run(action: () => Promise<void>) {
    if (busy) return
    setFailure('')
    setBusy(true)
    try { await action() }
    catch (err) { setFailure(noteError(err)) }
    finally { setBusy(false) }
  }
  function save() {
    if (!ready || !text.trim() || busy) return
    void run(async () => {
      if (edit) {
        if (edit.conflict) await notebook.add(text, kind)
        else {
          try { await notebook.change(edit.original, { text, kind }) }
          catch (err) {
            if (!(err instanceof NoteConflict)) throw err
            setEdit({ ...edit, conflict: true })
            setFailure('原记录已在其他窗口变更，可将本次修改另存为新记录。')
            return
          }
        }
        setEdit(undefined)
        setMessage(edit.conflict ? '已另存为新记录' : '已保存修改')
      } else {
        await notebook.add(text, kind)
        update({ text: '', kind })
        list.current?.scrollTo(0, 0)
      }
      setQuery('')
      if (filter !== 'all') setFilter(kind)
      area.current?.focus()
    })
  }
  function startEdit(original: Note) {
    setEdit({ original, input: { text: original.text, kind: original.kind } })
    area.current?.focus()
  }
  function exportNotes() {
    void run(async () => {
      const content = notesMarkdown([...active, ...done])
      const filename = noteFilename()
      if (window.fxxkkit) {
        if (!await window.fxxkkit.saveMarkdown(filename, content)) return
      } else download(content, filename)
      setMessage('已导出 ' + count + ' 条记录')
    })
  }

  function row(note: Note) {
    const { id, done, pinned, createdAt } = note
    const editing = edit?.original.id === id
    const change = (patch: Parameters<Notebook['change']>[1]) => run(() => notebook.change(note, patch))
    const when = new Date(note.completedAt ?? createdAt)
    return (
      <li key={id} className={'note-row' + (done ? ' is-done' : '') + (editing ? ' is-editing' : '')}>
        {note.kind === 'task'
          ? <input type="checkbox" checked={done} aria-label={note.text.slice(0, 80)}
              title={done ? '恢复待办' : '标为完成'} disabled={busy || editing} onChange={() => change({ done: !done })} />
          : <FileText className="note-symbol" size={17} />}
        <Body note={note} update={text => {
          if (editing) setFailure('请先保存或取消这条记录的修改。')
          else void change({ text })
        }} />
        <time title={when.toLocaleString()} dateTime={when.toISOString()}>
          {editing ? '编辑中' : clock.format(when)}
        </time>
        <div className="note-actions">
          <IconButton label={pinned ? '取消置顶' : '置顶'} icon={pinned ? PinOff : Pin}
            size={15} disabled={busy || editing || done} run={() => change({ pinned: !pinned })} />
          <IconButton label="编辑" icon={Pencil} size={15} disabled={busy || !!edit} run={() => startEdit(note)} />
          <IconButton label="复制" icon={Copy} size={15}
            run={async () => setMessage(await copy(note.text) ? '已复制' : '复制失败，请手动复制')} />
          <IconButton label="删除" icon={Trash2} className="note-delete" size={15} disabled={busy || editing}
            run={() => run(async () => { await notebook.remove(note); setDeleted(note) })} />
        </div>
      </li>
    )
  }
  const groups = new Map<string, Note[]>()
  for (const note of active.slice(0, limit)) {
    const label = note.pinned ? '置顶' : dateLabel(note.createdAt)
    if (!groups.has(label)) groups.set(label, [])
    groups.get(label)!.push(note)
  }

  return (
    <dialog ref={dialog} aria-label="随手记" className="notes-dialog"
      onCancel={e => { e.preventDefault(); e.stopPropagation(); requestClose() }}
      onClick={e => { if (e.target === dialog.current) requestClose() }}
      onKeyDown={e => {
        if (e.nativeEvent.isComposing || e.defaultPrevented) return
        if (e.key === 'Escape' && query) { e.preventDefault(); setQuery('') }
        if (!e.ctrlKey && !e.metaKey) return
        if (e.code === 'KeyF') { e.preventDefault(); search.current?.select() }
        if (e.code === 'KeyS') { e.preventDefault(); save() }
      }}>
      <div className="notes-panel">
        <div className="notes-header">
          <h2><NotebookPen size={21} />随手记</h2>
          <label className="notes-search">
            <Search size={15} />
            <input ref={search} type="search" aria-label="搜索记录" placeholder="搜索记录"
              value={query} onChange={e => setQuery(e.currentTarget.value)} title={'搜索记录 (' + mod + ' F)'} />
          </label>
          <button className="subtle" aria-label="导出 Markdown" onClick={exportNotes}
            title={'导出当前列表为 Markdown（' + count + ' 条，含已完成）'} disabled={!count || busy}>
            <Download size={16} /><span>导出</span>
          </button>
          <IconButton label="关闭" icon={X} size={19} run={requestClose} />
        </div>
        <div className="notes-filters">
          {(Object.keys(filters) as Filter[]).map(key =>
            <button key={key} aria-label={filters[key]} aria-pressed={filter === key} onClick={() => select(key)}>
              {filters[key]}{key === 'task' && pending > 0 && <small>{pending}</small>}
            </button>)}
        </div>
        <div className="notes-compose">
          <textarea aria-label="记录内容" ref={area} value={text} rows={1} readOnly={busy}
            placeholder={kind === 'note' ? '记点什么，支持 Markdown…' : '添加一条待办…'}
            onChange={e => update({ text: e.currentTarget.value, kind })}
            onKeyDown={e => {
              if (e.key !== 'Enter' || e.shiftKey || e.altKey || e.nativeEvent.isComposing) return
              e.preventDefault()
              if (!e.repeat) save()
            }} />
          <div>
            {(['task', 'note'] as const).map(type => {
              const Icon = type === 'task' ? SquareCheckBig : FileText
              return <button key={type} aria-pressed={kind === type} aria-label={'记为' + filters[type]}
                onClick={() => { update({ text, kind: type }); area.current?.focus() }} disabled={busy}>
                <Icon size={15} />{filters[type]}
              </button>
            })}
            <span>Shift + Enter 换行</span>
            {edit && <button className="subtle" disabled={busy}
              onClick={() => { setEdit(undefined); setFailure(''); area.current?.focus() }}>取消</button>}
            <button className="primary" disabled={!ready || busy || !text.trim()} onClick={save}>
              {edit?.conflict ? '另存为新记录' : edit ? '保存修改' : '保存'}<CornerDownLeft size={14} />
            </button>
          </div>
        </div>
        {(failure || error || draftFailed) && <div className="note-error" role="alert">
          {failure || error || '输入内容暂存失败，请先保存记录。'}
          {error && <button onClick={refresh}>重试</button>}
        </div>}
        <div ref={list} className="notes-list">
          {Array.from(groups, ([label, rows]) => (
            <section key={label}>
              <h3>{label === '置顶' && <Pin size={13} />}{label}</h3>
              <ul>{rows.map(row)}</ul>
            </section>
          ))}
          {active.length > limit && <button className="note-more" onClick={() => setLimit(limit + 50)}>显示更多记录</button>}
          {done.length > 0 && <section>
            <button className="notes-done" aria-expanded={completed} onClick={() => setCompleted(!completed)}>
              <ChevronRight size={15} />已完成 ({done.length})
            </button>
            {completed && <ul>{done.slice(0, doneLimit).map(row)}</ul>}
            {completed && done.length > doneLimit &&
              <button className="note-more" onClick={() => setDoneLimit(doneLimit + 50)}>显示更多已完成</button>}
          </section>}
          {!count && !error && <div className="notes-empty">
            {query ? <Search size={26} /> : <NotebookPen size={28} />}
            <strong>{!ready ? '正在读取…' : query ? '没有找到相关记录' :
              filter === 'all' ? '还没有记录' : '暂无' + filters[filter]}</strong>
            {query ? <button onClick={() => setQuery('')}>清除搜索</button> :
              <span>在上方输入内容，按 Enter 保存</span>}
          </div>}
        </div>
        <div className="notes-footer">
          <span title="记录以明文保存在本机。密码等敏感信息请使用密码库。"><HardDrive size={14} />仅保存在本机</span>
          <div role="status">{deleted ? <>已删除一条记录
            <button onClick={() => run(async () => { await notebook.undoRemove(deleted); setDeleted(undefined) })}>撤销</button>
          </> : message || (query ? '找到 ' : '共 ') + count + ' 条'}</div>
        </div>
      </div>
      {confirmation}
    </dialog>
  )
}
