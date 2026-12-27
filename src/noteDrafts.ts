import { useEffect, useState } from 'react'
import { validNote, type Note } from './noteStore'

export type NoteInput = Pick<Note, 'text' | 'kind' | 'format'>
export type NoteEdit = { original: Note; input: NoteInput; conflict?: boolean; restored?: boolean }

const base = 'fxxkkit.notes.composer'
const session = base + '.owner'

// The desktop app has one window. Web tabs share saved notes, but each needs
// its own unfinished input. Reuse an inactive tab's slot after a restart.
export function useNoteDraftKey() {
  const [key, setKey] = useState<string | undefined>(() =>
    window.fxxkkit || !navigator.locks ? base : undefined)
  useEffect(() => {
    if (window.fxxkkit || !navigator.locks) return
    let stopped = false
    let release: () => void
    const lifetime = new Promise<void>(resolve => { release = resolve })
    async function reserve() {
      const keys = new Set<string>()
      try {
        const last = sessionStorage.getItem(session)
        if (last === base || last?.startsWith(base + ':')) keys.add(last)
        for (const k of Object.keys(localStorage)) {
          const slot = k.replace(/\.edit$/, '')
          if (slot === base || slot.startsWith(base + ':')) keys.add(slot)
        }
      } catch { /* Writes below will report unavailable storage. */ }
      keys.add(base)
      keys.add(base + ':' + crypto.randomUUID())
      for (const slot of keys) {
        const claimed = await navigator.locks.request(slot, { ifAvailable: true }, async lock => {
          if (!lock || stopped) return false
          try { sessionStorage.setItem(session, slot) } catch { /* Optional reload hint. */ }
          setKey(slot)
          await lifetime
          return true
        })
        if (claimed || stopped) return
      }
    }
    void reserve().catch(() => { if (!stopped) setKey(base) })
    return () => { stopped = true; release() }
  }, [])
  return key
}

function validInput(value?: NoteInput) {
  return typeof value?.text === 'string' && (value.kind === 'note' || value.kind === 'task') &&
    (value.format === undefined || value.format === 'plain' || value.format === 'markdown')
}

function read(key: string) {
  try { return JSON.parse(localStorage.getItem(key) || 'null') }
  catch { return null }
}

export function readNoteDraft(key: string): NoteInput {
  const draft = read(key)
  return validInput(draft) ? draft : { text: '', kind: 'task' }
}

export function readNoteEdit(key: string): NoteEdit | undefined {
  const edit = read(key + '.edit')
  if (edit && validNote(edit.original) && validInput(edit.input))
    return { original: edit.original, input: edit.input, restored: true }
}

// Keep the original snapshot for conflict checks. Never commit it as a note
// just because the app is closing, or overwrite a separate new-record draft.
export function writeNoteDraft(key: string, value?: NoteInput | NoteEdit): boolean {
  try {
    if (value) localStorage.setItem(key, JSON.stringify(value))
    else localStorage.removeItem(key)
    return true
  } catch { return false }
}
