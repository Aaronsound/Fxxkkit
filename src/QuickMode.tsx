import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type ClipboardEvent, type ReactNode } from 'react'
import { hasQuickInput, type QuickDraft, type QuickStep, type QuickWindow } from './draftStore'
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
  Pin,
  RefreshCw,
  PanelRightClose,
  PanelRightOpen,
  X,
} from 'lucide-react'
import { downloadResult, mod, operations, sample, type Draft, type ToolId } from './catalog'
import { looksLikeJwt } from './jwt'
import { background, isLargeText, workerThreshold } from './background'
import TextPages, { type PageLayout } from './TextPages'
import { editedText, pasteText, TextMirror, useScrollPair, useTextSearch } from './TextTools'
import { fileOffset } from './textLines'
import { useTextHistory } from './useTextHistory'
import { withFileBaseline } from './useTabs'
import QuickTextarea from './QuickTextarea'
import { TimeCorrection } from './Generators'
import { usePaneSplit } from './PaneDivider'
import { detectPaste } from './detectPaste'
import { fileAction, textSummary } from './useQuickFiles'
import { readDocumentFile } from './readTextFile'
import { Choice, IconButton } from './ui'
import { MarkdownPreview, useMarkdownFormat } from './Markdown'
import { SqlPreview, Tree } from './Editor'
import type { TreeView } from './treeView'
import { EditorCompare } from './CompareDialog'
import { JsonTools, JsonTrail, JsonViewSwitch } from './QuickJsonTools'
import { changesJsonStructure, jsonModes, jsonStep, nextJsonSteps, type JsonStep } from './jsonChain'
import { useQuickResult } from './useQuickResult'
import { resolveDetectedAction } from './quickDetection'
import QuickUndo from './QuickUndo'
import { nextActionInput, urlQueryStep, useNextAction } from './nextAction'
import { resultExtension, resultFilename, useMarkdownSave, type SavedDraft } from './documents'
import { errorOffset, type Jump } from './errorLocation'
import './quick.css'
import './flow.css'

import ActionPicker from './ActionPicker'
import { actions, type Action } from './quickActions'

type Detection = NonNullable<QuickDraft['detecting']>
type FileBaseline = { owner?: symbol; text: string | undefined; name?: string }
type PasteState = {
  action: Action
  manual: boolean
  tree: boolean
  treeFolds?: QuickStep['treeFolds']
  edited: boolean
  jsonSteps?: QuickStep['jsonSteps']
  detect?: boolean
  paused?: QuickStep['paused']
  documentKey: symbol
  filename?: string
}
type Cleared = {
  input: string
  action: Action
  manual: boolean
  tree: boolean
  clearUndo?: QuickWindow['clearUndo']
  treeFolds?: QuickStep['treeFolds']
  jsonSteps?: JsonStep[]
  filename?: string
  openedFilename?: string
  bom?: boolean
  documentKey: symbol
  baseline?: FileBaseline
  restoreDocument?: () => SavedDraft | undefined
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
  launchOption?: string
  onGenerate: (origin: string, generator: string, option: string) => void
  logo: ReactNode
  focused: boolean
  toggleFocus: () => void
  windowKey: string
  charm: ReactNode
  autoDetectPaste: boolean
  manualFirst: boolean
  indent: string
  onVault: () => void
  onNotes: () => void
  onUtility: (id: 'diff' | 'jwt', input?: string, right?: string) => void
  copy: (text: string) => Promise<boolean>
  initialDraft?: QuickDraft
  onSaved: (key: string, filename: string, content: string) => void
  onDraft: (key: string, draft: QuickDraft, generator?: string, clearUndo?: QuickWindow['clearUndo'],
    clearedUntil?: number) => void
  temporary: boolean
  notify: (message: string) => void
  openDraft: (draft: QuickDraft) => void
  onOpenFiles: (files: File[]) => void
  onOpen: (id: ToolId, draft: Partial<Draft>, temporary: boolean, options?: { view: TreeView }) => void
  confirmReplace: (kind: 'file' | 'result' | 'reuse' | 'branch', task: () => void) => void
}

export default function QuickMode({
  active,
  submitted: hasTab,
  onSubmit,
  launchOption,
  onGenerate,
  logo,
  focused,
  toggleFocus,
  windowKey,
  charm,
  autoDetectPaste,
  manualFirst,
  indent,
  onVault,
  onNotes,
  onUtility,
  copy,
  initialDraft,
  onDraft,
  onSaved,
  onOpen,
  temporary,
  notify,
  onOpenFiles,
  openDraft,
  confirmReplace,
}: Props) {
  const [documentAction, setAction] = useState(
    () => actions.find((item) => item.label === initialDraft?.label) ?? actions[0],
  )
  // Choosing a generator in an occupied editor prepares parameters only.
  // Execution opens a separate window, leaving the source and its history intact.
  const [preparing, setPreparing] = useState<Action>()
  const action = preparing ?? documentAction
  const submitted = hasTab && !preparing
  const [sourceText, setSourceText] = useState(initialDraft?.input ?? '')
  const [explicitSteps, setJsonSteps] = useState(initialDraft?.jsonSteps)
  const jsonSteps = explicitSteps ?? action.jsonSteps
  const [filename, setFilename] = useState(initialDraft?.filename)
  const [openedFilename, setOpenedFilename] = useState(initialDraft?.openedFilename ?? initialDraft?.filename)
  const [bom, setBom] = useState(initialDraft?.bom)
  const [steps, setSteps] = useState<QuickStep[]>(initialDraft?.steps ?? [])
  const [future, setFuture] = useState<QuickStep[]>(initialDraft?.future ?? [])
  const [edited, setEdited] = useState(initialDraft?.edited ?? false)
  const [jump, setJump] = useState<Jump>()
  const [mdPage, setMdPage] = useState<Jump>()
  // Loading a document establishes its clean text without granting write access.
  // Recovery only knows whether a draft changed. A missing original must
  // never make an intentionally emptied draft look like a blank new window.
  const documentKey = useRef(Symbol())
  const [baseline, setBaseline] = useState<FileBaseline | undefined>(() => {
    if (initialDraft?.saved === undefined) return
    return { text: initialDraft.saved ? initialDraft.input : undefined, name: initialDraft.filename }
  })
  const mdSave = useMarkdownSave(notify, sourceText, bom)
  function resetDocument() {
    mdSave.reset()
    setBom(undefined)
    setTreeFolds(undefined)
    documentKey.current = Symbol()
    setMdPage(undefined)
    setBaseline(undefined)
  }
  const [options, setOptions] = useState(() => ({
    uuid: action.id === 'uuid' ? launchOption ?? '' : '',
    password: action.id === 'password' ? launchOption ?? '' : '',
  }))
  const [reveal, setReveal] = useState(false)
  const [tree, setTree] = useState(!!initialDraft?.tree)
  const [treeFolds, setTreeFolds] = useState(initialDraft?.treeFolds)
  const [comparing, setComparing] = useState<'input' | 'result'>()
  const [folded, setFolded] = useState(!!initialDraft?.folded)
  const [fileError, setFileError] = useState('')
  const [loading, setLoading] = useState(false)
  const [drag, setDrag] = useState(false)
  const area = useRef<HTMLTextAreaElement>(null)
  const preview = useRef<HTMLElement>(null)
  const syncScroll = useScrollPair()
  const file = useRef<HTMLInputElement>(null)
  const fileTask = useRef<AbortController | null>(null)
  const [detecting, setDetecting] = useState<Detection | undefined>(initialDraft?.detecting)
  const [cleared, setCleared] = useState<Cleared>()
  const expireUndo = useCallback(() => setCleared(undefined), [])
  const [manualChoice, setManualChoice] = useState(!!initialDraft?.manual)
  const pinned = autoDetectPaste && manualFirst && manualChoice
  const canDetect = autoDetectPaste && !pinned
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
  // A completed Markdown save belongs to one document. An opened file stays
  // comparable to its original contents across tool changes and undo.
  const baselineText = !baseline?.owner || baseline.owner === documentKey.current ? baseline?.text : undefined
  const saved = baseline && baselineText === sourceText
  const { id, mode, from = 10, to = 16 } = action
  const generator = id === 'uuid' || id === 'password'
  const input = generator ? options[id] : sourceText
  const formatMarkdown = useMarkdownFormat(area, sourceText)
  function changeInput(text: string, paste?: PasteState) {
    if (preparing) return setOptions((old) => ({ ...old, [id]: text }))
    if (!generator) setEdited(paste?.edited ?? true)
    edit(text, paste?.action, paste?.documentKey)
    if (paste) {
      setManualChoice(paste.manual)
      setTree(paste.tree)
      setTreeFolds(paste.treeFolds)
      setJsonSteps(paste.jsonSteps)
      setFilename(baseline?.owner === paste.documentKey ? baseline.name : paste.filename)
      if (paste.detect) setDetecting('paste')
      if (paste.paused) conversion.pause(paste.paused)
    }
  }
  const history = useTextHistory<PasteState>(input, changeInput, {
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
    if (editedPages && editedPages.value !== sourceText && editedPages.value !== cleared?.input) setEditedPages(undefined)
  }, [editedPages, sourceText, cleared])
  const navigatePage = markdown ? (offset: number) => setMdPage({ offset }) : undefined
  const targetPage = find.match ?? (linked ? mdPage : jump ?? history.caret)
  const conversion = useQuickResult(input, action, generator ? '' : indent, submitted && !detecting,
    launchOption !== undefined ? 'run' : initialDraft?.paused, preparing ? undefined : jsonSteps)
  const { result, paused } = conversion
  const error = preparing ? '' : fileError || conversion.error
  const busy = conversion.busy || loading || !!detecting
  const errorAt = useMemo(() => jsonSteps && jsonSteps.length > 1 ? undefined : errorOffset(input, conversion.error),
    [input, conversion.error, jsonSteps])
  const json = id === 'json' || (id === 'csv' && mode === 1)
  const nextAction = useNextAction(action, !busy && !json && autoDetectPaste ? result : undefined, input)
  // While typing, only parse the source that produced the visible result.
  const treeSource = id === 'xml' ? conversion.resultInput : result
  const limited = !!result && Math.max(result.length, treeSource?.length ?? 0) > 2 * 1024 * 1024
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
  const currentJson = jsonStep(action)
  const jsonMode = jsonModes.findIndex(step => step === currentJson)
  // Tree edits target exact source ranges. A decoded document no longer has
  // those ranges, but still supports viewing, searching and opening a node.
  const editableTree = !busy && id === 'json' && !changesJsonStructure(jsonSteps) &&
    (!action.transform || action.label === 'JSON 键名排序')
  const draft = { ...sample(id), filename, openedFilename, bom: markdown && bom, input, from, to, touched: id !== 'time' && !saved,
    mode: jsonMode >= 0 ? jsonMode : mode,
    jsonSteps: jsonSteps ?? (currentJson && jsonMode >= 2 ? [currentJson] : undefined) }

  async function save(saveAs = false) {
    if (generator) return
    // Markdown saves the editor text, even during the short preview debounce.
    if (loading || detecting || (!markdown && (busy || result === undefined))) {
      notify(busy ? '处理中，请稍后再保存' : '请先执行并检查结果')
      return
    }
    const suggested = resultFilename(action, filename, markdown ? 'md' : await resultExtension(id, draft.mode, result!))
    if (!markdown) return downloadResult(result!, suggested, notify)
    history.checkpoint()
    const owner = documentKey.current
    const name = await mdSave.save(suggested, input, saveAs, owner)
    if (name) {
      setBaseline({ owner, text: input, name })
      if (owner !== documentKey.current) return
      setFilename(name)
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
    if (preparing) return
    const draft = { input: sourceText, label: action.label, steps, future, edited, filename, openedFilename, bom,
      saved, jsonSteps, manual: manualChoice, tree, treeFolds, paused, folded, detecting }
    onDraft(windowKey, draft, generator ? action.label : undefined, cleared?.clearUndo,
      generator ? undefined : cleared?.expiresAt)
  }, [sourceText, action, generator, onDraft, windowKey, steps, future, edited, filename, openedFilename, bom,
    saved, preparing, jsonSteps, manualChoice, tree, treeFolds, paused, folded, detecting, cleared])
  useEffect(() => {
    if (!showing && !find.bar) area.current?.focus()
    return () => {
      setDrag(false)
      setReveal(false)
    }
  }, [showing])

  useEffect(() => {
    if (!preparing || !active) return
    function dismiss(event: KeyboardEvent) {
      if (event.defaultPrevented || event.isComposing || document.querySelector('dialog[open]')) return
      if (event.key !== 'Escape' && !((event.ctrlKey || event.metaKey) &&
        !event.altKey && !event.shiftKey && event.code === 'KeyW')) return
      event.preventDefault()
      setPreparing(undefined)
    }
    document.addEventListener('keydown', dismiss)
    return () => document.removeEventListener('keydown', dismiss)
  }, [preparing, active])

  function stopFile() {
    fileTask.current?.abort()
    fileTask.current = null
    setLoading(false)
  }

  function edit(value?: string, next = action, owner?: symbol) {
    stopFile()
    setJump(undefined)
    if (next !== action || value === '') {
      setMdPage(undefined)
      setJsonSteps(undefined)
    }
    if (owner) documentKey.current = owner
    else if (next !== action) documentKey.current = Symbol()
    if (value === '' || next.id !== action.id) setTreeFolds(undefined)
    setFileError('')
    // Changing only the operation must not discard the source or restart its
    // undo deadline. Generator parameters stay local to their own operation.
    if (value !== undefined || generator) setCleared(undefined)
    setDetecting(undefined)
    conversion.reset(next !== action || generator || value === '')
    if (value !== undefined) {
      if (next.id === 'uuid' || next.id === 'password') {
        setOptions((old) => ({ ...old, [next.id]: value }))
      } else setSourceText(value)
    }
    setReveal(false)
    if (next !== action) {
      setManualChoice(false)
      setAction(next)
      setTree(false)
    }
  }

  function choose(next: Action) {
    if (next.id === 'vault') return onVault()
    if (next === action && generator) return
    const occupied = !generator && (hasTab || sourceText || filename || steps.length || future.length || cleared)
    if ((next.id === 'uuid' || next.id === 'password') && (preparing || occupied)) {
      stopFile()
      setDetecting(undefined)
      setPreparing(next)
      return
    }
    if (preparing) {
      setPreparing(undefined)
      if (next === documentAction) return
    }
    // Inspecting an unchanged document with another tool is not an edit.
    // Switching back after changing its contents still requires a fresh save destination.
    edit(undefined, next, saved ? documentKey.current : undefined)
    const step = jsonStep(next)
    if (next.jsonSteps) setJsonSteps(next.jsonSteps)
    else if (step && submitted && input) {
      // Discard a stale implicit preview after replacing the source, but
      // always reapply an explicit recipe to the latest edits.
      const preview = conversion.sourceChanged ? undefined : currentJson
      setJsonSteps(nextJsonSteps(jsonSteps, preview, step, !!conversion.error))
    }
    setManualChoice(true)
    if (submitted && !generator && next === action && input) conversion.run()
  }

  function revisitJson(path: JsonStep[]) {
    const target = path.at(-1) ?? '格式化'
    choose(actions.find(item => jsonStep(item) === target)!)
    setJsonSteps(path.length ? path : undefined)
    setTree(false)
  }

  // React Activity stops effects in hidden windows. Keep the pending intent in state
  // so returning to the window starts a fresh worker for exactly this input.
  useEffect(() => {
    if (!detecting) return
    if (!canDetect) {
      if (detecting === 'result') conversion.pause('choose')
      setDetecting(undefined)
      return
    }
    const controller = new AbortController()
    async function detect() {
      const kind = await background({ kind: 'detect', text: sourceText }, controller.signal)
        .catch(() => undefined)
      if (controller.signal.aborted) return
      const next = resolveDetectedAction(action, kind || undefined, manualChoice)
      if (next !== action) {
        setMdPage(undefined)
        if (action.id === 'md') documentKey.current = Symbol()
        setManualChoice(false)
        setAction(next)
        setJsonSteps(undefined)
        setTree(false)
        setTreeFolds(undefined)
      }
      if (!kind && detecting === 'result') conversion.pause('choose')
      setDetecting(undefined)
    }
    detect()
    return () => controller.abort()
  }, [detecting, sourceText, canDetect, action, manualChoice])

  function handlePaste(event: ClipboardEvent<HTMLTextAreaElement>, part: string, replace: (text: string) => void) {
    if (generator) return
    const { value, selectionStart, selectionEnd } = event.currentTarget
    // Preserve the selected operation when inserting a fragment into existing text.
    if (isLargeText(input) || value.slice(0, selectionStart).trim() || value.slice(selectionEnd).trim())
      return pasteText(event, part, replace)
    const text = event.clipboardData.getData('text/plain')
    if (!text) return
    // Keep a token out of the normal editor, its history and the window title.
    if (canDetect && looksLikeJwt(text)) {
      event.preventDefault()
      onUtility('jwt', text)
      return
    }
    const large = isLargeText(text)
    const next = canDetect && !large ? resolveDetectedAction(action, detectPaste(text), manualChoice) : action
    // Only the textarea's existing whitespace has been normalized to LF.
    // Keep the clipboard text verbatim for byte-sensitive operations.
    const prefix = input.slice(0, fileOffset(input, selectionStart))
    const suffix = input.slice(fileOffset(input, selectionEnd))
    const updated = prefix + text + suffix
    event.preventDefault()
    replaceSource(updated, next, input.length - suffix.length, large ? 0 : prefix.length + text.length, large && canDetect)
  }

  // Whole-source replacement (paste, typing over a selection or deleting
  // everything) and the recipe it resets must travel together through undo.
  function replaceSource(updated: string, next: Action, from: number, to: number, detect = false) {
    if (updated === input && next === action && !jsonSteps?.length) return
    // A worker may yet recognize a non-Markdown paste as a new document.
    const sameDocument = next === action && (!detect || markdown)
    const before = { action, manual: manualChoice, tree, treeFolds, edited, jsonSteps, paused, filename, documentKey: documentKey.current }
    const after = { action: next, manual: next === action && manualChoice, tree: next === action && tree,
      edited: true, detect, filename, documentKey: sameDocument ? documentKey.current : Symbol() }
    history.change(updated, undefined, {
      before: { fields: before, offset: from },
      after: { fields: after, offset: to },
    })
  }

  function currentStep(): QuickStep {
    return { input, label: action.label, tree, treeFolds, edited, filename, openedFilename, bom, manual: manualChoice, paused, jsonSteps }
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
    setJsonSteps(step.jsonSteps)
    setFilename('filename' in step ? step.filename : filename)
    setOpenedFilename('openedFilename' in step ? step.openedFilename : openedFilename)
    setBom(step.bom)
    setTree(!!step.tree)
    setTreeFolds(step.treeFolds)
    setEdited(!!step.edited)
    setManualChoice(!!step.manual)
    if (step.paused) conversion.pause(step.paused)
    setSteps(path.slice(0, index))
    setFuture(path.slice(index + 1))
    requestAnimationFrame(() => area.current?.focus())
  }

  function continueWith(value: string, next?: Action) {
    const apply = () => reuse(value, next)
    if (future.some((step) => step.edited)) confirmReplace('branch', apply)
    else if (next) apply()
    else confirmReplace(canDetect ? 'result' : 'reuse', apply)
  }

  function reuse(value: string, next?: Action) {
    const current = currentStep()
    history.reset()
    resetDocument()
    setSteps((old) => [...old, current])
    setJsonSteps(undefined)
    setFuture([])
    setEdited(false)
    setTree(false)
    if (!next && canDetect) next = urlQueryStep(action, input, value)
    if (next) {
      edit(nextActionInput(action, input, value, next), next)
      return
    }
    if (!canDetect) {
      edit(value)
    } else {
      // A result is a new source. For instance, decoded Base64 may now be JSON.
      setManualChoice(false)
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
    if (preparing) return changeInput('')
    const el = area.current
    const view = el ? {
      offset: Number(el.dataset.start ?? 0), start: el.selectionStart, end: el.selectionEnd,
      top: el.scrollTop, left: el.scrollLeft,
    } : undefined
    const restoreEdits = history.detach()
    const restoreDocument = generator ? undefined : mdSave.detach()
    edit('')
    const expiresAt = Date.now() + 5000
    // Only the previous unsaved draft can cross the close/reopen boundary.
    // The active draft is empty immediately. Keep file handles and edit history local.
    const clearUndo = !generator && hasQuickInput(initialDraft) ? { draft: initialDraft, expiresAt } : undefined
    setCleared({ input, action, manual: manualChoice, tree, clearUndo, filename, openedFilename, bom,
      documentKey: documentKey.current, baseline,
      steps, future, edited, jsonSteps, expiresAt, detection: detecting, treeFolds,
      paused, view, restoreEdits, restoreDocument })
    if (!generator) {
      setSteps([])
      setFuture([])
      setEdited(false)
      setFilename(undefined)
      setOpenedFilename(undefined)
      setBom(undefined)
      documentKey.current = Symbol()
      setBaseline(undefined)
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
    const completed = cleared.restoreDocument?.()
    edit(cleared.input, cleared.action, cleared.documentKey)
    setManualChoice(cleared.manual)
    setTree(cleared.tree)
    setTreeFolds(cleared.treeFolds)
    setJsonSteps(cleared.jsonSteps)
    cleared.restoreEdits()
    setSteps(cleared.steps)
    setFuture(cleared.future)
    setEdited(cleared.edited)
    setFilename(completed?.owner === cleared.documentKey ? completed.filename : cleared.filename)
    setOpenedFilename(cleared.openedFilename)
    setBom(cleared.bom)
    setBaseline(completed?.owner ? { owner: completed.owner, text: completed.savedText, name: completed.filename } : cleared.baseline)
    setDetecting(cleared.detection)
    if (cleared.paused) conversion.pause(cleared.paused)
    const view = cleared.view
    if (view && isLargeText(cleared.input)) {
      if (cleared.action.id === 'md') setMdPage({ offset: view.offset })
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
    if (preparing) {
      setPreparing(undefined)
      setOptions({ uuid: '', password: '' })
      onGenerate(windowKey, action.label, input)
      return
    }
    setCleared(undefined)
    setFileError('')
    setReveal(false)
    if (currentJson && action.transform && !jsonSteps?.length) setJsonSteps([currentJson])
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
    // File names are not unique. Preserve a named or file-backed document
    // even if the next file has the same name. Capture undo before decoding.
    const separate = initialDraft?.name || filename || openedFilename || (cleared && Date.now() < cleared.expiresAt)
    stopFile()
    const controller = (fileTask.current = new AbortController())
    setFileError('')
    setLoading(source.size >= workerThreshold)
    try {
      const { text, bom } = await readDocumentFile(source, controller.signal)
      if (controller.signal.aborted) return
      if (canDetect && looksLikeJwt(text) && active && !document.querySelector('dialog[open]'))
        return onUtility('jwt', text)
      const next = pinned ? action : await fileAction(source.name, text, autoDetectPaste, controller.signal,
        manualChoice ? action : undefined)
      if (controller.signal.aborted) return
      const selected = next ?? (canDetect && !manualChoice ? textSummary : action)
      if (separate) {
        openDraft({ input: text, filename: source.name, openedFilename: source.name, bom, saved: true,
          label: selected.label, jsonSteps: selected.jsonSteps, manual: manualChoice && selected === action })
        return
      }
      const replace = () => {
        history.reset()
        resetDocument()
        setSteps([])
        setJsonSteps(undefined)
        setFuture([])
        setEdited(false)
        setFilename(source.name)
        setOpenedFilename(source.name)
        setBom(bom)
        edit(text, selected, documentKey.current)
        setBaseline({ text, name: source.name })
        area.current?.focus()
      }
      if (steps.length || future.length || (saved === undefined ? input : !saved)) confirmReplace('file', replace)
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
      <div className={'quick-stage' + (showing ? ' split-result' : '') + (!hasTab ? ' quick-home' : '')}>
        {!hasTab && !focused && <div className="quick-brand">{logo}</div>}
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
                    onPaste={(event) => handlePaste(event, part, replace)}
                    onChange={(e) => {
                      const event = e.nativeEvent as InputEvent
                      const value = editedText(input, part, e.currentTarget)
                      if ((jsonSteps?.length || treeFolds) && part === input && (!value || event.data === e.target.value)) {
                        replaceSource(value, action, input.length, value.length)
                      } else replace(value, event.inputType !== 'insertFromPaste')
                    }}
                    onScroll={(e) => { if (markdown) syncScroll(e.currentTarget, preview.current) }}
                    onKeyDown={(e) => {
                      if (e.nativeEvent.isComposing) return
                      if (cleared && !preparing && (e.metaKey || e.ctrlKey) && !e.shiftKey && !e.altKey && e.code === 'KeyZ') {
                        e.preventDefault()
                        undoClear()
                        return
                      }
                      if (markdown && !cleared) formatMarkdown(e, part, replace)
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
            {cleared && !input && !preparing && (
              <QuickUndo expiresAt={cleared.expiresAt} onUndo={undoClear} onExpire={expireUndo} />
            )}
            {(!showing || result !== undefined) && errorMessage}
            {id === 'time' && !detecting && (
              <TimeCorrection text={input} mode={mode}
                applyDate={value => replaceSource(value, action, input.length, value.length)} apply={unit => {
                choose(actions.find(item => item.paste === unit.stamp)!)
                area.current?.focus()
              }} />
            )}
            <div className="quick-tools">
              {preparing && <button className="subtle" title="返回原文 (Esc)" onClick={() => setPreparing(undefined)}>
                <ChevronLeft size={15} />返回原文
              </button>}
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
                onNotes={onNotes}
                utility={tool => onUtility(tool, generator ? '' : sourceText)}
                compare={() => setComparing('input')}
                choose={(next) => {
                  choose(next)
                  if (next.id !== 'vault') requestAnimationFrame(() => area.current?.focus())
                }}
              />
              {pinned && !generator && (
                <IconButton className="manual-pin" label="已固定当前操作，点击恢复自动识别"
                  icon={Pin} size={14} run={() => setManualChoice(false)} />
              )}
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
                  {(loading || detecting || conversion.worker) && <button onClick={cancel}>取消</button>}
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
                {json && <JsonTools action={action} choose={choose} pending={busy} compare={() => setComparing('result')} />}
                {id === 'sql' && <Choice name="SQL 方言" choices={operations.sql!} value={mode}
                  onSelect={value => choose(actions.find(item => item.id === 'sql' && item.mode === value)!)} />}
                <IconButton label="收起结果" icon={PanelRightClose} run={() => setFolded(true)} />
                {focusButton}
              </div>
              {json && <JsonTrail steps={jsonSteps} revisit={revisitJson} />}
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
                      <Tree source={treeSource ?? result} language={id === 'xml' ? 'xml' : 'json'} copy={copy}
                        treeFolds={treeFolds}
                        onTreeFolds={setTreeFolds}
                        onOpenJson={busy ? undefined : input => openDraft({ input, label: 'JSON 格式化' })}
                        originalJson={editableTree ? input : undefined}
                        onEditJson={editableTree ? history.change : undefined} />
                    ) : (
                      <TextPages name={markdown ? '文档' : '输出'} value={result}
                        layout={markdown ? editedPages : undefined}
                        onLayout={markdown ? setEditedPages : undefined}
                        onChange={markdown && !busy && result === input ? (next, slice) => {
                          history.change(next, slice)
                          conversion.commitMarkdown(next)
                        } : undefined}
                        jump={linked && !busy ? targetPage : undefined} onNavigate={navigatePage}>
                        {(part, replace, start) =>
                          markdown ? (
                            <MarkdownPreview
                              source={result}
                              value={part}
                              start={start}
                              ref={preview}
                              editor={area}
                              onChange={replace}
                              onScroll={(e) => syncScroll(e.currentTarget, area.current)}
                              className="quick-output md-render"
                            />
                          ) : (
                            <pre className="quick-output" aria-label={active ? '处理结果' : undefined} tabIndex={0}>
                              {id === 'password' && !reveal ? '•'.repeat(result.length) :
                                id === 'sql' ? <SqlPreview text={part} mode={mode} /> : part}
                            </pre>
                          )
                        }
                      </TextPages>
                    )}
                  </div>
                  <div className="quick-tools">
                    {!generator && (!action.transform || id === 'time' || jsonMode >= 0) && (
                      <button className="subtle open-workspace" disabled={busy} aria-label="在工作区打开"
                        title="在工作区打开" onClick={() => onOpen(action.id, withFileBaseline(draft, baselineText), temporary,
                          id === 'json' || id === 'xml' ? { view: { tree: showTree, treeFolds } } : undefined)}>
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
      {comparing && <EditorCompare input={sourceText} result={json && !busy ? result : undefined}
        startWithInput={comparing === 'input'} autoDetectPaste={autoDetectPaste}
        steps={jsonSteps} step={currentJson} indent={indent} close={() => setComparing(undefined)} copy={copy} />}
    </div>
  )
}
