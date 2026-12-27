import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import {
  ChevronRight, CodeXml, Copy, CornerDownLeft, Download, Ellipsis, FileText, HardDrive, NotebookPen,
  Pencil, Pin, PinOff, Search, SquareCheckBig, Trash2, Undo2, X,
} from 'lucide-react'
import { download, mod } from './catalog'
import NoteBody from './NoteBody'
import { editedText } from './TextTools'
import {
  NoteConflict, noteFilename, noteFormat, notePreviewHint, notePreviewLimit, notesMarkdown, trashLifetime,
  type Note, type NoteKind,
} from './noteStore'
import { DiscardChanges, IconButton, Modal, Popover } from './ui'
import { readNoteDraft, readNoteEdit, writeNoteDraft, type NoteInput, type NoteEdit } from './noteDrafts'
import { noteError, type useNotes } from './useNotes'
import './notes.css'

type Notebook = ReturnType<typeof useNotes>
type Filter = NoteKind | 'all'
type Props = { notebook: Notebook; draftKey: string; close: () => void; copy: (text: string) => Promise<boolean> }

const filters = { all: '全部', task: '待办', note: '笔记' }
const formats = { plain: '原文', markdown: 'Markdown' }
function modified(input: NoteInput, original: Note) {
  return input.text !== original.text || input.kind !== original.kind || input.format !== original.format
}
const clock = new Intl.DateTimeFormat('zh-CN', { hour: '2-digit', minute: '2-digit', hourCycle: 'h23' })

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

export default function Notes({ notebook, draftKey, close, copy }: Props) {
  const { notes, trash, ready, error, refresh } = notebook
  const dialog = useRef<HTMLDialogElement>(null)
  const area = useRef<HTMLTextAreaElement>(null)
  const search = useRef<HTMLInputElement>(null)
  const list = useRef<HTMLDivElement>(null)
  const [draft, setDraft] = useState(() => readNoteDraft(draftKey))
  const [edit, setEdit] = useState<NoteEdit | undefined>(() => readNoteEdit(draftKey))
  const [prompt, setPrompt] = useState<'close' | 'cancel' | 'export' | 'trash'>()
  const editKey = draftKey + '.edit'
  const [filter, setFilter] = useState<Filter>('all')
  const [query, setQuery] = useState('')
  const [completed, setCompleted] = useState(false)
  const [limit, setLimit] = useState(50)
  const [doneLimit, setDoneLimit] = useState(50)
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState('')
  const [failure, setFailure] = useState('')
  const [removed, setRemoved] = useState<Note[]>([])
  const undo = removed.filter(n => trash.some(t => t.id === n.id && t.deletedAt === n.deletedAt))
  const deleted = undo.at(-1)
  const [expanded, setExpanded] = useState<string[]>([])
  const beforeSearch = useRef<{ top: number; completed: boolean; limit: number; doneLimit: number } | null>(null)
  const [draftFailed, setDraftFailed] = useState(false)
  const [editFailed, setEditFailed] = useState(false)
  const input = edit?.input ?? draft
  const { text, kind, format } = input
  const limited = text.length > notePreviewLimit
  const display = limited ? 'plain' : noteFormat({ ...input, excerpt: edit?.original.excerpt })
  const dirty = edit && modified(input, edit.original)
  const pending = !!(dirty || (!edit && text.trim()))
  const protect = !!(dirty || draftFailed || editFailed || busy)
  // The OS close button and app quit never pass through the panel's close handler.
  useLayoutEffect(() => {
    if (!protect) return
    function closing(event: BeforeUnloadEvent) {
      event.preventDefault()
      event.returnValue = true
    }
    window.addEventListener('beforeunload', closing)
    return () => window.removeEventListener('beforeunload', closing)
  }, [protect])
  const { active, done } = useMemo(() => listNotes(notes, filter, query), [notes, filter, query])
  const count = active.length + done.length
  const remaining = useMemo(() => notes.filter(n => n.kind === 'task' && !n.done).length, [notes])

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
    if (!removed.length) return
    const id = window.setTimeout(() => setRemoved([]), 8000)
    return () => clearTimeout(id)
  }, [removed])
  function searchFor(value: string) {
    const element = list.current
    const previous = beforeSearch.current
    if (value.trim() && !previous)
      beforeSearch.current = { top: element?.scrollTop ?? 0, completed, limit, doneLimit }
    if (!value.trim()) beforeSearch.current = null
    setQuery(value)
    const restore = !value.trim() && previous
    setLimit(restore ? previous.limit : 50)
    setDoneLimit(restore ? previous.doneLimit : 50)
    setCompleted(restore ? previous.completed : !!value.trim())
    requestAnimationFrame(() => element?.scrollTo(0, restore ? previous.top : 0))
  }

  function update(input: NoteInput) {
    if (edit) {
      const next = { ...edit, input, restored: false }
      setEdit(next)
      const changed = modified(input, edit.original)
      setEditFailed(!writeNoteDraft(editKey, changed ? next : undefined))
    } else {
      setDraft(input)
      setDraftFailed(!writeNoteDraft(draftKey, input.text ? input : undefined))
    }
  }
  function requestClose() {
    if (busy || prompt) return
    if (dirty || editFailed || draftFailed) setPrompt('close')
    else close()
  }
  function discard(exit: boolean) {
    if (edit) {
      writeNoteDraft(editKey)
      setEdit(undefined)
      setEditFailed(false)
    }
    if (exit) {
      if (draftFailed) writeNoteDraft(draftKey)
      close()
    } else {
      setFailure('')
      setPrompt(undefined)
      area.current?.focus()
    }
  }
  function resume() {
    setPrompt(undefined)
    requestAnimationFrame(() => area.current?.focus())
  }
  function select(next: Filter) {
    if (filter !== next) {
      beforeSearch.current = null
      setLimit(50)
      setDoneLimit(50)
      setCompleted(!!query.trim())
      list.current?.scrollTo(0, 0)
    }
    setFilter(next)
    if (!edit && !text && next !== 'all') setDraft({ text: '', kind: next })
  }
  async function run(action: () => Promise<unknown>) {
    if (busy) return
    setFailure('')
    setBusy(true)
    try { await action() }
    catch (err) { setFailure(noteError(err)) }
    finally { setBusy(false) }
  }
  function save(andExport = false) {
    if (!ready || !text.trim() || busy) return
    setPrompt(undefined)
    void run(async () => {
      let saved: Note
      try {
        saved = edit && !edit.conflict
          ? await notebook.change(edit.original, { text, kind, format })
          : await notebook.add(text, kind, edit?.original.excerpt, format)
      } catch (err) {
        if (!edit || !(err instanceof NoteConflict)) throw err
        setEdit({ ...edit, conflict: true })
        setFailure('原记录已在其他窗口变更，可将本次修改另存为新记录。')
        return
      }
      if (edit) {
        writeNoteDraft(editKey)
        setEdit(undefined)
        setEditFailed(false)
        setMessage(edit.conflict ? '已另存为新记录' : '已保存修改')
      } else {
        update({ text: '', kind })
        list.current?.scrollTo(0, 0)
      }
      if (andExport) {
        // React hasn't re-rendered yet. Export only the just-committed version
        // and reapply the user's filters without widening the export scope.
        const rows = [saved, ...notes.filter(n => n.id !== saved.id)]
        await exportRows(listNotes(rows, filter, query), true)
      } else {
        beforeSearch.current = null
        searchFor('')
        if (filter !== 'all') setFilter(kind)
      }
      area.current?.focus()
    })
  }
  function startEdit(original: Note) {
    setEdit({ original, input: { text: original.text, kind: original.kind, format: original.format } })
    area.current?.focus()
  }
  async function exportRows(rows: ReturnType<typeof listNotes>, justSaved = false) {
    const entries = [...rows.active, ...rows.done]
    if (!entries.length) return setMessage('已保存，筛选后没有可导出的记录')
    const filename = noteFilename()
    const content = notesMarkdown(entries)
    try {
      if (window.fxxkkit) {
        const written = await window.fxxkkit.saveMarkdown(filename, content)
        if (!written) return setMessage(justSaved ? '记录已保存，已取消导出' : '已取消导出')
        setMessage('已导出 ' + entries.length + ' 条记录')
      } else {
        download(content, filename)
        setMessage('已请求下载 ' + entries.length + ' 条记录')
      }
    } catch {
      setFailure((justSaved ? '记录已保存，' : '') + '导出失败，请检查保存位置后重试。')
    }
  }
  function exportNotes() {
    if (pending) setPrompt('export')
    else void run(() => exportRows({ active, done }))
  }

  function row(note: Note) {
    const { id, done, pinned, createdAt } = note
    const editing = edit?.original.id === id
    const large = note.text.length > notePreviewLimit
    const plain = large || noteFormat(note) === 'plain'
    const modeLabel = large ? notePreviewHint : plain ? '切换为 Markdown' : '切换为原文'
    const change = (patch: Parameters<Notebook['change']>[1]) => run(() => notebook.change(note, patch))
    const when = new Date(note.completedAt ?? createdAt)
    return (
      <li key={id} className={'note-row' + (done ? ' is-done' : '') + (editing ? ' is-editing' : '')}>
        {note.kind === 'task'
          ? <input type="checkbox" checked={done} aria-label={note.text.slice(0, 80)}
              title={done ? '恢复待办' : '标为完成'} disabled={busy || editing} onChange={() => change({ done: !done })} />
          : <button className="note-symbol" aria-label={modeLabel} title={modeLabel}
              disabled={busy || editing || large} onClick={() => change({ format: plain ? 'markdown' : 'plain' })}>
              {plain ? <CodeXml size={17} /> : <FileText size={17} />}
            </button>}
        <NoteBody note={note} key={query.trim()} query={query.trim()} expanded={expanded.includes(id)}
          toggle={() => setExpanded(ids => ids.includes(id) ? ids.filter(x => x !== id) : [...ids, id])}
          disabled={busy || editing}
          extract={tasks => run(async () => {
            const added = await notebook.extract(note, tasks)
            setMessage(added.length ? '已提取 ' + added.length + ' 条待办' +
              (tasks.length > added.length ? '，已跳过重复项' : '') : '待办列表中已有这些记录')
          })}
          update={text => {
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
            run={() => run(async () => {
              const saved = await notebook.remove(note)
              setRemoved([...undo, saved])
              setMessage('')
            })} />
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
        if (prompt) {
          if ((e.metaKey || e.ctrlKey) && ['KeyS', 'KeyF'].includes(e.code)) e.preventDefault()
          return
        }
        if (e.key === 'Escape' && dialog.current?.querySelector('.menu')) return
        if (e.key === 'Escape' && query) { e.preventDefault(); searchFor('') }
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
              maxLength={512} value={query} onChange={e => searchFor(e.currentTarget.value)} title={'搜索记录 (' + mod + ' F)'} />
          </label>
          <button className="subtle" aria-label="导出 Markdown" onClick={exportNotes}
            title={pending ? '保存当前记录后按筛选条件导出 Markdown' : '导出当前列表为 Markdown（' + count + ' 条，含已完成）'}
            disabled={!ready || busy || (pending ? !text.trim() : !count)}>
            <Download size={16} /><span>导出</span>
          </button>
          <Popover label="更多操作" className="notes-options" trigger={<Ellipsis size={18} />}>
            <button aria-label="最近删除" onClick={() => { setFailure(''); setPrompt('trash') }}>
              <Trash2 size={15} />最近删除<span>{trash.length}</span>
            </button>
          </Popover>
          <IconButton label="关闭" icon={X} size={19} run={requestClose} />
        </div>
        <div className="notes-filters">
          {(Object.keys(filters) as Filter[]).map(key =>
            <button key={key} aria-label={filters[key]} aria-pressed={filter === key} onClick={() => select(key)}>
              {filters[key]}{key === 'task' && remaining > 0 && <small>{remaining}</small>}
            </button>)}
        </div>
        <div className="notes-compose">
          <textarea aria-label="记录内容" ref={area} value={text.replace(/\r\n?/g, '\n')} rows={1} readOnly={busy}
            placeholder={kind === 'task' ? '添加一条待办…' : display === 'plain' ? '粘贴代码或输入原文…' : '记点什么，支持 Markdown…'}
            onChange={e => update({ ...input, text: editedText(text, text, e.currentTarget) })}
            onKeyDown={e => {
              if (e.key !== 'Enter' || e.shiftKey || e.altKey || e.nativeEvent.isComposing) return
              e.preventDefault()
              if (!e.repeat) save()
            }} />
          {kind === 'note' && limited && <small className="note-limit">{notePreviewHint}</small>}
          <div>
            {(['task', 'note'] as const).map(type => {
              const Icon = type === 'task' ? SquareCheckBig : FileText
              return <button key={type} aria-pressed={kind === type} aria-label={'记为' + filters[type]}
                onClick={() => { update({ ...input, kind: type }); area.current?.focus() }} disabled={busy}>
                <Icon size={15} />{filters[type]}
              </button>
            })}
            {kind === 'note' && !limited && <div className="note-format" role="group" aria-label="笔记格式">
              {(['plain', 'markdown'] as const).map(mode => <button key={mode}
                aria-pressed={display === mode} aria-label={formats[mode]} disabled={busy}
                title={mode === 'plain' ? '原样显示文字，导出时保留代码格式' : '按 Markdown 排版，支持勾选和提取待办'}
                onClick={() => { update({ ...input, format: mode }); area.current?.focus() }}>{formats[mode]}</button>)}
            </div>}
            <span>Shift + Enter 换行</span>
            {edit && <button className="subtle" disabled={busy}
              onClick={() => dirty ? setPrompt('cancel') : discard(false)}>取消</button>}
            <button className="primary" disabled={!ready || busy || !text.trim()} onClick={() => save()}>
              {edit?.conflict ? '另存为新记录' : edit ? '保存修改' : '保存'}<CornerDownLeft size={14} />
            </button>
          </div>
        </div>
        {(failure || error || draftFailed || editFailed) && <div className="note-error" role="alert">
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
            {query ? <button onClick={() => searchFor('')}>清除搜索</button> :
              <span>在上方输入内容，按 Enter 保存</span>}
          </div>}
        </div>
        <div className="notes-footer">
          <span className={edit?.restored ? 'note-restored' : ''} aria-live="polite"
            title="记录以明文保存在本机。密码等敏感信息请使用密码库。"><HardDrive size={14} />
            {editFailed || draftFailed ? '暂存失败' : edit?.restored ? '已恢复上次修改，尚未保存' :
              dirty ? '修改已暂存' : !edit && text ? '输入已暂存' : '仅保存在本机'}
          </span>
          <div role="status">{message || (deleted ? <>{undo.length === 1 ? '已删除一条记录' : '已删除 ' + undo.length + ' 条记录'}
            <button disabled={busy} onClick={() => run(async () => {
              await notebook.restore(deleted)
              setRemoved(undo.slice(0, -1))
            })}>撤销</button>
          </> : (query ? '找到 ' : '共 ') + count + ' 条')}</div>
        </div>
      </div>
      {prompt === 'trash' && <Modal title="最近删除" className="note-trash" close={() => !busy && resume()}>
        <p>删除的记录保留 7 天，恢复后会回到原来的位置。</p>
        {failure && <div className="note-error" role="alert">{failure}</div>}
        <ul>
          {trash.map(note => {
            const expires = note.deletedAt + trashLifetime
            const days = Math.ceil((expires - Date.now()) / 86400000)
            return <li key={note.id}>
              <div>
                <span>{note.text}</span>
                <small title={new Date(expires).toLocaleString() + ' 自动清除'}>
                  {note.done ? '已完成' : filters[note.kind]} · {days > 1 ? days + ' 天后清除' : '24 小时内清除'}
                </small>
              </div>
              <button className="subtle" disabled={busy} onClick={() => run(async () => {
                await notebook.restore(note)
                setRemoved(records => records.filter(n => n.id !== note.id))
                setMessage('已恢复一条记录')
              })}><Undo2 size={15} />恢复</button>
            </li>
          })}
        </ul>
        {!trash.length && <div className="notes-empty"><Trash2 size={24} />暂无最近删除的记录</div>}
      </Modal>}
      {prompt === 'export' && <Modal title="保存后导出？" close={resume} className="notes-export">
        <p>{edit?.conflict ? '原记录已变更，将把本次修改另存为新记录。' :
          edit ? '当前修改尚未保存。' : '输入框里还有一条未保存的记录。'}
          {query.trim() || filter !== 'all' ? '保存后仅导出符合当前筛选条件的记录。' : '保存后将导出全部记录，包含已完成的待办。'}
        </p>
        <footer>
          <button className="button" onClick={resume}>继续编辑</button>
          <button className="primary" onClick={() => save(true)}>{edit?.conflict ? '另存并导出' : '保存并导出'}</button>
        </footer>
      </Modal>}
      {(prompt === 'close' || prompt === 'cancel') && <DiscardChanges
        message={draftFailed && prompt === 'close' ? '新记录未能暂存，关闭后会丢失未保存的内容。' :
          '正在编辑的记录还没有保存修改。放弃后将保留原记录。'}
        continueLabel="继续操作" cancel={resume} discard={() => discard(prompt === 'close')} />}
    </dialog>
  )
}
