import { useContext, useLayoutEffect, useMemo, useRef } from 'react'
import { Annotation, EditorState, Compartment, StateEffect, Transaction } from '@codemirror/state'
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
} from '@codemirror/commands'
import { ShowWhitespace, type Match } from './TextTools'
import type { Draft } from './catalog'
import { useHistoryCommands } from './useTextHistory'
import { localOffset, type Jump } from './errorLocation'
import { openSearchPanel, searchKeymap } from '@codemirror/search'
import { json } from '@codemirror/lang-json'
import { xml } from '@codemirror/lang-xml'
import { tags } from '@lezer/highlight'

const highlighting = HighlightStyle.define([
  { tag: [tags.propertyName, tags.tagName, tags.attributeName], color: 'var(--syntax-key)' },
  { tag: [tags.string, tags.attributeValue], color: 'var(--syntax-string)' },
  { tag: tags.number, color: 'var(--syntax-num)' },
  { tag: [tags.bool, tags.null, tags.processingInstruction], color: 'var(--syntax-value)' },
  { tag: tags.comment, color: 'var(--muted)' },
])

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

type FileState = Pick<Draft, 'input' | 'filename' | 'openedFilename' | 'touched'>
const clearFile = StateEffect.define<{ before: FileState; after: FileState }>()
const fileHistory = invertedEffects.of(tr => tr.effects.flatMap(effect =>
  effect.is(clearFile) ? [clearFile.of({ before: effect.value.after, after: effect.value.before })] : []))

type EditorProps = {
  value: string
  language?: string
  readOnly?: boolean
  wrap: boolean
  indent: string
  errorAt?: number
  jump?: { offset: number }
  start?: number
  match?: Match
  caret?: Jump
  managed?: boolean
  file?: FileState
  restoreFile?: (file: FileState) => void
  onChange?: (value: string, typing?: boolean) => void
  onCursor?: (line: number, col: number, offset: number) => void
}

// Workspace owns Mod-Enter. CodeMirror's default binding inserts a blank line.
const editorKeys = defaultKeymap.filter(({ key }) => key !== 'Mod-Enter')
const syncFromProps = Annotation.define<boolean>()
function firstLineEnd(text: string) {
  return /\r\n?|\n/.exec(text)?.[0] ?? '\n'
}

export function Editor(props: EditorProps) {
  const host = useRef<HTMLDivElement>(null)
  const ref = useRef<EditorView>(null)
  const latest = useRef(props)
  latest.current = props
  const whitespace = useContext(ShowWhitespace)
  const markers = useMemo(() => new Compartment(), [])
  const wrap = useMemo(() => new Compartment(), [])
  const marker = useMemo(() => new Compartment(), [])
  const found = useMemo(() => new Compartment(), [])
  const spacing = useMemo(() => new Compartment(), [])
  const { language, readOnly = false, indent, value, managed, match, caret, start = 0 } = props
  // Also handle an undo from the tree or desktop Edit menu, without requiring
  // an extra click on the source after editing a node.
  useHistoryCommands(!readOnly && !managed, (forward) => {
    if (ref.current) (forward ? redo : undo)(ref.current)
  })
  // CodeMirror stores normalized lines. Keep the source string for byte-sensitive tools.
  const source = useRef(value)
  const lineEnd = useRef('\n')
  const previousFile = useRef(props.file)
  function reportCursor(state: EditorState) {
    if (!latest.current.onCursor) return
    const pos = state.selection.main.head
    const line = state.doc.lineAt(pos)
    // The CodeMirror document uses one code unit per line break. The stored
    // source and TextPages navigation use the original (possibly CRLF) length.
    const offset = pos + (line.number - 1) * (lineEnd.current.length - 1)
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
      managed ? [] : [history(), fileHistory],
      bracketMatching(),
      keymap.of([...editorKeys, ...foldKeymap, ...(managed ? [] : [...historyKeymap, ...searchKeymap]), indentWithTab]),
      syntaxHighlighting(highlighting),
      language === 'json' ? json() : language === 'xml' ? xml() : [],
      language && readOnly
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
      EditorView.updateListener.of((update) => {
        if (
          update.docChanged &&
          !readOnly &&
          !update.transactions.some((t) => t.annotation(syncFromProps))
        ) {
          const file = update.transactions.flatMap(tr => tr.effects).find(effect => effect.is(clearFile))
          if (file) {
            const saved = file.value.after
            source.current = saved.input
            lineEnd.current = firstLineEnd(saved.input)
            latest.current.restoreFile?.(saved)
          } else {
            const text = update.state.doc.sliceString(0, undefined, lineEnd.current)
            source.current = text
            if (text !== latest.current.value) latest.current.onChange?.(text,
              update.transactions.some((t) => t.isUserEvent('input.type') || t.isUserEvent('delete')))
          }
        }
        if (update.selectionSet || update.docChanged) reportCursor(update.state)
      }),
    ],
    [language, readOnly, spacing, wrap, marker, markers, managed, found],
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
      if (!readOnly) lineEnd.current = firstLineEnd(source.current)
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

  useLayoutEffect(() => {
    const view = ref.current!
    const before = previousFile.current
    previousFile.current = props.file
    if (source.current !== value) {
      source.current = value
      if (!readOnly) lineEnd.current = firstLineEnd(value)
      view.dispatch({
        changes: { from: 0, to: view.state.doc.length, insert: value },
        // A toolbar clear is an external change. Attach its file state to
        // CodeMirror's own undo step, retaining the original line endings.
        effects: !value && before && props.file ? clearFile.of({ before, after: props.file }) : [],
        // Undoing the first typed character must not undo the file load or a paste as well.
        annotations: [
          Transaction.addToHistory.of(!readOnly),
          syncFromProps.of(true),
          isolateHistory.of('full'),
        ],
        selection: { anchor: 0 },
      })
    }
  }, [value, readOnly, props.file])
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
