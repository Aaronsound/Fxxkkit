import { useEffect, useMemo, useRef, useState } from 'react'
import { ArrowLeftRight, Copy, FolderOpen } from 'lucide-react'
import { background } from './background'
import { readTextFile } from './readTextFile'
import { IconButton, Modal } from './ui'
import type { Change } from './jsonCompare'
import './json-compare.css'

const kinds = ['新增', '删除', '修改'] as const
const pageSize = 100

type Copy = (value: string) => Promise<boolean>

function Results({ changes, copy }: { changes: Change[]; copy: Copy }) {
  const [copied, setCopied] = useState('')
  const timer = useRef(0)
  useEffect(() => () => clearTimeout(timer.current), [])
  async function copyField(value: string, message: string) {
    const result = await copy(value)
    clearTimeout(timer.current)
    setCopied(result === false ? '复制失败' : message)
    timer.current = window.setTimeout(() => setCopied(''), 1600)
  }
  const [filter, setFilter] = useState('全部')
  const [page, setPage] = useState(0)
  const rows = useMemo(() => filter === '全部' ? changes : changes.filter((c) => c.kind === filter), [filter, changes])
  const counts = useMemo(() => {
    const totals = { 全部: changes.length, 新增: 0, 删除: 0, 修改: 0 }
    for (const change of changes) totals[change.kind]++
    return totals
  }, [changes])
  const list = useRef<HTMLDivElement>(null)
  function go(index: number) {
    setPage(index)
    if (list.current) list.current.scrollTop = 0
  }
  if (!changes.length) return <div className="diff-empty" role="status">两份 JSON 内容一致</div>
  return (
    <>
      <div className="diff-filters">
        {(['全部', ...kinds] as const).map((kind) => (
          <button key={kind} aria-pressed={filter === kind} disabled={!counts[kind]}
            onClick={() => { setFilter(kind); go(0) }}>
            {kind} {counts[kind]}
          </button>
        ))}
        <div className="spacer" role="status">{copied}</div>
        {rows.length > pageSize && (
          <>
            <button disabled={!page} onClick={() => go(page - 1)}>上一页</button>
            {page + 1} / {Math.ceil(rows.length / pageSize)}
            <button disabled={(page + 1) * pageSize >= rows.length} onClick={() => go(page + 1)}>下一页</button>
          </>
        )}
      </div>
      <div className="diff-list" ref={list}>
        <div className="diff-row diff-head"><span>字段路径</span><span>原始值</span><span>对比值</span></div>
        {rows.slice(page * pageSize, (page + 1) * pageSize).map(({ path, kind, before, after }) => (
          <div className="diff-row" key={path}>
            <button className="diff-path" title={'复制路径 ' + path} onClick={() => copyField(path, '已复制路径')}>
              <span data-kind={kind}>{kind}</span><code>{path}</code>
            </button>
            {[before, after].map((value, i) => value === undefined ? <span key={i}>—</span> : (
              <button className="diff-value" key={i} title="复制完整值" onClick={() => copyField(value, '已复制完整值')}>
                <code>{value.length > 500 ? value.slice(0, 500) + '…' : value}</code>
                <Copy size={14} />
              </button>
            ))}
          </div>
        ))}
      </div>
    </>
  )
}

export default function JsonCompare({ input, initialRight, close, copy }: {
  initialRight?: string
  input: string
  close: () => void
  copy: Copy
}) {
  const [values, setValues] = useState([input, initialRight ?? ''])
  const [changes, setChanges] = useState<Change[]>()
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const task = useRef<AbortController | null>(null)
  useEffect(() => {
    // Only an explicit pair of files should run on open. The regular editor starts blank on the right.
    if (initialRight !== undefined) {
      if (values.every((value) => value.trim())) void run()
      else setError('文件内容为空，请补全两份 JSON 后再对比')
    }
    return () => task.current?.abort()
  }, [])
  function update(next: string[]) {
    setChanges(undefined)
    setError('')
    setValues(next)
  }
  async function run(file?: File, index = 0) {
    if (busy) return
    setError('')
    setBusy(true)
    const controller = new AbortController()
    task.current = controller
    try {
      if (file) {
        const text = await readTextFile(file, controller.signal)
        if (!controller.signal.aborted) update(values.map((v, i) => i === index ? text : v))
      } else {
        const result = await background({ kind: 'compare', left: values[0], right: values[1] }, controller.signal)
        if (!controller.signal.aborted) setChanges(result)
      }
    } catch (error) {
      if (!controller.signal.aborted) setError(error instanceof Error ? error.message : '处理失败')
    } finally {
      if (task.current === controller) setBusy(false)
    }
  }
  return (
    <Modal title="JSON 对比" close={close} className="json-compare">
      <div className="diff-inputs">
        {['原始 JSON', '对比 JSON'].map((label, i) => (
          <div key={label}>
            <div className="diff-label">
              <strong>{label}</strong>
              <label title={'打开' + label + '文件'}>
                <FolderOpen size={16} /> 打开文件
                <input type="file" aria-label={'打开' + label + '文件'} accept=".json,.txt" disabled={busy}
                  onChange={(event) => {
                    const file = event.target.files?.[0]
                    if (file) run(file, i)
                    event.target.value = ''
                  }} />
              </label>
            </div>
            <textarea aria-label={label} value={values[i]} readOnly={busy} spellCheck={false}
              autoFocus={i === (input ? 1 : 0)} placeholder="粘贴 JSON 或打开文件"
              onChange={(event) => update(values.map((v, j) => i === j ? event.target.value : v))} />
          </div>
        ))}
      </div>
      <div className="diff-actions">
        <span>忽略字段顺序和缩进，数组按下标比较</span>
        <IconButton label="交换两份 JSON" icon={ArrowLeftRight} disabled={busy} run={() => update([...values].reverse())} />
        {busy ? <button className="button" onClick={() => task.current?.abort()}>取消处理</button> :
          <button className="primary" disabled={values.some((v) => !v.trim())} onClick={() => run()}>开始对比</button>}
      </div>
      {error && <div role="alert" className="diff-error">{error}</div>}
      {changes && <Results changes={changes} copy={copy} />}
    </Modal>
  )
}
