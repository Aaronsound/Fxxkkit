import { useContext, useLayoutEffect, useMemo, useRef, type RefObject } from 'react'
import { Annotation, EditorState, Compartment, StateEffect, StateField, Transaction } from '@codemirror/state'
import {
  EditorView,
  drawSelection,
  keymap,
  highlightWhitespace,
  highlightSpecialChars,
  lineNumbers,
  placeholder,
  ViewPlugin,
  Decoration,
  type DecorationSet,
  type ViewUpdate,
} from '@codemirror/view'
import {
  HighlightStyle,
  syntaxHighlighting,
  foldGutter,
  foldKeymap,
  bracketMatching,
  indentUnit,
} from '@codemirror/language'
import {
  defaultKeymap,
  history,
  historyKeymap,
  indentWithTab,
  invertedEffects,
  isolateHistory,
  redo,
  undo,
  undoDepth,
} from '@codemirror/commands'
import { rememberPage, ShowWhitespace, type Match } from './TextTools'
import { isLargeText } from './background'
import { PageEditorContext } from './TextPages'
import { fileOffset } from './textLines'
import { useHistoryCommands, type EditContext, type Fields, type NativeUndo } from './useTextHistory'
import { localOffset, type Jump } from './errorLocation'
import { openSearchPanel, searchKeymap } from '@codemirror/search'
import { json } from '@codemirror/lang-json'
import { xml } from '@codemirror/lang-xml'
import { MSSQL, MySQL, PostgreSQL, StandardSQL } from '@codemirror/lang-sql'
import { highlightTree, tagHighlighter, tags } from '@lezer/highlight'

const colors = [
  { tag: [tags.propertyName, tags.tagName, tags.attributeName, tags.keyword], class: 'syntax-key' },
  { tag: [tags.string, tags.attributeValue], class: 'syntax-string' },
  { tag: tags.number, class: 'syntax-num' },
  { tag: [tags.bool, tags.null, tags.processingInstruction, tags.typeName], class: 'syntax-value' },
  { tag: tags.comment, class: 'muted' },
]
const highlighting = HighlightStyle.define(colors.map(rule => ({ tag: rule.tag, color: 'var(--' + rule.class + ')' })))
const sqlDialects = [StandardSQL, MySQL, PostgreSQL, MSSQL]
const sqlColors = tagHighlighter(colors)

// Keep quick previews selectable as plain text. Use the same grammar and
// theme as the editor without mounting CodeMirror in a second pane.
export function SqlPreview({ text, mode }: { text: string; mode: number }) {
  return useMemo(() => {
    if (text.length > 16384) return text
    const parts = []
    let i = 0
    const dialect = sqlDialects[mode] ?? StandardSQL
    highlightTree(dialect.language.parser.parse(text), sqlColors, (from, to, color) => {
      parts.push(text.slice(i, from), <span key={from} style={{ color: 'var(--' + color + ')' }}>{text.slice(from, to)}</span>)
      i = to
    })
    parts.push(text.slice(i))
    return parts
  }, [text, mode])
}

const guide = Decoration.mark({ class: 'indent-guide' })
function guides(view: EditorView) {
  const ranges = []
  for (const { from, to } of view.visibleRanges) {
    let pos = from
    while (pos < to) {
      const line = view.state.doc.lineAt(pos)
      const leading = /^[ \t]+/.exec(line.text)?.[0]
      if (leading && line.from >= from) ranges.push(guide.range(line.from, line.from + leading.length))
      pos = line.to + 1
    }
  }
  return Decoration.set(ranges)
}
const indentGuides = ViewPlugin.fromClass(
  class {
    decorations: DecorationSet
    constructor(view: EditorView) {
      this.decorations = guides(view)
    }
    update(update: ViewUpdate) {
      if (update.docChanged || update.viewportChanged) this.decorations = guides(update.view)
    }
  },
  { decorations: (v) => v.decorations },
)

type FileState = Fields & { input: string }
const fileEdit = StateEffect.define<{ before: FileState; after: FileState }>()
const fileHistory = invertedEffects.of(tr => tr.effects.flatMap(effect =>
  effect.is(fileEdit) ? [fileEdit.of({ before: effect.value.after, after: effect.value.before })] : []))

// CodeMirror only stores logical lines. Keep one character per break on
// the visible page (D = CRLF) and share it across ordinary character edits.
function endings(text: string) {
  return text.replace(/[^\r\n]+|\r\n/g, token => token === '\r\n' ? 'D' : '')
}
const setEndings = StateEffect.define<string>()
const lineMap = StateField.define<string>({
  create: () => '',
  update(old, tr) {
    if (!tr.docChanged) return old
    // A grouped undo lists effects newest first. The earliest saved state wins.
    const saved = tr.effects.filter(effect => effect.is(setEndings)).at(-1)
    if (saved) return saved.value
    const file = tr.effects.find(effect => effect.is(fileEdit))
    if (file) return endings(file.value.after.input)
    const doc = tr.startState.doc
    let previous = 0, next = ''
    tr.changes.iterChanges((from, to, _a, _b, insert) => {
      if (from === to && insert.lines === 1) return
      const start = doc.lineAt(from).number - 1, end = doc.lineAt(to).number - 1
      if (start === end && insert.lines === 1) return
      next += old.slice(previous, start) + (old[0] ?? '\n').repeat(insert.lines - 1)
      previous = end
    })
    return next + old.slice(previous)
  },
})
const lineHistory = invertedEffects.of(tr => {
  if (!tr.docChanged || (tr.startState.doc.lines === 1 && tr.newDoc.lines === 1)) return []
  return [setEndings.of(tr.startState.field(lineMap))]
})

function sourceText(state: EditorState) {
  const breaks = state.field(lineMap)
  if (!/[D\r]/.test(breaks)) return state.doc.toString()
  if (!/[\r\n]/.test(breaks)) return state.doc.sliceString(0, undefined, '\r\n')
  let index = 0
  return state.doc.toString().replace(/\n/g, () => {
    const end = breaks[index++]
    return end === 'D' ? '\r\n' : end
  })
}

// A detached state keeps CodeMirror's grouping, file effects and original
// line endings, without keeping the view or replaying edits in the UI.
function previousEdits(state: EditorState): NativeUndo<Fields> {
  state = state.update({ effects: StateEffect.reconfigure.of([history(), lineMap, lineHistory, fileHistory]) }).state
  return current => {
    let step: ReturnType<NativeUndo<Fields>>
    undo({ state, dispatch(tr) {
      const file = tr.effects.find(effect => effect.is(fileEdit))?.value
      const { input: _before, ...before } = file?.after ?? {}
      const { input: _after, ...after } = file?.before ?? {}
      const text = sourceText(tr.state)
      step = { text, context: {
        before: { offset: fileOffset(text, tr.state.selection.main.head), fields: before },
        after: { offset: fileOffset(current, state.selection.main.head), fields: after },
      } }
      state = tr.state
    } })
    return step
  }
}

type EditorProps = {
  value: string
  language?: string
  sqlMode?: number
  readOnly?: boolean
  wrap: boolean
  indent: string
  errorAt?: number
  jump?: { offset: number }
  start?: number
  match?: Match
  caret?: Jump
  managed?: boolean
  nativeHistory?: RefObject<(() => NativeUndo<Fields> | undefined) | undefined>
  file?: FileState
  onPasteDocument?: (text: string) => boolean
  onReplaceSelection?: () => void
  command?: EditContext<Fields>
  restoreFile?: (file: FileState) => void
  onChange?: (value: string, typing?: boolean) => void
  onCursor?: (line: number, col: number, offset: number) => void
}

// Workspace owns Mod-Enter. CodeMirror's default binding inserts a blank line.
const editorKeys = defaultKeymap.filter(({ key }) => key !== 'Mod-Enter')
const syncFromProps = Annotation.define<boolean>()

export function Editor(props: EditorProps) {
  const host = useRef<HTMLDivElement>(null)
  const ref = useRef<EditorView>(null)
  const beforeChange = useRef<EditorState>(null)
  const pageEditor = useContext(PageEditorContext)
  useLayoutEffect(() => {
    if (!pageEditor || props.readOnly) return
    pageEditor.current = {
      read: () => ref.current?.hasFocus ? ref.current.state.selection.main : undefined,
      restore({ anchor, head }) {
        const view = ref.current
        if (!view) return
        view.dispatch({ selection: { anchor, head }, scrollIntoView: true })
        view.focus()
      },
    }
    return () => { pageEditor.current = null }
  }, [pageEditor, props.readOnly])
  const latest = useRef(props)
  latest.current = props
  const whitespace = useContext(ShowWhitespace)
  const markers = useMemo(() => new Compartment(), [])
  const wrap = useMemo(() => new Compartment(), [])
  const marker = useMemo(() => new Compartment(), [])
  const found = useMemo(() => new Compartment(), [])
  const spacing = useMemo(() => new Compartment(), [])
  const syntax = useMemo(() => new Compartment(), [])
  const { language, readOnly = false, indent, value, managed, match, caret, start = 0 } = props
  const foldable = readOnly && !!language
  useLayoutEffect(() => {
    const history = props.nativeHistory
    if (managed || !history) return
    history.current = () => {
      // A paste may already have entered the view. The document history
      // owns this change, so take the native state just before the paste.
      const state = beforeChange.current ?? ref.current?.state
      return state && undoDepth(state) ? previousEdits(state) : undefined
    }
    return () => { history.current = undefined }
  }, [managed, props.nativeHistory])
  // Also handle an undo from the tree or desktop Edit menu, without requiring
  // an extra click on the source after editing a node.
  useHistoryCommands(!readOnly && !managed, (forward) => {
    if (ref.current) (forward ? redo : undo)(ref.current)
  })
  // CodeMirror stores normalized lines. Keep the source string for byte-sensitive tools.
  const source = useRef(value)
  const previousCommand = useRef(props.command)
  function reportCursor(state: EditorState) {
    if (!latest.current.onCursor) return
    const pos = state.selection.main.head
    const line = state.doc.lineAt(pos)
    // The CodeMirror document uses one code unit per line break. The stored
    // source and TextPages navigation use the original (possibly CRLF) length.
    const offset = fileOffset(source.current, pos)
    latest.current.onCursor(line.number, pos - line.from + 1, offset)
  }
  const extensions = useMemo(
    () => [
      lineNumbers(),
      markers.of([]),
      EditorState.phrases.of({
        Find: '查找内容', Replace: '替换为', next: '下一处', previous: '上一处', all: '全选',
        'match case': '区分大小写', regexp: '正则', 'by word': '全词', close: '关闭查找',
        replace: '替换', 'replace all': '全部替换',
      }),
      managed ? [] : keymap.of([{ key: 'Mod-Shift-h', run: openSearchPanel }, { key: 'Ctrl-h', run: openSearchPanel }]),
      marker.of([]),
      found.of([]),
      drawSelection(),
      readOnly ? [] : lineMap.init(() => endings(latest.current.value)),
      managed || readOnly ? [] : [history(), fileHistory, lineHistory],
      bracketMatching(),
      keymap.of([...editorKeys, ...foldKeymap, ...(managed ? [] : [...historyKeymap, ...searchKeymap]), indentWithTab]),
      syntaxHighlighting(highlighting),
      syntax.of([]),
      foldable
        ? [
            foldGutter({
              markerDOM(open) {
                const element = document.createElement('span')
                element.className = open ? 'fold-arrow open' : 'fold-arrow'
                return element
              },
            }),
            indentGuides,
          ]
        : [],
      EditorState.readOnly.of(readOnly),
      EditorState.tabSize.of(4),
      spacing.of(indentUnit.of(latest.current.indent)),
      wrap.of(latest.current.wrap ? EditorView.lineWrapping : []),
      EditorView.contentAttributes.of({
        'aria-label': readOnly ? '输出结果' : '输入文本',
        spellcheck: 'false',
      }),
      placeholder(readOnly ? '等待输入…' : '在此输入、粘贴或拖入文件…'),
      // CodeMirror normalizes pasted breaks. A whole-document paste must use
      // the clipboard's original text, including when only the endings change.
      EditorView.domEventHandlers({
        paste(event, view) {
          const before = latest.current.file
          const { selection, doc } = view.state
          if (readOnly || selection.ranges.length !== 1) return false
          const text = event.clipboardData?.getData('text/plain')
          if (!text) return false
          const { from, to } = selection.main
          if (!before || from || to !== doc.length) {
            if (!/[\r\n]/.test(text)) return false
            const old = view.state.field(lineMap)
            const insert = view.state.toText(text)
            const breaks = old.slice(0, doc.lineAt(from).number - 1) + endings(text) + old.slice(doc.lineAt(to).number - 1)
            view.dispatch({
              changes: { from, to, insert }, selection: { anchor: from + insert.length },
              effects: setEndings.of(breaks), userEvent: 'input.paste', scrollIntoView: true,
            })
            return true
          }
          if (latest.current.onPasteDocument?.(text)) return true
          if (!text.includes('\r') && !before.input.includes('\r')) return false
          // After undoing a large paste, even the smaller source still
          // belongs to the same history as its segmented counterpart.
          if (managed || isLargeText(text)) {
            latest.current.onChange?.(text, false)
          } else {
            const insert = view.state.toText(text)
            view.dispatch({
              changes: { from: 0, to: doc.length, insert },
              selection: { anchor: insert.length },
              effects: fileEdit.of({ before, after: { ...before, input: text, touched: true } }),
              annotations: isolateHistory.of('full'),
              userEvent: 'input.paste',
              scrollIntoView: true,
            })
          }
          return true
        },
      }),
      EditorView.updateListener.of((update) => {
        if (
          update.docChanged &&
          !readOnly &&
          !update.transactions.some((t) => t.annotation(syncFromProps))
        ) {
          const file = update.transactions.flatMap(tr => tr.effects).find(effect => effect.is(fileEdit))
          if (file) {
            const saved = file.value.after
            source.current = saved.input
            latest.current.restoreFile?.(saved)
          } else {
            const text = sourceText(update.state)
            source.current = text
            if (text !== latest.current.value) {
              // A page selection does not replace the rest of a segmented file.
              const { doc, selection } = update.startState
              if (latest.current.file && doc.length && selection.main.from === 0 && selection.main.to === doc.length)
                latest.current.onReplaceSelection?.()
              beforeChange.current = update.startState
              try {
                latest.current.onChange?.(text,
                  update.transactions.some((t) => t.isUserEvent('input.type') || t.isUserEvent('delete')))
              } finally {
                beforeChange.current = null
              }
            }
          }
        }
        if (update.selectionSet || update.docChanged) reportCursor(update.state)
      }),
    ],
    [syntax, foldable, readOnly, spacing, wrap, marker, markers, managed, found],
  )
  // Activity suspends layout effects. Keep the immutable state while releasing the DOM view.
  const snapshot = useRef<{
    state: EditorState
    scrollTo: ReturnType<EditorView['scrollSnapshot']>
    extensions: typeof extensions
    value: string
  } | null>(null)
  useLayoutEffect(() => {
    const previous = snapshot.current?.extensions === extensions ? snapshot.current : null
    if (!previous) {
      source.current = latest.current.value
    }
    const view = new EditorView({
      parent: host.current!,
      doc: latest.current.value,
      extensions,
      state: previous?.state,
      scrollTo: previous?.value === latest.current.value ? previous.scrollTo : undefined,
    })
    snapshot.current = null
    ref.current = view
    reportCursor(view.state)
    return () => {
      snapshot.current = {
        state: view.state,
        scrollTo: view.scrollSnapshot(),
        extensions,
        value: source.current,
      }
      view.destroy()
      ref.current = null
    }
  }, [extensions, readOnly])
  useLayoutEffect(() => rememberPage(ref.current!.contentDOM, value), [extensions, readOnly, value])

  // CSV swaps change the source language. Retain the editor and its undo stack.
  useLayoutEffect(() => {
    ref.current!.dispatch({
      effects: syntax.reconfigure(language === 'json' ? json() : language === 'xml' ? xml() :
        language === 'sql' ? (sqlDialects[props.sqlMode ?? 0] ?? StandardSQL).extension : []),
    })
  }, [language, props.sqlMode, syntax, extensions])

  useLayoutEffect(() => {
    const view = ref.current!
    const command = previousCommand.current !== props.command ? props.command : undefined
    previousCommand.current = props.command
    if (source.current !== value || command) {
      const before = source.current
      source.current = value
      view.dispatch({
        changes: { from: 0, to: view.state.doc.length, insert: value },
        // Even identical text can have a new conversion direction after a swap.
        effects: command ? fileEdit.of({
          before: { input: before, ...command.before.fields },
          after: { input: value, ...command.after.fields },
        }) : readOnly ? [] : setEndings.of(endings(value)),
        // Undoing the first typed character must not undo the file load or a paste as well.
        annotations: [
          Transaction.addToHistory.of(!readOnly),
          syncFromProps.of(true),
          isolateHistory.of('full'),
        ],
        selection: { anchor: 0 },
      })
    }
  }, [value, readOnly, props.command])
  useLayoutEffect(() => {
    ref.current!.dispatch({
      effects: [
        markers.reconfigure(whitespace ? [highlightWhitespace(), highlightSpecialChars()] : []),
        wrap.reconfigure(props.wrap ? EditorView.lineWrapping : []),
        spacing.reconfigure(indentUnit.of(indent)),
      ],
    })
  }, [props.wrap, indent, spacing, wrap, markers, whitespace])
  useLayoutEffect(() => {
    const view = ref.current!
    const pos = props.errorAt
    if (readOnly) return
    const line = pos !== undefined && pos <= view.state.doc.length ? view.state.doc.lineAt(pos) : null
    const decorations = line ? Decoration.set([
      Decoration.line({ class: 'cm-invalid-line' }).range(line.from),
    ]) : Decoration.none
    view.dispatch({ effects: marker.reconfigure(EditorView.decorations.of(decorations)) })
    if (line && props.jump && pos !== undefined) {
      view.dispatch({ selection: { anchor: pos }, effects: EditorView.scrollIntoView(pos, { y: 'center' }) })
      view.focus()
    }
  }, [props.errorAt, props.jump, value, marker, readOnly])
  useLayoutEffect(() => {
    const view = ref.current!
    if (!managed) return
    const at = localOffset(value, start, (match ?? caret)?.offset)
    const end = at !== undefined && match ? localOffset(value, start,
      Math.min(start + value.length, match.offset + match.length)) ?? 0 : 0
    const marks = at !== undefined && at < end
      ? Decoration.set([Decoration.mark({ class: 'cm-full-match' }).range(at, end)])
      : Decoration.none
    const effects = [found.reconfigure(EditorView.decorations.of(marks))]
    if (at !== undefined) effects.push(EditorView.scrollIntoView(at, { y: 'center' }))
    view.dispatch({ effects, selection: at !== undefined && !match ? { anchor: at } : undefined })
  }, [managed, match, caret, start, value, found, extensions])
  return (
    <div
      className="editor"
      ref={host}
      style={{ '--tab-size': (indent === '\t' ? 4 : indent.length) + 'ch' } as React.CSSProperties}
    />
  )
}

export { Tree } from './Tree'
