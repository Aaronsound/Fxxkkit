export type NoteKind = 'task' | 'note'
export type NoteFormat = 'plain' | 'markdown'
export type Note = {
  id: string
  kind: NoteKind
  text: string
  pinned: boolean
  done: boolean
  createdAt: number
  updatedAt: number
  completedAt?: number
  excerpt?: boolean
  format?: NoteFormat
  deletedAt?: number
}

export const trashLifetime = 7 * 24 * 60 * 60 * 1000
export const notePreviewLimit = 32000
export const notePreviewHint = '超过 32,000 字符，仅预览原文'
export type ExtractedTask = Pick<Note, 'text' | 'done'>

// An explicit choice always wins. Older records may have no format, and
// 0.13 stored excerpt=false even when users pasted XML into the composer.
export function noteFormat({ text, format, excerpt }: Pick<Note, 'text' | 'format' | 'excerpt'>): NoteFormat {
  if (format) return format
  if (excerpt) return 'plain'
  if (/^\s*(?:<(?=[!?/\p{L}_])|\{|\[\s*(?:\{|\[|"|\d|\]))/u.test(text) &&
      !/^\s*<(?:https?:\/\/|mailto:)/i.test(text)) return 'plain'
  // A literal path such as GET /orders/<id> is not an HTML tag. Leave
  // fenced examples, inline code and Markdown checklists in Markdown mode.
  if (!/`|^[ \t]*(?:~~~|[-*+] |\d+[.)] |#|>)/m.test(text) &&
      /<\/?[\p{L}_][\p{L}\d_:.\-]*(?:\s[^<>]*)?\/?>/u.test(text)) return 'plain'
  return 'markdown'
}

const database = 'fxxkkit-notes'
const entries = 'notes'
const storageError = '随手记本地存储不可用，请检查存储权限和剩余空间。'

export function validNote(note: Note) {
  return !!note && typeof note.id === 'string' && !!note.id &&
    (note.kind === 'note' || note.kind === 'task') && typeof note.text === 'string' &&
    typeof note.pinned === 'boolean' && typeof note.done === 'boolean' &&
    Number.isFinite(note.createdAt) && Number.isFinite(note.updatedAt) &&
    (note.excerpt === undefined || typeof note.excerpt === 'boolean') &&
    (note.format === undefined || note.format === 'plain' || note.format === 'markdown') &&
    (note.deletedAt === undefined || Number.isFinite(note.deletedAt)) &&
    (note.completedAt === undefined || Number.isFinite(note.completedAt))
}

// Two edits can share the same millisecond. Compare the whole snapshot
// inside the write transaction rather than relying on updatedAt alone.
function unchanged(stored?: Note, previous?: Note) {
  if (!stored || !previous) return stored === previous
  return stored.id === previous.id && stored.kind === previous.kind && stored.text === previous.text &&
    stored.done === previous.done && stored.pinned === previous.pinned &&
    stored.createdAt === previous.createdAt && stored.updatedAt === previous.updatedAt &&
    stored.completedAt === previous.completedAt && stored.excerpt === previous.excerpt &&
    stored.deletedAt === previous.deletedAt && stored.format === previous.format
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
      // Expire and read in the same transaction. A concurrent restore must
      // never be removed by a cleanup based on a stale in-memory snapshot.
      const tx = db.transaction(entries, 'readwrite')
      const records = tx.objectStore(entries)
      const request = records.getAll()
      let rows: Note[] | undefined
      request.onsuccess = () => {
        if (!request.result.every(validNote)) return
        const cutoff = Date.now() - trashLifetime
        rows = request.result.filter((note: Note) => {
          if (note.deletedAt === undefined || note.deletedAt > cutoff) return true
          records.delete(note.id)
          return false
        })
      }
      tx.onabort = () => reject(new Error(storageError))
      tx.oncomplete = () => {
        if (!rows) reject(new Error('本机随手记数据异常，无法读取记录。'))
        else resolve(rows)
      }
    })
  }

  save(next: Note, previous?: Note) {
    if (!validNote(next) || !next.text.trim() || (previous && previous.id !== next.id))
      return Promise.reject(new Error('请检查随手记内容后重试。'))
    return this.commit(next.id, previous && { ...previous }, { ...next })
  }

  remove(note: Note) {
    return this.commit(note.id, { ...note })
  }

  // Two windows can extract from the same note at once. Resolve duplicates
  // and insert all tasks in one transaction, leaving the source untouched.
  async extract(source: Note, tasks: ExtractedTask[]) {
    const db = await this.open()
    const added: Note[] = []
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(entries, 'readwrite')
      const records = tx.objectStore(entries)
      const lookup = records.getAll()
      let conflict = false
      lookup.onsuccess = () => {
        const rows: Note[] = lookup.result
        if (source.deletedAt !== undefined || noteFormat(source) === 'plain' || source.kind !== 'note' ||
            !unchanged(rows.find(row => row.id === source.id), source)) {
          conflict = true
          tx.abort()
          return
        }
        const existing = new Set(rows.filter(row => row.kind === 'task' && row.deletedAt === undefined)
          .map(row => row.text.trim()))
        const now = Date.now()
        for (const item of tasks) {
          const text = item.text.trim()
          if (!text || existing.has(text)) continue
          existing.add(text)
          const createdAt = now - added.length
          const next: Note = { id: crypto.randomUUID(), kind: 'task', text, pinned: false, done: item.done,
            createdAt, updatedAt: now, completedAt: item.done ? createdAt : undefined }
          records.add(next)
          added.push(next)
        }
      }
      tx.oncomplete = () => resolve()
      tx.onabort = () => reject(conflict ? new NoteConflict() : new Error(storageError))
    })
    if (added.length) this.changes()?.postMessage('changed')
    return added
  }

  private async commit(id: string, previous: Note | undefined, next?: Note) {
    const db = await this.open()
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(entries, 'readwrite')
      const records = tx.objectStore(entries)
      const lookup = records.get(id)
      let conflict = false
      lookup.onsuccess = () => {
        if (!unchanged(lookup.result, previous) ||
            (previous?.deletedAt !== undefined && previous.deletedAt + trashLifetime <= Date.now())) {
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
  const blocks = notes.filter(note => note.deletedAt === undefined).map(note => {
    const date = new Date(note.createdAt)
    const stamp = day(date) + ' ' + pad(date.getHours()) + ':' + pad(date.getMinutes())
    const title = [note.pinned && '置顶', note.kind === 'task' ? '待办' : '笔记', stamp].filter(Boolean).join(' · ')
    const content = noteFormat(note) === 'plain' ? fencedExcerpt(note.text) : closeNoteFence(note.text)
    const body = note.kind === 'task'
      ? (note.done ? '- [x] ' : '- [ ] ') + content.replace(/\r\n?|\n/g, '\n  ')
      : content
    return '## ' + title + '\n\n' + body
  })
  return ['# Fxxkkit 随手记', ...blocks].join('\n\n') + '\n'
}

// Markdown treats EOF as the end of an open code block. Make that boundary
// explicit only in the export so it cannot absorb the following record.
function closeNoteFence(text: string) {
  let fence = ''
  for (const [, run, tail] of text.matchAll(/^ {0,3}(`{3,}|~{3,})([^\r\n]*)/gm)) {
    if (fence) {
      if (run.startsWith(fence) && !tail.trim()) fence = ''
    } else if (run[0] === '~' || !tail.includes('`')) fence = run
  }
  return fence ? text + (/[\r\n]$/.test(text) ? '' : '\n') + fence : text
}

function fencedExcerpt(text: string) {
  let width = 3
  for (const run of text.matchAll(/`+/g)) width = Math.max(width, run[0].length + 1)
  const fence = '`'.repeat(width)
  return fence + '\n' + text + (/\r?\n$/.test(text) ? '' : '\n') + fence
}
