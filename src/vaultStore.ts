export type Account = {
  id: string
  name: string
  url: string
  username: string
  password: string
  group?: string
  note?: string
}

type Envelope = { version: 1; salt: string; iv: string; data: string }
export type Session = {
  key: CryptoKey
  encrypted: string
  accounts: Account[]
}

const store = 'vault'
const row = 'accounts'
const encoder = new TextEncoder()
// This value is authenticated in all existing v1 vaults and backups.
const context = encoder.encode('WorkKit:password-vault:v1')
const storageError = '本地密码库不可用，请检查浏览器存储权限和剩余空间。'

export class VaultConflict extends Error {
  constructor() {
    super('密码库已在其他窗口更新，请重新解锁。')
  }
}

function connect(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open('workkit-private', 1)
    request.onupgradeneeded = () => request.result.createObjectStore(store)
    request.onsuccess = () => resolve(request.result)
    request.onerror = () => reject(new Error(storageError))
    request.onblocked = () => reject(new Error('请关闭其他 Fxxkkit 窗口后重试。'))
  })
}

export async function readVault(): Promise<string | undefined> {
  if (!globalThis.crypto?.subtle)
    throw new Error('当前环境无法使用本地加密，请用最新版 Chrome 或 Edge 打开。')
  const db = await connect()
  try {
    return await new Promise<string | undefined>((resolve, reject) => {
      const tx = db.transaction(store, 'readonly')
      const request = tx.objectStore(store).get(row)
      tx.oncomplete = () => {
        if (request.result !== undefined && typeof request.result !== 'string') {
          reject(new Error('密码库数据异常，请检查备份。'))
        } else resolve(request.result)
      }
      tx.onabort = () => reject(new Error(storageError))
    })
  } finally {
    db.close()
  }
}

// Compare and replace within one transaction so stale windows can't overwrite newer edits.
async function commit(previous: string | undefined, encrypted: string) {
  const db = await connect()
  try {
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(store, 'readwrite')
      const records = tx.objectStore(store)
      const lookup = records.get(row)
      let conflict = false
      lookup.onsuccess = () => {
        if (lookup.result !== previous) {
          conflict = true
          tx.abort()
          return
        }
        records.put(encrypted, row)
      }
      tx.oncomplete = () => resolve()
      tx.onabort = () => reject(conflict ? new VaultConflict() : new Error(storageError))
    })
  } finally {
    db.close()
  }
}

function encode(bytes: Uint8Array) {
  let binary = ''
  for (let offset = 0; offset < bytes.length; offset += 16384) {
    binary += String.fromCharCode(...bytes.subarray(offset, offset + 16384))
  }
  return btoa(binary)
}

function decode(text: string) {
  return Uint8Array.from(atob(text), (char) => char.charCodeAt(0))
}

function parseEnvelope(raw: string): Envelope {
  const data = JSON.parse(raw)
  if (
    data?.version !== 1 ||
    typeof data.salt !== 'string' ||
    typeof data.iv !== 'string' ||
    typeof data.data !== 'string' ||
    decode(data.salt).length !== 16 ||
    decode(data.iv).length !== 12 ||
    data.data.length < 24
  ) {
    throw new Error('密码库格式错误')
  }
  return { version: 1, salt: data.salt, iv: data.iv, data: data.data }
}

async function derive(master: string, salt: Uint8Array<ArrayBuffer>) {
  const encoded = encoder.encode(master)
  try {
    const material = await crypto.subtle.importKey('raw', encoded, 'PBKDF2', false, ['deriveKey'])
    return await crypto.subtle.deriveKey(
      { name: 'PBKDF2', hash: 'SHA-256', iterations: 600_000, salt },
      material,
      { name: 'AES-GCM', length: 256 },
      false,
      ['encrypt', 'decrypt'],
    )
  } finally {
    encoded.fill(0)
  }
}

async function seal(key: CryptoKey, salt: string, accounts: Account[]) {
  const iv = crypto.getRandomValues(new Uint8Array(12))
  const plaintext = encoder.encode(JSON.stringify(accounts))
  try {
    const ciphertext = await crypto.subtle.encrypt(
      { name: 'AES-GCM', iv, additionalData: context },
      key,
      plaintext,
    )
    const envelope: Envelope = {
      version: 1,
      salt,
      iv: encode(iv),
      data: encode(new Uint8Array(ciphertext)),
    }
    return JSON.stringify(envelope)
  } finally {
    plaintext.fill(0)
  }
}

function isAccount(value: unknown): value is Account {
  if (!value || typeof value !== 'object') return false
  const account = value as Record<string, unknown>
  if (account.group !== undefined && typeof account.group !== 'string') return false
  if (account.note !== undefined && typeof account.note !== 'string') return false
  if (!['id', 'name', 'url', 'username', 'password'].every((k) => typeof account[k] === 'string'))
    return false
  const url = new URL(String(account.url))
  return ['http:', 'https:'].includes(url.protocol) && !url.username && !url.password
}

export async function createVault(master: string): Promise<Session> {
  const salt = crypto.getRandomValues(new Uint8Array(16))
  const key = await derive(master, salt)
  const encrypted = await seal(key, encode(salt), [])
  await commit(undefined, encrypted)
  return { key, encrypted, accounts: [] }
}

export async function unlockVault(raw: string, master: string): Promise<Session> {
  try {
    const envelope = parseEnvelope(raw)
    const key = await derive(master, decode(envelope.salt))
    const decrypted = await crypto.subtle.decrypt(
      { name: 'AES-GCM', iv: decode(envelope.iv), additionalData: context },
      key,
      decode(envelope.data),
    )
    const bytes = new Uint8Array(decrypted)
    try {
      const accounts: unknown = JSON.parse(new TextDecoder().decode(bytes))
      if (
        !Array.isArray(accounts) ||
        !accounts.every(isAccount) ||
        new Set(accounts.map((a) => a.id)).size !== accounts.length
      )
        throw new Error()
      return { key, encrypted: raw, accounts }
    } finally {
      bytes.fill(0)
    }
  } catch {
    throw new Error('主密码不正确或密码库数据已损坏。')
  }
}

export async function restoreVault(raw: string, master: string): Promise<Session> {
  const restored = await unlockVault(raw, master)
  // Use a fresh nonce when storing the authenticated backup.
  const encrypted = await seal(restored.key, parseEnvelope(raw).salt, restored.accounts)
  await commit(undefined, encrypted)
  return { ...restored, encrypted }
}

export async function saveVault(session: Session, accounts: Account[]): Promise<Session> {
  const encrypted = await seal(session.key, parseEnvelope(session.encrypted).salt, accounts)
  await commit(session.encrypted, encrypted)
  return { key: session.key, encrypted, accounts }
}

export async function changeMaster(session: Session, current: string, next: string) {
  await unlockVault(session.encrypted, current)
  const salt = crypto.getRandomValues(new Uint8Array(16))
  const key = await derive(next, salt)
  const encrypted = await seal(key, encode(salt), session.accounts)
  await commit(session.encrypted, encrypted)
  return { key, encrypted, accounts: session.accounts }
}

type Change = { local: Account; backup: Account; fields: string[] }
export type ImportPlan = {
  additions: Account[]
  changes: Change[]
  same: number
  ambiguous: number
}

export function loginIdentity(item: Pick<Account, 'url' | 'username'>) {
  return JSON.stringify([new URL(item.url).href, item.username])
}

function byLogin(accounts: Account[]) {
  const logins = new Map<string, Account[]>()
  for (const item of accounts) {
    const key = loginIdentity(item)
    const matches = logins.get(key)
    if (matches) matches.push(item)
    else logins.set(key, [item])
  }
  return logins
}

// IDs follow edits made to the same account. Other devices can have independent IDs.
// Do not guess when two accounts would claim the same login or replace the same record.
export function planImport(existing: Account[], incoming: Account[]): ImportPlan {
  const localIds = new Map(existing.map((item) => [item.id, item]))
  const backupIds = new Set(incoming.map((item) => item.id))
  const localLogins = byLogin(existing)
  const backupLogins = byLogin(incoming)
  const plan: ImportPlan = { additions: [], changes: [], same: 0, ambiguous: 0 }
  for (const backup of incoming) {
    const login = loginIdentity(backup)
    const localById = localIds.get(backup.id)
    const matches = localLogins.get(login) ?? []
    const local = localById || matches[0]
    if (!localById || loginIdentity(localById) !== login) {
      if (
        backupLogins.get(login)!.length > 1 ||
        matches.length > 1 ||
        (matches.length && (localById || backupIds.has(matches[0].id)))
      ) {
        plan.ambiguous++
        continue
      }
    }
    if (!local) {
      plan.additions.push(backup)
      continue
    }
    const fields: string[] = []
    if (local.password !== backup.password) fields.push('密码')
    if (local.username !== backup.username) fields.push('用户名')
    if (new URL(local.url).href !== new URL(backup.url).href) fields.push('网址')
    if (local.name !== backup.name) fields.push('名称')
    if ((local.group || '') !== (backup.group || '')) fields.push('分组')
    if ((local.note || '') !== (backup.note || '')) fields.push('备注')
    if (fields.length) plan.changes.push({ local, backup, fields })
    else plan.same++
  }
  return plan
}

export function mergeImport(existing: Account[], plan: ImportPlan, selected: Set<string>) {
  const updates = new Map<string, Account>()
  for (const { local, backup } of plan.changes) {
    if (selected.has(local.id)) updates.set(local.id, { ...backup, id: local.id })
  }
  return [...plan.additions, ...existing.map((item) => updates.get(item.id) ?? item)]
}
