import { Activity, useEffect, useLayoutEffect, useMemo, useRef, useState, type MouseEvent } from 'react'
import { createRoot } from 'react-dom/client'
import brand from './brand.png?inline'
import {
  ArrowLeftRight,
  Check,
  Ellipsis,
  GripVertical,
  Info,
  Layers,
  LayoutGrid,
  RectangleEllipsis,
  Plus,
  FolderOpen,
  FolderClock,
  Keyboard,
  Moon,
  NotebookPen,
  PanelLeft,
  PanelLeftOpen,
  Search,
  X,
  Settings2,
  Sparkles,
  Sun,
} from 'lucide-react'
import '@fontsource/jetbrains-mono/latin-400.css'
import './style.css'
import './overlays.css'
import { groups, mac, match, mod, sample, titleOf, tools, type Draft, type ToolId } from './catalog'
import { Choice, IconButton, Modal, ToolIcon } from './ui'
import { readOrder, useToolSort } from './useToolSort'
import { numbered, useTabs, type TabKey, type ToolTab } from './useTabs'
import type { TreeView } from './treeView'
import { useDrafts } from './useDrafts'
import { ShowWhitespace } from './TextTools'
import { markdownFence } from './markdownFormat'
import Workspace from './Workspace'
import Charm, { CharmPicker, readCharm, type CharmId } from './Charm'
import WindowPicker, { adjacent, useClosedWindows } from './WindowPicker'
import QuickWindows, { windowInfo } from './QuickWindows'
import { useQuickWindows } from './useQuickWindows'
import { fileAction, textSummary } from './useQuickFiles'
import { readDocumentFile } from './readTextFile'
import TabMenu, { ContextMenu } from './TabMenu'
import About from './About'
import JsonPair from './JsonPair'
import TextCompare from './TextCompare'
import JwtViewer from './JwtViewer'
import Notes from './Notes'
import NoteSelection from './NoteSelection'
import { noteError, useNotes } from './useNotes'
import { useNoteDraftKey } from './noteDrafts'

const settingsKey = 'workkit.preferences'
const favicon = document.createElement('link')
favicon.rel = 'icon'
favicon.href = brand
document.head.append(favicon)
const moveKeys = mac ? '⌥ ↑ / ↓' : 'Alt + ↑ / ↓'
const defaults = {
  dark: false,
  startMinimal: true,
  autoDetectPaste: true,
  manualFirst: false,
  autoSaveDrafts: true,
  charm: 'hat' as CharmId,
  toolOrder: groups.map((group) => group.ids),
  collapsed: false,
  wrap: true,
  indent: '  ',
  showWhitespace: false,
  fontSize: 14,
}
function readPreferences(): typeof defaults {
  try {
    const saved = JSON.parse(localStorage.getItem(settingsKey) || '{}')
    delete saved.favorites
    delete saved.minimal
    if (typeof saved.startMinimal !== 'boolean') delete saved.startMinimal
    if (typeof saved.autoDetectPaste !== 'boolean') delete saved.autoDetectPaste
    if (typeof saved.manualFirst !== 'boolean') delete saved.manualFirst
    saved.charm = readCharm(saved.charm, saved.festive)
    delete saved.festive
    return { ...defaults, ...saved, toolOrder: readOrder(saved.toolOrder) }
  } catch {
    return defaults
  }
}
type WindowName = 'windows' | 'pending' | 'settings' | 'shortcuts' | 'confirm' | 'charm' | 'notes'
type Prompt = { title: string; description: string; action: string; run: () => void }

function Logo({ children }: { children?: React.ReactNode }) {
  return (
    <div className="brand">
      <img src={brand} width="33" height="33" alt="" />
      {children}
      Fxxkkit
    </div>
  )
}

function App() {
  const [prefs, setPrefs] = useState(readPreferences)
  const { toolOrder, dark, collapsed, charm } = prefs
  const detection = !prefs.autoDetectPaste ? 2 : prefs.manualFirst ? 1 : 0
  const [minimal, setMinimal] = useState(prefs.startMinimal)
  const quick = useQuickWindows()
  const closed = useClosedWindows()
  const changeCharm = (charm: CharmId) => {
    preferences({ charm })
    if (charm === 'none') toast('已关闭挂饰，可从「更多 → 开启挂饰」重新开启')
    else if (prefs.charm === 'none') setNotice('')
  }
  const session = useTabs(prefs)
  const { tabs, current, active } = session
  const page = active?.id ?? (current === 'opened' ? 'opened' : 'all')
  const [renaming, setRenaming] = useState<TabKey>()
  const [context, setContext] = useState<{ key: TabKey; x: number; y: number }>()
  const contextTab = context && tabs.find((tab) => tab.key === context.key)
  const [dialog, setDialog] = useState<WindowName>()
  const [more, setMore] = useState<HTMLButtonElement>()
  const [about, setAbout] = useState(false)
  useLayoutEffect(() => {
    function showAbout() {
      setMore(undefined)
      setAbout(true)
    }
    window.addEventListener('fxxkkit-about', showAbout)
    return () => window.removeEventListener('fxxkkit-about', showAbout)
  }, [])
  const [prompt, setPrompt] = useState<Prompt>()
  const [notice, setNotice] = useState('')
  const [focused, setFocused] = useState(false)
  const [searching, setSearching] = useState(false)
  const [query, setQuery] = useState('')
  const [selection, setSelection] = useState(0)
  const searchInput = useRef<HTMLInputElement>(null)
  const matches = toolOrder.flat().filter((id) => !query.trim() || match(id, query))
  const directorySort = useToolSort(toolOrder, (toolOrder) => preferences({ toolOrder }))
  const tabSort = useToolSort([tabs.map((tab) => tab.key)], session.reorder)
  const [hint, setHint] = useState<{ text: string; y: number }>()
  const [drag, setDrag] = useState(false)
  const [pair, setPair] = useState<File[]>()
  const [utility, setUtility] = useState<{ id: 'diff' | 'jwt'; input: string; right?: string }>()
  const [insertion, setInsertion] = useState<{ key: TabKey; suffix: string }>()
  const upload = useRef<HTMLInputElement>(null)
  // A read keeps its place in the tab list, but loses the right to take
  // focus as soon as the user navigates elsewhere or starts a newer batch.
  const navigation = useRef(0)
  const timer = useRef<number>(0)
  const sidebar = useRef<HTMLElement>(null)
  const snapshot = useMemo(() => ({
    tabs, current, minimal, quick: quick.items, quickCurrent: quick.current,
  }), [tabs, current, minimal, quick.items, quick.current])
  const drafts = useDrafts(
    prefs.autoSaveDrafts,
    snapshot,
    (saved) => {
      closed.clear()
      session.restore(saved.tabs, saved.current)
      quick.restore(saved.quick, saved.quickCurrent)
      switchMode(saved.quick.length > 0 && (saved.minimal || !saved.tabs.length))
      toast('已恢复草稿')
    },
    (doc) => {
      if ('draft' in doc) session.reopen(doc)
      else quick.recover(doc)
      switchMode(!('draft' in doc))
    },
    (row) => {
      if (row.tool) select(row.key as TabKey)
      else quick.select(row.key)
      switchMode(!row.tool)
    },
    toast,
  )
  const notebook = useNotes()
  const noteDraftKey = useNoteDraftKey()
  const outstanding = useMemo(() => notebook.notes.filter(n => n.kind === 'task' && !n.done).length, [notebook.notes])
  const currentQuick = quick.items.find(item => item.key === quick.current)
  const privateSelection = minimal
    ? quick.vault === 'active' || !!currentQuick?.temporary || !!currentQuick?.generator
    : !!active?.temporary || ['vault', 'password', 'uuid'].includes(active?.id ?? '')
  function openNotes() {
    finishNavigation()
    setDialog('notes')
  }
  function openUtility(id: 'diff' | 'jwt', input = '', right?: string) {
    finishNavigation()
    setUtility({ id, input, right })
  }
  async function addNote(text: string) {
    if (privateSelection || !text.trim()) return
    try {
      await notebook.add(text, 'note', true)
      toast('已添加到随手记')
    } catch (err) {
      toast(noteError(err))
    }
  }
  function runMore(action: () => void) {
    more?.focus({ preventScroll: true })
    setMore(undefined)
    action()
  }
  const modeLabel = minimal ? '返回工作区' : '极简模式'
  const sidebarFooter = (
    <div className="side-footer">
      <div className="side-actions" role="group" aria-label="常用功能">
        <button aria-label="随手记" className="notes-shortcut" onClick={openNotes}
          title={'随手记 (' + mod + ' Shift M)' + (outstanding ? ' · ' + outstanding + ' 项待办' : '')}>
          <NotebookPen size={17} /><span>随手记</span>
          {outstanding > 0 && <small>{outstanding > 99 ? '99+' : outstanding}</small>}
        </button>
        <button aria-label="草稿箱" title="草稿箱" onClick={() => { finishNavigation(); drafts.openManager() }}>
          <FolderClock size={17} /><span>草稿箱</span>
        </button>
        <button aria-label="设置" title="设置" onClick={() => { endSearch(); setDialog('settings') }}>
          <Settings2 size={17} /><span>设置</span>
        </button>
        <button aria-label="更多功能" title="更多功能" aria-haspopup="menu" aria-expanded={!!more}
          onClick={(e) => setMore(more ? undefined : e.currentTarget)}>
          <Ellipsis size={18} /><span>更多</span>
        </button>
      </div>
      <button className="mode-switch" aria-label={modeLabel}
        aria-keyshortcuts={mac ? 'Meta+Shift+Space' : 'Control+Shift+Space'}
        title={modeLabel + ' (' + mod + ' Shift 空格)'} onClick={() => switchMode(!minimal)}>
        {minimal ? <LayoutGrid size={17} /> : <RectangleEllipsis size={17} />}
        <span>{modeLabel}</span>
        <ArrowLeftRight size={15} />
      </button>
    </div>
  )
  const dirtyCount = drafts.dirtyCount
  const undoUntil = quick.items.reduce((last, item) => Math.max(last, item.clearUndo?.expiresAt ?? 0), 0)
  const tool = active?.id
  function search() {
    navigation.current++
    setHint(undefined)
    setSearching(true)
    searchInput.current?.select()
  }
  function endSearch() {
    setQuery('')
    setSelection(0)
    setSearching(false)
  }
  useEffect(() => {
    if (searching)
      sidebar.current?.querySelector('.nav-item.selected')?.scrollIntoView({ block: 'nearest' })
  }, [searching, selection, query])
  function toast(text: string) {
    window.clearTimeout(timer.current)
    setNotice(text)
    timer.current = window.setTimeout(() => setNotice(''), 2000)
  }
  function preferences(next: Partial<typeof prefs>) {
    const merged = { ...prefs, ...next }
    setPrefs(merged)
    try {
      localStorage.setItem(settingsKey, JSON.stringify(merged))
    } catch {
      toast('设置仅在本次使用期间生效')
    }
  }
  useEffect(() => {
    function syncDraftPreference(event: StorageEvent) {
      if (event.key !== settingsKey) return
      const { autoSaveDrafts, startMinimal, autoDetectPaste, manualFirst } = readPreferences()
      setPrefs((old) => ({ ...old, autoSaveDrafts, startMinimal, autoDetectPaste, manualFirst }))
    }
    window.addEventListener('storage', syncDraftPreference)
    return () => window.removeEventListener('storage', syncDraftPreference)
  }, [])
  function toggleSidebar() {
    endSearch()
    setHint(undefined)
    preferences({ collapsed: !collapsed })
  }
  function toggleFocus() {
    setHint(undefined)
    setFocused(!focused)
    if (!focused) toast('已进入专注模式，按 Esc 退出')
    else setNotice('')
  }
  function finishNavigation() {
    navigation.current++
    setMore(undefined)
    setContext(undefined)
    setHint(undefined)
    setDialog(undefined)
    setRenaming(undefined)
    endSearch()
  }
  function switchMode(minimal: boolean) {
    finishNavigation()
    setDrag(false)
    setFocused(false)
    setMinimal(minimal)
  }
  function showMenu(event: MouseEvent, tab: ToolTab) {
    const target = event.target as Element
    if (dialog || renaming || target.closest('input,textarea,[contenteditable=true],a,dialog,.menu'))
      return
    if (target.closest('.editor,.md-render,.tree') && !window.getSelection()?.isCollapsed) return
    event.preventDefault()
    navigation.current++
    setHint(undefined)
    setContext({ key: tab.key, x: event.clientX, y: event.clientY })
  }
  function select(key: TabKey | 'all' | 'opened') {
    finishNavigation()
    if (key === 'all' || key === 'opened') setFocused(false)
    session.select(key)
  }
  function open(id: ToolId, initial?: Partial<Draft>, temporary = false, options?: { placeholder?: ToolTab; view?: TreeView }) {
    if (id === 'notes') return openNotes()
    if (id === 'diff' || id === 'jwt') return openUtility(id, initial?.input)
    finishNavigation()
    if (minimal) switchMode(false)
    if (id === 'vault') quick.setVault('closed')
    session.create(id, initial, temporary, options)
  }
  // Move the single vault entry to the mode that requested it. Never transfer
  // an unlocked session or put a vault into the closed-window history.
  function openQuickVault() {
    const previous = tabs.find(tab => tab.id === 'vault')
    if (previous) session.close(previous.key)
    quick.setVault('active')
  }
  function ask(options: Prompt) {
    setPrompt(options)
    setDialog('confirm')
  }
  function reopen() {
    const entry = closed.last
    if (!entry) return toast('没有可恢复的普通窗口')
    closed.pop()
    if ('tab' in entry) {
      switchMode(false)
      session.reopen(entry.tab)
    } else if (entry.quick.draft) {
      switchMode(true)
      if (entry.quick.submitted) quick.openFiles([entry.quick.draft], false)
      else quick.recover(entry.quick.draft)
    }
  }
  function pickWindow(pendingOnly = false) {
    finishNavigation()
    setDialog(pendingOnly ? 'pending' : 'windows')
  }
  function closeTab(tab: ToolTab) {
    const close = () => {
      navigation.current++
      closed.remember([{ tab }])
      session.close(tab.key)
      if (tabs.length === 1) setFocused(false)
    }
    if (tab.draft.touched) {
      ask({
        title: '关闭「' + tab.name + '」？',
        description: tab.temporary ? '临时窗口关闭后无法恢复，请确认已保存需要的内容。'
          : '关闭后会清除本地草稿。本次运行期间可按 ' + mod + ' Shift T 恢复最近关闭的普通窗口。',
        action: '关闭工具',
        run: close,
      })
    } else close()
  }
  function closeOthers(tab: ToolTab) {
    const close = () => {
      finishNavigation()
      closed.remember(tabs.filter((item) => item.key !== tab.key).map((tab) => ({ tab })))
      session.closeOthers(tab.key)
    }
    const edited = tabs.filter((item) => item !== tab && item.draft.touched && (item.id === 'md' || item.draft.input))
    if (!edited.length) return close()
    ask({
      title: '关闭其他窗口？',
      description: '将保留「' + tab.name + '」，其余窗口中 ' + edited.length + ' 份未保存内容将关闭。临时窗口无法恢复。',
      action: '关闭其他窗口',
      run: close,
    })
  }

  function beginRename(key: TabKey) {
    navigation.current++
    setRenaming(key)
  }
  function rename(tab: ToolTab, value: string) {
    setRenaming(undefined)
    const name = value.trim()
    if (!name || name === tab.name) return
    if (tabs.some((item) => item.name === name)) return toast('名称已被使用，请换一个名称')
    session.update(tab.key, { name, renamed: true })
  }
  function confirmReplace(tab: ToolTab, task: () => void) {
    if (tab.draft.touched && (tab.id === 'md' || tab.draft.input))
      ask({
        title: '替换当前内容？',
        description: '「' + tab.name + '」里有编辑过的内容，继续将覆盖这份输入。',
        action: '继续',
        run: task,
      })
    else task()
  }
  function send(target: ToolId, text: string, lang: string, destination?: TabKey) {
    if (target === 'md') {
      const doc = tabs.find((tab) => tab.key === destination && tab.id === 'md')
      const existing = doc?.draft.input ?? ''
      // Trailing spaces can be Markdown hard breaks. Never rewrite the
      // destination; add only missing line breaks and the fenced block.
      const eol = /\r\n?|\n/.exec(existing)?.[0] ?? '\n'
      const trailing = existing.slice(-4).replace(/\r\n?/g, '\n')
      const gap = !existing || trailing.endsWith('\n\n') ? '' : trailing.endsWith('\n') ? eol : eol + eol
      const fence = markdownFence(text)
      const body = text.replace(/\r\n?|\n/g, eol)
      const suffix = gap + fence + lang + eol + body + (body.endsWith(eol) ? '' : eol) + fence + eol
      if (doc) {
        setInsertion({ key: doc.key, suffix })
        select(doc.key)
      } else open('md', { input: suffix, touched: true, revealEnd: true }, active?.temporary)
      toast('已插入文档末尾')
      return
    }
    open(target, { input: text, mode: 0, touched: true }, active?.temporary)
    toast('已发送到 ' + tools[target].name)
  }
  async function copy(text: string) {
    try {
      await navigator.clipboard.writeText(text)
      toast('已复制到剪贴板')
      return true
    } catch {
      const el = document.createElement('textarea')
      el.value = text
      const container = document.querySelector('dialog[open]') || document.body
      container.appendChild(el)
      el.select()
      const success = document.execCommand('copy')
      el.remove()
      toast(success ? '已复制到剪贴板' : '请选中文本后使用 ' + mod + ' C')
      return success
    }
  }
  async function loadFiles(files: File[], separate = false) {
    if (!files.length) return
    const batch = ++navigation.current
    if (!separate && files.length === 2 && files.every((file) => /\.json$/i.test(file.name))) {
      setPair(files)
      return
    }
    // Sequential reads preserve the drop order and avoid decoding several large files at once.
    for (const file of files) await load(file, files.length > 1, batch)
  }

  async function load(file: File, forceNew: boolean, batch: number) {
    const fallback = tool && !['password', 'time', 'uuid', 'vault'].includes(tool) ? active : undefined
    try {
      const { text, bom } = await readDocumentFile(file)
      const action = await fileAction(file.name, text, prefs.autoDetectPaste)
      // Honor a selected text tool on inconclusive input. A directory has
      // no such selection, so use the same neutral summary as quick mode.
      const id = action?.id ?? fallback?.id ?? textSummary.id
      // Keep the mode, conversion direction and JSON recipe together. Never
      // carry an old recipe into a file that selected its own operation.
      const operation = action ?? fallback?.draft ?? textSummary
      const draft = {
        input: text,
        bom: id === 'md' && bom,
        jsonSteps: operation.jsonSteps,
        filename: file.name,
        openedFilename: file.name,
        touched: false,
        revealEnd: false,
        mode: operation.mode,
        ...(id === 'number' && operation.from && operation.to ? { from: operation.from, to: operation.to } : {}),
      }
      const reuse =
        !forceNew &&
        // Time values live in the conversion panel, not in draft.input.
        id !== 'time' &&
        active?.id === id &&
        !active.draft.touched &&
        !active.draft.filename &&
        (!active.draft.input || active.draft.input === sample(id).input)
      // Never dismiss a dialog to deliver a file. In particular the note
      // composer may be holding the only copy of an unsaved edit.
      const background = batch !== navigation.current || !!renaming || !!document.querySelector('dialog[open]')
      session.create(id, draft, active?.temporary, { background, placeholder: reuse ? active : undefined })
    } catch (error) {
      toast(error instanceof Error ? error.message : '文件读取失败')
    }
  }

  useEffect(() => {
    document.title = (minimal ? '极简模式' : active?.name || titleOf(page)) + ' · Fxxkkit'
    if (!minimal && !searching)
      sidebar.current?.querySelector('.active')?.scrollIntoView({ block: 'nearest' })
  }, [page, current, active?.name, searching, collapsed, focused, minimal])
  useEffect(() => {
    function key(e: KeyboardEvent) {
      if (
        e.isComposing ||
        e.defaultPrevented ||
        dialog ||
        renaming ||
        document.querySelector('dialog[open]')
      )
        return
      const modKey = e.metaKey || e.ctrlKey
      if (more && modKey) setMore(undefined)
      if (modKey && !e.altKey) {
        if (e.code === 'KeyM' && e.shiftKey) {
          e.preventDefault()
          return openNotes()
        }
        if (e.code === 'KeyP' && !e.shiftKey) {
          e.preventDefault()
          return pickWindow()
        }
        if (e.code === 'KeyT' && e.shiftKey) {
          e.preventDefault()
          if (!e.repeat) reopen()
          return
        }
        if (!minimal && e.code === 'KeyW' && !e.shiftKey) {
          e.preventDefault()
          if (!e.repeat && active) closeTab(active)
          return
        }
        if (!minimal && e.ctrlKey && e.key === 'Tab' && tabs.length) {
          e.preventDefault()
          return select(adjacent(tabs.map((tab) => tab.key), current, e.shiftKey))
        }
        if (['Equal', 'Minus', 'Digit0', 'NumpadAdd', 'NumpadSubtract', 'Numpad0'].includes(e.code)) {
          e.preventDefault()
          const step = e.code === 'Minus' || e.code === 'NumpadSubtract' ? -1 : 1
          const fontSize = e.code.endsWith('0') ? defaults.fontSize : Math.max(12, Math.min(24, prefs.fontSize + step))
          preferences({ fontSize })
          return toast('代码字号 ' + fontSize + ' px')
        }
        if (e.key === '/') {
          e.preventDefault()
          endSearch()
          return setDialog('shortcuts')
        }
      }
      if (modKey && e.shiftKey && e.code === 'Space') {
        e.preventDefault()
        if (!e.repeat) switchMode(!minimal)
        return
      }
      if (minimal) {
        if (e.key === 'Escape' && focused) {
          toggleFocus()
        } else if (modKey && e.altKey && e.code === 'KeyN') {
          e.preventDefault()
          if (!e.repeat) quick.create()
        } else if (modKey && e.key === ',') {
          e.preventDefault()
          setDialog('settings')
        }
        return
      }
      if (modKey && e.altKey && e.code === 'KeyN') {
        const tab = contextTab ?? active
        if (!tab || tab.id === 'vault') return
        e.preventDefault()
        if (!e.repeat) open(tab.id, undefined, tab.temporary)
        return
      }
      if (e.key === 'Escape') {
        setHint(undefined)
        if (searching) endSearch()
        else if (focused && !document.querySelector('.menu:not([popover]),:popover-open,.cm-panels')) toggleFocus()
        return
      }
      if (!e.metaKey && !e.ctrlKey) return
      const name = e.key.toLowerCase()
      if (!['k', 'b', ','].includes(name)) return
      e.preventDefault()
      if (name === 'b') {
        if (focused) toggleFocus()
        else toggleSidebar()
      } else if (name === 'k') search()
      else {
        endSearch()
        setDialog('settings')
      }
    }
    window.addEventListener('keydown', key)
    return () => window.removeEventListener('keydown', key)
  })
  useEffect(() => {
    function closing(e: BeforeUnloadEvent) {
      if (!dirtyCount && Date.now() >= undoUntil) return
      e.preventDefault()
      e.returnValue = true
    }
    if (dirtyCount || undoUntil) window.addEventListener('beforeunload', closing)
    return () => window.removeEventListener('beforeunload', closing)
  }, [dirtyCount, undoUntil])
  function showHint(target: EventTarget) {
    if (!(target instanceof Element)) return
    const control = target.closest('button')
    if (!control || !sidebar.current) return
    const text = control.getAttribute('aria-label')
    if (text && sidebar.current.offsetWidth < 125) {
      const bounds = control.getBoundingClientRect()
      setHint({ text, y: bounds.top + bounds.height / 2 })
    }
  }
  function openedRow(tab: ToolTab) {
    const { key, name, id, draft } = tab
    const editing = renaming === key
    const showNumber = numbered(tab)
    return (
      <div
        key={key}
        className="opened-row"
        onContextMenu={(event) => showMenu(event, tab)}
        {...(editing ? {} : tabSort.item(key, 0))}
      >
        {editing ? (
          <div className="nav-item rename-row">
            <ToolIcon id={id} />
            <input
              autoFocus
              aria-label="重命名"
              maxLength={64}
              defaultValue={name}
              onFocus={(e) => e.currentTarget.select()}
              onBlur={(e) => rename(tab, e.currentTarget.value)}
              onKeyDown={(e) => {
                e.stopPropagation()
                if (e.nativeEvent.isComposing) return
                if (e.key === 'Enter') e.currentTarget.blur()
                if (e.key === 'Escape') setRenaming(undefined)
              }}
            />
          </div>
        ) : (
          <>
            <button
              className={'nav-item tool-row' + (key === current ? ' active' : '')}
              aria-label={name}
              aria-current={key === current ? 'page' : undefined}
              title={name + ' · 双击重命名'}
              onClick={() => select(key)}
              onDoubleClick={() => beginRename(key)}
              onKeyDown={(e) => {
                if (e.key === 'F2') {
                  e.preventDefault()
                  beginRename(key)
                }
              }}
            >
              <ToolIcon id={id} />
              <span>{showNumber ? tools[id].name : name}</span>
              {showNumber && <span className="tab-number"> {tab.number}</span>}
              {draft.touched && <i className="draft-dot" aria-label="已修改" />}
            </button>
            <IconButton
              className="close-tool"
              label={'关闭 ' + name}
              icon={X}
              run={() => closeTab(tab)}
              size={14}
            />
          </>
        )}
      </div>
    )
  }
  function toolCard(id: ToolId, column: number, tab?: ToolTab) {
    const item = tools[id]
    const sortProps = tab ? tabSort.item(tab.key, 0) : directorySort.item(id, column)
    const name = tab?.name || item.name
    return (
      <div
        className="card"
        key={tab?.key ?? id}
        {...sortProps}
        onContextMenu={tab ? (event) => showMenu(event, tab) : undefined}
      >
        <button className="open-card" onClick={() => (tab ? select(tab.key) : open(id))}>
          <span style={{ background: item.color + '14' }}>
            <ToolIcon id={id} size={22} />
          </span>
          <b title={name}>
            {name}
            {tab?.draft.touched && <i className="draft-dot" aria-label="已修改" />}
          </b>
          <small>{tab?.temporary ? '临时窗口 · 不保存草稿' : tab?.draft.filename || (tab && name !== item.name ? item.name : item.info)}</small>
        </button>
        {tab ? (
          <IconButton
            className="close-tool"
            label={'关闭 ' + name}
            icon={X}
            run={() => closeTab(tab)}
            size={16}
          />
        ) : (
          <span className="drag-handle" title={'拖动排序，或按 ' + moveKeys + ' 上下移动'}>
            <GripVertical size={17} />
          </span>
        )}
      </div>
    )
  }
  const closeDialog = () => {
    setDialog(undefined)
    setPrompt(undefined)
  }
  // Activity preserves independent tool state. Always unmount the vault when leaving it.
  const visibleTools = tabs.filter((tab) => tab.id !== 'vault' || (tab.key === current && !minimal))
  const documents = tabs.filter((tab) => tab.id === 'md' && !!tab.temporary === !!active?.temporary)
  return (
    <ShowWhitespace value={prefs.showWhitespace}><div
      className={
        'app' +
        (dark ? ' dark' : '') +
        (minimal ? ' minimal' : '') +
        (searching
          ? ' searching'
          : renaming
            ? ' renaming'
            : focused
              ? ' focused'
              : collapsed
                ? ' collapsed'
                : '')
      }
      style={{ '--code-size': prefs.fontSize + 'px' } as React.CSSProperties}
      onDragOver={(e) => {
        if (!minimal && e.dataTransfer.types.includes('Files')) {
          e.preventDefault()
          setDrag(true)
        }
      }}
      onDragLeave={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node)) setDrag(false)
      }}
      onDropCapture={(e) => {
        // CodeMirror would otherwise insert the file into the current draft as well.
        if (minimal || !e.dataTransfer.files.length) return
        e.preventDefault()
        e.stopPropagation()
        setDrag(false)
        if (!dialog && !document.querySelector('dialog[open]')) loadFiles(Array.from(e.dataTransfer.files))
      }}
    >
      <aside
        ref={sidebar}
        onPointerOver={(e) => showHint(e.target)}
        onFocus={(e) => showHint(e.target)}
        onBlur={() => setHint(undefined)}
        onPointerOut={() => setHint(undefined)}
        onScrollCapture={() => setHint(undefined)}
        onClick={() => setHint(undefined)}
      >
        <div className="brandline">
          <Logo>{!minimal && <Charm value={charm} onChange={changeCharm} />}</Logo>
          <IconButton
            label={(collapsed ? '展开' : '收起') + '侧边栏 (' + mod + ' B)'}
            icon={collapsed ? PanelLeftOpen : PanelLeft}
            run={toggleSidebar}
            size={17}
          />
        </div>
        {searching ? (
          <div className="search editing">
            <Search size={16} />
            <input
              ref={searchInput}
              autoFocus
              aria-label="搜索工具"
              placeholder="搜索工具"
              value={query}
              onChange={(e) => {
                setQuery(e.target.value)
                setSelection(0)
              }}
              onKeyDown={(e) => {
                if (e.nativeEvent.isComposing || !matches.length) return
                if (e.key === 'Enter') {
                  e.preventDefault()
                  open(matches[selection])
                }
                if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
                  e.preventDefault()
                  const direction = e.key === 'ArrowDown' ? 1 : -1
                  setSelection((selection + direction + matches.length) % matches.length)
                }
              }}
            />
            <IconButton label="退出搜索" icon={X} size={14} run={endSearch} />
          </div>
        ) : (
          <button className="search" aria-label="搜索工具" onClick={search}>
            <Search size={16} />
            <span>搜索工具</span>
            <kbd>{mod} K</kbd>
          </button>
        )}
        <nav aria-label="工具导航">
          {searching ? (
            <div className="matches">
              {matches.map((id, index) => (
                <button
                  key={id}
                  className={'nav-item tool-row' + (index === selection ? ' selected' : '')}
                  aria-label={titleOf(id)}
                  onClick={() => open(id)}
                >
                  <ToolIcon id={id} />
                  <span>{titleOf(id)}</span>
                </button>
              ))}
              {!matches.length && <p role="status">没有找到相关工具</p>}
            </div>
          ) : (
            <>
              <div className="main-links">
                <button
                  className={'nav-item' + (page === 'all' ? ' active' : '')}
                  aria-label="全部工具"
                  aria-current={page === 'all' ? 'page' : undefined}
                  onClick={() => select('all')}
                >
                  <LayoutGrid size={18} />
                  <span>全部工具</span>
                </button>
              </div>
              <div className="opened-heading">
                <button
                  className="opened-title"
                  aria-label="已打开"
                  aria-current={page === 'opened' ? 'page' : undefined}
                  onClick={() => select('opened')}
                >
                  <Layers size={18} />
                  <span>已打开</span>
                </button>
                <IconButton label={'切换窗口 (' + mod + ' P)'} icon={Search} run={() => pickWindow()} size={15} />
                <IconButton label="打开工具" icon={Plus} run={search} size={16} />
              </div>
              <div className="opened-list" {...tabSort.list(0)}>
                {tabs.map(openedRow)}
              </div>
            </>
          )}
        </nav>
        {!minimal && sidebarFooter}
      </aside>
      {hint && !dialog && !more && (
        <div role="tooltip" className="rail-hint" style={{ top: hint.y }}>
          {hint.text}
        </div>
      )}
      <main className="workspace-shell" onClick={searching ? endSearch : undefined}>
        <section
          className={tool === 'md' ? 'workspace writing' : 'workspace'}
          onContextMenu={active && tool !== 'vault' ? (event) => showMenu(event, active) : undefined}
        >
          {visibleTools.map((tab) => (
            <Activity key={tab.key} mode={!minimal && tab.key === current ? 'visible' : 'hidden'}>
              <Workspace
                tab={tab}
                onUtility={openUtility}
                autoDetectPaste={prefs.autoDetectPaste}
                manualFirst={prefs.manualFirst}
                update={(draft) => {
                  if (tab === active && draft.input !== undefined && draft.input !== tab.draft.input)
                    navigation.current++
                  session.update(tab.key, { draft })
                }}
                updateTree={(view) => session.update(tab.key, view)}
                copy={copy}
                toast={toast}
                send={send}
                insertion={insertion?.key === tab.key
                  ? { suffix: insertion.suffix, done: () => setInsertion(undefined) } : undefined}
                documents={documents}
                onSaved={(name, content) => session.saved(tab.key, name, content)}
                openJson={(input) => open('json', { input, mode: 0, touched: true }, tab.temporary)}
                newInstance={() => open(tab.id, undefined, tab.temporary)}
                changeIndent={(indent) => {
                  session.update(tab.key, { indent })
                  preferences({ indent })
                }}
                toggleWrap={() => {
                  session.update(tab.key, { wrap: !tab.wrap })
                  preferences({ wrap: !tab.wrap })
                }}
                openFile={() => upload.current?.click()}
                confirmReplace={(task) => confirmReplace(tab, task)}
                focused={focused}
                toggleFocus={toggleFocus}
              />
            </Activity>
          ))}
          {!tool && (
            <div className="directory">
              <div className="tool-head">
                <h1>{titleOf(page)}</h1>
                <div className="spacer" />
                <button className="button" onClick={() => upload.current?.click()}>
                  <FolderOpen size={16} />
                  打开文件
                </button>
              </div>
              {page === 'all' && (
                <div className="directory-groups">
                  {groups.map((group, column) => (
                    <section key={group.name} {...directorySort.list(column)}>
                      <h2>{group.name}</h2>
                      <div className="cards">{toolOrder[column].map((id) => toolCard(id, column))}</div>
                    </section>
                  ))}
                </div>
              )}
              {page === 'opened' &&
                (tabs.length ? (
                  <div className="directory-list" {...tabSort.list(0)}>
                    {tabs.map((tab) => toolCard(tab.id, 0, tab))}
                  </div>
                ) : (
                  <div className="empty">
                    还没有打开工具
                    <button className="button" onClick={() => select('all')}>
                      浏览全部工具
                    </button>
                  </div>
                ))}
            </div>
          )}
        </section>
      </main>
      <input
        ref={upload}
        type="file"
        multiple
        hidden
        aria-label="在工作区打开文件"
        onChange={(e) => {
          loadFiles(Array.from(e.target.files ?? []))
          e.target.value = ''
        }}
      />
      <Activity mode={minimal ? 'visible' : 'hidden'}>
        <QuickWindows
          key={drafts.restored}
          windows={quick}
          onPick={pickWindow}
          remember={(items) => closed.remember(items.map((quick) => ({ quick })))}
          focused={focused}
          toggleFocus={toggleFocus}
          visible={minimal}
          ask={ask}
          notify={toast}
          logo={<Logo />}
          sidebarFooter={minimal && sidebarFooter}
          onNotes={openNotes}
          onUtility={openUtility}
          charm={minimal && <Charm value={charm} onChange={changeCharm} />}
          autoDetectPaste={prefs.autoDetectPaste}
          manualFirst={prefs.manualFirst}
          onVault={openQuickVault}
          indent={prefs.indent}
          copy={copy}
          onOpen={open}
          confirmReplace={(kind, task) =>
            ask(kind === 'branch' ? {
              title: '从当前步骤重新处理？',
              description: '继续会替换后续步骤中的手动修改。要找回这些修改，请取消并点“前进”。',
              action: '重新处理',
              run: task,
            } : kind !== 'file' ? {
              title: '将结果用作输入？',
              description: kind === 'result'
                ? '结果将替换当前原文，并重新识别适合的操作。'
                : '结果将替换当前原文，继续使用当前操作。',
              action: '替换输入',
              run: task,
            } : {
              title: '替换当前输入？',
              description: '打开文件后，当前输入和处理步骤将被替换。',
              action: '打开文件',
              run: task,
            })
          }
        />
      </Activity>
      {utility?.id === 'diff' && <TextCompare input={utility.input} initialRight={utility.right}
        close={() => setUtility(undefined)} copy={copy} />}
      {utility?.id === 'jwt' && <JwtViewer input={utility.input}
        close={() => setUtility(undefined)} copy={copy} />}
      {pair && (
        <JsonPair files={pair} autoDetectPaste={prefs.autoDetectPaste} close={() => setPair(undefined)} copy={copy}
          open={() => { setPair(undefined); loadFiles(pair, true) }} />
      )}
      {more && (
        <ContextMenu anchor={more} label="更多功能" dismiss={() => setMore(undefined)}>
          <button role="menuitem" tabIndex={-1} onClick={() => runMore(() => preferences({ dark: !dark }))}>
            {dark ? <Sun size={16} /> : <Moon size={16} />}{dark ? '切换到浅色' : '切换到深色'}
          </button>
          <button role="menuitem" tabIndex={-1} onClick={() => runMore(() => setDialog('charm'))}>
            <Sparkles size={16} />{charm === 'none' ? '开启挂饰' : '更换挂饰'}
          </button>
          <button role="menuitem" tabIndex={-1} onClick={() => runMore(() => setDialog('shortcuts'))}>
            <Keyboard size={16} />键盘快捷键<kbd aria-hidden="true">{mod} /</kbd>
          </button>
          <hr />
          <button role="menuitem" tabIndex={-1} onClick={() => runMore(() => setAbout(true))}>
            <Info size={16} />关于 Fxxkkit
          </button>
        </ContextMenu>
      )}
      {context && contextTab && (
        <TabMenu
          x={context.x}
          y={context.y}
          tab={contextTab}
          dismiss={() => setContext(undefined)}
          create={() => open(contextTab.id, undefined, contextTab.temporary)}
          temporary={!['vault', 'password', 'uuid', 'time'].includes(contextTab.id)
            ? () => open(contextTab.id, { input: '' }, true) : undefined}
          duplicate={!['vault', 'password', 'uuid', 'time'].includes(contextTab.id) ? () => {
            finishNavigation()
            const { draft } = contextTab
            session.create(contextTab.id, { ...draft, touched: draft.filename ? draft.touched : !!draft.input },
              contextTab.temporary, { original: contextTab })
          } : undefined}
          closeOthers={tabs.length > 1 ? () => closeOthers(contextTab) : undefined}
          rename={() => {
            endSearch()
            setFocused(false)
            beginRename(contextTab.key)
          }}
          close={() => closeTab(contextTab)}
        />
      )}
      {drag && (
        <div className="drop">
          <FolderOpen size={36} />
          松开以打开文件
        </div>
      )}
      {notice && (
        <div role="status" className="toast">
          {notice.startsWith('已') && <Check size={16} />}
          {notice}
        </div>
      )}
      {drafts.prompt}
      <NoteSelection add={addNote} copy={copy} disabled={privateSelection} notify={toast} />
      {dialog === 'notes' && noteDraftKey &&
        <Notes notebook={notebook} draftKey={noteDraftKey} copy={copy} close={closeDialog} />}
      {(dialog === 'windows' || dialog === 'pending') && (
        <WindowPicker close={closeDialog} pendingOnly={dialog === 'pending'} reopen={closed.last ? reopen : undefined} items={[
          ...quick.items.filter((item) => item.submitted || (quick.pending.includes(item) &&
            (!minimal || quick.current !== item.key || quick.vault === 'active'))).map((item) => {
            const { action, name, suffix } = windowInfo(item, quick.fileSuffixes)
            return { key: item.key, name, suffix, id: action.id, pending: !item.submitted,
              filename: item.temporary || item.generator ? undefined : item.draft?.filename,
              openedFilename: item.temporary || item.generator ? undefined : item.draft?.openedFilename,
              active: minimal && quick.current === item.key && quick.vault !== 'active',
              select: () => { switchMode(true); quick.select(item.key) } }
          }),
          ...(quick.vault === 'closed' ? [] : [{ key: 'vault', name: '密码库', id: 'vault' as const,
            active: minimal && quick.vault === 'active',
            select: () => { switchMode(true); quick.setVault('active') } }]),
          ...tabs.map((tab) => ({ key: tab.key, name: tab.name, id: tab.id,
            filename: tab.temporary ? undefined : tab.draft.filename,
            openedFilename: tab.temporary ? undefined : tab.draft.openedFilename,
            active: !minimal && current === tab.key, select: () => { switchMode(false); select(tab.key) } })),
        ]} />
      )}
      {dialog === 'confirm' && prompt && (
        <Modal title={prompt.title} close={closeDialog}>
          <p>{prompt.description}</p>
          <footer>
            <button className="button" onClick={closeDialog}>
              取消
            </button>
            <button
              className="primary"
              onClick={() => {
                closeDialog()
                prompt.run()
              }}
            >
              {prompt.action}
            </button>
          </footer>
        </Modal>
      )}
      {dialog === 'charm' && (
        <Modal title={charm === 'none' ? '开启挂饰' : '更换挂饰'} close={closeDialog} className="charm-dialog">
          <CharmPicker value={charm} onChange={(id) => {
            changeCharm(id)
            closeDialog()
          }} />
        </Modal>
      )}
      {dialog === 'settings' && (
        <Modal title="设置" close={closeDialog} className="preferences">
          <div className="setting">
            启动时打开
            <Choice
              name="启动模式"
              choices={['极简模式', '工作区']}
              value={prefs.startMinimal ? 0 : 1}
              onSelect={(index) => preferences({ startMinimal: index === 0 })}
            />
          </div>
          <div className="setting">
            外观
            <Choice
              name="主题"
              choices={['浅色', '深色']}
              value={dark ? 1 : 0}
              onSelect={(i) => preferences({ dark: !!i })}
            />
          </div>
          <div className="setting">
            挂饰
            <CharmPicker value={charm} onChange={changeCharm} />
          </div>
          <div className="setting">
            代码字号
            <Choice
              name="代码字号"
              choices={Array.from({ length: 13 }, (_, i) => (12 + i) + ' px')}
              value={prefs.fontSize - 12}
              onSelect={(i) => preferences({ fontSize: 12 + i })}
            />
          </div>
          <div className="setting">
            显示不可见字符
            <button aria-label="显示不可见字符" className="switch" role="switch"
              aria-checked={prefs.showWhitespace}
              onClick={() => preferences({ showWhitespace: !prefs.showWhitespace })} />
          </div>
          <div className="setting">
            自动换行
            <button
              aria-label="自动换行"
              className="switch"
              role="switch"
              aria-checked={prefs.wrap}
              onClick={() => {
                session.wrapAll(!prefs.wrap)
                preferences({ wrap: !prefs.wrap })
              }}
            />
          </div>
          <div className="setting detection-setting">
            <span>内容识别</span>
            <div className="segment" role="group" aria-label="内容识别" aria-describedby="auto-detect-hint">
              {['智能识别', '手动优先', '关闭识别'].map((name, index) =>
                <button key={name} aria-pressed={detection === index}
                  onClick={() => preferences({ autoDetectPaste: index !== 2, manualFirst: index === 1 })}>
                  {name}
                </button>)}
            </div>
            <small id="auto-detect-hint">{[
              '自动识别整段粘贴的内容和未知类型文件。遇到转义 JSON 时，先还原再格式化。',
              '手动选定操作后，当前窗口保持该操作。新窗口仍会自动识别。',
              '粘贴时保留当前操作，打开文件时只识别已知扩展名。',
            ][detection]}</small>
          </div>
          <div className="setting">
            <div>
              自动保存草稿
              <small id="draft-hint">
                {drafts.failed
                  ? '本地存储不可用，请手动保存'
                  : '草稿仅存本机，未加密。不保存密码库和生成结果。'}
              </small>
            </div>
            <button
              aria-label="自动保存草稿"
              aria-describedby="draft-hint"
              className="switch"
              role="switch"
              aria-checked={prefs.autoSaveDrafts}
              onClick={() => {
                if (!prefs.autoSaveDrafts) return preferences({ autoSaveDrafts: true })
                ask({
                  title: '关闭自动保存草稿？',
                  description: '本机所有窗口的草稿副本将被清除。当前编辑内容和密码库不受影响。',
                  action: '关闭并清除',
                  run: () => { closed.clear(); preferences({ autoSaveDrafts: false }) },
                })
              }}
            />
          </div>
        </Modal>
      )}
      {about && <About close={() => setAbout(false)} copy={copy} />}
      {dialog === 'shortcuts' && (
        <Modal title="键盘快捷键" close={closeDialog} className="keyboard-help">
          {Object.entries({
            '工作区搜索工具': 'K',
            切换窗口: 'P',
            关闭当前窗口: 'W',
            恢复上次关闭的普通窗口: 'Shift T',
            查找: 'F',
            查找替换: mac ? 'Shift H' : 'H',
            撤销编辑: 'Z',
            重做编辑: mac ? 'Shift Z' : 'Y',
            '放大 / 缩小 / 重置字号': '+ / − / 0',
            打开随手记: 'Shift M',
            切换侧边栏: 'B',
            打开文件: 'O',
            格式化或转换: 'Enter',
            '保存文档 / 处理结果': 'S',
            'Markdown 另存为': 'Shift S',
            设置: ',',
            快捷键: '/',
          }).map(([label, key]) => (
            <div key={label} className="setting">
              {label}
              <kbd>
                {mod} {key}
              </kbd>
            </div>
          ))}
          <div className="setting">
            下一个 / 上一个窗口
            <kbd>Ctrl Tab / Ctrl Shift Tab</kbd>
          </div>
          <div className="setting">
            上下移动选中的工具
            <kbd>{moveKeys}</kbd>
          </div>
          <div className="setting">
            重命名侧栏选中的工具
            <kbd>F2</kbd>
          </div>
          <div className="setting">
            新建同类工具 / 极简窗口
            <kbd>{mac ? '⌥ ⌘ N' : 'Ctrl Alt N'}</kbd>
          </div>
          <div className="setting">
            切换极简模式
            <kbd>{mod} Shift 空格</kbd>
          </div>
        </Modal>
      )}
    </div></ShowWhitespace>
  )
}
createRoot(document.getElementById('root')!).render(<App />)
