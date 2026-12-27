import { useRef } from 'react'
import { background, isLargeText } from './background'
import { download, type ToolId } from './catalog'
import { jsonModes } from './jsonChain'
import type { Action } from './quickActions'
import { detectStructuredFormat } from './transforms'

type Destination = { name: string; handle: string | FileSystemFileHandle }
type FilePicker = (options: { suggestedName: string }) => Promise<FileSystemFileHandle>

export type ResultExtension = 'json' | 'xml' | 'csv' | 'md' | 'sql' | 'txt'

// Explicit output formats win, even if a CSV heading looks like JSON. For
// decoded and other free-form text, validate the entire document first.
export async function resultExtension(id: ToolId, mode: number, output: string, signal?: AbortSignal): Promise<ResultExtension> {
  if (id === 'xml' || id === 'md' || id === 'sql') return id
  if (id === 'csv') return mode === 1 ? 'csv' : 'json'
  if (id === 'url' && mode === 2) return 'json'
  if (id === 'json') {
    if (jsonModes[mode] !== '还原') return 'json'
    // A restored string may itself be a valid JSON scalar.
    try { JSON.parse(output); return 'json' } catch { return 'txt' }
  }
  if (!/^\s*[{[<]/.test(output)) return 'txt'
  if (!isLargeText(output)) return detectStructuredFormat(output) ?? 'txt'
  const kind = await background({ kind: 'detect', text: output }, signal).catch(() => {
    signal?.throwIfAborted()
    return ''
  })
  return kind === 'json' || kind === 'xml' ? kind : 'txt'
}

export function resultFilename(action: Action, filename: string | undefined, ext: ResultExtension) {
  if (filename && ext === 'md' && /\.markdown$/i.test(filename)) return filename
  if (filename && filename.toLowerCase().endsWith('.' + ext)) return filename
  const base = filename?.replace(/\.[^.]+$/, '') || action.label
  return base.replace(/[\\/:*?"<>|]/g, '-') + '.' + ext
}

type SaveJob = {
  name: string
  content: string
  bom: boolean
  saveAs: boolean
  finish: (savedName?: string) => void
}
export type SavedDraft = { owner?: symbol; filename: string; savedText: string }
type DocumentQueue = { owner?: symbol; target?: Destination; jobs: SaveJob[]; onDetachedSave?: (draft: SavedDraft) => void }

async function writeMarkdown(job: SaveJob, target?: Destination): Promise<Destination | null | undefined> {
  const handle = job.saveAs ? undefined : target?.handle
  const suggestedName = target?.name || job.name
  // Restore the source file's UTF-8 signature only at the write boundary.
  // Equality checks, edits and queued snapshots operate on plain editor text.
  const content = job.bom ? '\uFEFF' + job.content : job.content
  if (window.fxxkkit) {
    return window.fxxkkit.saveDocument(
      suggestedName, content, typeof handle === 'string' ? handle : undefined,
    )
  }
  const picker = (window as Window & { showSaveFilePicker?: FilePicker }).showSaveFilePicker
  if (typeof handle === 'object' || (job.saveAs && picker)) {
    const file = typeof handle === 'object' ? handle : await picker!.call(window, { suggestedName })
    const writer = await file.createWritable()
    await writer.write(content)
    await writer.close()
    return { handle: file, name: file.name }
  }
  // A browser download can still be cancelled. Never mark it as a confirmed write.
  download(content, suggestedName)
}

// Only this editor can reuse its confirmed destination. Switching files starts a separate queue.
export function useMarkdownSave(notify: (message: string) => void, currentText: string, bom = false) {
  const queue = useRef<DocumentQueue>({ jobs: [] })
  const latest = useRef(currentText)
  latest.current = currentText

  function reset() {
    queue.current = { jobs: [] }
  }

  // Only the live, five-second undo can reattach a cleared document. Even a
  // pending Save As can finish while detached. Retain its saved text only
  // for that interval, without caching a full extra copy in every editor.
  function detach() {
    const doc = queue.current
    let latest: SavedDraft | undefined
    doc.onDetachedSave = (draft) => { latest = draft }
    reset()
    return () => {
      doc.onDetachedSave = undefined
      queue.current = doc
      return latest
    }
  }

  async function drain(doc: DocumentQueue) {
    const { jobs } = doc
    try {
      while (jobs.length) {
        const job = jobs[0]
        const saved = await writeMarkdown(job, doc.target)
        const current = queue.current === doc
        if (!saved) {
          if (saved === undefined) notify('已请求下载，草稿状态保持不变')
          else if (jobs.length > 1) notify('已取消保存，后续修改尚未保存')
          break
        }
        doc.target = saved
        doc.onDetachedSave?.({ owner: doc.owner, filename: saved.name, savedText: job.content })
        jobs.shift()
        // Finish explicitly requested saves on the original document even if the
        // editor has opened a new one. Never rename the new document on completion.
        job.finish(current ? saved.name : undefined)
        if (current && !jobs.length) {
          notify(latest.current === job.content ? '已保存 ' + saved.name : '已保存上一版，最新修改尚未保存')
        }
      }
    } catch (error) {
      if (!(error instanceof DOMException && error.name === 'AbortError'))
        notify('保存失败，请检查权限或使用另存为')
    }
    // After a failed or cancelled picker, later requests must not fall back to the old path.
    for (const job of jobs.splice(0)) job.finish()
  }

  function save(name: string, content: string, saveAs = false, owner?: symbol) {
    // An undo may return to the last document. A save from any other
    // document must request its own destination, even for identical names.
    if (queue.current.owner !== owner) queue.current = { owner, jobs: [] }
    const doc = queue.current
    return new Promise<string | undefined>((finish) => {
      // Keep the in-flight write and every Save As boundary. Consecutive unsent
      // saves to the same destination only need the latest explicit snapshot.
      if (!saveAs && doc.jobs.length > 1 && !doc.jobs.at(-1)!.saveAs) doc.jobs.pop()!.finish()
      doc.jobs.push({ name, content, bom, saveAs, finish })
      if (doc.jobs.length === 1) void drain(doc)
    })
  }

  return { save, reset, detach }
}
