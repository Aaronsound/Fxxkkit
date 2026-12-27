import { useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { ArrowLeftRight, ChevronDown, Copy, Download, FolderOpen, LocateFixed, Plus, Redo2, SlidersHorizontal, Undo2, X } from 'lucide-react'
import { background, isLargeText, processText } from './background'
import { download, mod, sample } from './catalog'
import { looksLikeEscapedJson, restoredJson } from './detectPaste'
import type { JsonStep } from './jsonChain'
import { measureRow } from './errorLocation'
import { readTextFile } from './readTextFile'
import { Tree } from './Tree'
import { DiscardChanges, IconButton, Modal } from './ui'
import { propertyPath, type Change, type CompareOptions, type Location } from './jsonCompare'
import './json-compare.css'

const kinds = ['全部', '新增', '删除', '修改', '相同'] as const
const pageSize = 100
const arrayModes = { index: '按下标比较', unordered: '忽略数组顺序', key: '按字段匹配' }

type Copy = (value: string) => Promise<boolean>
type Focus = { side: number; location: Location }
const sides = ['原文', '对比']
const labels = ['原始 JSON', '对比 JSON']

// Suggestions only need field names. Never use JS numeric values for the
// comparison itself, and leave large documents to the existing worker.
function ruleHints(values: string[]) {
  const paths = new Map<string, Set<string>>()
  let budget = 3000
  function visit(value: unknown, path: string, depth: number) {
    if (--budget < 0 || depth > 24 || path.length > 512 || !value || typeof value !== 'object') return
    if (Array.isArray(value)) {
      for (const item of value.slice(0, 8)) {
        if (item && typeof item === 'object' && !Array.isArray(item)) {
          const fields = paths.get(path) ?? new Set<string>()
          for (const [key, child] of Object.entries(item)) {
            if (key && child !== null && typeof child !== 'object') fields.add(key)
            if (fields.size >= 60) break
          }
          paths.set(path, fields)
        }
        visit(item, path + '[*]', depth + 1)
      }
    } else {
      for (const [key, child] of Object.entries(value)) {
        if (budget <= 0) break
        visit(child, path + propertyPath(key), depth + 1)
      }
    }
  }
  for (const text of values) {
    if (!text || isLargeText(text)) continue
    try { visit(JSON.parse(text.trim()), '$', 0) } catch { /* Still editing. */ }
  }
  return paths
}

function FocusTree({ focus, text, copy, close }: { focus: Focus; text: string; copy: Copy; close: () => void }) {
  const { path } = focus.location
  const [message, setMessage] = useState('')
  useEffect(() => {
    if (!message) return
    const timer = window.setTimeout(() => setMessage(''), 1400)
    return () => clearTimeout(timer)
  }, [message])
  useEffect(() => setMessage(''), [focus])
  return (
    <div className="diff-context">
      <div className="diff-label">
        <button title={'复制 ' + path} aria-label={'复制' + sides[focus.side] + '路径'}
          onClick={async () => setMessage(await copy(path) ? '已复制路径' : '复制失败')}>
          <Copy size={14} /><code>{message || path}</code>
        </button>
        <button onClick={close} title="返回编辑 (Esc)"><X size={14} />退出定位</button>
      </div>
      {text.length <= 2 * 1024 * 1024
        ? <Tree language="json" source={text.replace(/^\s*\uFEFF/, '')} focusPath={path} copy={copy} />
        : <div className="diff-limited">大文件已定位源码，暂不显示完整树形结构。</div>}
    </div>
  )
}

function Results({ changes, options, copy, focus, locate }: {
  changes: Change[]
  options: CompareOptions
  copy: Copy
  focus?: Focus
  locate: (focus?: Focus) => void
}) {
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
    locate()
    setPage(index)
    if (list.current) list.current.scrollTop = 0
  }
  const exportButton = (
    <button className="diff-export" title="导出当前筛选的所有页为 JSON"
      onClick={() => {
        // Editor offsets belong to this view, not the portable report.
        const changes = rows.map(({ path, kind, before, after }) => ({ path, kind, before, after }))
        download(JSON.stringify({ options, counts, filter, changes }, null, 2), 'JSON 对比结果.json')
      }}>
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
        {rows.slice(page * pageSize, (page + 1) * pageSize).map(({ path, kind, before, after, left, right }) => (
          <div className="diff-row" key={kind + path}>
            <button className="diff-path" title={'复制路径 ' + path} onClick={() => copyField(path, '已复制路径')}>
              <span data-kind={kind}>{kind}</span><code>{path}</code>
            </button>
            {[left, right].map((location, i) => {
              const value = i ? after : before
              if (!location || value === undefined) return <span key={i}>—</span>
              const label = '定位' + sides[i]
              return (
                <div className="diff-cell" key={i}>
                  <button className="diff-value" title="复制完整值" onClick={() => copyField(value, '已复制完整值')}>
                    <code>{value.length > 500 ? value.slice(0, 500) + '…' : value}</code>
                    <Copy size={14} />
                  </button>
                  <button className="diff-locate" aria-label={label} title={label + ' ' + location.path}
                    aria-pressed={focus?.location === location} onClick={() => locate({ side: i, location })}>
                    <LocateFixed size={15} />
                  </button>
                </div>
              )
            })}
          </div>
        ))}
      </div>
    </>
  )
}

type CompareProps = {
  input: string
  autoDetectPaste: boolean
  startWithInput?: boolean
  close: () => void
  copy: Copy
}

// Only a CSV projection needs to replay its preceding JSON steps. Do this
// on demand, using the same worker and indentation as the originating tool.
export function EditorCompare({ result, steps, step, indent, ...props }: CompareProps & {
  result?: string
  steps?: JsonStep[]
  step?: JsonStep
  indent: string
}) {
  const last = steps?.at(-1) ?? step
  const [current, setCurrent] = useState<string | null | undefined>(() => {
    if (!result) return null
    if (last === '转 CSV') return steps && steps.length > 1 ? undefined : null
    if (last === '还原') {
      if (isLargeText(result)) return undefined
      try { JSON.parse(result) } catch { return null }
    }
    return result
  })
  useEffect(() => {
    if (current !== undefined) return
    const controller = new AbortController()
    const { signal } = controller
    // Large unescaped strings may be plain text. Validate off the UI thread
    // and retain the actual result, including its whitespace and numbers.
    const csv = last === '转 CSV'
    const draft = { ...sample('json'), input: csv ? props.input : result!, mode: 1,
      jsonSteps: csv ? steps?.slice(0, -1) : undefined }
    processText('json', draft, indent, signal).then(value => {
      if (!signal.aborted) setCurrent(csv ? value : result!)
    }, () => { if (!signal.aborted) setCurrent(null) })
    return () => controller.abort()
  }, [current, result, steps, last, indent, props.input])
  if (current === undefined) return (
    <Modal title="JSON 对比" close={props.close} className="json-compare">
      <p role="status">正在准备对比内容…</p>
    </Modal>
  )
  return <JsonCompare {...props} result={current ?? undefined} resultLabel={last === '转 CSV' ? '转 CSV 前的 JSON' : '当前结果'} />
}

// Keep a single file-replacement undo per editable source, including the
// inactive input/result variant. Never retain a chain of large file contents.
type Revision = { text: string; base: string; raw?: boolean }
type Source = Revision & { previous?: Revision; redo?: boolean }
function source(text: string): Source {
  return { text, base: text }
}

// A comparison always keeps editable source text. Detection produces a separate
// read-only view, so switching sides or locating a result never rewrites it.
function useDecodedSource(text: string, detect: boolean) {
  const deferred = detect && isLargeText(text) && looksLikeEscapedJson(text)
  const [resolved, setResolved] = useState<{ text: string; decoded: string; error?: string }>()
  useEffect(() => {
    if (!deferred) return setResolved(undefined)
    const controller = new AbortController()
    const { signal } = controller
    background({ kind: 'compareSource', text }, signal).then(decoded => {
      if (!signal.aborted) setResolved({ text, decoded })
    }, () => {
      if (!signal.aborted) setResolved({ text, decoded: '', error: '识别失败，请重新打开文件' })
    })
    return () => controller.abort()
  }, [deferred, text])
  const immediate = useMemo(() => ({ decoded: detect && !deferred ? restoredJson(text) : '', error: '' }),
    [deferred, detect, text])
  return deferred ? (resolved?.text === text ? resolved : undefined) : immediate
}

function comparisonText({ text, raw }: Source, decoded?: string) {
  if (!decoded) return text
  if (!raw) return decoded
  // Some logs omit both outer quotes. When comparing the original string,
  // supply just that envelope to the JSON parser, keeping all escapes intact.
  return text.trimStart().startsWith('"') ? text : '"' + text.trim() + '"'
}

export default function JsonCompare({ input, result, resultLabel, initialRight, autoDetectPaste,
  startWithInput, close, copy }: CompareProps & {
  initialRight?: string
  result?: string
  resultLabel?: string
}) {
  const canChoose = result !== undefined && result !== input
  const [useResult, setUseResult] = useState(canChoose && !startWithInput)
  const [values, setValues] = useState(() => [source(useResult ? result! : input), source(initialRight ?? '')])
  const [sourceSide, setSourceSide] = useState(0)
  const [otherSource, setOtherSource] = useState(() => source(useResult ? input : result ?? input))
  const left = useDecodedSource(values[0].text, autoDetectPaste)
  const right = useDecodedSource(values[1].text, autoDetectPaste)
  const reading = !left || !right
  const detectError = left?.error || right?.error
  const texts = useMemo(() => [comparisonText(values[0], left?.decoded), comparisonText(values[1], right?.decoded)],
    [values, left, right])
  const [changes, setChanges] = useState<Change[]>()
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [expanded, setExpanded] = useState(false)
  const [confirmClose, setConfirmClose] = useState(false)
  const [replacement, setReplacement] = useState<{ side: number; filename: string; text: string }>()
  const refocus = useRef<number | undefined>(undefined)
  const [focus, locate] = useState<Focus>()
  const inputs = useRef<(HTMLTextAreaElement | null)[]>([])
  const [settings, setSettings] = useState({
    ignoreFields: '', arrayMode: 'index' as CompareOptions['arrayMode'], arrayKey: 'id', differencesOnly: true,
    arrayRules: [] as NonNullable<CompareOptions['arrayRules']>,
  })
  const hintsId = useId()
  function requestClose() {
    const edited = sourceSide !== 0 || values[0].text !== (useResult ? result : input) ||
      values[1].text !== (initialRight ?? '') || (canChoose && otherSource.text !== (useResult ? input : result)) ||
      [...values, otherSource].some(v => v.previous && v.previous.text !== v.previous.base)
    const configured = settings.ignoreFields !== '' || settings.arrayMode !== 'index' ||
      settings.arrayKey !== 'id' || settings.arrayRules.length > 0 || !settings.differencesOnly
    if (edited || configured) setConfirmClose(true)
    else close()
  }
  const offerHints = expanded && settings.arrayMode === 'key' && settings.arrayRules.length > 0
  const hints = useMemo(() => offerHints ? ruleHints(texts) : undefined, [offerHints, texts])
  const options: CompareOptions = {
    ...settings,
    ignoreFields: [...new Set(settings.ignoreFields.split(/[,，]/).map((key) => key.trim()).filter(Boolean))],
    arrayKey: settings.arrayKey.trim(),
    arrayRules: settings.arrayMode === 'key' && settings.arrayRules.length
      ? settings.arrayRules.map(({ path, key }) => ({ path: path.trim(), key: key.trim() })) : undefined,
  }
  useLayoutEffect(() => {
    if (!focus) return
    const area = inputs.current[focus.side]!
    const { from, to } = focus.location
    area.focus({ preventScroll: true })
    area.setSelectionRange(from, to)
    area.scrollTop = Math.max(0, measureRow(area, from, false) - area.clientHeight / 2)
    area.closest('.diff-inputs')?.scrollIntoView({ block: 'nearest' })
  }, [focus])
  useEffect(() => {
    if (!focus || confirmClose) return
    function escape(event: KeyboardEvent) {
      if (event.key !== 'Escape' || event.defaultPrevented || event.isComposing ||
          document.querySelector('.node-menu:popover-open')) return
      event.preventDefault()
      locate(undefined)
    }
    document.addEventListener('keydown', escape)
    return () => document.removeEventListener('keydown', escape)
  }, [focus, confirmClose])
  const task = useRef<AbortController | null>(null)
  const startPair = useRef(initialRight !== undefined)
  useEffect(() => () => task.current?.abort(), [])
  useEffect(() => {
    // Only an explicit pair of files should run on open. The regular editor starts blank on the right.
    if (!startPair.current || reading || detectError) return
    startPair.current = false
    if (texts.every(value => value.trim())) void run()
    else setError('文件内容为空，请补全两份 JSON 后再对比')
  }, [reading, detectError])
  function update(next: Source[]) {
    startPair.current = false
    locate(undefined)
    setChanges(undefined)
    setError('')
    setValues(next)
  }
  useLayoutEffect(() => {
    if (refocus.current === undefined) return
    inputs.current[refocus.current]?.focus({ preventScroll: true })
    refocus.current = undefined
  }, [values, replacement])
  function replaceFile(side: number, text: string) {
    const { previous, redo, ...current } = values[side]
    // If several files are inspected in succession, retain the hand-edited
    // text until the user explicitly replaces another edit.
    const backup = current.text !== current.base ? current : !redo ? previous : undefined
    refocus.current = side
    setReplacement(undefined)
    update(values.map((v, i) => i === side ? { ...source(text), previous: backup } : v))
  }
  function restoreFile(side: number) {
    const { previous, redo, ...current } = values[side]
    if (!previous) return
    refocus.current = side
    update(values.map((v, i) => i === side ? { ...previous, previous: current, redo: !redo } : v))
  }
  useEffect(() => {
    if (busy || focus || confirmClose || replacement) return
    function history(event: Event) {
      if (event.defaultPrevented) return
      const side = inputs.current.findIndex(el => el && el === document.activeElement)
      if (side < 0) return
      const value = values[side]
      if (!value.previous) return
      let redo = event.type === 'fxxkkit-redo'
      if (event instanceof KeyboardEvent) {
        if (event.isComposing || event.altKey || !(event.ctrlKey || event.metaKey)) return
        if (event.code === 'KeyZ') redo = event.shiftKey
        else if (event.ctrlKey && !event.shiftKey && event.code === 'KeyY') redo = true
        else return
      }
      // Leave ordinary typing and its undo stack to the focused textarea.
      if (redo !== !!value.redo || (!redo && value.text !== value.base)) return
      event.preventDefault()
      restoreFile(side)
    }
    window.addEventListener('keydown', history)
    window.addEventListener('fxxkkit-undo', history)
    window.addEventListener('fxxkkit-redo', history)
    return () => {
      window.removeEventListener('keydown', history)
      window.removeEventListener('fxxkkit-undo', history)
      window.removeEventListener('fxxkkit-redo', history)
    }
  })
  function toggleDecode(index: number) {
    const next = values.map((v, i) => i === index ? { ...v, raw: !v.raw } : v)
    update(next)
    if (changes || error) {
      const comparison = next.map((v, i) => comparisonText(v, (i ? right : left)?.decoded))
      if (comparison.every(value => value.trim())) void run(undefined, 0, options, comparison)
    }
  }
  function chooseSource(next: boolean) {
    if (next === useResult || busy) return
    // Keep both editable variants until the dialog closes, even after a swap.
    setOtherSource(values[sourceSide])
    setUseResult(next)
    update(values.map((value, i) => i === sourceSide ? otherSource : value))
  }
  function configure(next: Partial<typeof settings>) {
    locate(undefined)
    setSettings({ ...settings, ...next })
    setError('')
    setChanges(undefined)
    if (changes && next.differencesOnly !== undefined) {
      void run(undefined, 0, { ...options, differencesOnly: next.differencesOnly })
    }
  }
  async function run(file?: File, index = 0, config = options, comparison = texts) {
    if (busy) return
    locate(undefined)
    setError('')
    setBusy(true)
    const controller = new AbortController()
    task.current = controller
    try {
      if (file) {
        const text = await readTextFile(file, controller.signal)
        if (controller.signal.aborted || text === values[index].text) return
        if (values[index].text !== values[index].base) setReplacement({ side: index, filename: file.name, text })
        else replaceFile(index, text)
      } else {
        const result = await background({ kind: 'compare', left: comparison[0], right: comparison[1], options: config }, controller.signal)
        if (!controller.signal.aborted) setChanges(result)
      }
    } catch (error) {
      if (!controller.signal.aborted) setError(error instanceof Error ? error.message : '处理失败')
    } finally {
      if (task.current === controller) setBusy(false)
    }
  }
  const dialog = (
    <Modal title="JSON 对比" close={requestClose} className="json-compare">
      <div className="diff-inputs" data-locating={!!focus}>
        {labels.map((label, i) => focus && focus.side !== i
          ? <FocusTree key="tree" focus={focus} text={texts[focus.side]} copy={copy} close={() => locate(undefined)} />
          : (
          <div key={label}>
            <div className="diff-label">
              {canChoose && sourceSide === i && !focus ? (
                <div className="segment diff-source" role="group" aria-label="对比数据来源">
                  <button disabled={busy} aria-pressed={!useResult} onClick={() => chooseSource(false)}>原始内容</button>
                  <button disabled={busy} aria-pressed={useResult} onClick={() => chooseSource(true)}>{resultLabel}</button>
                </div>
              ) : <strong>{label}</strong>}
              {!focus && (i ? right : left)?.decoded && (
                <label className="diff-decode" title="已识别转义 JSON。取消勾选后按原始字符串对比，输入内容不变。">
                  <input type="checkbox" aria-label={label + ' 还原后对比'} checked={!values[i].raw}
                    onChange={() => toggleDecode(i)} disabled={busy || reading} />
                  还原后对比
                </label>
              )}
              {!focus && values[i].previous && (
                <button className="diff-undo" disabled={busy} onClick={() => restoreFile(i)}
                  title={values[i].redo ? '重做替换' : '撤销替换 (' + mod + ' Z)'}
                  aria-label={(values[i].redo ? '重做替换' : '撤销替换') + label}>
                  {values[i].redo ? <Redo2 size={14} /> : <Undo2 size={14} />}
                  {values[i].redo ? '重做替换' : '撤销替换'}
                </button>
              )}
              {focus ? <span>{(i ? right : left)?.decoded && !values[i].raw ? '还原后定位' : '已定位'} · 只读</span>
                : <label title={'打开' + label + '文件'}>
                <FolderOpen size={16} /> 打开文件
                <input type="file" aria-label={'打开' + label + '文件'} accept=".json,.txt" disabled={busy}
                  onChange={(event) => {
                    const file = event.target.files?.[0]
                    if (file) run(file, i)
                    event.target.value = ''
                  }} />
              </label>}
            </div>
            <textarea ref={(el) => { inputs.current[i] = el }} aria-label={label} value={focus ? texts[i] : values[i].text}
              readOnly={busy || !!focus} spellCheck={false}
              autoFocus={i === (input ? 1 : 0)} placeholder="粘贴 JSON 或打开文件"
              onChange={(event) => update(values.map((v, j) => i === j
                ? { ...v, text: event.target.value, previous: v.redo ? undefined : v.previous, redo: false } : v))} />
          </div>
        ))}
      </div>
      <div className="diff-actions">
        <button className="button" aria-expanded={expanded} onClick={() => setExpanded(!expanded)}>
          <SlidersHorizontal size={15} />对比设置<ChevronDown size={14} />
        </button>
        <span>
          {options.arrayMode === 'key' ? (options.arrayKey ? '按 ' + options.arrayKey + ' 匹配' : '默认按下标比较') :
            options.arrayMode === 'index' ? '数组按下标比较' : arrayModes.unordered}
          {options.arrayRules && ' · ' + options.arrayRules.length + ' 条路径规则'}
          {options.ignoreFields.length > 0 && ' · 忽略 ' + options.ignoreFields.length + ' 个字段'}
          {!options.differencesOnly && ' · 包含相同行'}
        </span>
        <IconButton label="交换两份 JSON" icon={ArrowLeftRight} disabled={busy} run={() => {
          setSourceSide(1 - sourceSide)
          update([...values].reverse())
        }} />
        {busy ? <button className="button" onClick={() => task.current?.abort()}>取消处理</button> :
          <button className="primary" disabled={reading || !!detectError || texts.some(v => !v.trim())}
            onClick={() => run()}>{reading ? '识别中…' : '开始对比'}</button>}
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
              <input className="diff-key" placeholder={options.arrayRules ? '空则按下标' : 'id'} value={settings.arrayKey}
                onChange={(event) => configure({ arrayKey: event.target.value })} />
            </label>
          )}
          <label className="diff-only">
            <input type="checkbox" checked={options.differencesOnly}
              onChange={(event) => configure({ differencesOnly: event.target.checked })} />
            只显示差异
          </label>
          {hints && <datalist id={hintsId}>
            {[...hints.keys()].map(path => <option key={path} value={path} />)}
          </datalist>}
          {options.arrayMode === 'key' && settings.arrayRules.map(({ path, key }, i) => {
            const fields = hints?.get(path.trim())
            function edit(next: { path?: string; key?: string }) {
              configure({ arrayRules: settings.arrayRules.map((rule, index) => index === i ? { ...rule, ...next } : rule) })
            }
            return (
              <div className="diff-rule" key={i}>
                <input aria-label={'数组路径 ' + (i + 1)} placeholder="$.orders[*].items" value={path}
                  list={hints?.size ? hintsId : undefined} autoComplete="off"
                  onChange={(event) => edit({ path: event.target.value })} spellCheck={false} />
                <span>按</span>
                <input aria-label={'匹配字段 ' + (i + 1)} placeholder="sku" value={key}
                  list={fields?.size ? hintsId + i : undefined} autoComplete="off"
                  onChange={(event) => edit({ key: event.target.value })} spellCheck={false} />
                {fields && <datalist id={hintsId + i}>
                  {[...fields].map(name => <option key={name} value={name} />)}
                </datalist>}
                <span>匹配</span>
                <IconButton label={'删除路径规则 ' + (i + 1)} size={15} icon={X}
                  run={() => configure({ arrayRules: settings.arrayRules.filter((_, index) => index !== i) })} />
              </div>
            )
          })}
          <div className="diff-hint">
            {options.arrayMode === 'key' && <button type="button"
              onClick={() => configure({ arrayRules: [...settings.arrayRules, { path: '', key: '' }] })}>
              <Plus size={14} />添加路径规则
            </button>}
            {options.arrayMode === 'key' ? (options.arrayRules
              ? '路径规则优先。用 [*] 表示数组中的每一项，默认匹配字段留空则其他数组按下标比较。'
              : '嵌套数组没有默认字段时按下标比较，也可以指定其他匹配字段。') :
              options.arrayMode === 'unordered' ? '按内容匹配，重复值会分别计数。' : '默认忽略对象字段顺序和缩进。'}
          </div>
        </fieldset>
      )}
      {(detectError || error) && <div role="alert" className="diff-error">{detectError || error}</div>}
      {changes && <Results changes={changes} options={options} copy={copy} focus={focus} locate={locate} />}
    </Modal>
  )
  function cancelReplacement() {
    refocus.current = replacement?.side
    setReplacement(undefined)
  }
  return (
    <>
      {dialog}
      {replacement && (
        <Modal title={'替换' + labels[replacement.side] + '？'} close={cancelReplacement} className="discard-dialog diff-replace">
          <p>打开「{replacement.filename}」会覆盖这一侧的手动修改。替换后可点「撤销替换」找回原内容。</p>
          <footer>
            <button className="button" autoFocus onClick={cancelReplacement}>取消</button>
            <button className="primary" onClick={() => replaceFile(replacement.side, replacement.text)}>确认替换</button>
          </footer>
        </Modal>
      )}
      {confirmClose && <DiscardChanges
        message="关闭后，本次对比中修改的内容和设置将丢失。"
        cancel={() => setConfirmClose(false)}
        discard={close}
      />}
    </>
  )
}
