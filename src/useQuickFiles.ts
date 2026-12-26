import { useEffect, useRef, useState } from 'react'
import { background, isLargeText } from './background'
import { detectPaste } from './detectPaste'
import { actions } from './quickActions'
import { readTextFile } from './readTextFile'
import type { QuickDraft } from './draftStore'

async function fileDraft(file: File, detect: boolean, signal: AbortSignal): Promise<QuickDraft> {
  const input = await readTextFile(file, signal)
  signal.throwIfAborted()
  const suffix = file.name.split('.').pop()?.toLowerCase()
  const id = suffix === 'markdown' ? 'md' : suffix
  let action = actions.find((item) => item.id === id && ['json', 'xml', 'csv', 'md'].includes(item.id))
  if (!action && detect) {
    const kind = isLargeText(input) ? await background({ kind: 'detect', text: input }, signal) : detectPaste(input)
    if (kind) action = actions.find((item) => item.paste === kind)
  }
  return { filename: file.name, input, label: action?.label ?? '文本统计' }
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
