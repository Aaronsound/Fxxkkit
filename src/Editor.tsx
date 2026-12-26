import { memo, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { Annotation, EditorState, Compartment, Transaction } from '@codemirror/state'
import {
  EditorView,
  drawSelection,
  keymap,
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
  isolateHistory,
} from '@codemirror/commands'
import { searchKeymap } from '@codemirror/search'
import { json } from '@codemirror/lang-json'
import { xml } from '@codemirror/lang-xml'
import { tags } from '@lezer/highlight'
import { parser } from '@lezer/json'
import type { SyntaxNode } from '@lezer/common'
import { propertyPath } from './jsonCompare'
import { Copy, Braces } from 'lucide-react'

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

type EditorProps = {
  value: string
  language?: string
  readOnly?: boolean
  wrap: boolean
  indent: string
  onChange?: (value: string) => void
  onCursor?: (line: number, col: number) => void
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
  const wrap = useMemo(() => new Compartment(), [])
  const spacing = useMemo(() => new Compartment(), [])
  const { language, readOnly = false, indent, value } = props
  // CodeMirror stores normalized lines. Keep the source string for byte-sensitive tools.
  const source = useRef(value)
  const lineEnd = useRef('\n')
  const extensions = useMemo(
    () => [
      lineNumbers(),
      drawSelection(),
      history(),
      bracketMatching(),
      keymap.of([...editorKeys, ...historyKeymap, ...foldKeymap, ...searchKeymap, indentWithTab]),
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
          const text = update.state.doc.sliceString(0, undefined, lineEnd.current)
          source.current = text
          if (text !== latest.current.value) latest.current.onChange?.(text)
        }
        if (update.selectionSet || update.docChanged) {
          const pos = update.state.selection.main.head
          const line = update.state.doc.lineAt(pos)
          latest.current.onCursor?.(line.number, pos - line.from + 1)
        }
      }),
    ],
    [language, readOnly, spacing, wrap],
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
    if (source.current !== value) {
      source.current = value
      if (!readOnly) lineEnd.current = firstLineEnd(value)
      view.dispatch({
        changes: { from: 0, to: view.state.doc.length, insert: value },
        // Undoing the first typed character must not undo the file load or a paste as well.
        annotations: [
          Transaction.addToHistory.of(!readOnly),
          syncFromProps.of(true),
          isolateHistory.of('full'),
        ],
        selection: { anchor: 0 },
      })
    }
  }, [value, readOnly])
  useLayoutEffect(() => {
    ref.current!.dispatch({
      effects: [
        wrap.reconfigure(props.wrap ? EditorView.lineWrapping : []),
        spacing.reconfigure(indentUnit.of(indent)),
      ],
    })
  }, [props.wrap, indent, spacing, wrap])
  return (
    <div
      className="editor"
      ref={host}
      style={{ '--tab-size': (indent === '\t' ? 4 : indent.length) + 'ch' } as React.CSSProperties}
    />
  )
}

type Branch = { name: string; type: string; value: string; children?: Branch[]; path?: string; node?: SyntaxNode }
function jsonBranch(text: string, node: SyntaxNode, name: string, path = '$'): Branch {
  const type = node.name
  if (type !== 'Object' && type !== 'Array') return { name, type, value: text.slice(node.from, node.to), path, node }
  const children: Branch[] = []
  for (let child = node.firstChild; child; child = child.nextSibling) {
    if (child.name === 'Property') {
      const key = child.firstChild!
      const label = text.slice(key.from + 1, key.to - 1)
      children.push(jsonBranch(text, child.lastChild!, label, path + propertyPath(JSON.parse('"' + label + '"'))))
    } else if (type === 'Array' && !['[', ']', ','].includes(child.name)) {
      const index = '[' + children.length + ']'
      children.push(jsonBranch(text, child, index, path + index))
    }
  }
  const value = type === 'Object' ? '{' + children.length + '}' : '[' + children.length + ']'
  return { name, type, value, children, path, node }
}
function xmlBranch(el: Element): Branch {
  const children: Branch[] = Array.from(el.attributes, (a) => ({
    name: '@' + a.name,
    type: 'String',
    value: a.value,
  }))
  for (const child of el.childNodes) {
    if (child instanceof Element) children.push(xmlBranch(child))
    else if (child.textContent?.trim())
      children.push({ name: child.nodeName, type: 'String', value: child.textContent.trim() })
  }
  if (children.length === 1 && children[0].name === '#text') return { ...children[0], name: el.tagName }
  return { name: el.tagName, type: 'Object', value: '{' + children.length + '}', children }
}
// Render a short index for large collections. Closed branches don't mount their descendants.
const groupSize = 100
function branches(children: Branch[], array: boolean) {
  if (children.length <= groupSize) return children
  const groups: Branch[] = []
  for (let start = 0; start < children.length; start += groupSize) {
    const end = Math.min(start + groupSize, children.length)
    if (end - start === 1) {
      groups.push(children[start])
      break
    }
    groups.push({
      name: array ? '[' + start + ' … ' + (end - 1) + ']' : '第 ' + (start + 1) + '–' + end + ' 项',
      type: 'Range',
      value: '',
      children: children.slice(start, end),
    })
  }
  return groups
}
type PickNode = (item: Branch, target: HTMLElement) => void
function BranchRow({ item, depth, expanded, pick }: { item: Branch; depth: number; expanded: boolean; pick: PickNode }) {
  const [open, setOpen] = useState(expanded)
  const content = (
    <>
      <b>{item.name}</b>
      <span className={'tree-' + item.type}>{item.value}</span>
    </>
  )
  const label = item.path ? (
    <button className="node-label" title="复制路径或字段值" onClick={(event) => {
      event.preventDefault()
      pick(item, event.currentTarget)
    }}>{content}</button>
  ) : content
  if (!item.children?.length) return <div className="leaf">{label}</div>
  return (
    <details open={open} onToggle={(event) => setOpen(event.currentTarget.open)}>
      <summary>{label}</summary>
      {open && (
        <section>
          {branches(item.children, item.type === 'Array').map((child, i) => (
            <BranchRow
              key={child.type + i}
              item={child}
              pick={pick}
              depth={depth + 1}
              expanded={depth < 3 && (child.type !== 'Range' || i === 0)}
            />
          ))}
        </section>
      )}
    </details>
  )
}

export const Tree = memo(function Tree({ source, language, copy }: { source: string; language: string; copy: (text: string) => void }) {
  const menu = useRef<HTMLDivElement>(null)
  const selected = useRef<Branch | null>(null)
  function pick(item: Branch, target: HTMLElement) {
    const popup = menu.current!
    const rect = target.getBoundingClientRect()
    selected.current = item
    popup.showPopover()
    popup.style.left = Math.max(8, Math.min(rect.left, window.innerWidth - popup.offsetWidth - 8)) + 'px'
    popup.style.top = (rect.bottom + popup.offsetHeight + 8 > window.innerHeight
      ? rect.top - popup.offsetHeight - 4 : rect.bottom + 4) + 'px'
    popup.querySelector('button')?.focus({ preventScroll: true })
  }
  function copyNode(path: boolean) {
    const item = selected.current!
    menu.current?.hidePopover()
    copy(path ? item.path! : source.slice(item.node!.from, item.node!.to))
  }
  useLayoutEffect(() => {
    menu.current?.hidePopover()
    selected.current = null
  }, [source])
  const tree = useMemo(
    () =>
      language === 'xml'
        ? xmlBranch(new DOMParser().parseFromString(source, 'application/xml').documentElement)
        : jsonBranch(source, parser.parse(source).topNode.firstChild!, 'root'),
    [source, language],
  )
  return (
    <div className="tree" onScroll={() => menu.current?.hidePopover()}>
      <BranchRow item={tree} depth={0} expanded pick={pick} />
      {language === 'json' && (
        <div ref={menu} className="menu node-menu" popover="auto">
          <button onClick={() => copyNode(true)}><Braces size={15} />复制 JSONPath</button>
          <button onClick={() => copyNode(false)}><Copy size={15} />复制字段值</button>
        </div>
      )}
    </div>
  )
})
