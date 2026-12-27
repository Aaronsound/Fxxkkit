import type { Job } from './background'
import { formatSql } from './sql'

// Load the SQL grammar only for SQL jobs. Other workers stay lightweight.
self.onmessage = ({ data }: MessageEvent<Extract<Job, { kind: 'convert' }>>) => {
  const { draft, indent } = data
  try {
    const value = draft.input ? formatSql(draft.input, indent, draft.mode) : ''
    if (value.length > 48 * 1024 * 1024) throw new Error('SQL 格式化结果过大，请分段处理')
    self.postMessage({ value })
  } catch (error) {
    self.postMessage({ error: error instanceof Error ? error.message : 'SQL 格式化失败，请检查语句或切换方言' })
  }
}
