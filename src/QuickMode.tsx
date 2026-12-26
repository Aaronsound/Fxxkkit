import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type ClipboardEvent, type ReactNode } from 'react'
import type { QuickDraft, QuickStep } from './draftStore'
import {
  ArrowRight,
  ChevronLeft,
  ChevronRight,
  FilePenLine,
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
import { downloadResult, mod, sample, type Draft, type ToolId } from './catalog'
import { background, isLargeText, workerThreshold } from './background'
import TextPages, { type PageLayout } from './TextPages'
import { keepLineEnd, TextMirror, useScrollPair, useTextSearch } from './TextTools'
import { useTextHistory } from './useTextHistory'
import QuickTextarea from './QuickTextarea'
import { usePaneSplit } from './PaneDivider'
import { detectPaste } from './detectPaste'
import { fileAction } from './useQuickFiles'
import { readTextFile } from './readTextFile'
import { IconButton } from './ui'
import { MarkdownPreview } from './Markdown'
import { Tree } from './Editor'
import JsonCompare from './CompareDialog'
import { JsonTools, JsonViewSwitch } from './QuickJsonTools'
import { useQuickResult } from './useQuickResult'
import { resolveDetectedAction } from './quickDetection'
import QuickUndo from './QuickUndo'
import { nextActionInput, urlQueryStep, useNextAction } from './nextAction'
import { resultFilename, useMarkdownSave } from './documents'
import { errorOffset, type Jump } from './errorLocation'
import './quick.css'
import './flow.css'

import ActionPicker from './ActionPicker'
import { actions, type Action } from './quickActions'

type Detection = 'paste' | 'result'
type Cleared = {
  input: string
  filename?: string
  openedFilename?: string
  savedText?: string
  restoreDocument?: () => { filename: string; savedText: string } | undefined
  restoreEdits: () => void
  view?: { offset: number; start: number; end: number; top: number; left: number }
  steps: QuickStep[]
  future: QuickStep[]
  edited: boolean
  expiresAt: number
  detection?: Detection
  paused?: 'cancel' | 'choose'
}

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
  onSaved: (key: string, filename: string, content: string) => void
  onDraft: (key: string, draft: QuickDraft, generator?: string) => void
  temporary: boolean
  notify: (message: string) => void
  openJson: (input: string) => void
  onOpenFiles: (files: File[]) => void
  onOpen: (id: ToolId, draft: Partial<Draft>, temporary?: boolean) => void
  confirmReplace: (kind: 'file' | 'result' | 'branch', task: () => void) => void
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
  onSaved,
  onOpen,
  temporary,
  notify,
  onOpenFiles,
  openJson,
  confirmReplace,
}: Props) {
  const [action, setAction] = useState(
    () => actions.find((item) => item.label === initialDraft?.label) ?? actions[0],
  )
  const [sourceText, setSourceText] = useState(initialDraft?.input ?? '')
  const [filename, setFilename] = useState(initialDraft?.filename)
  const [openedFilename, setOpenedFilename] = useState(initialDraft?.openedFilename ?? initialDraft?.filename)
  const [steps, setSteps] = useState<QuickStep[]>(initialDraft?.steps ?? [])
  const [future, setFuture] = useState<QuickStep[]>(initialDraft?.future ?? [])
  const [edited, setEdited] = useState(initialDraft?.edited ?? false)
  const [jump, setJump] = useState<Jump>()
  const [mdPage, setMdPage] = useState<Jump>()
  const [savedText, setSavedText] = useState(initialDraft?.saved ? initialDraft.input : undefined)
  const mdSave = useMarkdownSave(notify, sourceText)
  function resetDocument() {
    mdSave.reset()
    setMdPage(undefined)
    setSavedText(undefined)
  }
  const [options, setOptions] = useState({ uuid: '', password: '' })
  const [reveal, setReveal] = useState(false)
  const [tree, setTree] = useState(false)
  const [comparing, setComparing] = useState(false)
  const [folded, setFolded] = useState(false)
  const [fileError, setFileError] = useState('')
  const [loading, setLoading] = useState(false)
  const [drag, setDrag] = useState(false)
  const area = useRef<HTMLTextAreaElement>(null)
  const preview = useRef<HTMLElement>(null)
  const syncScroll = useScrollPair()
  const file = useRef<HTMLInputElement>(null)
  const fileTask = useRef<AbortController | null>(null)
  const [detecting, setDetecting] = useState<Detection>()
  const [cleared, setCleared] = useState<Cleared>()
  const expireUndo = useCallback(() => setCleared(undefined), [])
  const manualChoice = useRef(!!initialDraft?.label && !action.paste)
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
  const input = generator ? options[id] : sourceText
  function changeInput(text: string) {
    if (!generator) setEdited(true)
    edit(text)
  }
  const history = useTextHistory(input, changeInput, {
    disabled: generator || !active, undoClear: cleared ? undoClear : undefined,
    onRestore: markdown ? setMdPage : undefined,
  })
  const find = useTextSearch(!generator && active, input, history.change, notify)
  useEffect(() => {
    if (find.visible && window.innerWidth <= 760) setFolded(true)
  }, [find.visible])
  const linked = markdown && isLargeText(input)
  // Edits keep the source page boundary stable. The preview and a just-restored
  // editor must use that same boundary rather than re-splitting at 64 KiB.
  const [editedPages, setEditedPages] = useState<PageLayout>()
  useEffect(() => {
    if (editedPages && editedPages.value !== input && editedPages.value !== cleared?.input) setEditedPages(undefined)
  }, [editedPages, input, cleared])
  const navigatePage = linked ? (offset: number) => setMdPage({ offset }) : undefined
  const targetPage = find.match ?? (linked ? mdPage : jump ?? history.caret)
  const conversion = useQuickResult(input, action, generator ? '' : indent, submitted && !detecting)
  const { result, paused } = conversion
  const error = fileError || conversion.error
  const busy = conversion.busy || loading || !!detecting
  const errorAt = useMemo(() => errorOffset(input, conversion.error), [input, conversion.error])
  const json = id === 'json' || (id === 'csv' && mode === 1)
  const nextAction = useNextAction(action, !busy && !json && autoDetectPaste ? result : undefined, input)
  const limited = !!result && result.length > 2 * 1024 * 1024
  const treeAvailable = useMemo(() => {
    if (!result || limited || (id !== 'json' && id !== 'xml')) return false
    if (action.label !== 'JSON 字符串还原') return true
    try {
      JSON.parse(result)
      return true
    } catch {
      return false
    }
  }, [action, result, limited, id])
  const showTree = tree && treeAvailable
  const editableTree = !busy && id === 'json' && (!action.transform || action.label === 'JSON 键名排序')
  const draft = { ...sample(id), filename, openedFilename, input, mode, from, to, touched: true }

  async function save(saveAs = false) {
    if (generator) return
    // Markdown saves the editor text, even during the short preview debounce.
    if (loading || detecting || (!markdown && (busy || result === undefined))) {
      notify(busy ? '处理中，请稍后再保存' : '请先执行并检查结果')
      return
    }
    const suggested = resultFilename(action, filename, result)
    if (!markdown) return downloadResult(result!, suggested, notify)
    const name = await mdSave.save(suggested, input, saveAs)
    if (name) {
      setFilename(name)
      setSavedText(input)
      onSaved(windowKey, name, input)
    }
  }

  useEffect(() => {
    function shortcut(e: KeyboardEvent) {
      if (!active || e.isComposing || e.defaultPrevented || !(e.metaKey || e.ctrlKey) || e.altKey || e.code !== 'KeyS') return
      e.preventDefault()
      if (document.querySelector('[role="dialog"],dialog[open]')) return
      void save(e.shiftKey)
    }
    window.addEventListener('keydown', shortcut)
    return () => window.removeEventListener('keydown', shortcut)
  })

  const errorMessage = error && (
    <div className="quick-error" role="alert">
      {error}
      {!fileError && errorAt !== undefined && (
        <button className="locate-error" onClick={() => {
          if (window.innerWidth <= 760) setFolded(true)
          setJump({ offset: errorAt })
        }}>定位错误</button>
      )}
    </div>
  )

  useEffect(
    () => () => {
      fileTask.current?.abort()
      setLoading(false)
    },
    [],
  )

  useLayoutEffect(() => {
    // Generator settings and generated results never enter draft storage.
    const saved = markdown && savedText !== undefined ? savedText === sourceText : undefined
    const draft = { input: sourceText, label: action.label, steps, future, edited, filename, openedFilename, saved }
    onDraft(windowKey, draft, generator ? action.label : undefined)
  }, [sourceText, action, generator, onDraft, windowKey, steps, future, edited, filename, openedFilename, markdown, savedText])
  useEffect(() => {
    if (!showing && !find.bar) area.current?.focus()
    return () => {
      setDrag(false)
      setReveal(false)
    }
  }, [showing])

  function stopFile() {
    fileTask.current?.abort()
    fileTask.current = null
    setLoading(false)
  }

  function edit(value?: string, next = action) {
    stopFile()
    setJump(undefined)
    if (value === '') setMdPage(undefined)
    if (next !== action) resetDocument()
    setFileError('')
    setCleared(undefined)
    setDetecting(undefined)
    conversion.reset(next !== action || generator || value === '')
    if (value !== undefined) {
      if (next.id === 'uuid' || next.id === 'password') {
        setOptions((old) => ({ ...old, [next.id]: value }))
      } else setSourceText(value)
    }
    setReveal(false)
    if (next !== action) {
      manualChoice.current = false
      setAction(next)
      setTree(false)
    }
  }

  function choose(next: Action) {
    if (next.id === 'vault') return onVault()
    if (next === action && generator) return
    edit(undefined, next)
    manualChoice.current = true
    if (submitted && !generator && next === action && input) conversion.run()
  }

  // React Activity stops effects in hidden windows. Keep the pending intent in state
  // so returning to the window starts a fresh worker for exactly this input.
  useEffect(() => {
    if (!detecting) return
    if (!autoDetectPaste) {
      setDetecting(undefined)
      return
    }
    const controller = new AbortController()
    async function detect() {
      const kind = await background({ kind: 'detect', text: sourceText }, controller.signal)
        .catch(() => undefined)
      if (controller.signal.aborted) return
      const next = resolveDetectedAction(action, kind || undefined, manualChoice.current)
      if (next !== action) {
        resetDocument()
        manualChoice.current = false
        setAction(next)
        setTree(false)
      }
      if (!kind && detecting === 'result') conversion.pause('choose')
      setDetecting(undefined)
    }
    detect()
    return () => controller.abort()
  }, [detecting, sourceText, autoDetectPaste, action])

  function handlePaste(event: ClipboardEvent<HTMLTextAreaElement>) {
    if (!autoDetectPaste || generator || isLargeText(input)) return
    const { value, selectionStart, selectionEnd } = event.currentTarget
    // Preserve the selected operation when inserting a fragment into existing text.
    if (value.slice(0, selectionStart).trim() || value.slice(selectionEnd).trim()) return
    const text = event.clipboardData.getData('text/plain')
    if (isLargeText(text)) {
      event.preventDefault()
      history.change(value.slice(0, selectionStart) + text + value.slice(selectionEnd))
      setDetecting('paste')
      return
    }
    const next = resolveDetectedAction(action, detectPaste(text), manualChoice.current)
    if (next !== action) edit(undefined, next)
  }

  function currentStep(): QuickStep {
    return { input, label: action.label, tree, edited, filename, openedFilename, manual: manualChoice.current, paused }
  }

  function visit(index: number) {
    // Moving the cursor snapshots edits in either direction, even on a jump to the original.
    const path = [...steps, currentStep(), ...future]
    const step = path[index]
    const target = actions.find((item) => item.label === step.label)
    if (!target || generator) return
    history.reset()
    resetDocument()
    edit(step.input, target)
    setFilename('filename' in step ? step.filename : filename)
    setOpenedFilename('openedFilename' in step ? step.openedFilename : openedFilename)
    setTree(!!step.tree)
    setEdited(!!step.edited)
    manualChoice.current = !!step.manual
    if (step.paused) conversion.pause(step.paused)
    setSteps(path.slice(0, index))
    setFuture(path.slice(index + 1))
    requestAnimationFrame(() => area.current?.focus())
  }

  function continueWith(value: string, next?: Action) {
    const apply = () => reuse(value, next)
    if (future.some((step) => step.edited)) confirmReplace('branch', apply)
    else if (next) apply()
    else confirmReplace('result', apply)
  }

  function reuse(value: string, next?: Action) {
    const current = currentStep()
    history.reset()
    resetDocument()
    setSteps((old) => [...old, current])
    setFuture([])
    setEdited(false)
    setTree(false)
    if (!next && autoDetectPaste) next = urlQueryStep(action, input, value)
    if (next) {
      edit(nextActionInput(action, input, value, next), next)
      return
    }
    if (!autoDetectPaste) {
      edit(value)
    } else {
      // A result is a new source. For instance, decoded Base64 may now be JSON.
      manualChoice.current = false
      if (isLargeText(value)) {
        edit(value)
        setDetecting('result')
      } else {
        const kind = detectPaste(value)
        edit(value, resolveDetectedAction(action, kind, false))
        if (!kind && value) conversion.pause('choose')
      }
    }
    requestAnimationFrame(() => area.current?.focus())
  }

  function clearInput() {
    const el = area.current
    const view = el ? {
      offset: Number(el.dataset.start ?? 0), start: el.selectionStart, end: el.selectionEnd,
      top: el.scrollTop, left: el.scrollLeft,
    } : undefined
    const restoreEdits = history.detach()
    const restoreDocument = generator ? undefined : mdSave.detach()
    edit('')
    const expiresAt = Date.now() + 5000
    setCleared({ input, filename, openedFilename, savedText, steps, future, edited, expiresAt, detection: detecting,
      paused, view, restoreEdits, restoreDocument })
    if (!generator) {
      setSteps([])
      setFuture([])
      setEdited(false)
      setFilename(undefined)
      setOpenedFilename(undefined)
      setSavedText(undefined)
    }
    // Keep the deadline running even while Activity has suspended this window.
    window.setTimeout(() => {
      setCleared((old) => old?.expiresAt === expiresAt ? undefined : old)
    }, 5000)
  }
  useLayoutEffect(() => {
    if (cleared) area.current?.focus()
  }, [cleared])

  function undoClear() {
    if (!cleared || input || Date.now() >= cleared.expiresAt) return
    const saved = cleared.restoreDocument?.()
    edit(cleared.input)
    cleared.restoreEdits()
    setSteps(cleared.steps)
    setFuture(cleared.future)
    setEdited(cleared.edited)
    setFilename(saved?.filename ?? cleared.filename)
    setOpenedFilename(cleared.openedFilename)
    setSavedText(saved?.savedText ?? cleared.savedText)
    setDetecting(cleared.detection)
    if (cleared.paused) conversion.pause(cleared.paused)
    const view = cleared.view
    if (view && isLargeText(cleared.input)) {
      if (markdown) setMdPage({ offset: view.offset })
      else setJump({ offset: view.offset })
    }
    requestAnimationFrame(() => {
      const el = area.current
      if (!el || !el.getClientRects().length) return
      el.focus({ preventScroll: true })
      if (!view) return
      el.setSelectionRange(view.start, view.end)
      el.scrollTop = view.top
      el.scrollLeft = view.left
    })
  }

  function cancel() {
    if (loading) return stopFile()
    setDetecting(undefined)
    conversion.pause('cancel')
  }

  function run() {
    if ((!input && !generator) || detecting || loading) return
    setCleared(undefined)
    setFileError('')
    setReveal(false)
    onSubmit(windowKey)
    setFolded(false)
    conversion.run()
  }

  function attachFiles(files: FileList | null) {
    if (!files?.length) return
    if (files.length === 1) void attach(files[0])
    else onOpenFiles(Array.from(files))
  }

  async function attach(source: File) {
    if (!source || generator) return
    stopFile()
    const controller = (fileTask.current = new AbortController())
    setFileError('')
    setLoading(source.size >= workerThreshold)
    try {
      const text = await readTextFile(source, controller.signal)
      if (controller.signal.aborted) return
      const next = await fileAction(source.name, text, autoDetectPaste, controller.signal,
        manualChoice.current ? action : undefined)
      if (controller.signal.aborted) return
      const replace = () => {
        history.reset()
        resetDocument()
        setSteps([])
        setFuture([])
        setEdited(false)
        setFilename(source.name)
        setOpenedFilename(source.name)
        const fallback = autoDetectPaste && !manualChoice.current ? actions.find((item) => item.label === '文本统计') : action
        edit(text, next ?? fallback ?? action)
        area.current?.focus()
      }
      if (steps.length || future.length || (input && (!markdown || input !== savedText))) confirmReplace('file', replace)
      else replace()
    } catch (error) {
      if (!controller.signal.aborted) setFileError(error instanceof Error ? error.message : '文件读取失败')
    } finally {
      if (fileTask.current === controller) {
        fileTask.current = null
        setLoading(false)
      }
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
        attachFiles(e.dataTransfer.files)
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
                <strong>{generator ? '生成设置' : steps.length ? '当前输入' : '原文'}</strong>
                {filename && !generator && !temporary && <span className="quick-filename" title={filename}>{filename}</span>}
                <span className="spacer" />
                {folded && <IconButton label="展开结果" icon={PanelRightOpen} run={() => setFolded(false)} />}
                {folded && focusButton}
              </div>
            )}
            {(steps.length > 0 || future.length > 0) && !generator && (
              <div className="quick-path">
                {steps.length > 0 && (
                  <button aria-label="上一步" title={'返回' + steps.at(-1)!.label} onClick={() => visit(steps.length - 1)}>
                    <ChevronLeft size={14} />上一步
                  </button>
                )}
                {future.length > 0 && (
                  <button aria-label="前进" title={'前进到' + future[0].label} onClick={() => visit(steps.length + 1)}>
                    前进<ChevronRight size={14} />
                  </button>
                )}
                <span>
                  {future[0]?.label ?? steps.at(-1)?.label}
                  {future[0]?.edited && ' · 已修改'}
                </span>
                {steps.length > 1 && <button onClick={() => visit(0)}>回到原文</button>}
              </div>
            )}
            {find.bar}
            <TextPages name="输入" value={input} onChange={history.change} jump={targetPage} onNavigate={navigatePage}
              layout={editedPages} onLayout={setEditedPages}>
              {(part, replace, start) => (
                <>
                  <QuickTextarea
                    key={generator ? id : 'text'}
                    aria-label={active ? '输入内容' : undefined}
                    area={area}
                    start={start}
                    errorAt={errorAt}
                    jump={jump}
                    value={part}
                    spellCheck={false}
                    inputMode={generator ? 'numeric' : 'text'}
                    placeholder={action.placeholder || '粘贴内容，或将文件拖到这里…'}
                    onPaste={handlePaste}
                    onChange={(e) => replace(keepLineEnd(input, e.target.value), (e.nativeEvent as InputEvent).inputType !== 'insertFromPaste')}
                    onScroll={(e) => { if (markdown) syncScroll(e.currentTarget, preview.current) }}
                    onKeyDown={(e) => {
                      if (e.nativeEvent.isComposing) return
                      if (cleared && (e.metaKey || e.ctrlKey) && !e.shiftKey && !e.altKey && e.code === 'KeyZ') {
                        e.preventDefault()
                        undoClear()
                        return
                      }
                      if (e.key !== 'Enter') return
                      if (e.metaKey || e.ctrlKey || (!submitted && !e.shiftKey && !e.altKey)) {
                        e.preventDefault()
                        run()
                      }
                    }}
                  />
                  {!generator && <TextMirror area={area} value={part} start={start} match={find.match} caret={history.caret} />}
                </>
              )}
            </TextPages>
            {cleared && !input && (
              <QuickUndo expiresAt={cleared.expiresAt} onUndo={undoClear} onExpire={expireUndo} />
            )}
            {(!showing || result !== undefined) && errorMessage}
            <div className="quick-tools">
              <input
                type="file"
                aria-label={active ? '在极简模式打开文件' : undefined}
                hidden
                multiple
                ref={file}
                onChange={(e) => {
                  attachFiles(e.target.files)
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
                  choose(next)
                  if (next.id !== 'vault') requestAnimationFrame(() => area.current?.focus())
                }}
              />
              <span className="spacer" />
              {!submitted && focusButton}
              {!!input && !generator && (
                <IconButton label="复制原文" icon={Copy} run={() => copy(input)} />
              )}
              {!!input && (
                <IconButton label="清空输入" icon={X} run={clearInput} />
              )}
              {busy ? (
                <span className="worker-status" role="status">
                  <LoaderCircle size={14} />
                  {(loading || detecting || isLargeText(input)) && <button onClick={cancel}>取消</button>}
                </span>
              ) : (
                <span className="quick-key">{submitted ? mod + ' ↵' : '↵'}</span>
              )}
              <button
                className="quick-run"
                onClick={run}
                disabled={loading || !!detecting || (!input && !generator)}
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
                {json || id === 'xml' ? (
                  <JsonViewSwitch language={id === 'xml' ? 'xml' : 'json'} tree={showTree} setTree={setTree} disabled={!treeAvailable} limited={limited} />
                ) : <strong>{markdown ? '预览' : '处理结果'}</strong>}
                <span className="spacer" />
                {nextAction && result !== undefined && !json && (
                  <button className="quick-next" aria-label={'下一步：' + nextAction.label}
                    title={'用当前结果继续' + nextAction.label} onClick={() => continueWith(result, nextAction)}>
                    <ArrowRight size={14} />{nextAction.label}
                  </button>
                )}
                {json && <JsonTools action={action} choose={choose} compare={() => setComparing(true)} />}
                <IconButton label="收起结果" icon={PanelRightClose} run={() => setFolded(true)} />
                {focusButton}
              </div>
              {error && result === undefined ? (
                errorMessage
              ) : result === undefined ? (
                <div className="quick-pending" role="status">
                  {busy ? '处理中…' : paused === 'cancel' ? (
                    <>
                      已取消处理，原文已保留
                      <button className="button" onClick={run}><RefreshCw size={15} />重新执行</button>
                    </>
                  ) : paused === 'choose' ? '未识别出合适的操作，请手动选择或点击执行' :
                    generator ? '点击执行生成结果' : '请输入内容'}
                </div>
              ) : (
                <>
                  <div className="quick-preview" inert={busy} aria-busy={busy}>
                    {showTree ? (
                      <Tree source={result} language={id === 'xml' ? 'xml' : 'json'} copy={copy}
                        onOpenJson={busy ? undefined : openJson}
                        originalJson={editableTree ? input : undefined}
                        onEditJson={editableTree ? history.change : undefined} />
                    ) : (
                      <TextPages name={markdown ? '文档' : '输出'} value={result}
                        layout={markdown ? editedPages : undefined}
                        jump={linked && !busy ? targetPage : undefined} onNavigate={navigatePage}>
                        {(part, _replace, start) =>
                          markdown ? (
                            <MarkdownPreview
                              source={result}
                              value={part}
                              start={start}
                              ref={preview}
                              onScroll={(e) => syncScroll(e.currentTarget, area.current)}
                              className="quick-output md-render"
                            />
                          ) : (
                            <pre className="quick-output" aria-label={active ? '处理结果' : undefined} tabIndex={0}>
                              {id === 'password' && !reveal ? '•'.repeat(result.length) : part}
                            </pre>
                          )
                        }
                      </TextPages>
                    )}
                  </div>
                  <div className="quick-tools">
                    {!generator && !action.transform && (
                      <button className="subtle open-workspace" disabled={busy} aria-label="在工作区打开"
                        title="在工作区打开" onClick={() => onOpen(action.id, draft, temporary)}>
                        <ArrowUpRight size={16} /><span>在工作区打开</span>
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
                    {!generator && <IconButton label="保存结果" icon={Download} disabled={markdown ? loading : busy} run={() => save()} />}
                    {markdown && <IconButton label="另存为" icon={FilePenLine} disabled={loading} run={() => save(true)} />}
                    {!markdown && !generator && (
                      <IconButton
                        label="将结果用作输入"
                        icon={CornerDownLeft}
                        disabled={busy}
                        run={() => continueWith(result)}
                      />
                    )}
                    <button className="primary" aria-label="复制结果" title="复制结果" disabled={busy} onClick={() => copy(result)}>
                      <Copy size={15} />
                      <span>复制结果</span>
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
