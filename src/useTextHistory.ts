import { useLayoutEffect, useRef, useState } from 'react'
import { isLargeText } from './background'
import type { Draft } from './catalog'
import type { Jump } from './errorLocation'
import type { TreeFolds } from './treeView'

// File-level commands may change the filename and editor position as well
// as text. Keep only the fields those commands own, never a whole draft.
export type Fields = Partial<Pick<Draft,
  'filename' | 'openedFilename' | 'touched' | 'revealEnd' | 'mode' | 'from' | 'to' | 'jsonSteps'>> &
  { treeFolds?: TreeFolds }
type Endpoint<T> = { fields?: T; offset: number }
export type EditContext<T> = { before: Endpoint<T>; after: Endpoint<T> }
export type NativeUndo<T> = (current: string) => { text: string; context: EditContext<T> } | undefined

// One history for the document, never one per rendered page. Keep only changed
// spans, with a bounded budget and at least one undo even for a whole-file edit.
type Edit<T = unknown> = { at: number; removed: string; added: string; context?: EditContext<T> }
type Stack<T> = Edit<T>[]
const budget = 8 * 1024 * 1024
function push<T>(stack: Stack<T>, edit: Edit<T>) {
  stack.push(edit)
  let remaining = budget
  for (let i = stack.length - 1; i >= 0; i--) {
    remaining -= stack[i].added.length + stack[i].removed.length
    if (i < stack.length - 1 && (remaining < 0 || stack.length - i > 100)) {
      stack.splice(0, i + 1)
      return true
    }
  }
  return false
}

export type SliceEdit = { start: number; before: string; after: string; typing: boolean }
function difference<T>({ start, before, after }: SliceEdit): Edit<T> {
  let left = 0, a = before.length, b = after.length
  while (left < a && left < b && before[left] === after[left]) left++
  while (a > left && b > left && before[a - 1] === after[b - 1]) { a--; b-- }
  return { at: start + left, removed: before.slice(left, a), added: after.slice(left, b) }
}

function join(previous: Edit, next: Edit) {
  if (!next.removed && previous.at + previous.added.length === next.at) {
    previous.added += next.added
  } else if (!previous.added && !next.added && next.at + next.removed.length === previous.at) {
    previous.at = next.at
    previous.removed = next.removed + previous.removed
  } else if (!previous.added && !next.added && next.at === previous.at) {
    previous.removed += next.removed
  } else return false
  return true
}

function empty<T>() {
  return { past: [] as Stack<T>, future: [] as Stack<T>, typedAt: 0, current: undefined as string | undefined,
    older: undefined as NativeUndo<T> | undefined }
}

// React Activity suspends this listener in hidden windows. Never take over a
// dialog, rename field, search query, or password input's own undo commands.
export function useHistoryCommands(enabled: boolean, run: (redo: boolean) => void) {
  useLayoutEffect(() => {
    if (!enabled) return
    function handle(event: Event) {
      if (event.defaultPrevented || document.querySelector('dialog[open]')) return
      const el = document.activeElement
      if (el?.closest('input,select,[contenteditable=true],textarea') &&
          !el.closest('.input-pane .cm-content,.composer textarea,.md-pane textarea')) return
      let redo = false
      if (event instanceof KeyboardEvent) {
        if (event.isComposing || event.altKey || !(event.ctrlKey || event.metaKey)) return
        if (event.code === 'KeyZ') redo = event.shiftKey
        else if (event.code === 'KeyY' && event.ctrlKey && !event.shiftKey) redo = true
        else return
      } else if (event instanceof InputEvent) {
        if (event.inputType !== 'historyUndo' && event.inputType !== 'historyRedo') return
        redo = event.inputType === 'historyRedo'
      } else redo = event.type === 'fxxkkit-redo'
      event.preventDefault()
      run(redo)
    }
    document.addEventListener('keydown', handle)
    document.addEventListener('beforeinput', handle)
    window.addEventListener('fxxkkit-undo', handle)
    window.addEventListener('fxxkkit-redo', handle)
    return () => {
      document.removeEventListener('keydown', handle)
      document.removeEventListener('beforeinput', handle)
      window.removeEventListener('fxxkkit-undo', handle)
      window.removeEventListener('fxxkkit-redo', handle)
    }
  }, [enabled, run])
}

export function useTextHistory<T = Fields>(value: string, apply: (text: string, fields?: T) => void, options: {
  disabled?: boolean
  code?: boolean
  undoClear?: () => void
  onRestore?: (caret: Jump) => void
} = {}) {
  const ref = useRef(empty<T>())
  const nativeHistory = useRef<(() => NativeUndo<T> | undefined) | undefined>(undefined)
  const [caret, setCaret] = useState<Jump>()
  const [codeCommand, setCodeCommand] = useState<EditContext<T>>()
  const state = ref.current
  // Small, unsegmented code editors retain CodeMirror's native multi-cursor
  // history. Once a document spans pages, keep its history even if it shrinks.
  const managed = !options.disabled && (!options.code || isLargeText(value) ||
    (state.current === value && !!(state.past.length || state.future.length)))
  function reset() {
    ref.current = empty<T>()
    setCaret(undefined)
  }
  function detach() {
    const previous = ref.current
    reset()
    return () => {
      previous.typedAt = 0
      ref.current = previous
      setCaret(caret)
    }
  }
  function change(next: string, slice?: SliceEdit, context?: EditContext<T>) {
    if (value === next && !context) return
    setCaret(context ? { offset: context.after.offset } : undefined)
    if (managed || (!options.disabled && isLargeText(next))) {
      if (state.current !== value) ref.current = empty<T>()
      const history = ref.current
      // Keep the last unpaged history once, before CodeMirror switches to
      // rendering slices. Later crossings already belong to this same stack.
      if (!managed && options.code) history.older = nativeHistory.current?.()
      const edit = difference<T>(slice ?? { start: 0, before: value, after: next, typing: false })
      edit.context = context
      const now = Date.now()
      const previous = history.past.at(-1)
      const typing = slice?.typing && !context
      if (!typing || !previous || now - history.typedAt > 650 || !join(previous, edit)) {
        if (push(history.past, edit)) history.older = undefined
      }
      history.future = []
      history.typedAt = typing ? now : 0
      history.current = next
    } else if (context && options.code) {
      // Unpaged editors attach the same metadata to CodeMirror's own undo step.
      setCodeCommand(context)
    }
    apply(next, context?.after.fields)
  }
  useHistoryCommands(managed, (redo) => {
    if (!redo && options.undoClear) return options.undoClear()
    if (state.current !== value) return
    let edit = (redo ? state.future : state.past).pop()
    if (!redo && !edit && state.older) {
      // Only materialize a native edit when reached. From here on, redo,
      // branching and trimming follow the regular document history rules.
      const step = state.older(value)
      if (!step) {
        state.older = undefined
        return
      }
      edit = difference<T>({ start: 0, before: step.text, after: value, typing: false })
      edit.context = step.context
    }
    if (!edit) return
    const { at, added, removed } = edit
    const insert = redo ? added : removed
    const next = value.slice(0, at) + insert + value.slice(at + (redo ? removed : added).length)
    if (push(redo ? state.past : state.future, edit) && redo) state.older = undefined
    state.typedAt = 0
    state.current = next
    const endpoint = redo ? edit.context?.after : edit.context?.before
    apply(next, endpoint?.fields)
    const target = { offset: endpoint?.offset ?? at + insert.length }
    setCaret(target)
    options.onRestore?.(target)
  })
  // Typing on either side of a save must undo in separate steps, even within 650 ms.
  function checkpoint() { ref.current.typedAt = 0 }
  return { change, reset, detach, checkpoint, caret, managed, codeCommand, nativeHistory }
}
