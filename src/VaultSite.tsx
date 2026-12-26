import type { Account } from './vaultStore'

export const environments = ['开发', '测试', '预发', '生产']

function tone(value: string) {
  switch (value.toLowerCase()) {
    case '开发': case 'dev': case 'development': return 'dev'
    case '测试': case 'test': case 'uat': case 'qa': return 'test'
    case '预发': case '预发布': case 'staging': return 'stage'
    case '生产': case '正式': case 'prod': case 'production': return 'prod'
    default: return 'custom'
  }
}

export function EnvironmentTag({ value }: { value?: string }) {
  return value ? <span className="va-environment" data-tone={tone(value)} title={value}>{value}</span> : null
}

// The full address remains available in the editor. Do not copy URL parameters
// or fragments into account labels, confirmation dialogs or tooltips.
function siteHost(url: URL) {
  return url.protocol === 'https:' ? url.host : url.origin
}

export function siteLabel(url: URL) {
  return siteHost(url) + (url.pathname === '/' ? '' : url.pathname)
}

export function accountLabel(item: Account, reference?: string) {
  return [reference, item.name, item.environment, siteLabel(new URL(item.url)), item.username, item.group]
    .filter(Boolean).join(' · ')
}

// Two different logins can look identical when the URL query is hidden. Use
// the complete vault, not the filtered rows, so a search never changes a tag.
export function accountReferences(accounts: Account[]) {
  const groups = new Map<string, Account[]>()
  for (const account of accounts) {
    const label = accountLabel(account)
    const group = groups.get(label)
    if (group) group.push(account)
    else groups.set(label, [account])
  }
  const references = new Map<string, string>()
  for (const group of groups.values()) {
    if (group.length < 2) continue
    // Use short UUIDs when distinct. Legacy IDs and prefix collisions get
    // local numbers instead of showing any imported free text.
    const tags = group.map(({ id }) => /^[a-f\d]{8}-/i.test(id) ? id.slice(0, 4).toUpperCase() : '')
    const unique = !tags.includes('') && new Set(tags).size === tags.length
    group.forEach(({ id }, i) => references.set(id, '#' + (unique ? tags[i] : group.length - i)))
  }
  return references
}

export function SiteAddress({ url, named }: { url: URL; named: boolean }) {
  const path = url.pathname === '/' ? '' : url.pathname
  return (
    <span className="va-address" title={siteLabel(url)}>
      {(named || !path) && <span>{named ? siteHost(url) : url.origin}</span>}
      {path && <span className="va-path">{path}</span>}
    </span>
  )
}
