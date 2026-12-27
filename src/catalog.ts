import {
  Braces,
  CodeXml,
  FileText,
  NotebookPen,
  CaseSensitive,
  Database,
  GitCompare,
  KeyRound,
  Link2,
  Binary,
  Languages,
  FileSpreadsheet,
  Fingerprint,
  LockKeyhole,
  Vault,
  Clock3,
  Hash,
  Regex,
} from 'lucide-react'
import { base64 } from './transforms'
import { hashes } from './convert'

export const mac = /Mac|iPhone|iPad/.test(navigator.platform)
export const mod = mac ? '⌘' : 'Ctrl'

const markdownExample = `# 订单接口联调记录

查询订单 \`ORD-2026-001\`，核对支付结果和商品明细。

## 请求信息

- **方法** · GET
- **路径** · \`/api/orders/ORD-2026-001\`

## 返回结果

\`\`\`json
{
  "orderId": "ORD-2026-001",
  "status": "paid"
}
\`\`\`

> 支付成功后，订单状态应更新为 \`paid\`。

## 待确认

1. 验证重复请求返回的订单状态。
2. 检查退款后的金额和时间。\n`

const order = [
  '{"code":200, "message":"success",',
  ' "data":{"orderId":"ORD-2026-001",',
  ' "status":"paid", "customer":{',
  '   "id":1024, "name":"林小满",',
  '   "email":"lin@example.com"},',
  ' "items":[{"name":"机械键盘",',
  '   "price":399, "qty":2}],',
  ' "total":798, "currency":"CNY",',
  ' "isPaid":true, "remark":null',
  '}}',
].join('\n')

const orderXml = [
  '<?xml version="1.0" encoding="UTF-8"?>',
  '<order id="ORD-2026-001" status="paid">',
  '<customer id="1024"><name>林小满</name><email>lin@example.com</email></customer>',
  '<items><item qty="2"><name>机械键盘</name><price>399</price></item></items>',
  '<total currency="CNY">798</total></order>',
].join('\n')

export const tools = {
  json: {
    name: 'JSON 格式化',
    icon: Braces,
    color: '#7851df',
    info: '美化、压缩、校验与树形查看',
    sample: order,
  },
  xml: {
    name: 'XML 格式化',
    icon: CodeXml,
    color: '#f08031',
    info: '整理 XML 缩进，查看文档结构',
    sample: orderXml,
  },
  md: {
    name: 'Markdown 编辑',
    icon: FileText,
    color: '#3182ed',
    info: '编辑文档与实时分栏预览',
    sample: markdownExample,
  },
  notes: {
    name: '随手记',
    icon: NotebookPen,
    color: '#e49819',
    info: '随手记录笔记，管理待办清单',
    sample: '',
  },
  text: {
    name: '文本处理',
    icon: CaseSensitive,
    color: '#13a18e',
    info: '按行去重、排序与大小写转换',
    sample: 'Apple\nOrange\nOrange\nPear\nBanana\nApple',
  },
  diff: {
    name: '文本对比',
    icon: GitCompare,
    color: '#087ea4',
    info: '逐行查看两份文本的增删和修改',
    sample: '',
  },
  sql: {
    name: 'SQL 格式化',
    icon: Database,
    color: '#3478c8',
    info: '整理 SQL 缩进，支持多种数据库',
    sample: "select o.id, o.amount, c.name from orders o left join customers c on c.id = o.customer_id where o.status = 'paid' and o.amount > 100 order by o.amount desc;",
  },
  jwt: {
    name: 'JWT 解析',
    icon: KeyRound,
    color: '#d06142',
    info: '离线查看令牌内容和过期时间',
    sample: '',
  },
  base64: {
    name: 'Base64 编解码',
    icon: Binary,
    color: '#277fe0',
    info: 'UTF-8 文本编码与解码',
    sample: base64(order, false),
  },
  url: {
    name: 'URL 编解码',
    icon: Link2,
    color: '#089f91',
    info: '转换网址参数中的特殊字符',
    sample: '关键词=机械键盘&颜色=深空灰',
  },
  unicode: {
    name: 'Unicode 转换',
    icon: Languages,
    color: '#a75bd5',
    info: 'Unicode 转义与还原',
    sample: '你好，世界！🌍',
  },
  csv: {
    name: 'CSV ↔ JSON',
    icon: FileSpreadsheet,
    color: '#16a179',
    info: '表格与 JSON 数组互转',
    sample: 'name,price,qty\n机械键盘,399,1\n无线鼠标,129,2',
  },
  time: {
    name: '时间戳转换',
    icon: Clock3,
    color: '#f08920',
    info: '时间戳、日期与时区换算',
    sample: '',
  },
  password: {
    name: '密码生成',
    icon: LockKeyhole,
    color: '#dd5778',
    info: '自选长度与字符的随机密码',
    sample: '',
  },
  vault: {
    name: '密码库',
    icon: Vault,
    color: '#6954d9',
    info: '加密保存网址、用户名和密码',
    sample: '',
  },
  hash: {
    name: '哈希计算',
    icon: Hash,
    color: '#7d5ce5',
    info: '计算文本的 SHA 系列摘要',
    sample: 'Hello, Fxxkkit!',
  },
  uuid: {
    name: 'UUID 生成',
    icon: Fingerprint,
    color: '#2589ce',
    info: '单个或批量生成 UUID v4',
    sample: '',
  },
  number: {
    name: '进制转换',
    icon: Regex,
    color: '#008e8e',
    info: '二、八、十与十六进制互转',
    sample: '65535',
  },
}

export type ToolId = keyof typeof tools
export const ids = Object.keys(tools) as ToolId[]
export const groups: { name: string; ids: ToolId[] }[] = [
  { name: '格式化与编辑', ids: ['json', 'xml', 'md', 'notes', 'sql', 'diff'] },
  { name: '编码与转换', ids: ['base64', 'url', 'unicode', 'csv', 'jwt', 'text'] },
  { name: '实用工具', ids: ['time', 'password', 'vault', 'hash', 'uuid', 'number'] },
]
const directoryNames = { all: '全部工具', opened: '已打开' }
export type Page = ToolId | keyof typeof directoryNames
export function isTool(id: Page): id is ToolId {
  return Object.hasOwn(tools, id)
}
export const titleOf = (id: Page) => (isTool(id) ? tools[id].name : directoryNames[id])

export const numberBases = [2, 8, 10, 16]
export const operations: Partial<Record<ToolId, string[]>> = {
  json: ['格式化', '压缩', '键名排序', '转义', '还原'],
  xml: ['格式化', '压缩'],
  sql: ['通用 SQL', 'MySQL', 'PostgreSQL', 'SQL Server'],
  unicode: ['转义', '反转义'],
  base64: ['编码', '解码'],
  url: ['编码', '解码', '参数转 JSON'],
  csv: ['转 JSON', '转 CSV'],
  hash: hashes,
  text: ['按行去重', '升序排列', '转为大写', '转为小写', '移除空行', '去除首尾空格', '文本统计', 'HTML 实体还原'],
}

export type Draft = {
  input: string
  jsonSteps?: import('./jsonChain').JsonStep[]
  mode: number
  from: number
  to: number
  filename?: string
  openedFilename?: string
  bom?: boolean
  touched?: boolean
  revealEnd?: boolean
}
export function sample(id: ToolId): Draft {
  return { input: tools[id].sample, mode: id === 'base64' ? 1 : 0, from: 10, to: 16 }
}

export function download(value: string, name: string) {
  const href = URL.createObjectURL(new Blob([value], { type: 'text/plain;charset=utf-8' }))
  const link = document.createElement('a')
  link.download = name
  link.href = href
  link.click()
  window.setTimeout(() => URL.revokeObjectURL(href), 3000)
}

export const noteAliases = ['笔记', '待办', '清单', '记事本', '备忘录', '便签', 'memo', 'note', 'todo', 'to-do', 'task']
export const toolAliases = {
  notes: noteAliases,
  diff: ['比较', '差异', '比对', 'textdiff', 'compare'],
  jwt: ['token', 'bearer', '令牌', '解码'],
  sql: ['mysql', 'postgresql', 'pgsql', 'sqlserver', 'tsql', '数据库'],
}

export function match(id: ToolId, search: string) {
  const haystack = [id, tools[id].name, tools[id].info].join('').toLowerCase().replace(/\s/g, '')
  const query = search.trim().toLowerCase().replace(/\s/g, '')
  const aliases: Partial<Record<ToolId, string[]>> = toolAliases
  return haystack.includes(query) || !!aliases[id]?.some(alias => alias.includes(query))
}

// Blob encodes JS strings as UTF-8. Only rewrite a conflicting encoding in an
// actual XML declaration, without touching the editor, comments or attributes.
export function downloadResult(value: string, name: string, notify: (message: string) => void) {
  if (/\.xml$/i.test(name)) {
    const declaration = /^(\s*<\?xml\s+[^?]*?\bencoding\s*=\s*)(["'])([\w.-]+)\2(?=[^?]*\?>)/
    const match = declaration.exec(value)
    if (match && match[3].toUpperCase() !== 'UTF-8') {
      value = match[1] + match[2] + 'UTF-8' + match[2] + value.slice(match[0].length)
      notify('导出文件的 XML 编码声明已同步为 UTF-8')
    }
  }
  download(value, name)
}
