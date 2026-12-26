import { useEffect, useState, type FormEvent } from 'react'
import {
  Copy,
  ExternalLink,
  Eye,
  EyeOff,
  Globe,
  KeyRound,
  Pencil,
  Plus,
  Search,
  Trash2,
  X,
} from 'lucide-react'
import { IconButton, Modal } from './ui'
import type { Account } from './vaultStore'
import './vault-accounts.css'

type Props = {
  accounts: Account[]
  managing: boolean
  onSave: (next: Account[]) => Promise<void>
  copy: (text: string, password: boolean) => void
  notify: (message: string) => void
}

type Panel = { action: 'add' | 'edit' | 'delete'; entry: Account }
const labels = { add: '添加账号', edit: '编辑账号', delete: '删除账号' }

function website(raw: string): URL | null {
  const address = raw.trim()
  if (!address || /[\\\s]/.test(address) || address.startsWith('/')) return null
  try {
    const url = new URL(address.includes('://') ? address : 'https://' + address)
    if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password) return null
    return url
  } catch {
    return null
  }
}

export default function VaultAccounts({ accounts, onSave, copy, notify, managing }: Props) {
  const [query, setQuery] = useState('')
  const [filter, setFilter] = useState('')
  const [revealed, setRevealed] = useState<string>()
  const [panel, setPanel] = useState<Panel>()
  const [error, setError] = useState('')
  const [saving, setSaving] = useState(false)
  const keyword = query.trim().toLowerCase()
  const groups = [...new Set(accounts.map((entry) => entry.group || ''))].sort((a, b) => a.localeCompare(b, 'zh-CN'))
  const selected = groups.find((group) => 'group:' + group === filter)
  const matches = accounts.filter(({ name, url, username, group }) =>
    (selected === undefined || selected === (group || '')) &&
    [name, url, username, group || ''].some((value) => value.toLowerCase().includes(keyword)),
  )

  useEffect(() => {
    if (managing) setRevealed(undefined)
  }, [managing])

  useEffect(() => {
    if (!revealed) return
    const hide = () => setRevealed(undefined)
    const timer = window.setTimeout(hide, 15000)
    window.addEventListener('blur', hide)
    document.addEventListener('visibilitychange', hide)
    return () => {
      window.clearTimeout(timer)
      window.removeEventListener('blur', hide)
      document.removeEventListener('visibilitychange', hide)
    }
  }, [revealed])

  function show(next?: Panel) {
    setRevealed(undefined)
    setError('')
    setPanel(next)
  }

  function add() {
    show({
      action: 'add',
      entry: { id: crypto.randomUUID(), name: '', url: '', username: '', password: '', group: selected },
    })
  }

  function update(field: keyof Account, value: string) {
    if (!panel) return
    setError('')
    setPanel({ ...panel, entry: { ...panel.entry, [field]: value } })
  }

  async function save(event: FormEvent) {
    event.preventDefault()
    if (saving || !panel) return
    const { action, entry } = panel
    let next: Account[]
    if (action === 'delete') {
      next = accounts.filter((account) => account.id !== entry.id)
    } else {
      const url = website(entry.url)
      if (!url) return setError('请输入有效的 HTTP 或 HTTPS 网址')
      if (!entry.username.trim()) return setError('请输入用户名')
      if (!entry.password) return setError('请输入密码')
      const saved = { ...entry, name: entry.name.trim(), url: url.href, username: entry.username.trim(), group: entry.group?.trim() }
      if (saved.group === '未分组') return setError('请留空表示未分组。')
      next =
        action === 'add'
          ? [saved, ...accounts]
          : accounts.map((account) => (account.id === saved.id ? saved : account))
    }
    setSaving(true)
    setError('')
    try {
      await onSave(next)
      if (action !== 'delete' || !next.length) setQuery('')
      if (action !== 'delete' || !next.some((item) => (item.group || '') === selected)) setFilter('')
      show()
      notify(action === 'delete' ? '已删除账号' : '已保存账号')
    } catch {
      setError('保存失败，请重试')
    } finally {
      setSaving(false)
    }
  }

  const addButton = (
    <button className="primary" onClick={add}>
      <Plus size={16} />
      添加账号
    </button>
  )
  return (
    <div className="va">
      {accounts.length === 0 ? (
        <div className="va-empty">
          <span>
            <KeyRound size={25} />
          </span>
          <strong>还没有保存的账号</strong>
          {addButton}
        </div>
      ) : (
        <>
          <div className="va-actions">
            <div className="va-search">
              <Search size={16} />
              <input
                aria-label="搜索账号"
                placeholder="搜索网站、用户名或分组"
                autoComplete="off"
                spellCheck={false}
                value={query}
                onChange={(e) => {
                  setRevealed(undefined)
                  setQuery(e.target.value)
                }}
              />
              {query && <IconButton label="清空搜索" icon={X} size={15} run={() => setQuery('')} />}
            </div>
            <select className="va-groups" aria-label="筛选分组" value={selected === undefined ? '' : filter}
              onChange={(e) => { setRevealed(undefined); setFilter(e.target.value) }}>
              <option value="">全部分组</option>
              {groups.map((group) => <option key={group} value={'group:' + group}>{group || '未分组'}</option>)}
            </select>
            {addButton}
          </div>
          {matches.length === 0 ? (
            <div className="va-empty">没有找到相关账号</div>
          ) : (
            <div className="va-list">
              <div className="va-row va-head">
                <span>网站</span>
                <span>用户名</span>
                <span>密码</span>
                <span>操作</span>
              </div>
              {matches.map((entry) => {
                const url = website(entry.url)
                const visible = !managing && !panel && revealed === entry.id
                return (
                  <div key={entry.id} className="va-row">
                    <div className="va-site">
                      <span>
                        <Globe size={18} />
                      </span>
                      <div>
                        <a href={url?.href} target="_blank" rel="noopener noreferrer" title={entry.url}>
                          <strong>{entry.name || url?.host || entry.url}</strong>
                          {url && <ExternalLink size={13} />}
                        </a>
                        <small title={entry.group}>{entry.group && <span className="va-group">{entry.group}</span>}{entry.url}</small>
                      </div>
                    </div>
                    <div className="va-cell">
                      <span title={entry.username}>{entry.username}</span>
                      <IconButton
                        label="复制用户名"
                        icon={Copy}
                        size={16}
                        run={() => copy(entry.username, false)}
                      />
                    </div>
                    <div className="va-cell va-secret">
                      <span>{visible ? entry.password : '••••••••'}</span>
                      <IconButton
                        label={visible ? '隐藏密码' : '显示密码'}
                        size={17}
                        icon={visible ? EyeOff : Eye}
                        run={() => setRevealed(visible ? undefined : entry.id)}
                      />
                      <IconButton
                        label="复制密码"
                        icon={Copy}
                        size={16}
                        run={() => copy(entry.password, true)}
                      />
                    </div>
                    <div className="va-tools">
                      <IconButton
                        label="编辑账号"
                        icon={Pencil}
                        size={16}
                        run={() => show({ action: 'edit', entry })}
                      />
                      <IconButton
                        label="删除账号"
                        icon={Trash2}
                        size={16}
                        run={() => show({ action: 'delete', entry })}
                      />
                    </div>
                  </div>
                )
              })}
            </div>
          )}
        </>
      )}
      {panel && (
        <Modal
          title={labels[panel.action]}
          className="va-modal"
          close={() => {
            if (!saving) show()
          }}
        >
          <form
            onSubmit={save}
            autoComplete="off"
            onKeyDown={(event) => {
              if (event.key === 'Escape' && saving) event.preventDefault()
            }}
          >
            {panel.action === 'delete' ? (
              <p>
                确认删除「{panel.entry.name || panel.entry.url}」的账号「{panel.entry.username}
                」？删除后无法恢复。
              </p>
            ) : (
              <fieldset disabled={saving}>
                <label>
                  网站名称（选填）
                  <input
                    autoFocus
                    value={panel.entry.name}
                    placeholder="例如，公司邮箱"
                    spellCheck={false}
                    autoComplete="off"
                    onChange={(e) => update('name', e.target.value)}
                  />
                </label>
                <label>
                  分组（选填）
                  <input list="va-group-options" placeholder="选择或输入分组名称" maxLength={40}
                    value={panel.entry.group || ''} onChange={(e) => update('group', e.target.value)} />
                </label>
                <datalist id="va-group-options">
                  {groups.filter(Boolean).map((group) => <option key={group} value={group} />)}
                </datalist>
                <label>
                  网址
                  <input
                    inputMode="url"
                    value={panel.entry.url}
                    placeholder="https://mail.example.com"
                    spellCheck={false}
                    autoCapitalize="none"
                    autoComplete="off"
                    onChange={(e) => update('url', e.target.value)}
                  />
                </label>
                <label>
                  用户名
                  <input
                    value={panel.entry.username}
                    spellCheck={false}
                    autoCapitalize="none"
                    autoComplete="off"
                    onChange={(e) => update('username', e.target.value)}
                  />
                </label>
                <label htmlFor="va-password">密码</label>
                <div className="va-input">
                  <input
                    id="va-password"
                    value={panel.entry.password}
                    spellCheck={false}
                    autoCapitalize="none"
                    autoComplete="new-password"
                    type={revealed ? 'text' : 'password'}
                    onChange={(e) => update('password', e.target.value)}
                  />
                  <button
                    type="button"
                    className="icon-button"
                    aria-label={revealed ? '隐藏密码' : '显示密码'}
                    title={revealed ? '隐藏密码' : '显示密码'}
                    onClick={() => setRevealed(revealed ? undefined : panel.entry.id)}
                  >
                    {revealed ? <EyeOff size={17} /> : <Eye size={17} />}
                  </button>
                </div>
              </fieldset>
            )}
            {error && (
              <div className="va-error" role="alert">
                {error}
              </div>
            )}
            <footer>
              <button type="button" className="button" disabled={saving} onClick={() => show()}>
                取消
              </button>
              <button
                type="submit"
                className={panel.action === 'delete' ? 'button va-delete' : 'primary'}
                disabled={saving}
              >
                {panel.action === 'delete' ? '确认删除' : '保存'}
              </button>
            </footer>
          </form>
        </Modal>
      )}
    </div>
  )
}
