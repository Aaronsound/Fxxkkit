import { Check, ChevronDown, Code2, GitCompare, ListTree } from 'lucide-react'
import { Popover } from './ui'
import { actions, type Action } from './quickActions'

const jsonActions = actions.filter((item) => item.id === 'json' || (item.id === 'csv' && item.mode === 1))
const shortcuts = ['JSON 格式化', 'JSON 压缩', 'JSON 字符串转义', 'JSON 字符串还原']
const shortLabels = ['格式化', '压缩', '转义', '还原']

export function JsonViewSwitch({ tree, setTree, disabled, limited, language = 'json' }: {
  language?: 'json' | 'xml'
  tree: boolean
  setTree: (value: boolean) => void
  disabled: boolean
  limited: boolean
}) {
  return (
    <div className="segment quick-json-view" role="group" aria-label={language.toUpperCase() + ' 视图'}>
      <button aria-pressed={!tree} onClick={() => setTree(false)}>
        <Code2 size={15} />代码
      </button>
      <button aria-pressed={tree} disabled={disabled}
        title={limited ? '结果超过 2 MB，仅支持分段代码视图' : '查看属性结构，点击节点复制路径或字段值'}
        onClick={() => setTree(true)}>
        <ListTree size={15} />树形
      </button>
    </div>
  )
}

export function JsonTools({ action, choose, compare }: {
  action: Action
  choose: (next: Action) => void
  compare: () => void
}) {
  return (
    <div className="quick-json-tools">
      {shortcuts.map((label, index) => {
        const item = jsonActions.find((entry) => entry.label === label)!
        return (
          <button key={label} className="quick-json-shortcut" title={item.label}
            aria-pressed={action === item} onClick={() => choose(item)}>
            {shortLabels[index]}
          </button>
        )
      })}
      <Popover className="quick-json-menu" label="JSON 操作"
        trigger={<><span className="quick-json-more">更多</span><span className="quick-json-all">操作</span><ChevronDown size={14} /></>}>
        {jsonActions.map((item) => (
          <button key={item.label} className={shortcuts.includes(item.label) ? 'quick-json-duplicate' : ''}
            onClick={() => choose(item)}>
            {item.label}
            {item === action && <Check size={15} />}
          </button>
        ))}
        <button onClick={compare}><GitCompare size={15} />JSON 对比</button>
      </Popover>
    </div>
  )
}
