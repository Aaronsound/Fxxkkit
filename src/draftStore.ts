import { ids } from './catalog'
import type { ToolTab } from './useTabs'
import type { TreeView } from './treeView'

export type QuickStep = TreeView & {
  label: string
  jsonSteps?: import('./jsonChain').JsonStep[]
  input: string
  filename?: string
  openedFilename?: string
  manual?: boolean
  edited?: boolean
  paused?: 'cancel' | 'choose'
}
export type QuickDraft = QuickStep & {
  detecting?: 'paste' | 'result'
  folded?: boolean
  // Compare against the opened file or last confirmed Markdown write.
  // Only store the flag. Pasted or typed inputs have no file baseline.
  saved?: boolean
  name?: string
  steps?: QuickStep[]
  future?: QuickStep[]
  submitted?: boolean
}
export type QuickWindow = {
  key: string
  draft?: QuickDraft
  generator?: string
  submitted?: boolean
  temporary?: boolean
}
export function hasQuickInput(draft?: QuickDraft): draft is QuickDraft {
  if (!draft) return false
  if (draft.steps?.length || draft.future?.length) return true
  return draft.saved === undefined ? !!draft.input : !draft.saved
}
export type DraftSet = {
  tabs: ToolTab[]
  current: string
  quick: QuickWindow[]
  quickCurrent: string
  minimal: boolean
}
export type DraftInfo = {
  id: string
  savedAt: number
  keys: string[]
  current: string
  minimal: boolean
  quickCurrent?: string
}

type DraftBody = ToolTab | QuickDraft
type StoredInfo = DraftInfo & { views?: Map<string, TreeView> }

// Older JSON paths included a synthetic level per 100 children. Keep each
// descendant's own preference, never apply a range's toggle to its parent.
function restoreFolds(view: TreeView) {
  const folds = view.treeFolds
  if (!folds) return
  const toggles = new Map<string, boolean>()
  for (const [id, open] of folds.toggles) {
    if (/,"Range",\d+\]$/.test(id)) continue
    toggles.set(id.replace(/\["(?:\[\d+ … \d+\]|第 \d+–\d+ 项)","Range",\d+\]/g, ''), open)
  }
  view.treeFolds = { ...folds, toggles }
}

// Both editors replace their top-level object when the view changes. Compare
// only its other fields, without serializing the source or processing history.
function sameDocument(a: Record<string, unknown>, b: Record<string, unknown>) {
  for (const field of new Set([...Object.keys(a), ...Object.keys(b)])) {
    if (field !== 'tree' && field !== 'treeFolds' && a[field] !== b[field]) return false
  }
  return true
}

const sessions = 'sessions'
const bodies = 'bodies'
const lockName = (id: string) => 'workkit-drafts:' + id
const eligible = (tab: ToolTab) =>
  !tab.temporary &&
  tab.draft.touched &&
  (tab.id === 'md' || tab.draft.input) &&
  ids.includes(tab.id) &&
  !['vault', 'password', 'uuid', 'time'].includes(tab.id)

function request<T>(op: IDBRequest<T>) {
  return new Promise<T>((resolve, reject) => {
    op.onsuccess = () => resolve(op.result)
    op.onerror = () => reject(op.error)
  })
}

function complete(tx: IDBTransaction) {
  return new Promise<void>((resolve, reject) => {
    tx.oncomplete = () => resolve()
    tx.onabort = () => reject(tx.error)
  })
}

// The browser releases this lease even when a window crashes. An open window's
// draft must never be offered to, or overwritten by, another window.
function claim(id: string) {
  return new Promise<boolean>((resolve, reject) => {
    navigator.locks
      .request(lockName(id), { ifAvailable: true }, (lock) => {
        resolve(!!lock)
        if (lock) return new Promise<void>(() => {})
      })
      .catch(reject)
  })
}

export class DraftStore {
  private id = ''
  private db?: IDBDatabase
  private previous = new Map<string, DraftBody>()

  async open() {
    this.id = crypto.randomUUID()
    const op = indexedDB.open('workkit-drafts', 1)
    op.onupgradeneeded = () => {
      op.result.createObjectStore(sessions, { keyPath: 'id' })
      op.result.createObjectStore(bodies)
    }
    this.db = await request(op)
    this.db.onversionchange = () => this.db?.close()
    if (!(await claim(this.id))) throw new Error('无法创建独立的草稿会话')
    const list: StoredInfo[] = await request(this.db.transaction(sessions).objectStore(sessions).getAll())
    const { held } = await navigator.locks.query()
    const active = new Set(held?.map((lock) => lock.name))
    return list
      .filter((item) => !active.has(lockName(item.id)))
      .sort((a, b) => b.savedAt - a.savedAt)
      .map(({ views, ...info }) => info)
  }

  close() {
    this.db?.close()
  }

  async clear() {
    const tx = this.db!.transaction([sessions, bodies], 'readwrite')
    tx.objectStore(sessions).clear()
    tx.objectStore(bodies).clear()
    this.previous.clear()
    await complete(tx)
  }

  async take(info: DraftInfo, discard: boolean): Promise<DraftSet | undefined> {
    if (!(await claim(info.id))) throw new Error('其他窗口已恢复这份草稿')
    const tx = this.db!.transaction([sessions, bodies], 'readwrite')
    const index = tx.objectStore(sessions)
    const docs = tx.objectStore(bodies)
    const found: StoredInfo | undefined = await request(index.get(info.id))
    if (found?.savedAt !== info.savedAt) throw new Error('这份草稿已被处理')
    if (discard) {
      for (const key of info.keys) docs.delete([info.id, key])
      index.delete(info.id)
      await complete(tx)
      return
    }
    const values = await Promise.all(info.keys.map(async key => {
      const doc = await request(docs.get([info.id, key]))
      // Legacy drafts hold their view in the document itself. An explicit
      // reset in the newer index must override even those old inline folds.
      if (doc && found.views) {
        const view = found.views.get(key)
        doc.tree = view?.tree
        doc.treeFolds = view?.treeFolds
      }
      if (doc) {
        restoreFolds(doc)
        doc.steps?.forEach(restoreFolds)
        doc.future?.forEach(restoreFolds)
      }
      return doc
    }))
    const tabs = values.filter((item): item is ToolTab => item?.draft && eligible(item))
    const quick: QuickWindow[] = []
    info.keys.forEach((key, i) => {
      // Earlier versions stored one input under the key "quick".
      const draft = values[i] as QuickDraft | undefined
      if ((key === 'quick' || /^quick-\d+$/.test(key)) && hasQuickInput(draft))
        quick.push({ key: key === 'quick' ? 'quick-1' : key, draft, submitted: draft.submitted ?? !!draft.name })
    })
    if (!tabs.length && !quick.length) throw new Error('无法读取这份草稿')
    this.id = info.id
    this.previous = new Map(info.keys.map((key, i) => [key, values[i]]))
    return { tabs, quick, quickCurrent: info.quickCurrent || 'quick-1', current: info.current, minimal: info.minimal }
  }

  async write({ tabs, quick, quickCurrent, current, minimal }: DraftSet) {
    const entries = new Map<string, DraftBody>()
    for (const tab of tabs) {
      if (eligible(tab)) entries.set(tab.key, tab)
    }
    for (const item of quick) {
      if (!item.temporary && hasQuickInput(item.draft)) entries.set(item.key, item.draft)
    }
    if (!entries.size && !this.previous.size) return

    // Keep the v1 stores and commit index and documents atomically. The index
    // only includes tree mode and fold paths for recoverable documents.
    const tx = this.db!.transaction([sessions, bodies], 'readwrite')
    const docs = tx.objectStore(bodies)
    const index = tx.objectStore(sessions)
    const views = new Map<string, TreeView>()
    for (const [key, entry] of entries) {
      const { tree, treeFolds, ...body } = entry
      if (tree || treeFolds) views.set(key, { tree, treeFolds })
      const prior = this.previous.get(key)
      if (entry === prior || (prior && sameDocument(entry, prior))) continue
      docs.put(body, [this.id, key])
    }
    for (const key of this.previous.keys()) {
      if (!entries.has(key)) docs.delete([this.id, key])
    }
    if (entries.size) {
      const keys = [...entries.keys()]
      // Do not persist identifiers for temporary windows alongside ordinary drafts.
      index.put({
        id: this.id,
        savedAt: Date.now(),
        keys,
        views,
        current: entries.has(current) ? current : 'all',
        quickCurrent: entries.has(quickCurrent) ? quickCurrent : undefined,
        minimal,
      })
    } else index.delete(this.id)
    const previous = this.previous
    this.previous = entries
    try {
      await complete(tx)
    } catch (error) {
      if (this.previous === entries) this.previous = previous
      throw error
    }
  }
}
