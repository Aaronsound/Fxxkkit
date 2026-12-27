import { useEffect, useRef, useState } from 'react'
import { background, isLargeText } from './background'
import { detectPaste, looksLikeEscapedJson } from './detectPaste'
import { resolveDetectedAction } from './quickDetection'
import { actions, type Action } from './quickActions'
import { readDocumentFile } from './readTextFile'
import type { QuickDraft } from './draftStore'

export const textSummary = actions.find(item => item.label === '文本统计')!

// A recognized file extension takes priority. For logs and other unknown files
// use the same detection as paste, including the large-input worker.
export async function fileAction(name: string, input: string, detect: boolean, signal?: AbortSignal, manual?: Action) {
  const suffix = name.split('.').pop()?.toLowerCase()
  const id = suffix === 'markdown' ? 'md' : suffix
  if (id === 'sql' && manual?.id === 'sql') return manual
  const known = actions.find((item) => item.id === id && ['json', 'xml', 'csv', 'md', 'sql'].includes(item.id))
  // A .json file may be a quoted API payload. Only inspect candidates for
  // decoding and never select another file type over a known extension.
  if (!detect) return known
  const quotedJson = id === 'json' && looksLikeEscapedJson(input)
  if (known && !quotedJson) return known
  const kind = isLargeText(input) ? await background({ kind: 'detect', text: input }, signal) : detectPaste(input)
  if (known && kind !== 'escapedJson') return known
  if (!kind) return manual
  return manual ? resolveDetectedAction(manual, kind, true) : actions.find((item) => item.paste === kind)
}

async function fileDraft(file: File, detect: boolean, signal: AbortSignal): Promise<QuickDraft> {
  const { text: input, bom } = await readDocumentFile(file, signal)
  signal.throwIfAborted()
  const action = await fileAction(file.name, input, detect, signal) ?? textSummary
  return { filename: file.name, openedFilename: file.name, input, bom, label: action.label,
    jsonSteps: action.jsonSteps, saved: true }
}

export function useQuickFiles(
  selected: string,
  temporary: boolean,
  detect: boolean,
  open: (drafts: QuickDraft[], temporary: boolean) => void,
  notify: (text: string) => void,
) {
  const task = useRef<AbortController | null>(null)
  const [pair, setPair] = useState<File[]>()
  const [reading, setReading] = useState('')

  function cancel() {
    task.current?.abort()
    task.current = null
    setReading('')
    setPair(undefined)
  }
  useEffect(() => cancel, [selected])

  async function load(files: File[]) {
    cancel()
    const controller = new AbortController()
    task.current = controller
    const drafts: QuickDraft[] = []
    let error = ''
    // Process in drop order, with only one file decoding in memory at a time.
    for (const [index, file] of files.entries()) {
      setReading('读取文件 ' + (index + 1) + ' / ' + files.length)
      try {
        drafts.push(await fileDraft(file, detect, controller.signal))
      } catch (cause) {
        if (!error) error = cause instanceof Error ? cause.message : '文件读取失败'
      }
      if (controller.signal.aborted) return
    }
    task.current = null
    setReading('')
    if (error) notify((files.length - drafts.length) + ' 个文件未打开 · ' + error)
    if (drafts.length) open(drafts, temporary)
  }

  function choose(files: File[]) {
    cancel()
    if (files.length === 2 && files.every((file) => /\.json$/i.test(file.name))) setPair(files)
    else void load(files)
  }

  return { pair, reading, choose, load, cancel }
}
