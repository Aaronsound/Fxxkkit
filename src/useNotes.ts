import { useCallback, useEffect, useRef, useState } from 'react'
import { NoteConflict, NoteStore, type Note, type NoteKind } from './noteStore'

export function noteError(error: unknown) {
  return error instanceof Error && !(error instanceof DOMException)
    ? error.message : '随手记保存失败，请检查本机存储空间。'
}

export function useNotes() {
  const [store] = useState(() => new NoteStore())
  const [notes, setNotes] = useState<Note[]>([])
  const [ready, setReady] = useState(false)
  const [error, setError] = useState('')
  const version = useRef(0)

  const refresh = useCallback(async () => {
    const request = ++version.current
    try {
      const rows = await store.list()
      if (request !== version.current) return
      setNotes(rows)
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

  async function commit(next: Note | undefined, previous?: Note) {
    try {
      if (next) await store.save(next, previous)
      else if (previous) await store.remove(previous)
      const id = (next ?? previous)!.id
      setNotes(rows => {
        const others = rows.filter(row => row.id !== id)
        return next ? [...others, next] : others
      })
    } catch (err) {
      if (err instanceof NoteConflict) void refresh()
      throw err
    }
  }

  function add(text: string, kind: NoteKind) {
    const now = Date.now()
    return commit({ id: crypto.randomUUID(), text, kind, createdAt: now, updatedAt: now, pinned: false, done: false })
  }
  function change(previous: Note, fields: Partial<Pick<Note, 'text' | 'kind' | 'pinned' | 'done'>>) {
    const next = { ...previous, ...fields, updatedAt: Date.now() }
    if (next.kind === 'note') next.done = false
    if (next.done !== previous.done) next.completedAt = next.done ? next.updatedAt : undefined
    return commit(next, previous)
  }
  return { notes, ready, error, refresh, add, change,
    remove: (note: Note) => commit(undefined, note), undoRemove: (note: Note) => commit(note) }
}
