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

export function accountLabel(item: Account) {
  return [item.name, item.environment, siteLabel(new URL(item.url)), item.username, item.group]
    .filter(Boolean).join(' · ')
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
