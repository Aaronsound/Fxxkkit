import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import {
  AlertCircle,
  ArrowDownAZ,
  LocateFixed,
  Save,
  ArrowLeftRight,
  ArrowRight,
  ArrowRightFromLine,
  CheckCheck,
  ChevronDown,
  CircleCheck,
  ClipboardPaste,
  Code2,
  Copy,
  Download,
  FileCode2,
  FilePlus2,
  FolderOpen,
  GitCompare,
  Maximize,
  Minimize,
  ListTree,
  LoaderCircle,
  Minimize2,
  Play,
  SquarePlus,
  Trash2,
  WandSparkles,
  WrapText,
} from 'lucide-react'
import {
  downloadResult,
  mod,
  numberBases,
  operations,
  sample,
  tools,
  type Draft,
  type ToolId,
} from './catalog'
import { Choice, IconButton, Popover, ToolIcon } from './ui'
import { resultExtension, useMarkdownSave, type ResultExtension } from './documents'
import { errorOffset, localOffset, type Jump } from './errorLocation'
import { Editor, Tree } from './Editor'
import type { TreeView } from './treeView'
import { usePaneSplit } from './PaneDivider'
import { background, isLargeText, needsConversionWorker, processText } from './background'
import { detectPaste, looksLikeEscapedJson } from './detectPaste'
import { restoreJson } from './quickActions'
import { useTextSearch } from './TextTools'
import { useTextHistory } from './useTextHistory'
import TextPages from './TextPages'
import Markdown, { type MarkdownMode } from './Markdown'
import Generators from './Generators'
import Vault from './Vault'
import { EditorCompare } from './CompareDialog'
import { JsonTrail } from './QuickJsonTools'
import { changesJsonStructure, jsonModes, nextJsonSteps, type JsonStep } from './jsonChain'
import { numbered, type TabKey, type ToolTab } from './useTabs'

type Props = {
  tab: ToolTab
  autoDetectPaste: boolean
  manualFirst: boolean
  update: (change: Partial<Draft>) => void
  updateTree: (view: TreeView) => void
  copy: (value: string) => Promise<boolean>
  toast: (message: string) => void
  send: (id: ToolId, text: string, lang: string, destination?: TabKey) => void
  documents: Pick<ToolTab, 'key' | 'name'>[]
  insertion?: { suffix: string; done: () => void }
  openJson: (input: string) => void
  onUtility: (id: 'diff' | 'jwt', input?: string, right?: string) => void
  newInstance: () => void
  onSaved: (filename: string, content: string) => void
  changeIndent: (value: string) => void
  toggleWrap: () => void
  openFile: () => void
  confirmReplace: (task: () => void) => void
  focused: boolean
  toggleFocus: () => void
}
const indents = ['  ', '    ', '\t']

function bytes(text: string) {
  const size = new Blob([text]).size
  if (size >= 1024 * 1024) return (size / (1024 * 1024)).toFixed(2) + ' MB'
  return size >= 1024 ? (size / 1024).toFixed(1) + ' KB' : size + ' B'
}

function Panes({ left, right }: { left: React.ReactNode; right: React.ReactNode }) {
  const { ratio, divider } = usePaneSplit()
  return (
    <div
      className="panes"
      style={{ gridTemplateColumns: ratio + 'fr 16px ' + (100 - ratio) + 'fr' }}
    >
      {left}
      {divider}
      {right}
    </div>
  )
}

const emptyOutput = { output: '', extension: 'txt' as ResultExtension }

export default function Workspace(props: Props) {
  const { id, name, draft, indent, wrap } = props.tab
  const { update, copy, toast, send, changeIndent, toggleWrap, openFile, confirmReplace } = props
  const { input, mode, filename, jsonSteps } = draft
  // View changes do not alter the conversion draft or start a new worker.
  const tree = !!props.tab.tree
  const setTree = (tree: boolean) => props.updateTree({ tree })
  const [comparing, setComparing] = useState(false)
  const mdSave = useMarkdownSave(toast, input, draft.bom)
  const mdBaseline = useRef(id === 'md' && !draft.touched ? input : undefined)
  const [mdMode, setMdMode] = useState<MarkdownMode>('split')
  const [jump, setJump] = useState<Jump>()
  const [cursor, setCursor] = useState([1, 1])
  const cursorOffset = useRef(0)
  const [{ output, extension }, setOutput] = useState(emptyOutput)
  const [error, setError] = useState('')
  const [runNumber, setRunNumber] = useState(0)
  const [complete, setComplete] = useState(false)
  const [busy, setBusy] = useState(false)
  const task = useRef<AbortController | null>(null)
  const large = isLargeText(input)
  const worker = useMemo(() => needsConversionWorker(id, input, indent, jsonSteps, mode), [id, input, indent, jsonSteps, mode])
  const manual = useRef(false)
  const choseJsonMode = useRef(mode !== 0)
  const pasteRequest = useRef(0)
  const detecting = useRef<AbortController | null>(null)
  const [readingPaste, setReadingPaste] = useState(false)
  const converted = useRef<{ draft: Draft; indent: string } | null>(null)
  const treeSource = id === 'xml' ? converted.current?.draft.input ?? output : output
  const treeLimited = Math.max(output.length, treeSource.length) > 2 * 1024 * 1024
  const inputSize = useMemo(() => bytes(input), [input])
  const outputSize = useMemo(() => bytes(output), [output])
  const outputLines = useMemo(() => {
    if (!output) return 0
    let count = 1
    for (let i = output.indexOf('\n'); i !== -1; i = output.indexOf('\n', i + 1)) count++
    return count
  }, [output])
  const isFormat = id === 'json' || id === 'xml'
  const errorAt = useMemo(() => isFormat && !busy && (jsonSteps?.length ?? 0) < 2
    ? errorOffset(input, error) : undefined, [isFormat, input, error, busy, jsonSteps])
  const isGenerator = id === 'uuid' || id === 'time' || id === 'password'
  function applyEdit(change: Partial<Draft> & Pick<TreeView, 'treeFolds'>) {
    const { treeFolds, ...fields } = change
    if ('treeFolds' in change) props.updateTree({ treeFolds })
    update(fields)
  }
  const history = useTextHistory(input, (input, fields) => {
    setJump(undefined)
    applyEdit({ input, touched: id !== 'md' || input !== mdBaseline.current, revealEnd: false, ...fields })
  }, { code: id !== 'md', disabled: isGenerator || id === 'vault' })
  const find = useTextSearch(history.managed, input, history.change, toast, id !== 'md')
  // Append through the destination's history after its Activity resumes.
  // Only the suffix is stored, and a single undo preserves all prior edits.
  const insertion = props.insertion
  useLayoutEffect(() => {
    if (!insertion) return
    const next = input + insertion.suffix
    history.change(next, { start: input.length, before: '', after: insertion.suffix, typing: false }, {
      before: { offset: input.length }, after: { offset: next.length, fields: { revealEnd: true } },
    })
    insertion.done()
  }, [insertion])
  const reveal = useMemo(() => id === 'md' && draft.revealEnd ? { offset: input.length } : undefined,
    [id, draft.revealEnd, input.length])
  useEffect(() => {
    if (id === 'md' && find.match) setMdMode(mode => mode === 'preview' ? 'split' : mode)
  }, [id, find.match])
  const hasFlip = ['base64', 'unicode', 'csv', 'number'].includes(id) || (id === 'url' && mode < 2)
  const plainResult = id === 'json' && !!output && extension === 'txt'
  const outputLang = extension === 'json' || extension === 'xml' || extension === 'sql' ? extension : undefined
  const actions = operations[id]
  const focusButton = (
    <IconButton
      label={props.focused ? '退出专注模式 (Esc)' : '进入专注模式'}
      icon={props.focused ? Minimize : Maximize}
      run={props.toggleFocus}
      size={16}
      className="focus-button"
    />
  )
  const heading = numbered(props.tab) ? name : tools[id].name
  const subtitle = props.tab.temporary ? undefined : name !== heading ? name : filename
  const exportName = name === tools[id].name ? '' : name.replace(/[\\/:*?"<>|]/g, '-')
  const title = (
    <div className="heading">
      <h1 onDoubleClick={props.toggleFocus} title="双击切换专注模式">
        {heading}
      </h1>
      {subtitle && (
        <span title={subtitle} className="filename">
          {subtitle}
        </span>
      )}
      {id !== 'vault' && (
        <IconButton
          label={'新建 ' + tools[id].name}
          icon={SquarePlus}
          run={props.newInstance}
          size={17}
        />
      )}
      {focusButton}
    </div>
  )
  const sampleData = () =>
    confirmReplace(() => {
      history.reset()
      mdSave.reset()
      if (id === 'md') mdBaseline.current = sample(id).input
      if (isFormat) props.updateTree({ treeFolds: undefined })
      update({ ...sample(id), jsonSteps: undefined, filename: undefined, openedFilename: undefined, bom: undefined,
        touched: false, revealEnd: false })
    })
  function clear() {
    const { openedFilename, touched } = draft
    history.change('', undefined, {
      before: { offset: cursorOffset.current, fields: { filename, openedFilename, touched, treeFolds: props.tab.treeFolds } },
      after: { offset: 0, fields: { filename: undefined, openedFilename: undefined, touched: false, treeFolds: undefined } },
    })
  }

  useEffect(() => {
    if (isGenerator || id === 'md' || id === 'vault') return
    let cancelled = false
    const requested = manual.current
    manual.current = false
    // A hidden Activity resumes its effects when the user returns to the tab.
    if (!requested && converted.current?.draft === draft && converted.current.indent === indent) return
    const controller = new AbortController()
    task.current = controller
    if (worker) {
      setError('')
      setOutput(emptyOutput)
    }
    setBusy(true)
    const timer = window.setTimeout(
      async () => {
        try {
          const result = await processText(id, draft, indent, controller.signal, worker)
          if (cancelled) return
          const extension = await resultExtension(id, mode, result, controller.signal)
          if (cancelled) return
          setOutput({ output: result, extension })
          setError('')
          if (requested) {
            setComplete(true)
            toast('已' + (isFormat ? actions![mode] : '完成处理'))
          }
        } catch (error) {
          if (cancelled) return
          setOutput(emptyOutput)
          setError(
            controller.signal.aborted
              ? '已取消处理，原文已保留'
              : error instanceof Error
                ? error.message
                : '无法处理当前内容',
          )
        } finally {
          if (!cancelled) {
            converted.current = { draft, indent }
            setBusy(false)
          }
        }
      },
      requested || !input ? 0 : worker && draft.touched ? 400 : 120,
    )
    return () => {
      cancelled = true
      controller.abort()
      clearTimeout(timer)
    }
  }, [id, draft, indent, runNumber, worker])
  useEffect(() => {
    return () => {
      pasteRequest.current++
      detecting.current?.abort()
      detecting.current = null
      setReadingPaste(false)
    }
  }, [draft, props.autoDetectPaste, props.manualFirst])
  useEffect(() => {
    if (!complete) return
    const timer = window.setTimeout(() => setComplete(false), 1200)
    return () => window.clearTimeout(timer)
  }, [complete])
  function run(nextMode: number, steps?: JsonStep[]) {
    if (!input) {
      toast('请先输入内容')
      return
    }
    setTree(false)
    manual.current = true
    if (id === 'json') {
      choseJsonMode.current = true
      // A pending preview is not a failed step. Only the current draft's own
      // error can restart the sequence from the source.
      const invalid = converted.current?.draft === draft && !!error
      const next = steps ?? nextJsonSteps(jsonSteps, jsonModes[mode], jsonModes[nextMode], invalid)
      update({ mode: nextMode, jsonSteps: next.length ? next : undefined })
    } else update({ mode: nextMode })
    setRunNumber((n) => n + 1)
  }
  async function saveMarkdown(saveAs = false) {
    history.checkpoint()
    const name = filename || (exportName.replace(/\.md$/i, '') || '未命名') + '.md'
    const saved = await mdSave.save(name, input, saveAs)
    if (saved) {
      mdBaseline.current = input
      props.onSaved(saved, input)
    }
  }
  useEffect(() => {
    if (id === 'vault') return
    function key(e: KeyboardEvent) {
      if (
        e.isComposing ||
        e.defaultPrevented ||
        (!e.metaKey && !e.ctrlKey) ||
        document.querySelector('dialog[open]') ||
        isGenerator
      )
        return
      if (e.key === 'Enter' && id !== 'md') {
        e.preventDefault()
        run(isFormat ? 0 : mode)
      }
      if (e.key.toLowerCase() === 's' && !e.altKey) {
        e.preventDefault()
        if (id === 'md') void saveMarkdown(e.shiftKey)
        else if (unavailable) toast(busy ? '处理中，请稍后再保存' : '请先执行并检查结果')
        else save()
      }
      if (e.key.toLowerCase() === 'o') {
        e.preventDefault()
        openFile()
      }
    }
    window.addEventListener('keydown', key)
    return () => window.removeEventListener('keydown', key)
  })
  if (id === 'vault') return <Vault title={title} notify={toast} />
  if (isGenerator) {
    return (
      <>
        <div className="tool-head">{title}</div>
        <Generators id={id} copy={copy} draft={draft} />
      </>
    )
  }
  if (id === 'md')
    return (
      <>
        {find.bar}
        <TextPages value={input} name="文档" jump={find.match ?? reveal ?? history.caret} onChange={history.change}>
          {(part, replace, start) => (
            <Markdown
              source={input}
              mode={mdMode}
              setMode={setMdMode}
              match={find.match}
              caret={history.caret}
              start={start}
              filename={props.tab.temporary ? '临时 · Markdown' : filename || subtitle || (numbered(props.tab) ? name : undefined)}
              focusButton={focusButton}
              toggleFocus={props.toggleFocus}
              revealEnd={!!reveal && start + part.length === input.length}
              value={part}
              onChange={replace}
              fileActions={
                <div className="md-files">
                  <Popover
                    label="文件"
                    className="file-options"
                    trigger={
                      <>
                        文件
                        <ChevronDown size={14} />
                      </>
                    }
                  >
                    <button onClick={openFile}>
                      <FolderOpen size={16} />
                      打开文件
                      <kbd aria-hidden="true">{mod} O</kbd>
                    </button>
                    <button onClick={props.newInstance}>
                      <FilePlus2 size={16} />
                      新建文档
                    </button>
                    <button onClick={() => saveMarkdown(true)}>
                      <Save size={16} />另存为
                      <kbd aria-hidden="true">{mod} Shift S</kbd>
                    </button>
                    <button onClick={() => copy(input)} disabled={!input}>
                      <Copy size={16} />
                      复制 Markdown
                    </button>
                    <button onClick={sampleData}>
                      <FileCode2 size={16} />
                      载入示例
                    </button>
                  </Popover>
                  <button className="primary" title={'保存 .md (' + mod + ' S)'} onClick={() => saveMarkdown()}>
                    <Download size={16} />
                    保存
                  </button>
                </div>
              }
            />
          )}
        </TextPages>
      </>
    )

  function pasteDocument(text: string) {
    if (!isFormat) return false
    const detect = id === 'json' && props.autoDetectPaste && !(props.manualFirst && choseJsonMode.current)
    const wasRestored = detect && jsonSteps?.length === 2 && jsonSteps[0] === '还原' && jsonSteps[1] === '格式化'
    const candidate = detect && looksLikeEscapedJson(text)
    const { treeFolds } = props.tab
    if (!candidate && !wasRestored && !treeFolds) return false
    function replace(escaped: boolean) {
      const next = escaped ? { mode: 0, jsonSteps: restoreJson.jsonSteps } :
        wasRestored ? { mode: 0, jsonSteps: undefined } : { mode, jsonSteps }
      history.change(text, undefined, {
        before: { offset: cursorOffset.current, fields: { mode, jsonSteps, touched: draft.touched, treeFolds } },
        after: { offset: 0, fields: { ...next, touched: true, treeFolds: undefined } },
      })
    }
    if (candidate && isLargeText(text)) {
      detecting.current?.abort()
      const controller = new AbortController()
      detecting.current = controller
      setReadingPaste(true)
      void background({ kind: 'detect', text }, controller.signal).catch(() => '').then(kind => {
        if (controller.signal.aborted) return
        detecting.current = null
        setReadingPaste(false)
        replace(kind === 'escapedJson')
      })
    } else {
      const escaped = candidate && detectPaste(text) === 'escapedJson'
      if (!escaped && !wasRestored && !treeFolds) return false
      replace(escaped)
    }
    return true
  }
  async function paste() {
    const request = ++pasteRequest.current
    try {
      const value = await navigator.clipboard.readText()
      if (request !== pasteRequest.current) return
      if (!value) return toast('剪贴板中没有文本')
      if (value !== input) confirmReplace(() => {
        if (!pasteDocument(value)) history.change(value, undefined, {
          before: { offset: cursorOffset.current, fields: { touched: draft.touched } },
          after: { offset: 0, fields: { touched: true } },
        })
      })
    } catch {
      if (request === pasteRequest.current) toast('请点击输入区域，使用 ' + mod + ' V 粘贴')
    }
  }
  const changeMode = (mode: number) => id === 'json' && input ? run(mode) : update({ mode, jsonSteps: undefined })
  const executable = id === 'hash' ? '计算' : id === 'text' ? '处理' : isFormat || id === 'sql' ? '格式化' : '转换'
  const actionIcon = complete ? (
    <CheckCheck size={17} />
  ) : isFormat ? (
    <WandSparkles size={17} />
  ) : (
    <Play size={15} />
  )
  const choices = numberBases.map((n) => n + ' 进制')
  function swap() {
    const { from, to, touched } = draft
    const before = id === 'number' ? { from, to } : { mode, jsonSteps }
    const after = id === 'number' ? { from: to, to: from } : { mode: 1 - mode, jsonSteps: undefined }
    history.change(output, undefined, {
      before: { offset: cursorOffset.current, fields: { ...before, touched } },
      after: { offset: 0, fields: { ...after, touched: true } },
    })
  }
  const pending = readingPaste || busy || converted.current?.draft !== draft || converted.current.indent !== indent
  const unavailable = !output || pending
  const editableTree = !unavailable && id === 'json' && !changesJsonStructure(jsonSteps)
  const destinations: ToolId[] = ['json', 'xml', 'md', 'base64', 'url', 'text', 'hash', 'sql', 'diff']
  const sortedTargets = destinations
    .filter((item) => item !== id)
    .sort((a, b) => Number(b === outputLang) - Number(a === outputLang))
  const save = () => {
    downloadResult(output, (filename?.replace(/\.[^.]+$/, '') || exportName || id) + '-result.' + extension, toast)
  }

  return (
    <>
      <div className="tool-head">
        {title}
        <div className="actions">
          {(id === 'json' || (id === 'csv' && mode === 1)) && (
            <button className="button compare-button" aria-label="JSON 对比" title="JSON 对比" disabled={pending} onClick={() => setComparing(true)}>
              <GitCompare size={16} /><span>对比</span>
            </button>
          )}
          {(id === 'text' || id === 'sql') && (
            <button className="button compare-button" aria-label="文本对比" title="对比原文和处理结果"
              onClick={() => props.onUtility('diff', input, unavailable ? undefined : output)}>
              <GitCompare size={16} /><span>对比</span>
            </button>
          )}
          {(isFormat || id === 'sql') && (
            <>
              {id === 'json' && (
                <IconButton label="JSON 键名排序" icon={ArrowDownAZ} run={() => run(2)} disabled={!input} />
              )}
              {id === 'json' && (
                <div className="segment json-strings">
                  <button aria-pressed={mode === 3} title="JSON 字符串转义" onClick={() => run(3)} disabled={!input}>转义</button>
                  <button aria-pressed={mode === 4} title="JSON 字符串还原" onClick={() => run(4)} disabled={!input}>还原</button>
                </div>
              )}
              <span className="indent-label">缩进</span>
              <Choice
                name="缩进方式"
                choices={['2 空格', '4 空格', 'Tab']}
                value={indents.indexOf(indent)}
                onSelect={(index) => {
                  changeIndent(indents[index])
                  if (id !== 'sql') changeMode(0)
                }}
              />
              <div className="divider" />
              {isFormat && <button className="button" onClick={() => run(1)} disabled={!input}>
                <Minimize2 size={16} />
                压缩
              </button>}
            </>
          )}
          {id === 'number' && (
            <>
              <Choice
                name="源进制"
                choices={choices}
                value={numberBases.indexOf(draft.from)}
                onSelect={(i) => update({ from: numberBases[i] })}
              />
              <ArrowRight size={16} />
              <Choice
                name="目标进制"
                choices={choices}
                value={numberBases.indexOf(draft.to)}
                onSelect={(i) => update({ to: numberBases[i] })}
              />
            </>
          )}
          {!isFormat &&
            actions &&
            (actions.length === 2 || id === 'url' ? (
              <div className="segment">
                {actions.map((name, i) => (
                  <button key={name} aria-pressed={mode === i} onClick={() => changeMode(i)}>
                    {name}
                  </button>
                ))}
              </div>
            ) : (
              <Choice name={id === 'sql' ? 'SQL 方言' : '处理方式'} choices={actions} value={mode} onSelect={changeMode} />
            ))}
          <button
            className="primary"
            disabled={!input}
            onClick={() => run(isFormat ? 0 : mode)}
            title={mod + ' Enter'}
          >
            {actionIcon}
            {executable}
            <kbd>{mod} ↵</kbd>
          </button>
        </div>
      </div>
      <Panes
        left={
          <div className="pane input-pane">
            <div className="bar">
              <strong>输入</strong>
              <button className="sample" onClick={sampleData}>
                示例
              </button>
              <div className="spacer" />
              <IconButton label={'打开文件 (' + mod + ' O)'} icon={FolderOpen} run={openFile} />
              <IconButton label="粘贴" icon={ClipboardPaste} run={paste} />
              <IconButton
                label="清空输入"
                icon={Trash2}
                run={() => confirmReplace(clear)}
                disabled={!input}
              />
            </div>
            {find.bar}
            <TextPages value={input} name="输入" jump={find.match ?? jump ?? history.caret}
              onChange={history.change}>
              {(part, replace, start) => (
                <Editor
                  value={part}
                  managed={history.managed}
                  nativeHistory={history.nativeHistory}
                  command={history.managed ? undefined : history.codeCommand}
                  onPasteDocument={pasteDocument}
                  file={large ? undefined : { input, filename, openedFilename: draft.openedFilename, touched: draft.touched }}
                  restoreFile={applyEdit}
                  onReplaceSelection={props.tab.treeFolds ? () => props.updateTree({ treeFolds: undefined }) : undefined}
                  match={find.match}
                  caret={history.caret}
                  start={start}
                  errorAt={localOffset(part, start, errorAt)}
                  jump={jump}
                  language={isFormat || id === 'sql' ? id : id === 'csv' && mode === 1 ? 'json' : undefined}
                  sqlMode={id === 'sql' ? mode : undefined}
                  indent={indent}
                  wrap={wrap}
                  onChange={replace}
                  onCursor={(line, col, offset) => {
                    cursorOffset.current = start + offset
                    setCursor([line, col])
                  }}
                />
              )}
            </TextPages>
            <div className="pane-footer">
              <span>
                {large && '段内'}行 {cursor[0]}，列 {cursor[1]}
              </span>
              <div className="spacer" />
              <span>{inputSize}</span>
              <div className="divider" />
              <button
                className="foot-toggle"
                aria-pressed={wrap}
                onClick={toggleWrap}
                title="切换自动换行"
              >
                <WrapText size={15} />
                自动换行
              </button>
            </div>
          </div>
        }
        right={
          <div className="pane output-pane">
            <div className="bar">
              <strong>输出</strong>
              {isFormat && (
                <div className="segment">
                  <button aria-pressed={!tree || treeLimited || plainResult} onClick={() => setTree(false)}>
                    <Code2 size={15} />
                    代码
                  </button>
                  <button
                    aria-pressed={tree && !treeLimited && !plainResult}
                    disabled={treeLimited || plainResult}
                    title={treeLimited ? '大文件仅支持分段代码视图' : plainResult ? '还原结果为普通文本' : undefined}
                    onClick={() => setTree(true)}
                  >
                    <ListTree size={15} />
                    树形
                  </button>
                </div>
              )}
              <div className="spacer" />
              {hasFlip && (
                <IconButton
                  label="交换输入与输出"
                  icon={ArrowLeftRight}
                  run={swap}
                  disabled={unavailable}
                />
              )}
              <IconButton label="复制结果" icon={Copy} run={() => copy(output)} disabled={unavailable} />
              <IconButton label="保存结果" icon={Download} run={save} disabled={unavailable} />
              <div className="divider" />
              <Popover
                label="发送到"
                disabled={unavailable}
                className="transfer"
                trigger={
                  <>
                    <ArrowRightFromLine size={15} />
                    <span>发送到</span>
                    <ChevronDown size={13} />
                  </>
                }
              >
                {sortedTargets.map((target) =>
                  target === 'md' && props.documents.length ? (
                    props.documents.map((doc) => (
                      <button
                        key={doc.key}
                        onClick={() => send('md', output, outputLang || '', doc.key)}
                      >
                        <ToolIcon id="md" size={16} />
                        <span title={doc.name}>
                          插入 {doc.name === tools.md.name ? 'Markdown' : doc.name}
                        </span>
                      </button>
                    ))
                  ) : (
                    <button key={target} onClick={() => send(target, output, outputLang || '')}>
                      <ToolIcon id={target} size={16} />
                      {target === 'md' ? '插入 Markdown' : tools[target].name}
                    </button>
                  ),
                )}
              </Popover>
            </div>
            {id === 'json' && <JsonTrail steps={jsonSteps} revisit={path => {
              run(jsonModes.findIndex(step => step === (path.at(-1) ?? '格式化')), path)
            }} />}
            {error ? (
              <div className="error">
                <AlertCircle size={18} />
                {error}
                {errorAt !== undefined && (
                  <button className="locate-error" onClick={() => setJump({ offset: errorAt })}>
                    <LocateFixed size={15} />定位错误
                  </button>
                )}
              </div>
            ) : tree && !treeLimited && !plainResult && output ? (
              <Tree source={treeSource} language={id} copy={copy}
                treeFolds={props.tab.treeFolds}
                onTreeFolds={isFormat ? treeFolds => props.updateTree({ treeFolds }) : undefined}
                onOpenJson={unavailable ? undefined : props.openJson}
                originalJson={editableTree ? input : undefined}
                onEditJson={editableTree ? history.change : undefined} />
            ) : (
              <TextPages value={output} name="输出">
                {(part) => (
                  <Editor readOnly value={part} language={outputLang} indent={indent} wrap={wrap}
                    sqlMode={id === 'sql' ? mode : undefined} />
                )}
              </TextPages>
            )}
            <div className="pane-footer">
              {readingPaste ? <span role="status">正在识别粘贴内容…</span> : busy && worker ? (
                <span className="worker-status" role="status">
                  <LoaderCircle size={14} /> 后台处理中
                  <button onClick={() => task.current?.abort()}>取消</button>
                </span>
              ) : error ? (
                <span className="failed">请检查输入</span>
              ) : (
                output && (
                  <span className="valid">
                    <CircleCheck size={14} />
                    {isFormat && !plainResult ? '有效的 ' + id.toUpperCase() : '处理成功'}
                  </span>
                )
              )}
              <div className="spacer" />
              <span>{outputLines} 行</span>
              <div className="divider" />
              <span>{outputSize}</span>
            </div>
          </div>
        }
      />
      {comparing && <EditorCompare input={input} result={unavailable ? undefined : output} steps={jsonSteps}
        autoDetectPaste={props.autoDetectPaste}
        step={id === 'csv' ? '转 CSV' : jsonModes[mode]} indent={indent} close={() => setComparing(false)} copy={copy} />}
    </>
  )
}
