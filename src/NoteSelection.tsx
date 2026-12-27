import { useLayoutEffect, useState } from 'react'
import { EditorView } from '@codemirror/view'
import { ClipboardPaste, Copy, NotebookPen, Scissors, TextSelect } from 'lucide-react'
import { mod } from './catalog'
import { ContextMenu } from './TabMenu'
import { selectedText } from './TextTools'

type Selection = {
  surface: HTMLElement
  text: string
  editable: boolean
  view?: EditorView
}

function readSelection(target: Element): Selection | undefined {
  if (target.closest('dialog, [inert], [role="dialog"]') || document.querySelector('dialog[open]')) return
  const quick = target.closest('.quick-mode')
  if (quick && (quick.getAttribute('data-active') !== 'true' || quick.querySelector('textarea[inputmode="numeric"]'))) return
  if (!quick && !target.closest('.workspace')) return

  if (target instanceof HTMLTextAreaElement && target.matches('.composer textarea, .md-pane textarea')) {
    const { selectionStart, selectionEnd } = target
    const text = selectedText(target, selectionStart, selectionEnd, () => target.value.slice(selectionStart, selectionEnd))
    return { surface: target, text, editable: !target.readOnly }
  }
  // CodeMirror renders only the visible lines. Read the full selection from its model.
  const editor = target.closest<HTMLElement>('.editor .cm-content')
  const view = editor && EditorView.findFromDOM(editor)
  if (view) {
    const text = view.state.selection.ranges.map(r =>
      selectedText(view.contentDOM, r.from, r.to, () => view.state.sliceDoc(r.from, r.to))).join('\n')
    return { surface: view.contentDOM, text, editable: !view.state.readOnly, view }
  }
  const surface = target.closest<HTMLElement>('.quick-output, .md-render, .tree-details-body, .tree-scroll')
  const range = window.getSelection()
  if (surface && range && !range.isCollapsed && surface.contains(range.anchorNode) &&
      surface.contains(range.focusNode) && range.containsNode(target, true)) {
    return { surface, text: range.toString(), editable: false }
  }
}

type Props = {
  disabled: boolean
  add: (text: string) => Promise<void>
  copy: (text: string) => Promise<boolean>
  notify?: (message: string) => void
}

export default function NoteSelection({ disabled, add, copy, notify }: Props) {
  const [menu, setMenu] = useState<Selection & { x: number; y: number }>()
  useLayoutEffect(() => {
    if (disabled) return setMenu(undefined)
    function open(event: MouseEvent) {
      if (!(event.target instanceof Element)) return
      const selection = readSelection(event.target)
      if (!selection?.text.trim()) return
      event.preventDefault()
      event.stopPropagation()
      setMenu({ ...selection, x: event.clientX, y: event.clientY })
    }
    document.addEventListener('contextmenu', open, true)
    return () => document.removeEventListener('contextmenu', open, true)
  }, [disabled])

  if (!menu || disabled) return null
  const { surface, view, editable, text } = menu
  const dismiss = () => setMenu(undefined)
  function run(action: () => void) {
    dismiss()
    if (!surface.checkVisibility()) return
    if (view) view.focus()
    else surface.focus({ preventScroll: true })
    action()
  }
  function selectAll() {
    if (view) view.dispatch({ selection: { anchor: 0, head: view.state.doc.length } })
    else if (surface instanceof HTMLTextAreaElement) surface.select()
    else window.getSelection()?.selectAllChildren(surface)
  }
  function cut() {
    if (!document.execCommand('cut')) notify?.('请使用 ' + mod + ' X 剪切')
  }
  async function paste() {
    try {
      const value = await navigator.clipboard.readText()
      if (document.activeElement !== surface || readSelection(surface)?.text !== text) return
      if (!value) return notify?.('剪贴板中没有文本')
      // Follow the editor's normal paste path for detection, undo and line endings.
      const clipboardData = new DataTransfer()
      clipboardData.setData('text/plain', value)
      const event = new ClipboardEvent('paste', { clipboardData, bubbles: true, cancelable: true })
      if (surface.dispatchEvent(event) && !document.execCommand('insertText', false, value))
        notify?.('请使用 ' + mod + ' V 粘贴')
    } catch {
      notify?.('请使用 ' + mod + ' V 粘贴')
    }
  }

  const commands = [
    { icon: NotebookPen, label: '添加到随手记', key: '', action: () => add(text) },
    { icon: Copy, label: '复制', key: 'C', action: () => copy(text) },
    ...(editable ? [
      { icon: Scissors, label: '剪切', key: 'X', action: cut },
      { icon: ClipboardPaste, label: '粘贴', key: 'V', action: paste },
    ] : []),
    { icon: TextSelect, label: '全选', key: 'A', action: selectAll },
  ]
  return (
    <ContextMenu x={menu.x} y={menu.y} label="选中文本" dismiss={dismiss}>
      <div onKeyDown={event => {
        if (!(event.metaKey || event.ctrlKey) || event.shiftKey || event.altKey) return
        const command = commands.find(c => c.key && 'Key' + c.key === event.code)
        if (!command) return
        event.preventDefault()
        run(command.action)
      }}>
        {commands.map(({ icon: Icon, label, key, action }) => (
          <button key={label} role="menuitem" tabIndex={-1} onClick={() => run(action)}>
            <Icon size={16} />{label}{key && <kbd aria-hidden="true">{mod} {key}</kbd>}
          </button>
        ))}
      </div>
    </ContextMenu>
  )
}
