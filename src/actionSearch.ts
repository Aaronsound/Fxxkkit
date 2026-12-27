import { toolAliases, tools } from './catalog'
import { actions, type Action, type Category } from './quickActions'

// Dialogs must never become the active converter, participate in detection
// or be saved as a recipe.
const compare = { id: 'json', category: '格式化', label: 'JSON 对比' } as const
const notes = { id: 'notes', category: '实用', label: '打开随手记' } as const
const diff = { id: 'diff', category: '文本', label: '文本对比' } as const
const jwt = { id: 'jwt', category: '编解码', label: 'JWT 解析' } as const
export type Choice = Action | typeof compare | typeof notes | typeof diff | typeof jwt
// Keep one SQL entry in the default list. Dialects are available next to the
// result and when searching by database name.
export const choices: Choice[] = actions.filter(item => item.id !== 'sql' || item.mode === 0)
choices.splice(choices.findIndex(item => item.id !== 'json'), 0, compare)
choices.splice(choices.findIndex(item => item.id === 'md'), 0, diff, jwt)
choices.splice(choices.findIndex(item => item.id === 'vault'), 0, notes)

const aliases: Record<string, string[]> = {
  'JSON 对比': ['diff', 'compare', '比较', '差异', '比对'],
  'JSON 键名排序': ['sort', '排序', '字段排序'],
  'JSON 键名列表': ['keys', '字段列表'],
  'JSON 字符串转义': ['escape'],
  'JSON 字符串还原': ['unescape', '反转义'],
  'Markdown 预览': ['md', 'markdown编辑'],
  'URL 参数转 JSON': ['query', 'querystring', '解析参数'],
  '按行去重': ['unique', '去重复'],
  '升序排列': ['sort', '排序'],
  '打开密码库': ['账号', '账户', '保险箱'],
  '打开随手记': toolAliases.notes,
  '文本对比': ['diff', ...toolAliases.diff],
  'JWT 解析': toolAliases.jwt,
  'PostgreSQL 格式化': ['pgsql'],
  'SQL Server 格式化': ['tsql'],
  'UUID 生成': ['guid'],
}

function normalize(text: string) {
  return text.normalize('NFKC').toLowerCase().replace(/[-=]>/g, '→').replace(/[\s()_-]/g, '')
}

const bases: Record<number, string> = { 2: '二', 8: '八', 10: '十', 16: '十六' }
function keywords(item: Choice) {
  const label = normalize(item.label)
  const names = [...(aliases[item.label] ?? [])]
  if ('from' in item && item.from && item.to) {
    const { from, to } = item
    names.push(from + '转' + to, from + 'to' + to, from + '→' + to,
      bases[from] + '进制转' + bases[to] + '进制')
  }
  if (item.id === 'base64') names.push('b64')
  if (item.id === 'time') names.push('timestamp', 'unix', '时间戳转换')
  if (item.label.endsWith('格式化')) names.push('pretty', '美化', 'format')
  if (item.label.endsWith('压缩')) names.push('minify')
  if (item.label.endsWith('编码')) names.push('encode')
  if (item.label.endsWith('解码')) names.push('decode')
  if (item.id === 'hash') names.push('哈希', '摘要')
  return { item, label, tool: normalize(tools[item.id].name), names: names.map(normalize) }
}

const index = [...choices, ...actions.filter(item => item.id === 'sql' && item.mode !== 0)].map(keywords)

// Match skipped characters in order within one name, never across unrelated
// aliases. Short tokens use substring matching to keep the results precise.
function fuzzy(name: string, token: string) {
  if (token.length < 3 || token.length > name.length) return false
  let at = 0
  for (const char of token) {
    at = name.indexOf(char, at)
    if (at < 0) return false
    at++
  }
  return true
}

function score({ item, label, names, tool }: typeof index[number], token: string) {
  if (label === token) return 0
  if (label.startsWith(token)) return 1
  if (names.includes(token)) return 2
  if (label.includes(token)) return 3
  if (item.id.includes(token) || item.category === token || tool === token || names.some(name => name.startsWith(token))) return 4
  if ([label, ...names].some(term => fuzzy(term, token))) return 5
  return Infinity
}

export function searchActions(query: string, category: Category) {
  const terms = query.trim().split(/\s+/).map(normalize).filter(Boolean)
  const candidates = index.filter(({ item }) => category === '全部' || item.category === category)
  if (!terms.length) return choices.filter(item => category === '全部' || item.category === category)
  const compact = terms.join('')
  return candidates.map(entry => {
    const whole = score(entry, compact)
    // A joined exact match (e.g. 16 转 10) wins. Otherwise respect each
    // keyword so 时间戳 微秒 prefers the timestamp-to-date direction.
    const rank = terms.length === 1 || whole <= 2 ? whole :
      terms.reduce((sum, term) => sum + score(entry, term), 1)
    return { item: entry.item, rank }
  }).filter(entry => Number.isFinite(entry.rank)).sort((a, b) => a.rank - b.rank).map(entry => entry.item)
}
