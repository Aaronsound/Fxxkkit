import { useState, type FormEvent } from 'react'
import { Modal, usePendingOperation } from './ui'
import { accountLabel, EnvironmentTag, SiteAddress } from './VaultSite'
import type { Account } from './vaultStore'

type Props = {
  matches: Account[]
  groups: string[]
  references: ReadonlyMap<string, string>
  close: () => void
  move: (ids: Set<string>, group: string) => Promise<void>
}

function BatchSite({ item, reference }: { item: Account; reference?: string }) {
  const url = new URL(item.url)
  return (
    <span className="va-batch-site">
      <span className="va-site-name">
        {reference && <span className="va-reference">{reference}</span>}
        <span>{item.name || url.host}</span>
        <EnvironmentTag value={item.environment} />
      </span>
      <small>
        <span>{item.username}</span>
        {(item.name || url.pathname !== '/') && <SiteAddress url={url} named={!!item.name} />}
      </small>
    </span>
  )
}

export default function VaultGroups({ matches, groups, references, close, move }: Props) {
  const [selected, setSelected] = useState(new Set<string>())
  const [target, setTarget] = useState('')
  const [name, setName] = useState('')
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const all = selected.size === matches.length
  const group = target === 'new' ? name.trim() : target.slice('group:'.length)
  const valid = target === 'new' ? !!group && group !== '未分组' : !!target
  const changed = matches.filter((item) => selected.has(item.id) && (item.group || '') !== group)
  const { requestClose, confirmation } = usePendingOperation(close, saving,
    selected.size ? `已选中 ${selected.size} 个账号。退出后将清空选择，账号分组保持不变。`
      : name.trim() || target.startsWith('group:') ? '退出后将丢失已填写的分组信息。' : '')

  async function submit(event: FormEvent) {
    event.preventDefault()
    if (!valid || !changed.length || saving) return
    setSaving(true)
    try {
      await move(new Set(changed.map((item) => item.id)), group)
      close()
    } catch {
      setError('保存失败，请重试')
      setSaving(false)
    }
  }

  return (
    <Modal title="批量分组" className="va-modal va-batch" close={requestClose}>
      <form autoComplete="off" onSubmit={submit}>
        <fieldset disabled={saving}>
          <div className="va-batch-list">
            <label>
              <input
                type="checkbox" checked={all}
                ref={(input) => { if (input) input.indeterminate = !all && selected.size > 0 }}
                onChange={() => setSelected(new Set(all ? [] : matches.map((item) => item.id)))}
              />
              全选当前结果
              <small>已选 {selected.size} / {matches.length}</small>
            </label>
            {matches.map((item) => (
              <label key={item.id} title={accountLabel(item, references.get(item.id))}>
                <input
                  type="checkbox" checked={selected.has(item.id)}
                  onChange={(event) => {
                    const next = new Set(selected)
                    if (event.target.checked) next.add(item.id)
                    else next.delete(item.id)
                    setSelected(next)
                  }}
                />
                <BatchSite item={item} reference={references.get(item.id)} />
                <small>{item.group || '未分组'}</small>
              </label>
            ))}
          </div>
          <label>
            目标分组
            <select value={target} onChange={(event) => setTarget(event.target.value)}>
              <option value="" disabled>选择分组</option>
              <option value="new">新建分组…</option>
              <option value="group:">未分组</option>
              {groups.filter(Boolean).map((item) => <option key={item} value={'group:' + item}>{item}</option>)}
            </select>
          </label>
          {target === 'new' && (
            <label>
              新分组名称
              <input autoFocus maxLength={40} spellCheck={false} value={name} onChange={(event) => setName(event.target.value)} />
            </label>
          )}
        </fieldset>
        {target === 'new' && group === '未分组' && <div className="va-error" role="alert">请直接选择“未分组”。</div>}
        {error && <div className="va-error" role="alert">{error}</div>}
        <footer>
          <button type="button" className="button" disabled={saving} onClick={requestClose}>取消</button>
          <button type="submit" className="primary" disabled={!valid || !changed.length || saving}>确认移动</button>
        </footer>
      </form>
      {confirmation}
    </Modal>
  )
}
