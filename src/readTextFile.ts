import { background, maxFileBytes, workerThreshold } from './background'
import { decodeText } from './decodeText'

export async function readDocumentFile(file: File, signal?: AbortSignal) {
  if (file.size > maxFileBytes) throw new Error('请选择 20 MB 以内的文本文件')
  const raw = await (file.size >= workerThreshold ? background({ kind: 'file', file }, signal) : decodeText(file))
  // Keep file metadata separate from editor text, conversion input and undo.
  const bom = raw.startsWith('\uFEFF')
  return { text: bom ? raw.slice(1) : raw, bom }
}

export async function readTextFile(file: File, signal?: AbortSignal) {
  return (await readDocumentFile(file, signal)).text
}
