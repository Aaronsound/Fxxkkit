import { numberBases, operations, type ToolId } from './catalog'
import { convertTime, timeUnits } from './time'
import { newPassword, uuid } from './Generators'
import { extras } from './extraActions'
import type { PasteKind } from './detectPaste'
import type { JsonStep } from './jsonChain'

export const categories = ['全部', '格式化', '编解码', '文本', '实用', '进制'] as const
export type Category = (typeof categories)[number]
export type Action = {
  id: ToolId
  category: Exclude<Category, '全部'>
  label: string
  windowLabel?: string
  mode: number
  paste?: PasteKind
  jsonSteps?: JsonStep[]
  from?: number
  to?: number
  placeholder?: string
  transform?: (input: string, indent?: string) => string
}

export const actions: Action[] = []
function add(id: ToolId, category: Action['category'], labels: (string | [string, PasteKind])[]) {
  labels.forEach((item, mode) => {
    const [label, paste] = typeof item === 'string' ? [item] : item
    actions.push({ id, label, mode, category, paste })
  })
}
add('json', '格式化', [['JSON 格式化', 'json'], 'JSON 压缩'])
export const restoreJson: Action = {
  id: 'json', mode: 0, category: '格式化', label: 'JSON 还原并格式化', paste: 'escapedJson',
  windowLabel: '还原并格式化', jsonSteps: ['还原', '格式化'],
}
actions.push(restoreJson)
add('xml', '格式化', [['XML 格式化', 'xml'], 'XML 压缩'])
add('sql', '格式化', [['SQL 格式化', 'sql'], 'MySQL 格式化', 'PostgreSQL 格式化', 'SQL Server 格式化'])
add('base64', '编解码', ['Base64 编码', ['Base64 解码', 'base64']])
add('url', '编解码', [
  ['URL 编码', 'url'],
  ['URL 解码', 'encodedUrl'],
  ['URL 参数转 JSON', 'query'],
])
add('md', '格式化', [['Markdown 预览', 'markdown']])

function amount(input: string, min: number, max: number, fallback: number) {
  const text = input.trim()
  if (!text) return fallback
  const n = Number(text)
  if (!/^\d+$/.test(text) || n < min || n > max)
    throw new Error('请输入 ' + min + ' 到 ' + max + ' 之间的整数')
  return n
}
actions.push(
  {
    id: 'uuid',
    category: '实用',
    label: 'UUID 生成',
    mode: 0,
    placeholder: '输入数量（1–100），留空生成 1 个 UUID',
    transform: (s) => Array.from({ length: amount(s, 1, 100, 1) }, uuid).join('\n'),
  },
  {
    id: 'password',
    category: '实用',
    label: '密码生成',
    mode: 0,
    placeholder: '输入长度（4–128），留空生成 20 位随机密码',
    transform: (s) => newPassword(amount(s, 4, 128, 20)),
  },
  { id: 'vault', category: '实用', label: '打开密码库', mode: 0 },
)
for (const unit of timeUnits) {
  for (const fromDate of [false, true]) {
    actions.push({
      id: 'time',
      category: '实用',
      mode: fromDate ? unit.dateMode : unit.stampMode,
      paste: fromDate ? unit.date : unit.stamp,
      label: (fromDate ? '日期转时间戳' : '时间戳转日期') + '（' + unit.name + '）',
      placeholder: fromDate
        ? '输入本地时间或带时区的日期，如 2026-01-01T08:00:00.123456+08:00'
        : '输入' + unit.name + '时间戳，例如 ' + '1767225600123456'.slice(0, unit.digits),
      transform: (input) => {
        if (!input.trim()) throw new Error('请先输入要转换的内容')
        const data = convertTime(input, fromDate, unit.id)
        if (data.error) throw new Error(data.error)
        return fromDate ? data.stamp : data.local
      },
    })
  }
}
add('unicode', '编解码', ['Unicode 转义', ['Unicode 还原', 'unicode']])
add('csv', '格式化', [['CSV 转 JSON', 'csv'], 'JSON 转 CSV'])
operations.text!.forEach((label, mode) => {
  if (label === 'HTML 实体还原') actions.push({ id: 'text', category: '编解码', label, mode, paste: 'htmlEntities' })
  else actions.push({ id: 'text', category: '文本', label, mode })
})
for (const item of extras) {
  const category =
    item.id === 'json'
      ? '格式化'
      : item.id === 'text' && !item.label.startsWith('HTML')
        ? '文本'
        : '编解码'
  actions.push({ ...item, category, mode: 0 })
}
add('hash', '实用', operations.hash!)
const pasteByBase: Partial<Record<number, PasteKind>> = { 2: 'binary', 8: 'octal', 16: 'hex' }
for (const from of numberBases) {
  for (const to of numberBases) {
    if (from !== to)
      actions.push({
        id: 'number',
        category: '进制',
        label: from + ' 进制转 ' + to + ' 进制',
        paste: to === 10 ? pasteByBase[from] : undefined,
        from,
        to,
        mode: 0,
      })
  }
}
