import { Activity, useEffect, useRef, useState, type ComponentProps, type ReactNode } from 'react'
import { ArrowLeft, PanelLeft, PanelLeftOpen, Pencil, Plus, Settings2, X } from 'lucide-react'
import QuickMode from './QuickMode'
import Vault from './Vault'
import { IconButton, ToolIcon } from './ui'
import { actions } from './quickActions'
import type { useQuickWindows } from './useQuickWindows'

type Props = Pick<ComponentProps<typeof QuickMode>, 'autoDetectPaste' | 'indent' | 'copy' | 'onOpen' | 'confirmReplace' | 'charm' | 'focused' | 'toggleFocus'> & {
  windows: ReturnType<typeof useQuickWindows>
  logo: ReactNode
  charmShortcut: ReactNode
  visible: boolean
  onExit: () => void
  onSettings: () => void
  notify: (message: string) => void
  ask: (prompt: { title: string; description: string; action: string; run: () => void }) => void
}

export default function QuickWindows({
  windows, visible, logo, charmShortcut, onExit, onSettings, notify, ask, ...props
}: Props) {
  const { items, current, vault, setVault, select, create, close, update, submit, rename } = windows
  const [renaming, setRenaming] = useState<string>()
  const [collapsed, setCollapsed] = useState(() => window.innerWidth <= 680)
  const compact = () => window.innerWidth <= 680
  function navigate(task: () => void) {
    task()
    if (compact()) setCollapsed(true)
  }
  const list = useRef<HTMLDivElement>(null)
  const inVault = vault === 'active'
  const selected = inVault ? 'vault' : current
  const currentSubmitted = items.find((item) => item.key === current)?.submitted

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
  }, [selected, collapsed, visible, currentSubmitted])

  useEffect(() => {
    if (!visible || collapsed) setRenaming(undefined)
  }, [visible, collapsed])

  function closeWindow(key: string, dirty: boolean) {
    if (!dirty) return close(key)
    ask({
      title: '关闭这个窗口？',
      description: '关闭后将清除这个窗口的输入、结果和本地草稿。',
      action: '关闭窗口',
      run: () => close(key),
    })
  }

  return (
    <div className={'quick-shell' + (collapsed ? ' quick-collapsed' : '')}>
      {!collapsed && !props.focused && (
        <aside className="quick-sidebar" aria-label="极简窗口">
          <div className="brandline">
            {inVault || currentSubmitted ? logo : <span />}
            <IconButton label="收起窗口列表" icon={PanelLeft} run={() => setCollapsed(true)} />
          </div>
          <button className="quick-new" onClick={() => navigate(create)} title="新建窗口">
            <Plus size={17} />新建窗口
          </button>
          <div ref={list} className="quick-list" aria-label="已打开的窗口">
            {items.filter((item) => item.submitted).map(({ key, draft, generator }) => {
              const action = actions.find((item) => item.label === (generator || draft?.label)) ?? actions[0]
              const text = draft?.input.slice(0, 100).trim().replace(/\s+/g, ' ')
              const name = draft?.name || generator || text || action.label
              const number = key.slice(6)
              if (renaming === key) {
                return (
                  <div key={key} className="quick-tab rename-row">
                    <ToolIcon id={action.id} size={17} />
                    <input
                      autoFocus
                      aria-label="重命名"
                      defaultValue={draft?.name || ''}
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
                <div className="quick-row" key={key}>
                  <button
                    className={'quick-tab' + (selected === key ? ' active' : '')}
                    aria-current={selected === key ? 'page' : undefined}
                    aria-label={'窗口 ' + number + ' ' + name}
                    title={name + ' · 双击重命名'}
                    onClick={() => navigate(() => select(key))}
                    onDoubleClick={() => setRenaming(key)}
                    onKeyDown={(event) => {
                      if (event.key === 'F2') {
                        event.preventDefault()
                        setRenaming(key)
                      }
                    }}
                  >
                    <ToolIcon id={action.id} size={17} />
                    <span><strong>{name}</strong>{name !== action.label && <small>{action.label}</small>}</span>
                  </button>
                  <IconButton className="quick-rename" label={'重命名窗口 ' + number} icon={Pencil}
                    size={14} run={() => setRenaming(key)} />
                  <IconButton className="quick-close" label={'关闭窗口 ' + number} icon={X}
                    size={15} run={() => closeWindow(key, !!draft?.input)} />
                </div>
              )
            })}
            {vault !== 'closed' && (
              <div className="quick-row">
                <button className={'quick-tab' + (inVault ? ' active' : '')} aria-current={inVault ? 'page' : undefined}
                  onClick={() => navigate(() => setVault('active'))}>
                  <ToolIcon id="vault" size={17} />
                  <strong>密码库</strong>
                </button>
                <IconButton className="quick-close" label="关闭密码库" icon={X} size={15} run={() => setVault('closed')} />
              </div>
            )}
          </div>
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
            <IconButton label="新建窗口" icon={Plus} run={create} />
            <div className="spacer" />
            <button className="subtle" aria-label="返回工作区" onClick={onExit}><ArrowLeft size={15} />返回工作区</button>
            {charmShortcut}
            <IconButton label="设置" icon={Settings2} run={onSettings} />
          </header>
        )}
        {items.map(({ key, draft, submitted }) => {
          const active = visible && key === selected
          return (
            <Activity key={key} mode={active ? 'visible' : 'hidden'}>
              <QuickMode {...props} active={active} windowKey={key} initialDraft={draft}
                submitted={!!submitted} onSubmit={submit} logo={logo}
                onDraft={update} onVault={() => setVault('active')} />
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
    </div>
  )
}
