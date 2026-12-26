import { useEffect, useMemo, useState, type FormEvent } from 'react'
import {
  Copy,
  Dices,
  ExternalLink,
  Eye,
  EyeOff,
  FolderInput,
  Globe,
  KeyRound,
  Pencil,
  Plus,
  Search,
  StickyNote,
  Trash2,
  X,
} from 'lucide-react'
import { newPassword } from './Generators'
import { DiscardChanges, IconButton, Modal } from './ui'
import VaultGroups from './VaultGroups'
import { accountLabel, accountReferences, environments, EnvironmentTag, siteLabel, SiteAddress } from './VaultSite'
import { byLogin, loginIdentity, type Account } from './vaultStore'
import './vault-accounts.css'

type Props = {
  accounts: Account[]
  managing: boolean
  onSave: (next: Account[]) => Promise<void>
  copy: (text: string, password: boolean) => void
  notify: (message: string) => void
}

type Panel = {
  action: 'add' | 'edit' | 'delete'
  entry: Account
  generated?: boolean
  allowDuplicate?: boolean
  focusNote?: boolean
}
const labels = { add: '添加账号', edit: '编辑账号', delete: '删除账号' }
const fields = ['name', 'url', 'username', 'password', 'group', 'environment', 'note'] as const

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
  const [envFilter, setEnvFilter] = useState('')
  const [revealed, setRevealed] = useState<string>()
  const [panel, setPanel] = useState<Panel & { initial: Account }>()
  const [discarding, setDiscarding] = useState(false)
  const [grouping, setGrouping] = useState(false)
  const [error, setError] = useState('')
  const [saving, setSaving] = useState(false)
  const groups = useMemo(() => [...new Set(accounts.map((entry) => entry.group || ''))]
    .sort((a, b) => a.localeCompare(b, 'zh-CN')), [accounts])
  const { environmentOptions, usedEnvironments } = useMemo(() => {
    const used = new Set(accounts.map(entry => entry.environment || ''))
    const environmentOptions = [...new Set([...environments, ...used])].filter(Boolean)
    const usedEnvironments = environmentOptions.filter(item => used.has(item))
    if (usedEnvironments.length && used.has('')) usedEnvironments.push('')
    return { environmentOptions, usedEnvironments }
  }, [accounts])
  const selected = groups.find((group) => 'group:' + group === filter)
  const selectedEnv = usedEnvironments.find(item => 'env:' + item === envFilter)
  const references = useMemo(() => accountReferences(accounts), [accounts])
  const matches = useMemo(() => {
    const terms = query.toLowerCase().split(/\s+/).filter(Boolean)
    return accounts.filter(({ id, name, url, username, group, environment, note }) => {
      if (selected !== undefined && selected !== (group || '')) return false
      if (selectedEnv !== undefined && selectedEnv !== (environment || '')) return false
      if (!terms.length) return true
      // Search the account fields together, never its password.
      const text = [name, url, username, group, environment, note].join('\n').toLowerCase()
      const reference = references.get(id)?.toLowerCase()
      return terms.every(term => reference === term || text.includes(term))
    })
  }, [accounts, references, selected, selectedEnv, query])
  const candidate = panel?.action === 'delete' ? undefined : panel?.entry
  const url = website(candidate?.url || '')
  const username = candidate?.username.trim()
  const login = url && username ? loginIdentity({ url: url.href, username }) : undefined
  const logins = useMemo(() => byLogin(accounts), [accounts])
  const environment = candidate?.environment?.trim() || ''
  // A previously accepted duplicate can still update its password or notes.
  // Recheck other records if the login changes or its environment now overlaps.
  const newLogin = login && (panel?.action !== 'edit' || login !== loginIdentity(panel.initial))
  const changedEnv = environment !== (panel?.initial.environment?.trim() || '')
  const existing = (login && logins.get(login) || []).filter(item =>
    item.id !== candidate?.id && (newLogin || (changedEnv && (item.environment?.trim() || '') === environment)))
  const duplicate = existing.length > 0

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

  function search(value: string) {
    setRevealed(undefined)
    setQuery(value)
  }

  function show(next?: Panel) {
    setRevealed(undefined)
    setError('')
    setDiscarding(false)
    setPanel(next && { ...next, initial: next.entry })
  }

  function requestClose() {
    if (!panel || saving) return
    const changed = fields.some(key => (panel.initial[key] ?? '') !== (panel.entry[key] ?? ''))
    if (!changed) return show()
    setRevealed(undefined)
    setDiscarding(true)
  }

  function add() {
    show({
      action: 'add',
      entry: { id: crypto.randomUUID(), name: '', url: '', username: '', password: '',
        group: selected, environment: selectedEnv },
    })
  }

  function update(field: keyof Account, value: string, generated = false) {
    if (!panel) return
    setError('')
    setPanel({
      ...panel,
      entry: { ...panel.entry, [field]: value },
      generated: field === 'password' ? generated : panel.generated,
      allowDuplicate: field === 'url' || field === 'username' || field === 'environment' ? false : panel.allowDuplicate,
    })
  }

  async function move(ids: Set<string>, group: string) {
    await onSave(accounts.map((entry) => ids.has(entry.id) ? { ...entry, group } : entry))
    setFilter('group:' + group)
    search('')
    notify('已更新 ' + ids.size + ' 个账号的分组')
  }

  async function save(event: FormEvent) {
    event.preventDefault()
    if (saving || !panel || (duplicate && !panel.allowDuplicate)) return
    const { action, entry } = panel
    let next: Account[]
    if (action === 'delete') {
      next = accounts.filter((account) => account.id !== entry.id)
    } else {
      if (!url) return setError('请输入有效的 HTTP 或 HTTPS 网址')
      if (!username) return setError('请输入用户名')
      if (!entry.password) return setError('请输入密码')
      const saved = { ...entry, name: entry.name.trim(), url: url.href, username,
        group: entry.group?.trim(), environment: environment || undefined }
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
      if (action === 'add' || !next.length) search('')
      if (action === 'add' || !next.some((item) => (item.group || '') === selected)) setFilter('')
      if (action === 'add' || !next.some((item) => (item.environment || '') === selectedEnv)) setEnvFilter('')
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
                placeholder={references.size ? '搜索账号或 #编号，空格分隔关键词' : '搜索账号，多个关键词用空格分隔'}
                autoComplete="off"
                spellCheck={false}
                value={query}
                onChange={(e) => search(e.target.value)}
              />
              {query && <IconButton label="清空搜索" icon={X} size={15} run={() => search('')} />}
            </div>
            <select className="va-groups" aria-label="筛选分组" value={selected === undefined ? '' : filter}
              onChange={(e) => { setRevealed(undefined); setFilter(e.target.value) }}>
              <option value="">全部分组</option>
              {groups.map((group) => <option key={group} value={'group:' + group}>{group || '未分组'}</option>)}
            </select>
            {usedEnvironments.length > 0 && (
              <select className="va-groups" aria-label="筛选环境" value={selectedEnv === undefined ? '' : envFilter}
                onChange={(e) => { setRevealed(undefined); setEnvFilter(e.target.value) }}>
                <option value="">全部环境</option>
                {usedEnvironments.map(item => <option key={item} value={'env:' + item}>{item || '未设置环境'}</option>)}
              </select>
            )}
            <button className="button" disabled={!matches.length} onClick={() => {
              setRevealed(undefined)
              setGrouping(true)
            }}>
              <FolderInput size={16} />批量分组
            </button>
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
                const url = new URL(entry.url)
                const reference = references.get(entry.id)
                const visible = !managing && !panel && revealed === entry.id
                return (
                  <div key={entry.id} className="va-row">
                    <div className="va-site">
                      <span className={reference ? 'va-reference' : undefined}>
                        {reference || <Globe size={18} />}
                      </span>
                      <div>
                        <div className="va-site-name">
                          <a href={url.href} target="_blank" rel="noopener noreferrer" title={siteLabel(url)}>
                            <strong>{entry.name || url.host}</strong>
                            <ExternalLink size={13} />
                          </a>
                          <EnvironmentTag value={entry.environment} />
                          {entry.note && (
                            <IconButton label="查看备注" size={15} icon={StickyNote}
                              run={() => show({ action: 'edit', entry, focusNote: true })} />
                          )}
                        </div>
                        <small>
                          {entry.group && <span className="va-group" title={entry.group}>{entry.group}</span>}
                          <SiteAddress url={url} named={!!entry.name} />
                        </small>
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
      {grouping && <VaultGroups matches={matches} groups={groups} references={references} move={move} close={() => setGrouping(false)} />}
      {panel && (
        <Modal
          title={labels[panel.action]}
          className={panel.action === 'delete' ? 'va-modal' : 'va-modal va-account'}
          close={requestClose}
        >
          <form onSubmit={save} autoComplete="off">
            {panel.action === 'delete' ? (
              <p>
                确认删除账号「{accountLabel(panel.entry, references.get(panel.entry.id))}」？删除后无法恢复。
              </p>
            ) : (
              <fieldset disabled={saving}>
                <div className="va-pair">
                  <label>
                    网站名称（选填）
                    <input
                      autoFocus={!panel.focusNote}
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
                      spellCheck={false} value={panel.entry.group || ''} onChange={(e) => update('group', e.target.value)} />
                  </label>
                </div>
                <datalist id="va-group-options">
                  {groups.filter(Boolean).map((group) => <option key={group} value={group} />)}
                </datalist>
                <div className="va-pair va-url">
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
                    环境（选填）
                    <input list="va-environment-options" placeholder="选择或输入" maxLength={20}
                      spellCheck={false} autoComplete="off" value={panel.entry.environment || ''}
                      onChange={(e) => update('environment', e.target.value)} />
                  </label>
                </div>
                <datalist id="va-environment-options">
                  {environmentOptions.map((item) => <option key={item} value={item} />)}
                </datalist>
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
                {duplicate && (
                  <div className="va-duplicate" role="alert">
                    <small>相同网址和用户名 · {existing.slice(0, 3).map((item) =>
                      [references.get(item.id), item.name, item.environment, item.group].filter(Boolean).join(' · ') || item.username,
                    ).join('，')}{existing.length > 3 && '…'}</small>
                    <label>
                      <input
                        type="checkbox" checked={!!panel.allowDuplicate}
                        onChange={(event) => setPanel({ ...panel, allowDuplicate: event.target.checked })}
                      />
                      仍要单独保存
                    </label>
                  </div>
                )}
                <div className="va-password-label">
                  <label htmlFor="va-password">密码</label>
                  {panel.action === 'add' && (
                    <button
                      type="button"
                      title={panel.entry.password && !panel.generated ? '请先清空已输入的密码' : '生成 20 位随机密码'}
                      disabled={!!panel.entry.password && !panel.generated}
                      onClick={() => {
                        setRevealed(undefined)
                        update('password', newPassword(20), true)
                      }}
                    >
                      <Dices size={15} />{panel.generated ? '重新生成' : '生成随机密码'}
                    </button>
                  )}
                </div>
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
                <label htmlFor="va-note">备注（选填）</label>
                <textarea
                  id="va-note" rows={2} spellCheck={false} autoComplete="off" autoFocus={panel.focusNote}
                  value={panel.entry.note || ''} placeholder="与账号一起加密保存"
                  onChange={(event) => update('note', event.target.value)}
                />
              </fieldset>
            )}
            {error && (
              <div className="va-error" role="alert">
                {error}
              </div>
            )}
            <footer>
              <button type="button" className="button" disabled={saving} onClick={requestClose}>
                取消
              </button>
              <button
                type="submit"
                className={panel.action === 'delete' ? 'button va-delete' : 'primary'}
                disabled={saving || (duplicate && !panel.allowDuplicate)}
              >
                {panel.action === 'delete' ? '确认删除' : '保存'}
              </button>
            </footer>
          </form>
        </Modal>
      )}
      {discarding && (
        <DiscardChanges message="关闭后，未保存的账号信息将丢失。"
          cancel={() => setDiscarding(false)} discard={() => show()} />
      )}
    </div>
  )
}
