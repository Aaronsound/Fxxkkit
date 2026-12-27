export type NoteKind = 'task' | 'note'
export type Note = {
  id: string
  kind: NoteKind
  text: string
  pinned: boolean
  done: boolean
  createdAt: number
  updatedAt: number
  completedAt?: number
}

const database = 'fxxkkit-notes'
const entries = 'notes'
const storageError = '随手记本地存储不可用，请检查存储权限和剩余空间。'

function valid(note: Note) {
  return !!note && typeof note.id === 'string' && !!note.id &&
    (note.kind === 'note' || note.kind === 'task') && typeof note.text === 'string' &&
    typeof note.pinned === 'boolean' && typeof note.done === 'boolean' &&
    Number.isFinite(note.createdAt) && Number.isFinite(note.updatedAt) &&
    (note.completedAt === undefined || Number.isFinite(note.completedAt))
}

// Two edits can share the same millisecond. Compare the whole snapshot
// inside the write transaction rather than relying on updatedAt alone.
function unchanged(stored?: Note, previous?: Note) {
  if (!stored || !previous) return stored === previous
  return stored.id === previous.id && stored.kind === previous.kind && stored.text === previous.text &&
    stored.done === previous.done && stored.pinned === previous.pinned &&
    stored.createdAt === previous.createdAt && stored.updatedAt === previous.updatedAt &&
    stored.completedAt === previous.completedAt
}

export class NoteConflict extends Error {
  constructor() {
    super('这条记录已在其他窗口变更，请刷新后重试。')
  }
}

// Notes have their own database so clearing drafts never removes a record.
export class NoteStore {
  private connection?: Promise<IDBDatabase>
  private channel?: BroadcastChannel

  private open() {
    if (this.connection) return this.connection
    const opening: Promise<IDBDatabase> = new Promise<IDBDatabase>((resolve, reject) => {
      const request = indexedDB.open(database, 1)
      request.onupgradeneeded = () => request.result.createObjectStore(entries, { keyPath: 'id' })
      request.onblocked = request.onerror = () => reject(new Error(storageError))
      request.onsuccess = () => {
        const db = request.result
        if (opening !== this.connection) {
          db.close()
          reject(new Error(storageError))
          return
        }
        db.onversionchange = db.onclose = () => {
          db.close()
          if (opening === this.connection) this.connection = undefined
        }
        resolve(db)
      }
    }).catch(() => {
      if (opening === this.connection) this.connection = undefined
      throw new Error(storageError)
    })
    this.connection = opening
    return opening
  }

  async list(): Promise<Note[]> {
    const db = await this.open()
    return new Promise((resolve, reject) => {
      const tx = db.transaction(entries)
      const request = tx.objectStore(entries).getAll()
      tx.onabort = () => reject(new Error(storageError))
      tx.oncomplete = () => {
        if (!request.result.every(valid)) reject(new Error('本机随手记数据异常，无法读取记录。'))
        else resolve(request.result)
      }
    })
  }

  save(next: Note, previous?: Note) {
    if (!valid(next) || !next.text.trim() || (previous && previous.id !== next.id))
      return Promise.reject(new Error('请检查随手记内容后重试。'))
    return this.commit(next.id, previous && { ...previous }, { ...next })
  }

  remove(note: Note) {
    return this.commit(note.id, { ...note })
  }

  private async commit(id: string, previous: Note | undefined, next?: Note) {
    const db = await this.open()
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(entries, 'readwrite')
      const records = tx.objectStore(entries)
      const lookup = records.get(id)
      let conflict = false
      lookup.onsuccess = () => {
        if (!unchanged(lookup.result, previous)) {
          conflict = true
          tx.abort()
          return
        }
        if (next) records.put(next)
        else records.delete(id)
      }
      tx.oncomplete = () => resolve()
      tx.onabort = () => reject(conflict ? new NoteConflict() : new Error(storageError))
    })
    // Notify other windows after commit, without broadcasting IDs or text.
    this.changes()?.postMessage('changed')
  }

  private changes() {
    if (!this.channel && typeof BroadcastChannel !== 'undefined') {
      // Some restricted environments expose the constructor but deny access.
      try {
        this.channel = new BroadcastChannel(database)
      } catch {
        return undefined
      }
    }
    return this.channel
  }

  subscribe(listener: () => void) {
    const channel = this.changes()
    if (channel) {
      channel.addEventListener('message', listener)
      return () => channel.removeEventListener('message', listener)
    }
    window.addEventListener('focus', listener)
    return () => window.removeEventListener('focus', listener)
  }

  close() {
    this.connection?.then(db => db.close(), () => {})
    this.connection = undefined
    this.channel?.close()
    this.channel = undefined
  }
}

const pad = (n: number) => String(n).padStart(2, '0')
const day = (date: Date) => [date.getFullYear(), pad(date.getMonth() + 1), pad(date.getDate())].join('-')

export function noteFilename() {
  return 'Fxxkkit-随手记-' + day(new Date()) + '.md'
}

export function notesMarkdown(notes: Note[]) {
  const blocks = notes.map(note => {
    const date = new Date(note.createdAt)
    const stamp = day(date) + ' ' + pad(date.getHours()) + ':' + pad(date.getMinutes())
    const title = [note.pinned && '置顶', note.kind === 'task' ? '待办' : '笔记', stamp].filter(Boolean).join(' · ')
    const body = note.kind === 'task'
      ? (note.done ? '- [x] ' : '- [ ] ') + note.text.replace(/\r\n?|\n/g, '\n  ')
      : note.text
    return '## ' + title + '\n\n' + body
  })
  return ['# Fxxkkit 随手记', ...blocks].join('\n\n') + '\n'
}
