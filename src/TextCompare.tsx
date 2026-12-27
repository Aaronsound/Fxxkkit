import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { ArrowLeftRight, ChevronDown, ChevronUp, Copy, FolderOpen } from 'lucide-react'
import { mod } from './catalog'
import { readTextFile } from './readTextFile'
import { DiscardChanges, IconButton, Modal } from './ui'
import { copyReport, type TextComparison, type TextResult } from './lineDiff'
import TextWorker from './textCompare.worker?worker&inline'
import './text-compare.css'

type Props = { input: string; initialRight?: string; close: () => void; copy: (text: string) => Promise<boolean> }
type Document = { text: string; saved: string; name?: string }
const documentOf = (text: string, name?: string): Document => ({ text, saved: text, name })
const labels = ['原始文本', '对比文本']
const pageSize = 150

function Results({ result }: { result: TextResult }) {
  const { rows, groups, counts } = result
  const [group, setGroup] = useState(0)
  const [page, setPage] = useState(() => Math.floor((groups[0] ?? 0) / pageSize))
  const scroll = useRef<HTMLDivElement>(null)
  const start = page * pageSize
  const pages = Math.ceil(rows.length / pageSize)
  function reveal() {
    const box = scroll.current
    if (!box) return
    const row = box.querySelector<HTMLElement>('[aria-current=true]')
    box.scrollTop = row ? row.offsetTop - box.clientHeight / 3 : 0
  }
  function move(by: number) {
    const next = (group + by + groups.length) % groups.length
    const target = Math.floor(groups[next] / pageSize)
    if (next === group && target === page) return reveal()
    setPage(target)
    setGroup(next)
  }
  useLayoutEffect(reveal, [group, page])
  if (!groups.length) return <div className="tc-equal" role="status">两份文本内容一致</div>
  return (
    <>
      <div className="tc-summary">
        <div className="tc-counts" role="status">
          {(['新增', '删除', '修改'] as const).map(kind =>
            <span key={kind} data-kind={kind}>{kind} {counts[kind]}</span>)}
        </div>
        <div className="tc-move">
          <IconButton label="上一处" icon={ChevronUp} run={() => move(-1)} />
          <span aria-live="polite">{group + 1} / {groups.length} 处</span>
          <IconButton label="下一处" icon={ChevronDown} run={() => move(1)} />
        </div>
      </div>
      <div className="tc-lines" ref={scroll} role="region" aria-label="对比结果" tabIndex={0}>
        {rows.slice(start, start + pageSize).map(({ left, right, kind, group: index }, n) => (
          <div key={start + n} className="tc-row" data-kind={kind} aria-current={group === index ? 'true' : undefined}>
            {[left, right].map((line, side) => (
              <div className="tc-line" key={side} data-empty={!line || undefined}>
                {line && <>
                  <span className="tc-no">{line.number}</span>
                  <code>{line.parts?.length ? line.parts.map((part, i) =>
                    part.changed ? <mark key={i}>{part.value}</mark> : part.value
                  ) : line.text || <span className="tc-blank" aria-label="空行">↵</span>}</code>
                </>}
              </div>
            ))}
          </div>
        ))}
      </div>
      {pages > 1 && <div className="tc-pages">
        <button disabled={!page} onClick={() => setPage(page - 1)}>上一页</button>
        {page + 1} / {pages}
        <button disabled={page === pages - 1} onClick={() => setPage(page + 1)}>下一页</button>
      </div>}
    </>
  )
}

// Each request owns its worker. A new edit or close interrupts even a very
// expensive comparison and old results can never be copied for new inputs.
function useComparison(request?: TextComparison) {
  const [answer, setAnswer] = useState<{ request: TextComparison; value?: TextResult; error?: string }>()
  useEffect(() => {
    if (!request) return
    let worker: Worker | undefined
    const timer = window.setTimeout(() => {
      const fail = () => setAnswer({ request, error: '文本对比失败，请重试或分段处理' })
      try {
        worker = new TextWorker()
        worker.onmessage = ({ data }) => {
          worker?.terminate()
          setAnswer({ request, ...data })
        }
        worker.onerror = () => { worker?.terminate(); fail() }
        worker.postMessage(request)
      } catch {
        worker?.terminate()
        fail()
      }
    }, 160)
    return () => { clearTimeout(timer); worker?.terminate() }
  }, [request])
  return answer?.request === request ? answer : undefined
}

export default function TextCompare({ input, initialRight, close, copy }: Props) {
  const [docs, setDocs] = useState(() => [documentOf(input), documentOf(initialRight ?? '')])
  const [ignoreSpaces, setIgnoreSpaces] = useState(false)
  const [started, setStarted] = useState(initialRight !== undefined)
  const [discard, setDiscard] = useState(false)
  const [replacement, setReplacement] = useState<{ side: number; doc: Document }>()
  const [reading, setReading] = useState(false)
  const [fileError, setFileError] = useState('')
  const [message, setMessage] = useState('')
  const fields = useRef<(HTMLTextAreaElement | null)[]>([])
  const read = useRef<AbortController | null>(null)
  const timer = useRef(0)
  const request = useMemo(() => started ? {
    left: docs[0].text, right: docs[1].text, ignoreSpaces,
  } : undefined, [started, docs, ignoreSpaces])
  const answer = useComparison(request)
  const result = answer?.value
  useEffect(() => {
    fields.current[input ? 1 : 0]?.focus()
    return () => { read.current?.abort(); clearTimeout(timer.current) }
  }, [])
  function requestClose() {
    if (docs.some(doc => doc.saved !== doc.text)) setDiscard(true)
    else close()
  }
  function update(side: number, doc: Document) {
    setFileError('')
    setMessage('')
    setDocs(previous => previous.map((old, i) => i === side ? doc : old))
    setReplacement(undefined)
  }
  async function open(side: number, file: File) {
    const controller = new AbortController()
    read.current = controller
    setReading(true)
    setFileError('')
    try {
      const doc = documentOf(await readTextFile(file, controller.signal), file.name)
      if (controller.signal.aborted) return
      if (docs[side].saved !== docs[side].text && docs[side].text !== doc.text) setReplacement({ side, doc })
      else update(side, doc)
    } catch (error) {
      if (!controller.signal.aborted) setFileError(error instanceof Error ? error.message : '无法打开文件')
    } finally {
      if (!controller.signal.aborted) setReading(false)
    }
  }
  async function copyValue(text: string) {
    setMessage(await copy(text) ? '已复制' : '复制失败')
    clearTimeout(timer.current)
    timer.current = window.setTimeout(() => setMessage(''), 1500)
  }
  const empty = !docs[0].text && !docs[1].text
  return (
    <Modal title="文本对比" className="text-compare" close={requestClose}>
      <div className="tc-editors" data-started={started}>
        {docs.map((doc, side) => (
          <div key={side}>
            <div className="tc-label">
              <strong>{labels[side]}</strong>
              <span title={doc.name}>{doc.name}</span>
              <label title={'打开文件到' + labels[side]}>
                <FolderOpen size={16} />
                <input type="file" aria-label={'打开' + labels[side] + '文件'} disabled={reading}
                  onChange={event => {
                    const file = event.currentTarget.files?.[0]
                    event.currentTarget.value = ''
                    if (file) open(side, file)
                  }} />
              </label>
              <IconButton icon={Copy} size={15} label={'复制' + labels[side]} disabled={!doc.text}
                run={() => copyValue(doc.text)} />
            </div>
            <textarea aria-label={labels[side]} ref={el => { fields.current[side] = el }}
              value={doc.text} placeholder={'粘贴或输入' + labels[side]} spellCheck={false} readOnly={reading}
              onChange={event => update(side, { ...doc, text: event.currentTarget.value })}
              onKeyDown={event => {
                if ((event.metaKey || event.ctrlKey) && event.key === 'Enter' && !event.nativeEvent.isComposing) {
                  event.preventDefault()
                  if (!empty && !reading) setStarted(true)
                }
              }} />
          </div>
        ))}
      </div>
      <div className="tc-actions">
        <button className="subtle" disabled={reading || empty}
          onClick={() => { setDocs([docs[1], docs[0]]); setFileError('') }}>
          <ArrowLeftRight size={15} />交换
        </button>
        <label title="忽略行内空格和制表符等空白，保留换行">
          <input type="checkbox" checked={ignoreSpaces} onChange={event => setIgnoreSpaces(event.target.checked)} />
          忽略空白
        </label>
        <span className="spacer" role="status">{reading ? '正在读取…' : message}</span>
        {!started ? <button className="primary" disabled={reading || empty} onClick={() => setStarted(true)}>
          开始对比 <kbd aria-hidden="true">{mod} ↵</kbd>
        </button> : <button className="button" disabled={!result?.groups.length || reading}
          onClick={() => result && copyValue(copyReport(result))}><Copy size={14} />复制差异</button>}
      </div>
      {fileError && <div className="tc-error" role="alert">{fileError}</div>}
      {answer?.error && <div className="tc-error" role="alert">{answer.error}</div>}
      {started && !answer && <div className="tc-pending" role="status">正在对比…</div>}
      {result && <Results result={result} />}
      {discard && <DiscardChanges message="关闭后会丢失本次手动修改的文本，原文件保持不变。"
        cancel={() => setDiscard(false)} discard={close} />}
      {replacement && <Modal title={'替换' + labels[replacement.side] + '？'} close={() => setReplacement(undefined)}
        className="discard-dialog">
        <p>打开「{replacement.doc.name}」会覆盖这一侧的手动修改。</p>
        <footer>
          <button className="button" onClick={() => setReplacement(undefined)}>取消</button>
          <button className="primary" onClick={() => update(replacement.side, replacement.doc)}>确认替换</button>
        </footer>
      </Modal>}
    </Modal>
  )
}
