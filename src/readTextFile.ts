import { background, maxFileBytes, workerThreshold } from './background'
import { decodeText } from './decodeText'

export async function readTextFile(file: File, signal?: AbortSignal) {
  if (file.size > maxFileBytes) throw new Error('请选择 20 MB 以内的文本文件')
  return file.size >= workerThreshold ? background({ kind: 'file', file }, signal) : decodeText(file)
}
