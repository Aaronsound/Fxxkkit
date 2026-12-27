import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { NoteConflict, NoteStore, trashLifetime, type ExtractedTask, type Note, type NoteKind } from './noteStore'

function protectWrite(event: BeforeUnloadEvent) {
  event.preventDefault()
  event.returnValue = true
}

export function noteError(error: unknown) {
  return error instanceof Error && !(error instanceof DOMException)
    ? error.message : '随手记保存失败，请检查本机存储空间。'
}

export function useNotes() {
  const [store] = useState(() => new NoteStore())
  const [records, setRecords] = useState<Note[]>([])
  const [ready, setReady] = useState(false)
  const [error, setError] = useState('')
  const version = useRef(0)
  const writes = useRef(0)

  const refresh = useCallback(async () => {
    const request = ++version.current
    try {
      const rows = await store.list()
      if (request !== version.current) return
      setRecords(rows)
      setReady(true)
      setError('')
    } catch (err) {
      if (request === version.current) setError(noteError(err))
    }
  }, [store])
  useEffect(() => {
    const stop = store.subscribe(refresh)
    void refresh()
    return () => {
      version.current++
      stop()
      store.close()
    }
  }, [refresh, store])

  const notes = useMemo(() => records.filter(n => n.deletedAt === undefined), [records])
  const trash = useMemo(() => records.filter((n): n is Note & { deletedAt: number } => n.deletedAt !== undefined)
    .sort((a, b) => b.deletedAt - a.deletedAt), [records])
  const oldest = trash.at(-1)?.deletedAt
  useEffect(() => {
    if (oldest === undefined) return
    const timer = window.setTimeout(refresh, Math.max(0, oldest + trashLifetime - Date.now()))
    return () => clearTimeout(timer)
  }, [oldest, refresh])

  async function write(action: () => Promise<Note[]>) {
    if (++writes.current === 1) window.addEventListener('beforeunload', protectWrite)
    try {
      const saved = await action()
      if (saved.length) {
        const ids = new Set(saved.map(n => n.id))
        setRecords(rows => [...rows.filter(n => !ids.has(n.id)), ...saved])
      }
      return saved
    } catch (err) {
      if (err instanceof NoteConflict) void refresh()
      throw err
    } finally {
      if (--writes.current === 0) window.removeEventListener('beforeunload', protectWrite)
    }
  }

  async function commit(next: Note, previous?: Note) {
    await write(async () => {
      await store.save(next, previous)
      return [next]
    })
    return next
  }
  function add(text: string, kind: NoteKind, excerpt = false, format?: Note['format']) {
    const now = Date.now()
    const next = { id: crypto.randomUUID(), text, kind, excerpt, format, createdAt: now, updatedAt: now, pinned: false, done: false }
    return commit(next)
  }
  function change(previous: Note, fields: Partial<Pick<Note, 'text' | 'kind' | 'pinned' | 'done' | 'format'>>) {
    const next = { ...previous, ...fields, updatedAt: Date.now() }
    if (next.kind === 'note') next.done = false
    if (next.done !== previous.done) next.completedAt = next.done ? next.updatedAt : undefined
    return commit(next, previous)
  }
  return { notes, trash, ready, error, refresh, add, change,
    remove: (note: Note) => commit({ ...note, deletedAt: Date.now() }, note),
    restore: (note: Note) => commit({ ...note, deletedAt: undefined }, note),
    extract: (note: Note, tasks: ExtractedTask[]) => write(() => store.extract(note, tasks)),
  }
}
