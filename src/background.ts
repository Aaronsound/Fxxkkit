import type { Draft, ToolId } from './catalog'
import { convert } from './convert'
import { expandsTable, expandsXml } from './conversionSize'
import type { Change, CompareOptions } from './jsonCompare'
import type { PasteKind } from './detectPaste'
import type { SearchJob, SearchResult } from './fullSearch'
import TransformWorker from './transform.worker?worker&inline'
import SqlWorker from './sql.worker?worker&inline'

export const workerThreshold = 256 * 1024
export const maxFileBytes = 20 * 1024 * 1024
export const isLargeText = (value: string) => value.length >= workerThreshold

// A small compact document can grow by millions of indentation characters.
// Estimate the added whitespace without building tokens or parsing a JS object.
// This only chooses a thread. The parser enforces both limits on every path.
export function needsConversionWorker(id: ToolId, input: string, indent: string, steps?: Draft['jsonSteps'], mode = 0) {
  if (id === 'sql' || isLargeText(input)) return true
  // An earlier step (e.g. unescape) can change the structure completely.
  if (steps && steps.length > 1) return input.length >= 256 || steps.length > 8
  if (id === 'csv' || steps?.[0] === '转 CSV')
    return expandsTable(input, mode === 1 || steps?.[0] === '转 CSV', workerThreshold)
  if (id === 'xml') return mode === 0 && expandsXml(input, indent, workerThreshold)
  if (id === 'unicode' && mode === 0) return input.length * 6 >= workerThreshold
  if (id === 'url' && mode !== 1) return input.length * 9 >= workerThreshold
  if (id === 'base64' && mode === 0) return input.length * 4 >= workerThreshold
  if (id !== 'json' && !steps?.length) return false
  let length = input.length
  let depth = 0
  for (let i = 0; i < input.length; i++) {
    const c = input[i]
    if (c === '"') {
      while (++i < input.length && input[i] !== '"') if (input[i] === '\\') i++
      continue
    }
    if (c === '[' || c === '{') depth++
    else if (c === ']' || c === '}') depth--
    else if (c !== ',' && c !== ':') continue
    length += c === ':' ? 1 : 1 + depth * indent.length
    if (length >= workerThreshold) return true
  }
  return false
}

type CompareJob = { kind: 'compare'; left: string; right: string; options?: CompareOptions }
export type Job =
  | CompareJob
  | SearchJob
  | { kind: 'file'; file: File }
  | { kind: 'detect'; text: string }
  | { kind: 'compareSource'; text: string }
  | { kind: 'convert'; id: ToolId; draft: Draft; indent: string; extra?: string }

// Each heavy task owns a short-lived worker. Terminating it interrupts even synchronous parsers.
export function background(job: CompareJob, signal?: AbortSignal): Promise<Change[]>
export function background(job: SearchJob, signal?: AbortSignal): Promise<SearchResult>
export function background(job: Extract<Job, { kind: 'detect' }>, signal?: AbortSignal): Promise<PasteKind | ''>
export function background(job: Exclude<Job, CompareJob | SearchJob>, signal?: AbortSignal): Promise<string>
export function background(job: Job, signal?: AbortSignal): Promise<string | Change[] | SearchResult> {
  return new Promise((resolve, reject) => {
    signal?.throwIfAborted()
    const worker = job.kind === 'convert' && job.id === 'sql' ? new SqlWorker() : new TransformWorker()
    function cleanup() {
      signal?.removeEventListener('abort', cancel)
      worker.terminate()
    }
    function cancel() {
      cleanup()
      reject(signal?.reason)
    }
    signal?.addEventListener('abort', cancel, { once: true })
    worker.onmessage = ({ data }) => {
      cleanup()
      if (data.error) reject(new Error(data.error))
      else resolve(data.value)
    }
    worker.onerror = () => {
      cleanup()
      reject(new Error('后台处理失败，请重试或将文件分段处理'))
    }
    try {
      worker.postMessage(job)
    } catch (error) {
      cleanup()
      reject(error)
    }
  })
}

export function processText(id: ToolId, draft: Draft, indent: string, signal: AbortSignal,
  worker = needsConversionWorker(id, draft.input, indent, draft.jsonSteps, draft.mode)) {
  return worker
    ? background({ kind: 'convert', id, draft, indent }, signal)
    : convert(id, draft, indent)
}
