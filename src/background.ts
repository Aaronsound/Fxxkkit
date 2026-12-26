import type { Draft, ToolId } from './catalog'
import { convert } from './convert'
import type { Change, CompareOptions } from './jsonCompare'
import type { PasteKind } from './detectPaste'
import type { SearchJob, SearchResult } from './fullSearch'
import TransformWorker from './transform.worker?worker&inline'

export const workerThreshold = 256 * 1024
export const maxFileBytes = 20 * 1024 * 1024
export const isLargeText = (value: string) => value.length >= workerThreshold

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
    const worker = new TransformWorker()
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

export function processText(id: ToolId, draft: Draft, indent: string, signal: AbortSignal) {
  return isLargeText(draft.input)
    ? background({ kind: 'convert', id, draft, indent }, signal)
    : convert(id, draft, indent)
}
