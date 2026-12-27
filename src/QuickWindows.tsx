import { Activity, useEffect, useRef, useState, type ComponentProps, type MouseEvent, type ReactNode } from 'react'
import { ArrowLeft, ChevronDown, Copy, EyeOff, LoaderCircle, Search, PanelLeft, PanelLeftOpen, Pencil, Plus, Settings2, SquarePen, X, XCircle } from 'lucide-react'
import { adjacent } from './WindowPicker'
import { mod } from './catalog'
import QuickMode from './QuickMode'
import { looksLikeJwt } from './jwt'
import Vault from './Vault'
import { IconButton, Popover, ToolIcon } from './ui'
import { actions } from './quickActions'
import { ContextMenu } from './TabMenu'
import JsonPair from './JsonPair'
import { useQuickFiles } from './useQuickFiles'
import { useToolSort } from './useToolSort'
import { continueDraft, hasQuickInput, type QuickWindow } from './draftStore'
import type { useQuickWindows } from './useQuickWindows'
import './quick-windows.css'

type Props = Pick<ComponentProps<typeof QuickMode>, 'autoDetectPaste' | 'manualFirst' | 'onVault' | 'onNotes' | 'onUtility' | 'indent' | 'copy' | 'onOpen' | 'confirmReplace' | 'charm' | 'focused' | 'toggleFocus'> & {
  windows: ReturnType<typeof useQuickWindows>
  logo: ReactNode
  charmShortcut: ReactNode
  shortcuts: ReactNode
  visible: boolean
  onExit: () => void
  onSettings: () => void
  onPick: (pendingOnly?: boolean) => void
  remember: (items: QuickWindow[]) => void
  notify: (message: string) => void
  ask: (prompt: { title: string; description: string; action: string; run: () => void }) => void
}

export function windowInfo({ draft, generator, temporary, key }: QuickWindow, suffixes: Map<string, string>) {
  const action = actions.find((item) => item.label === (generator || draft?.label)) ?? actions[0]
  const number = key.slice(6)
  const suffix = suffixes.get(key)
  // Never use temporary content or filenames in the tab, title tooltip or accessible label.
  const name = draft?.name || (temporary
    ? '临时窗口 ' + number
    : generator || draft?.filename || (draft?.input && looksLikeJwt(draft.input)
      ? 'JWT · 不保存草稿' : draft?.input.slice(0, 100).trim().replace(/\s+/g, ' ')) || action.label)
  return { action, number, name: suffix ? name + suffix : name, suffix }
}

function needsConfirmation(item: QuickWindow) {
  return hasQuickInput(item.draft) || !!(item.submitted && item.generator)
}

// Capture before the prompt opens. A slow confirmation should still reopen
// the original input, without transferring any write handle or editor history.
function snapshotForClose(item: QuickWindow): QuickWindow {
  const undo = item.clearUndo
  if (!undo) return item
  if (undo.expiresAt <= Date.now()) return { ...item, clearUndo: undefined }
  const draft = continueDraft(undo.draft, { ...undo.draft, name: item.draft?.name, submitted: item.submitted })
  return { ...item, clearUndo: undefined, draft }
}

export default function QuickWindows({
  windows, visible, logo, charmShortcut, shortcuts, onExit, onSettings, notify, ask, remember, onPick, ...props
}: Props) {
  const { items, current, vault, setVault, select, create, close, update, submit, rename } = windows
  const [renaming, setRenaming] = useState<string>()
  const [context, setContext] = useState<{ key: string; x: number; y: number }>()
  const [collapsed, setCollapsed] = useState(() => window.innerWidth <= 680)
  const compact = () => window.innerWidth <= 680
  function navigate(task: () => void) {
    task()
    if (compact()) setCollapsed(true)
  }
  const list = useRef<HTMLDivElement>(null)
  const inVault = vault === 'active'
  const selected = inVault ? 'vault' : current
  const activeWindow = items.find((item) => item.key === selected)
  const temporary = !!activeWindow?.temporary
  const unfinished = activeWindow && windows.pending.includes(activeWindow)
  const pending = windows.pending.filter(item => item.key !== selected)
  const start = () => navigate(() => create())
  const resume = () => navigate(() => {
    if (windows.pending.length > 1) onPick(true)
    else if (pending.length) select(pending[0].key)
  })
  const pendingTemp = items.find((item) => item.temporary && !item.submitted)
  const tempAction = pendingTemp?.clearedUntil || pendingTemp?.draft?.filename || hasQuickInput(pendingTemp?.draft)
    ? '继续临时输入' : '新建临时窗口'
  const openTemp = () => navigate(() => create(true))
  const files = useQuickFiles(selected, temporary, props.autoDetectPaste, windows.openFiles, notify)
  const opened = items.filter((item) => item.submitted)
  const byKey = new Map(opened.map((item) => [item.key, item]))
  const keys = [...byKey.keys()]
  const [vaultIndex, setVaultIndex] = useState<number>()
  if (vault !== 'closed') keys.splice(vaultIndex ?? keys.length, 0, 'vault')
  const sort = useToolSort([keys], ([order]) => {
    if (order.includes('vault')) setVaultIndex(order.indexOf('vault'))
    windows.reorder([order.filter((key) => key !== 'vault')])
  })
  const contextItem = context && byKey.get(context.key)

  useEffect(() => {
    const narrow = window.matchMedia('(max-width: 680px)')
    function resize() {
      if (narrow.matches) setCollapsed(true)
    }
    resize()
    narrow.addEventListener('change', resize)
    return () => narrow.removeEventListener('change', resize)
  }, [])

  useEffect(() => {
    if (visible && !collapsed) list.current?.querySelector('.active')?.scrollIntoView({ block: 'nearest' })
  }, [selected, collapsed, visible, activeWindow?.submitted])

  useEffect(() => {
    if (!visible || collapsed || props.focused) {
      setRenaming(undefined)
      setContext(undefined)
    }
  }, [visible, collapsed, props.focused])

  function closeWindow(key: string) {
    if (key === 'vault') return setVault('closed')
    const source = items.find((item) => item.key === key)
    if (!source) return
    const item = snapshotForClose(source)
    const run = () => {
      remember([item])
      close(key)
    }
    if (!needsConfirmation(item)) return run()
    ask({
      title: item.temporary ? '关闭临时窗口？' : '关闭这个窗口？',
      description: item.temporary
        ? '临时窗口不保存草稿。关闭后，输入和结果无法恢复。'
        : item.generator
          ? '生成结果不会保存，关闭后无法恢复。'
          : item !== source
            ? '刚刚清空了输入。关闭后，本次运行期间可按 ' + mod + ' Shift T 恢复清空前的内容。'
            : '关闭后会清除本地草稿。本次运行期间可按 ' + mod + ' Shift T 恢复最近关闭的普通窗口。',
      action: '关闭窗口',
      run,
    })
  }
  function closeOthers(key: string) {
    const others = opened.filter((item) => item.key !== key).map(snapshotForClose)
    const run = () => {
      remember(others)
      windows.closeOthers(key)
    }
    if (!others.some(needsConfirmation)) return run()
    const vaultNotice = key !== 'vault' && vault !== 'closed' ? '密码库也会锁定并关闭。' : ''
    const pendingNotice = items.some((item) => !item.submitted && hasQuickInput(item.draft))
      ? '未执行的输入会保留。' : ''
    ask({
      title: '关闭其他窗口？',
      description: '将关闭另外 ' + others.length + ' 个窗口并清除对应草稿。临时窗口和生成结果无法恢复。' + vaultNotice + pendingNotice,
      action: '关闭其他窗口',
      run,
    })
  }
  function showMenu(e: MouseEvent, key: string) {
    e.preventDefault()
    setContext({ key, x: e.clientX, y: e.clientY })
  }
  function runMenu(task: () => void) {
    setContext(undefined)
    task()
  }

  useEffect(() => {
    function shortcut(event: KeyboardEvent) {
      if (!visible || renaming || event.defaultPrevented || event.isComposing || event.altKey ||
        document.querySelector('dialog[open]')) return
      if (event.ctrlKey && event.key === 'Tab' && (keys.length || pending.length)) {
        event.preventDefault()
        setContext(undefined)
        const cycle = [...keys, ...windows.pending.map(item => item.key)]
        const next = adjacent(cycle, selected, event.shiftKey)
        navigate(() => next === 'vault' ? setVault('active') : select(next))
      } else if ((event.ctrlKey || event.metaKey) && !event.shiftKey && event.code === 'KeyW') {
        event.preventDefault()
        if (event.repeat) return
        setContext(undefined)
        if (inVault || activeWindow?.submitted || temporary || unfinished) closeWindow(selected)
        else notify('当前没有已打开的窗口')
      }
    }
    window.addEventListener('keydown', shortcut)
    return () => window.removeEventListener('keydown', shortcut)
  })

  const newMenu = (
    <Popover label="新建窗口选项" className="quick-new-options" trigger={<ChevronDown size={15} />}>
      <button aria-label="切换窗口" onClick={() => onPick()}>
        <Search size={16} />切换窗口<kbd>{mod} P</kbd>
      </button>
      <button aria-label={tempAction} onClick={openTemp}>
        <EyeOff size={16} />
        <span>
          {tempAction}
          <small>不保存草稿，关闭即清除</small>
        </span>
      </button>
    </Popover>
  )
  const inputLabel = activeWindow && (temporary || unfinished) && (
    <div className="quick-input-label" title={temporary ? '临时窗口不保存草稿，关闭后无法恢复' : '尚未执行的输入'}>
      {temporary ? <><EyeOff size={15} />临时窗口</> : <><SquarePen size={15} />未执行</>}
      {!activeWindow.submitted && (
        <IconButton label={temporary ? '关闭临时窗口' : '关闭未执行输入'} icon={X} size={14} run={() => closeWindow(current)} />
      )}
    </div>
  )

  function windowRow(key: string) {
    const row = {
      ...sort.item(key, 0),
      onContextMenu: (event: MouseEvent) => showMenu(event, key),
    }
    if (key === 'vault') {
      return (
        <div className="quick-row" key={key} {...row}>
          <button className={'quick-tab' + (inVault ? ' active' : '')} aria-current={inVault ? 'page' : undefined}
            onClick={() => navigate(() => setVault('active'))}>
            <ToolIcon id="vault" size={17} />
            <strong>密码库</strong>
          </button>
          <IconButton className="quick-close" label="关闭密码库" icon={X} size={15} run={() => setVault('closed')} />
        </div>
      )
    }
    const item = byKey.get(key)!
    const { action, name, number, suffix } = windowInfo(item, windows.fileSuffixes)
    const icon = item.temporary ? <EyeOff size={17} /> : <ToolIcon id={action.id} size={17} />
    if (renaming === key) {
      return (
        <div key={key} className="quick-tab rename-row">
          {icon}
          <input
            autoFocus
            aria-label="重命名"
            defaultValue={item.draft?.name || ''}
            placeholder="留空使用自动标题"
            maxLength={64}
            onFocus={(event) => event.currentTarget.select()}
            onBlur={(event) => {
              rename(key, event.currentTarget.value.trim())
              setRenaming(undefined)
            }}
            onKeyDown={(event) => {
              event.stopPropagation()
              if (event.nativeEvent.isComposing) return
              if (event.key === 'Enter') event.currentTarget.blur()
              if (event.key === 'Escape') setRenaming(undefined)
            }}
          />
        </div>
      )
    }
    return (
      <div className="quick-row" key={key} {...row}>
        <button
          className={'quick-tab' + (selected === key ? ' active' : '')}
          aria-current={selected === key ? 'page' : undefined}
          aria-label={'窗口 ' + number + ' ' + (item.temporary && item.draft?.name ? '临时 ' : '') + name}
          title={name + ' · 双击重命名，拖动排序，右键管理'}
          aria-keyshortcuts="F2 Alt+ArrowUp Alt+ArrowDown"
          onClick={() => navigate(() => select(key))}
          onDoubleClick={() => setRenaming(key)}
          onKeyDown={(event) => {
            if (event.key === 'F2') {
              event.preventDefault()
              setRenaming(key)
            }
          }}
        >
          {icon}
          <span>
            {suffix
              ? <strong className="quick-file-title"><b>{item.draft?.filename}</b>{suffix}</strong>
              : <strong>{name}</strong>}
            {item.clearedUntil && selected !== key
              ? <small>可撤销清空</small>
              : name !== action.label && <small title={action.label}>{action.windowLabel ?? action.label}</small>}
          </span>
        </button>
        <IconButton className="quick-rename" label={'重命名窗口 ' + number} icon={Pencil}
          size={14} run={() => setRenaming(key)} />
        <IconButton className="quick-close" label={'关闭窗口 ' + number} icon={X}
          size={15} run={() => closeWindow(key)} />
      </div>
    )
  }

  return (
    <div className={'quick-shell' + (collapsed ? ' quick-collapsed' : '')}>
      {!collapsed && !props.focused && (
        <aside className="quick-sidebar" aria-label="极简窗口">
          <div className="brandline">
            {inVault || activeWindow?.submitted ? logo : inputLabel || <span />}
            <IconButton label="收起窗口列表" icon={PanelLeft} run={() => setCollapsed(true)} />
          </div>
          <div className="quick-new-group">
            <button className="quick-new" onClick={start} title="新建窗口">
              <Plus size={17} />新建窗口
            </button>
            {newMenu}
          </div>
          {!!pending.length && (
            <button className="quick-resume" aria-label="继续输入" title="回到尚未执行的输入" onClick={resume}>
              <SquarePen size={16} />继续输入<small>{pending.length}</small>
            </button>
          )}
          <div ref={list} className="quick-list" aria-label="已打开的窗口" {...sort.list(0)}>
            {keys.map(windowRow)}
          </div>
          {shortcuts}
          <div className="side-bottom">
            <button onClick={onSettings}><Settings2 size={17} />设置</button>
            {charmShortcut}
            <div className="spacer" />
            <button aria-label="返回工作区" onClick={onExit}><ArrowLeft size={15} />返回工作区</button>
          </div>
        </aside>
      )}
      <main onClick={() => { if (!collapsed && compact()) setCollapsed(true) }}>
        {collapsed && !props.focused && (
          <header>
            <IconButton label="展开窗口列表" icon={PanelLeftOpen} run={() => setCollapsed(false)} />
            <IconButton label="新建窗口" icon={Plus} run={start} />
            {newMenu}
            {!!pending.length && <IconButton label="继续输入" className="quick-resume" icon={SquarePen} run={resume} />}
            {inputLabel}
            <div className="spacer" />
            {shortcuts}
            <button className="subtle" aria-label="返回工作区" title="返回工作区" onClick={onExit}>
              <ArrowLeft size={15} /><span>返回工作区</span>
            </button>
            {charmShortcut}
            <IconButton label="设置" icon={Settings2} run={onSettings} />
          </header>
        )}
        {items.map(({ key, draft, submitted, temporary, launch }) => {
          const active = visible && key === selected
          return (
            <Activity key={key} mode={active ? 'visible' : 'hidden'}>
              <QuickMode {...props} active={active} windowKey={key} initialDraft={draft}
                launchOption={launch?.option} onGenerate={windows.generate}
                submitted={!!submitted} onSubmit={submit} logo={logo} temporary={!!temporary}
                notify={notify} onOpenFiles={files.choose}
                openDraft={(next) => windows.openFiles([next], !!temporary)}
                onSaved={windows.saved} onDraft={update} />
            </Activity>
          )
        })}
        {visible && inVault && (
          <section className="workspace quick-vault">
            <Vault notify={notify} title={
              <div className="heading">
                <IconButton label="返回输入" icon={ArrowLeft} run={() => select(current)} />
                <h1>密码库</h1>
              </div>
            } />
          </section>
        )}
      </main>
      {context && (contextItem || context.key === 'vault') && (
        <ContextMenu x={context.x} y={context.y}
          label={contextItem ? windowInfo(contextItem, windows.fileSuffixes).name : '密码库'}
          dismiss={() => setContext(undefined)}
          rename={contextItem ? () => setRenaming(context.key) : undefined}>
          <button role="menuitem" tabIndex={-1} onClick={() => runMenu(openTemp)}>
            <EyeOff size={15} />{tempAction}
          </button>
          {contextItem && (
            <>
              <button role="menuitem" tabIndex={-1} onClick={() => runMenu(() => navigate(() => windows.duplicate(context.key)))}>
                <Copy size={15} />复制窗口
              </button>
              <button role="menuitem" tabIndex={-1} onClick={() => runMenu(() => setRenaming(context.key))}>
                <Pencil size={15} />重命名<kbd aria-hidden="true">F2</kbd>
              </button>
            </>
          )}
          <button role="menuitem" tabIndex={-1} onClick={() => runMenu(() => closeWindow(context.key))}>
            <X size={16} />关闭
          </button>
          {keys.length > 1 && (
            <button role="menuitem" tabIndex={-1} onClick={() => runMenu(() => closeOthers(context.key))}>
              <XCircle size={15} />关闭其他窗口
            </button>
          )}
        </ContextMenu>
      )}
      {files.reading && (
        <div className="toast quick-reading" role="status">
          <LoaderCircle size={15} />{files.reading}
          <button onClick={files.cancel}>取消</button>
        </div>
      )}
      {files.pair && (
        <JsonPair files={files.pair} autoDetectPaste={props.autoDetectPaste} close={files.cancel}
          open={() => files.load(files.pair!)} copy={props.copy} />
      )}
    </div>
  )
}
