import { changedFields, importSummary, type ImportPlan, type ImportSelection } from './vaultStore'
import { accountLabel } from './VaultSite'

export type ImportPreview = ImportPlan & {
  localRefs: ReadonlyMap<string, string>
  backupRefs: ReadonlyMap<string, string>
}

type Props = {
  plan: ImportPreview
  selected: ImportSelection
  setSelected: (value: ImportSelection) => void
  disabled: boolean
}

export default function VaultReview({ plan, selected, setSelected, disabled }: Props) {
  const { added, replacing } = importSummary(plan, selected)
  const { localRefs, backupRefs } = plan
  return (
    <div className="vault-review">
      <div className="vault-totals">
        <span>直接新增 <b>{plan.additions.length}</b></span>
        <span>相同 <b>{plan.same}</b></span>
        <span>需核对 <b>{plan.changes.length}</b></span>
      </div>
      {plan.additions.length > 0 && (
        <details className="vault-added">
          <summary>查看新增账号</summary>
          <ul>{plan.additions.map((item) => <li key={item.id}>{accountLabel(item, backupRefs.get(item.id))}</li>)}</ul>
        </details>
      )}
      {plan.changes.length > 0 ? (
        <>
          <p>默认保留本机。“单独保存”保留两份，“使用备份”替换本机记录。</p>
          {plan.ambiguous > 0 && <p>有 {plan.ambiguous} 个账号的网址和用户名重复，每个本机账号只能替换一次。</p>}
          <div className="vault-changes">
            {plan.changes.map(({ targets, backup, fields }) => {
              const choice = selected.get(backup.id)
              const target = choice && choice !== 'new' ? choice : undefined
              const local = targets.length === 1 ? targets[0] : target
              const differences = targets.length > 1 && target ? changedFields(target, backup) : fields
              const localRef = local && localRefs.get(local.id)
              const backupRef = backupRefs.get(backup.id)
              const label = accountLabel(backup, backupRef)
              const showLocal = local && (targets.length > 1 || localRef !== backupRef ||
                (localRef && local.id !== backup.id) || differences.some(field => field !== '密码' && field !== '备注'))
              const option = (index: number) => targets.length === 1 ? 'backup' : String(index)
              return (
                <div className="vault-change" key={backup.id} data-selected={!!choice}>
                  <div>
                    <strong>{backupRef && <span className="va-reference">{backupRef} · </span>}{accountLabel(backup)}</strong>
                    {showLocal && <small>本机 · {accountLabel(local, localRef)}</small>}
                    {differences.length > 0 && <small>{differences.join('、')}有变更</small>}
                    {!local && <small>{targets.length ? '本机有 ' + targets.length + ' 个可选账号' : '本机账号已与其他记录匹配'}</small>}
                  </div>
                  <select
                    aria-label={'选择导入版本 ' + label + (showLocal && localRef ? ' · 本机 ' + localRef : '')}
                    disabled={disabled}
                    value={target ? option(targets.indexOf(target)) : choice === 'new' ? 'new' : 'local'}
                    onChange={(event) => {
                      const value = event.target.value
                      const next = new Map(selected)
                      if (value === 'local') next.delete(backup.id)
                      else if (value === 'new') next.set(backup.id, 'new')
                      else next.set(backup.id, targets[value === 'backup' ? 0 : Number(value)])
                      setSelected(next)
                    }}
                  >
                    <option value="local">保留本机</option>
                    <option value="new">单独保存</option>
                    {targets.map((item, i) => (
                      <option key={item.id} value={option(i)} disabled={replacing.has(item) && item !== target}>
                        {targets.length === 1 ? (localRef ? '替换 ' + localRef : '使用备份') :
                          ['替换 ' + (localRefs.get(item.id) ?? (i + 1)), item.environment, item.group || '未分组', item.name].filter(Boolean).join(' · ')}
                      </option>
                    ))}
                  </select>
                </div>
              )
            })}
          </div>
        </>
      ) : (
        !plan.additions.length && <p>没有需要导入的账号。</p>
      )}
      {(!!plan.additions.length || !!selected.size) && (
        <p className="vault-plan" role="status">将新增 {added} 个账号，替换 {replacing.size} 个本机账号。</p>
      )}
    </div>
  )
}
