import type { Account, ImportPlan } from './vaultStore'

type Props = {
  plan: ImportPlan
  selected: Set<string>
  setSelected: (value: Set<string>) => void
  disabled: boolean
}

function summary(account: Account) {
  const url = new URL(account.url)
  const site = (url.protocol === 'https:' ? '' : url.protocol + '//') + url.host +
    (url.pathname === '/' ? '' : url.pathname)
  return [account.name, site, account.username, account.group].filter(Boolean).join(' · ')
}

export default function VaultReview({ plan, selected, setSelected, disabled }: Props) {
  return (
    <div className="vault-review">
      <div className="vault-totals">
        <span>新增 <b>{plan.additions.length}</b></span>
        <span>相同 <b>{plan.same}</b></span>
        <span>有变更 <b>{plan.changes.length}</b></span>
      </div>
      {plan.ambiguous > 0 && (
        <p>另有 {plan.ambiguous} 个账号的匹配关系不唯一，已跳过。请先检查重复的网址和用户名。</p>
      )}
      {plan.additions.length > 0 && (
        <details className="vault-added">
          <summary>查看新增账号</summary>
          <ul>{plan.additions.map((item) => <li key={item.id}>{summary(item)}</li>)}</ul>
        </details>
      )}
      {plan.changes.length > 0 ? (
        <>
          <p>默认保留本机版本。选择“使用备份”会替换该账号的全部变更字段。</p>
          <div className="vault-changes">
            {plan.changes.map(({ local, backup, fields }) => {
              const replace = selected.has(local.id)
              return (
                <div className="vault-change" key={local.id} data-replace={replace}>
                  <div>
                    <strong>{summary(local)}</strong>
                    {fields.some((field) => field !== '密码' && field !== '备注') && <small>备份 · {summary(backup)}</small>}
                    <small>{fields.join('、')}有变更</small>
                  </div>
                  <select
                    aria-label={'选择导入版本 ' + summary(local)}
                    disabled={disabled}
                    value={replace ? 'backup' : 'local'}
                    onChange={(event) => {
                      const next = new Set(selected)
                      if (event.target.value === 'backup') next.add(local.id)
                      else next.delete(local.id)
                      setSelected(next)
                    }}
                  >
                    <option value="local">保留本机</option>
                    <option value="backup">使用备份</option>
                  </select>
                </div>
              )
            })}
          </div>
        </>
      ) : (
        !plan.additions.length && !plan.ambiguous && <p>没有需要导入的账号。</p>
      )}
      {(!!plan.additions.length || !!selected.size) && (
        <p className="vault-plan" role="status">将新增 {plan.additions.length} 个账号，替换 {selected.size} 个本机账号。</p>
      )}
    </div>
  )
}
