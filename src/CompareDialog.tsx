import { useEffect, useMemo, useRef, useState } from 'react'
import { ArrowLeftRight, ChevronDown, Copy, Download, FolderOpen, SlidersHorizontal } from 'lucide-react'
import { background } from './background'
import { download } from './catalog'
import { readTextFile } from './readTextFile'
import { IconButton, Modal } from './ui'
import type { Change, CompareOptions } from './jsonCompare'
import './json-compare.css'

const kinds = ['全部', '新增', '删除', '修改', '相同'] as const
const pageSize = 100
const arrayModes = { index: '按下标比较', unordered: '忽略数组顺序', key: '按字段匹配' }

type Copy = (value: string) => Promise<boolean>

function Results({ changes, options, copy }: { changes: Change[]; options: CompareOptions; copy: Copy }) {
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
    const totals = { 全部: changes.length, 新增: 0, 删除: 0, 修改: 0, 相同: 0 }
    for (const change of changes) totals[change.kind]++
    return totals
  }, [changes])
  const list = useRef<HTMLDivElement>(null)
  function go(index: number) {
    setPage(index)
    if (list.current) list.current.scrollTop = 0
  }
  const exportButton = (
    <button className="diff-export" title="导出当前筛选的所有页为 JSON"
      onClick={() => download(JSON.stringify({ options, counts, filter, changes: rows }, null, 2), 'JSON 对比结果.json')}>
      <Download size={15} />导出结果
    </button>
  )
  if (!changes.length) return (
    <div className="diff-filters">
      <span className="diff-empty spacer" role="status">两份 JSON 内容一致</span>
      {exportButton}
    </div>
  )
  return (
    <>
      <div className="diff-filters">
        {kinds.map((kind) => kind === '相同' && options.differencesOnly ? null : (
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
        {exportButton}
      </div>
      <div className="diff-list" ref={list}>
        <div className="diff-row diff-head"><span>字段路径</span><span>原始值</span><span>对比值</span></div>
        {rows.slice(page * pageSize, (page + 1) * pageSize).map(({ path, kind, before, after }) => (
          <div className="diff-row" key={kind + path}>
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
  const [expanded, setExpanded] = useState(false)
  const [settings, setSettings] = useState({
    ignoreFields: '', arrayMode: 'index' as CompareOptions['arrayMode'], arrayKey: 'id', differencesOnly: true,
  })
  const options: CompareOptions = {
    ...settings,
    ignoreFields: [...new Set(settings.ignoreFields.split(/[,，]/).map((key) => key.trim()).filter(Boolean))],
    arrayKey: settings.arrayKey.trim(),
  }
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
  function configure(next: Partial<typeof settings>) {
    setSettings({ ...settings, ...next })
    setError('')
    setChanges(undefined)
    if (changes && next.differencesOnly !== undefined) {
      void run(undefined, 0, { ...options, differencesOnly: next.differencesOnly })
    }
  }
  async function run(file?: File, index = 0, config = options) {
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
        const result = await background({ kind: 'compare', left: values[0], right: values[1], options: config }, controller.signal)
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
        <button className="button" aria-expanded={expanded} onClick={() => setExpanded(!expanded)}>
          <SlidersHorizontal size={15} />对比设置<ChevronDown size={14} />
        </button>
        <span>
          {options.arrayMode === 'key' ? '按 ' + (options.arrayKey || '字段') + ' 匹配' :
            options.arrayMode === 'index' ? '数组按下标比较' : arrayModes.unordered}
          {options.ignoreFields.length > 0 && ' · 忽略 ' + options.ignoreFields.length + ' 个字段'}
          {!options.differencesOnly && ' · 包含相同行'}
        </span>
        <IconButton label="交换两份 JSON" icon={ArrowLeftRight} disabled={busy} run={() => update([...values].reverse())} />
        {busy ? <button className="button" onClick={() => task.current?.abort()}>取消处理</button> :
          <button className="primary" disabled={values.some((v) => !v.trim())} onClick={() => run()}>开始对比</button>}
      </div>
      {expanded && (
        <fieldset className="diff-settings" disabled={busy} aria-label="对比设置">
          <label className="diff-ignore">
            忽略字段
            <input placeholder="timestamp, requestId" value={settings.ignoreFields}
              onChange={(event) => configure({ ignoreFields: event.target.value })} />
          </label>
          <label>
            数组比较
            <select aria-label="数组比较" value={options.arrayMode} onChange={(event) =>
              configure({ arrayMode: event.target.value as CompareOptions['arrayMode'] })}>
              {Object.entries(arrayModes).map(([mode, label]) => <option key={mode} value={mode}>{label}</option>)}
            </select>
          </label>
          {options.arrayMode === 'key' && (
            <label>
              匹配字段
              <input className="diff-key" placeholder="id" value={settings.arrayKey}
                onChange={(event) => configure({ arrayKey: event.target.value })} />
            </label>
          )}
          <label className="diff-only">
            <input type="checkbox" checked={options.differencesOnly}
              onChange={(event) => configure({ differencesOnly: event.target.checked })} />
            只显示差异
          </label>
          <div>
            用逗号分隔字段名，对所有层级生效。
            {options.arrayMode === 'key' ? '对象数组按唯一字段匹配，其他元素按下标比较。' :
              options.arrayMode === 'unordered' ? '按内容匹配，重复值会分别计数。' : '默认忽略对象字段顺序和缩进。'}
          </div>
        </fieldset>
      )}
      {error && <div role="alert" className="diff-error">{error}</div>}
      {changes && <Results changes={changes} options={options} copy={copy} />}
    </Modal>
  )
}
