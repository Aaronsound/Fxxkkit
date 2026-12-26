import { useEffect, useLayoutEffect, useMemo, useRef, useState, type ClipboardEvent, type ReactNode } from 'react'
import type { QuickDraft } from './draftStore'
import {
  ArrowUp,
  ArrowUpRight,
  Download,
  Eye,
  EyeOff,
  Copy,
  CornerDownLeft,
  LoaderCircle,
  Maximize,
  Minimize,
  Paperclip,
  RefreshCw,
  PanelRightClose,
  PanelRightOpen,
  X,
} from 'lucide-react'
import { download, mod, sample, type Draft, type ToolId } from './catalog'
import { background, isLargeText, processText, workerThreshold } from './background'
import TextPages from './TextPages'
import { usePaneSplit } from './PaneDivider'
import { detectPaste } from './detectPaste'
import { readTextFile } from './readTextFile'
import { IconButton } from './ui'
import { renderMarkdown } from './Markdown'
import { Tree } from './Editor'
import JsonCompare from './CompareDialog'
import { JsonTools, JsonViewSwitch } from './QuickJsonTools'
import './quick.css'

import ActionPicker from './ActionPicker'
import { actions } from './quickActions'
type Props = {
  active: boolean
  submitted: boolean
  onSubmit: (key: string) => void
  logo: ReactNode
  focused: boolean
  toggleFocus: () => void
  windowKey: string
  charm: ReactNode
  autoDetectPaste: boolean
  indent: string
  onVault: () => void
  copy: (text: string) => Promise<boolean>
  initialDraft?: QuickDraft
  onDraft: (key: string, draft: QuickDraft, generator?: string) => void
  onOpen: (id: ToolId, draft: Partial<Draft>) => void
  confirmReplace: (task: () => void) => void
}

export default function QuickMode({
  active,
  submitted,
  onSubmit,
  logo,
  focused,
  toggleFocus,
  windowKey,
  charm,
  autoDetectPaste,
  indent,
  onVault,
  copy,
  initialDraft,
  onDraft,
  onOpen,
  confirmReplace,
}: Props) {
  const [action, setAction] = useState(
    () => actions.find((item) => item.label === initialDraft?.label) ?? actions[0],
  )
  const [sourceText, setSourceText] = useState(initialDraft?.input ?? '')
  const [options, setOptions] = useState({ uuid: '', password: '' })
  const [reveal, setReveal] = useState(false)
  const [result, setResult] = useState<string>()
  const [tree, setTree] = useState(false)
  const [comparing, setComparing] = useState(false)
  const [folded, setFolded] = useState(false)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [drag, setDrag] = useState(false)
  const area = useRef<HTMLTextAreaElement>(null)
  const file = useRef<HTMLInputElement>(null)
  const version = useRef(0)
  const currentTask = useRef<AbortController | null>(null)
  const [runNumber, setRunNumber] = useState(0)
  const [detecting, setDetecting] = useState(false)
  const manual = useRef(false)
  const processed = useRef<{ input: string; action: typeof action; indent: string } | null>(null)
  const showing = submitted && !folded
  const { ratio, divider } = usePaneSplit(245, showing)
  const focusButton = (
    <IconButton
      label={focused ? '还原面板 (Esc)' : '放大面板'}
      icon={focused ? Minimize : Maximize}
      run={toggleFocus}
      size={16}
    />
  )
  const markdown = action.id === 'md'
  const { id, mode, from = 10, to = 16 } = action
  const generator = id === 'uuid' || id === 'password'
  const json = id === 'json' || (id === 'csv' && mode === 1)
  const limited = !!result && result.length > 2 * 1024 * 1024
  const treeAvailable = useMemo(() => {
    if (!result || limited || id !== 'json') return false
    if (action.label !== 'JSON 字符串还原') return true
    try {
      JSON.parse(result)
      return true
    } catch {
      return false
    }
  }, [action, result, limited, id])
  const showTree = tree && treeAvailable
  const input = generator ? options[id] : sourceText
  const draft = { ...sample(id), input, mode, from, to, touched: true }

  useEffect(
    () => () => {
      version.current++
      currentTask.current?.abort()
      setBusy(false)
    },
    [],
  )

  useLayoutEffect(() => {
    // Generator settings and generated results never enter draft storage.
    onDraft(windowKey, { input: sourceText, label: action.label }, generator ? action.label : undefined)
  }, [sourceText, action, generator, onDraft, windowKey])
  useEffect(() => {
    if (!showing) area.current?.focus()
    return () => {
      setDrag(false)
      setReveal(false)
    }
  }, [showing])

  function edit(value?: string, next = action) {
    version.current++
    currentTask.current?.abort()
    setBusy(false)
    setDetecting(false)
    processed.current = null
    if (!submitted || next !== action || next.id === 'password' || next.id === 'uuid' || value === '') {
      setResult(undefined)
    }
    if (value !== undefined) {
      if (next.id === 'uuid' || next.id === 'password') {
        setOptions((old) => ({ ...old, [next.id]: value }))
      } else setSourceText(value)
    }
    setReveal(false)
    if (next !== action) {
      setAction(next)
      setTree(false)
    }
    setError('')
  }

  async function handlePaste(event: ClipboardEvent<HTMLTextAreaElement>) {
    if (!autoDetectPaste || generator || isLargeText(input)) return
    const { value, selectionStart, selectionEnd } = event.currentTarget
    // Preserve the selected operation when inserting a fragment into existing text.
    if (value.slice(0, selectionStart).trim() || value.slice(selectionEnd).trim()) return
    const text = event.clipboardData.getData('text/plain')
    if (isLargeText(text)) {
      event.preventDefault()
      edit(value.slice(0, selectionStart) + text + value.slice(selectionEnd))
      const request = version.current
      const controller = (currentTask.current = new AbortController())
      setDetecting(true)
      try {
        const kind = await background({ kind: 'detect', text }, controller.signal)
        const next = actions.find((item) => item.paste === kind)
        if (version.current === request && next) setAction(next)
      } catch {
        // Keep the pasted text and the user's current action on cancellation or failure.
      } finally {
        if (version.current === request) setDetecting(false)
      }
      return
    }
    const kind = detectPaste(text)
    if (!kind) return
    const next = actions.find((item) => item.paste === kind)
    if (next && next !== action) edit(undefined, next)
  }

  function run() {
    if ((!input && !generator) || detecting) return
    if (generator) setResult(undefined)
    manual.current = true
    onSubmit(windowKey)
    setFolded(false)
    setRunNumber((value) => value + 1)
  }

  useEffect(() => {
    if (!submitted || detecting) return
    const requested = manual.current
    manual.current = false
    // Random generators run only on an explicit request.
    if ((!input && !generator) || (generator && !requested)) return
    if (
      !requested &&
      processed.current?.input === input &&
      processed.current.action === action &&
      processed.current.indent === indent
    ) return
    const request = ++version.current
    const controller = (currentTask.current = new AbortController())
    setError('')
    setBusy(true)
    setReveal(false)
    async function convert() {
      try {
        const draft = { ...sample(id), input, mode, from, to, touched: true }
        let output: string
        if (markdown) output = input
        else if (action.transform) {
          output =
            isLargeText(input) && !generator && id !== 'time'
              ? await background(
                  { kind: 'convert', id, draft, indent, extra: action.label },
                  controller.signal,
                )
              : action.transform(input)
        } else output = await processText(id, draft, indent, controller.signal)
        if (version.current === request) setResult(output)
      } catch (err) {
        if (version.current === request) {
          setResult(undefined)
          setError(err instanceof Error ? err.message : '处理失败，请检查输入内容')
        }
      } finally {
        if (version.current === request) {
          processed.current = { input, action, indent }
          setBusy(false)
        }
      }
    }
    const delay = requested ? 0 : isLargeText(input) ? 400 : 180
    const timer = window.setTimeout(convert, delay)
    return () => {
      clearTimeout(timer)
      controller.abort()
      if (request === version.current) version.current++
    }
  }, [submitted, input, action, indent, runNumber, detecting, id, mode, from, to, generator, markdown])

  async function attach(source?: File) {
    if (!source || generator) return
    currentTask.current?.abort()
    const controller = (currentTask.current = new AbortController())
    const request = ++version.current
    setBusy(source.size >= workerThreshold)
    try {
      const text = await readTextFile(source, controller.signal)
      if (request !== version.current) return
      const suffix = source.name.split('.').pop()?.toLowerCase()
      const next = actions.find(
        (a) =>
          a.id === (suffix === 'markdown' ? 'md' : suffix) &&
          !['password', 'uuid', 'vault', 'time'].includes(a.id),
      )
      const replace = () => {
        edit(text, next || action)
        area.current?.focus()
      }
      if (input) confirmReplace(replace)
      else replace()
    } catch (error) {
      if (version.current === request) setError(error instanceof Error ? error.message : '文件读取失败')
    } finally {
      if (version.current === request) setBusy(false)
    }
  }

  return (
    <div
      className="quick-mode"
      data-active={active}
      onDragOver={(e) => {
        if (!generator && e.dataTransfer.types.includes('Files')) {
          e.preventDefault()
          setDrag(true)
        }
      }}
      onDragLeave={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node)) setDrag(false)
      }}
      onDrop={(e) => {
        e.preventDefault()
        setDrag(false)
        attach(e.dataTransfer.files[0])
      }}
    >
      <div className={'quick-stage' + (showing ? ' split-result' : '') + (!submitted ? ' quick-home' : '')}>
        {!submitted && !focused && <div className="quick-brand">{logo}</div>}
        <div className="quick-board" style={showing ? {
          gridTemplateColumns: ratio + '% 0 minmax(0, 1fr)',
        } : undefined}>
          {charm}
          {submitted && (
            <div className="quick-switch">
              <button aria-pressed={folded} onClick={() => setFolded(true)}>原文</button>
              <button aria-pressed={!folded} onClick={() => setFolded(false)}>{markdown ? '预览' : '结果'}</button>
              {focusButton}
            </div>
          )}
          <div className={'composer' + (drag ? ' dragging' : '') + (showing ? ' has-result' : '')}>
            {submitted && (
              <div className="quick-heading">
                <strong>{generator ? '生成设置' : '原文'}</strong>
                <span className="spacer" />
                {folded && <IconButton label="展开结果" icon={PanelRightOpen} run={() => setFolded(false)} />}
                {folded && focusButton}
              </div>
            )}
            <TextPages name="输入" value={input} onChange={edit}>
              {(part, replace) => (
                <textarea
                  key={generator ? id : 'text'}
                  aria-label={active ? '输入内容' : undefined}
                  ref={area}
                  value={part}
                  spellCheck={false}
                  inputMode={generator ? 'numeric' : 'text'}
                  placeholder={action.placeholder || '粘贴内容，或将文件拖到这里…'}
                  onPaste={handlePaste}
                  onChange={(e) => replace(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.nativeEvent.isComposing || e.key !== 'Enter') return
                    if (e.metaKey || e.ctrlKey || (!submitted && !e.shiftKey && !e.altKey)) {
                      e.preventDefault()
                      run()
                    }
                  }}
                />
              )}
            </TextPages>
            {error && (!showing || result !== undefined) && (
              <div className="quick-error" role="alert">
                {error}
              </div>
            )}
            <div className="quick-tools">
              <input
                type="file"
                aria-label={active ? '在极简模式打开文件' : undefined}
                hidden
                ref={file}
                onChange={(e) => {
                  attach(e.target.files?.[0])
                  e.target.value = ''
                }}
              />
              {!generator && (
                <>
                  <IconButton
                    label="打开文件"
                    icon={Paperclip}
                    run={() => file.current?.click()}
                    size={18}
                  />
                  <div className="divider" />
                </>
              )}
              <ActionPicker
                action={action}
                choose={(next) => {
                  if (next.id === 'vault') {
                    onVault()
                    return
                  }
                  edit(undefined, next)
                  requestAnimationFrame(() => area.current?.focus())
                }}
              />
              <span className="spacer" />
              {!submitted && focusButton}
              {!!input && !generator && (
                <IconButton label="复制原文" icon={Copy} run={() => copy(input)} />
              )}
              {!!input && (
                <IconButton
                  label="清空输入"
                  icon={X}
                  run={() => {
                    edit('')
                    area.current?.focus()
                  }}
                />
              )}
              {busy || detecting ? (
                <span className="worker-status" role="status">
                  <LoaderCircle size={14} />
                  {(detecting || isLargeText(input)) && <button onClick={() => edit()}>取消</button>}
                </span>
              ) : (
                <span className="quick-key">{submitted ? mod + ' ↵' : '↵'}</span>
              )}
              <button
                className="quick-run"
                onClick={run}
                disabled={detecting || (!input && !generator)}
                aria-label="执行"
                title={'执行 ' + action.label + (submitted ? ' (' + mod + ' Enter)' : ' (Enter)')}
              >
                {showing && generator ? <RefreshCw size={18} /> : <ArrowUp size={21} />}
              </button>
            </div>
          </div>
          {showing && divider}
          {showing && (
            <div className="quick-result">
              <div className="quick-heading">
                {json ? (
                  <JsonViewSwitch tree={showTree} setTree={setTree} disabled={!treeAvailable} limited={limited} />
                ) : <strong>{markdown ? '预览' : '处理结果'}</strong>}
                <span className="spacer" />
                {json && <JsonTools action={action} choose={(next) => edit(undefined, next)} compare={() => setComparing(true)} />}
                <IconButton label="收起结果" icon={PanelRightClose} run={() => setFolded(true)} />
                {focusButton}
              </div>
              {error && result === undefined ? (
                <div className="quick-error" role="alert">{error}</div>
              ) : result === undefined ? (
                <div className="quick-pending" role="status">
                  {busy || detecting ? '处理中…' : generator ? '点击执行生成结果' : '请输入内容'}
                </div>
              ) : (
                <>
                  {showTree ? <Tree source={result} language="json" copy={copy} /> : (
                    <TextPages name={markdown ? '文档' : '输出'} value={result}>
                      {(part) =>
                        markdown ? (
                          <article
                            className="quick-output md-render"
                            aria-label="Markdown 预览"
                            onClick={(e) => {
                              const link = (e.target as Element).closest('a')
                              if (link?.href) {
                                e.preventDefault()
                                window.open(link.href, '_blank', 'noopener,noreferrer')
                              }
                            }}
                            dangerouslySetInnerHTML={{ __html: renderMarkdown(part) }}
                          />
                        ) : (
                          <pre className="quick-output" aria-label={active ? '处理结果' : undefined} tabIndex={0}>
                            {id === 'password' && !reveal ? '•'.repeat(result.length) : part}
                          </pre>
                        )
                      }
                    </TextPages>
                  )}
                  <div className="quick-tools">
                    {generator ? null : action.transform ? (
                      <button className="subtle" disabled={busy || detecting} onClick={() => download(result, action.label + '.txt')}>
                        <Download size={16} /> 保存结果
                      </button>
                    ) : (
                      <button className="subtle" disabled={busy || detecting} onClick={() => onOpen(action.id, draft)}>
                        <ArrowUpRight size={16} /> 在工作区打开
                      </button>
                    )}
                    <span className="spacer" />
                    {id === 'password' && (
                      <IconButton
                        label={reveal ? '隐藏密码' : '显示密码'}
                        icon={reveal ? EyeOff : Eye}
                        run={() => setReveal(!reveal)}
                      />
                    )}
                    {!markdown && !generator && (
                      <IconButton
                        label="将结果用作输入"
                        icon={CornerDownLeft}
                        disabled={busy || detecting}
                        run={() => confirmReplace(() => edit(result))}
                      />
                    )}
                    <button className="primary" disabled={busy || detecting} onClick={() => copy(result)}>
                      <Copy size={15} />
                      复制结果
                    </button>
                  </div>
                </>
              )}
            </div>
          )}
        </div>
      </div>
      {comparing && <JsonCompare input={input} close={() => setComparing(false)} copy={copy} />}
    </div>
  )
}
