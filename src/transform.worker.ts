import type { Job } from './background'
import { convert } from './convert'
import { detectPaste } from './detectPaste'
import { extras } from './extraActions'
import { largeJson, largeXml } from './largeTransforms'
import { decodeText } from './decodeText'
import { sortJson } from './sortJson'
import { compareJson } from './jsonCompare'
import { searchSource } from './fullSearch'
import { runJsonSteps } from './jsonChain'

async function perform(job: Job) {
  if (job.kind === 'compare') return compareJson(job.left, job.right, job.options)
  if (job.kind === 'search') return searchSource(job)
  if (job.kind === 'file') return decodeText(job.file)
  if (job.kind === 'detect') {
    if (job.text.trimStart().startsWith('<')) {
      if (/^\s*(?:<!DOCTYPE html\b|<html\b)/i.test(job.text)) return ''
      try {
        largeXml(job.text, '')
        return 'xml'
      } catch {
        return ''
      }
    }
    return detectPaste(job.text) ?? ''
  }

  const { id, draft, indent, extra } = job
  if (draft.jsonSteps?.length) return runJsonSteps(draft.input, draft.jsonSteps, indent)
  if (extra) {
    const action = extras.find((item) => item.id === id && item.label === extra)
    if (!action) throw new Error('操作不可用')
    return action.transform(draft.input, indent)
  }
  const spacing = draft.mode ? '' : indent
  if (id === 'json' && draft.mode === 2) return sortJson(draft.input, indent)
  if (id === 'json') return largeJson(draft.input, spacing)
  if (id === 'xml') return largeXml(draft.input, spacing)
  if (id === 'unicode' && !draft.mode && draft.input.length > 8 * 1024 * 1024)
    throw new Error('Unicode 转义结果将超过 48 M 字符，请分段处理')
  return convert(id, draft, indent)
}

self.onmessage = async ({ data }: MessageEvent<Job>) => {
  try {
    const value = await perform(data)
    if (typeof value === 'string' && value.length > 48 * 1024 * 1024) throw new Error('处理结果超过 48 M 字符，请分段处理')
    self.postMessage({ value })
  } catch (error) {
    self.postMessage({ error: error instanceof Error ? error.message : '无法处理当前内容' })
  }
}
