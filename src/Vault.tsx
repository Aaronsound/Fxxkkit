import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type FormEvent,
  type ReactNode,
} from 'react'
import { Archive, FileUp, KeyRound, LockKeyhole, Vault as VaultIcon } from 'lucide-react'
import { Modal } from './ui'
import { download } from './catalog'
import VaultAccounts from './VaultAccounts'
import {
  createVault,
  changeMaster,
  newAccounts,
  readVault,
  restoreVault,
  saveVault,
  unlockVault,
  VaultConflict,
  type Session,
  type Account,
} from './vaultStore'
import './vault.css'

const idleLimit = 5 * 60 * 1000
const minMasterLength = 8

function VaultGate({ onUnlock }: { onUnlock: (session: Session) => void }) {
  const [phase, setPhase] = useState<'loading' | 'create' | 'unlock' | 'restore' | 'failed'>('loading')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const password = useRef<HTMLInputElement>(null)
  const confirmation = useRef<HTMLInputElement>(null)
  const backup = useRef<HTMLInputElement>(null)
  const alive = useRef(false)
  const creating = phase === 'create'
  const restoring = phase === 'restore'

  async function checkStorage() {
    setPhase('loading')
    try {
      const existing = await readVault()
      setPhase(existing === undefined ? 'create' : 'unlock')
    } catch {
      setPhase('failed')
    }
  }

  useLayoutEffect(() => {
    alive.current = true
    checkStorage()
    return () => {
      alive.current = false
    }
  }, [])

  useEffect(() => {
    password.current?.focus()
  }, [phase, busy])

  async function submit(event: FormEvent) {
    event.preventDefault()
    if (busy || !password.current) return
    const master = password.current.value
    if (Array.from(master.trim()).length < minMasterLength) {
      setError(`请使用至少 ${minMasterLength} 个字符的主密码。`)
      return
    }
    if (creating && confirmation.current?.value !== master) {
      setError('两次输入的主密码不一致。')
      confirmation.current?.focus()
      return
    }
    setError('')
    setBusy(true)
    password.current.value = ''
    if (confirmation.current) confirmation.current.value = ''
    try {
      let session: Session
      if (creating) {
        session = await createVault(master)
      } else if (restoring) {
        const file = backup.current?.files?.[0]
        if (!file) throw new Error('请重新选择备份文件。')
        session = await restoreVault(await file.text(), master)
      } else {
        const encrypted = await readVault()
        if (encrypted === undefined) throw new VaultConflict()
        session = await unlockVault(encrypted, master)
      }
      if (alive.current && !document.hidden) onUnlock(session)
    } catch (cause) {
      if (!alive.current) return
      if (cause instanceof VaultConflict) await checkStorage()
      setError(
        cause instanceof Error && !(cause instanceof DOMException)
          ? cause.message
          : '操作失败，请检查本地存储。',
      )
    } finally {
      if (alive.current) setBusy(false)
    }
  }
  if (phase === 'loading')
    return (
      <div className="vault-center" role="status">
        正在读取密码库…
      </div>
    )
  if (phase === 'failed')
    return (
      <div className="vault-center">
        <p role="alert">无法访问加密存储，请使用支持本地存储的浏览器打开。</p>
        <button className="button" onClick={checkStorage}>
          重试
        </button>
      </div>
    )

  const title = creating ? '创建密码库' : restoring ? '恢复加密备份' : '解锁密码库'
  return (
    <div className="vault-center">
      <form className="vault-gate" autoComplete="off" onSubmit={submit}>
        <div className="vault-symbol">
          <VaultIcon size={31} strokeWidth={1.75} />
        </div>
        <h2>{title}</h2>
        <p>
          {creating
            ? '设置一个主密码，保护你保存的网址、用户名和密码。'
            : restoring
              ? '输入创建这份备份时使用的主密码。'
              : '输入主密码，查看已保存的账号。'}
        </p>
        <label>
          主密码
          <input
            key={phase}
            ref={password}
            type="password"
            autoComplete="off"
            required
            disabled={busy}
            spellCheck={false}
            placeholder={creating ? `至少 ${minMasterLength} 个字符` : '输入主密码'}
          />
        </label>
        {creating && (
          <label>
            确认主密码
            <input
              ref={confirmation}
              type="password"
              autoComplete="off"
              required
              disabled={busy}
              spellCheck={false}
              placeholder="再次输入主密码"
            />
          </label>
        )}
        {error && (
          <div className="vault-error" role="alert">
            {error}
          </div>
        )}
        <button className="primary" type="submit" disabled={busy}>
          {busy ? '处理中…' : creating ? '创建并解锁' : restoring ? '恢复并解锁' : '解锁'}
        </button>
        {creating && <small>数据加密保存在当前浏览器，忘记主密码将无法找回。</small>}
        <input
          type="file"
          accept=".fxxkkit,.workkit"
          ref={backup}
          hidden
          onChange={(event) => {
            if (!event.target.files?.length) return
            setError('')
            setPhase('restore')
          }}
        />
        {(creating || restoring) && (
          <button
            type="button"
            disabled={busy}
            className="restore-link"
            onClick={() => {
              if (creating) backup.current?.click()
              else {
                if (backup.current) backup.current.value = ''
                setError('')
                setPhase('create')
              }
            }}
          >
            {creating ? (
              <>
                <FileUp size={15} />
                从加密备份恢复
              </>
            ) : (
              '返回创建密码库'
            )}
          </button>
        )}
      </form>
    </div>
  )
}

type VaultProps = { title: ReactNode; notify: (message: string) => void }

type Management = '修改主密码' | '导入备份'

function ManageVault({ action, session, close, commit, busy }: {
  action: Management
  session: Session
  close: () => void
  commit: (write: () => Promise<Session>, message: string) => Promise<void>
  busy: boolean
}) {
  const [error, setError] = useState('')
  const [preview, setPreview] = useState<{ accounts: Account[]; skipped: number }>()
  const [reading, setReading] = useState(false)
  const importing = action === '导入备份'
  const disabled = busy || reading
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (disabled) return
    const form = new FormData(event.currentTarget)
    const master = String(form.get('master') ?? '')
    setError('')
    try {
      if (preview) {
        await commit(
          () => saveVault(session, [...preview.accounts, ...session.accounts]),
          '已导入 ' + preview.accounts.length + ' 个账号',
        )
      } else if (importing) {
        const file = form.get('backup')
        if (!(file instanceof File) || !file.size) throw new Error('请选择加密备份文件。')
        setReading(true)
        const backup = await unlockVault(await file.text(), master)
        const accounts = newAccounts(session.accounts, backup.accounts)
        setPreview({ accounts, skipped: backup.accounts.length - accounts.length })
      } else {
        const next = String(form.get('next'))
        if (Array.from(next.trim()).length < minMasterLength) throw new Error('新主密码至少需要 8 个字符。')
        if (next !== form.get('confirm')) throw new Error('两次输入的新主密码不一致。')
        if (next === master) throw new Error('请输入不同于当前主密码的新密码。')
        await commit(() => changeMaster(session, master, next), '主密码已更新')
      }
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : '操作失败，请重试。')
    } finally {
      setReading(false)
    }
  }
  return (
    <Modal title={action} className="va-modal" close={() => { if (!disabled) close() }}>
      <form autoComplete="off" onSubmit={submit}>
        {preview ? (
          <p>可导入 {preview.accounts.length} 个账号，跳过 {preview.skipped} 个重复账号。已有账号会保留。</p>
        ) : (
          <fieldset disabled={disabled}>
            {importing && (
              <label>加密备份文件<input name="backup" type="file" accept=".fxxkkit,.workkit" required /></label>
            )}
            <label>
              {importing ? '备份主密码' : '当前主密码'}
              <input name="master" type="password" autoComplete="off" required autoFocus={!importing} />
            </label>
            {importing ? (
              <p>按账号 ID 或网址和用户名去重，保留本机已有账号。</p>
            ) : (
              <>
                <label>新主密码<input name="next" type="password" autoComplete="new-password" required placeholder="至少 8 个字符" /></label>
                <label>确认新主密码<input name="confirm" type="password" autoComplete="new-password" required /></label>
                <p>旧备份仍需使用创建备份时的主密码。</p>
              </>
            )}
          </fieldset>
        )}
        {error && <div className="va-error" role="alert">{error}</div>}
        <footer>
          <button type="button" className="button" disabled={disabled} onClick={close}>取消</button>
          <button type="submit" className="primary" disabled={disabled || preview?.accounts.length === 0}>
            {disabled ? '处理中…' : preview ? '确认导入' : importing ? '检查备份' : '确认修改'}
          </button>
        </footer>
      </form>
    </Modal>
  )
}

export default function Vault({ title, notify }: VaultProps) {
  const [session, setSession] = useState<Session>()
  const [gateVersion, setGateVersion] = useState(0)
  const [management, setManagement] = useState<Management>()
  const [busy, setBusy] = useState(false)
  const epoch = useRef(0)
  const lock = useCallback(() => {
    epoch.current++
    setSession(undefined)
    setManagement(undefined)
    setBusy(false)
    setGateVersion(epoch.current)
  }, [])

  useLayoutEffect(() => {
    const hide = () => {
      if (document.hidden) lock()
    }
    document.addEventListener('visibilitychange', hide)
    window.addEventListener('pagehide', lock)
    return () => {
      epoch.current++
      document.removeEventListener('visibilitychange', hide)
      window.removeEventListener('pagehide', lock)
    }
  }, [lock])

  useEffect(() => {
    if (!session) return
    let deadline = Date.now() + idleLimit
    let timer = window.setTimeout(lock, idleLimit)
    function activity() {
      clearTimeout(timer)
      if (Date.now() >= deadline) {
        lock()
        return
      }
      deadline = Date.now() + idleLimit
      timer = window.setTimeout(lock, idleLimit)
    }
    const events = ['pointerdown', 'keydown', 'wheel', 'input']
    events.forEach((name) => window.addEventListener(name, activity, true))
    return () => {
      clearTimeout(timer)
      events.forEach((name) => window.removeEventListener(name, activity, true))
    }
  }, [session, lock])

  async function commit(write: () => Promise<Session>, message?: string) {
    if (!session || busy) throw new Error('请稍后重试。')
    const attempt = epoch.current
    setBusy(true)
    try {
      const next = await write()
      if (epoch.current !== attempt) throw new Error('密码库已锁定。')
      setSession(next)
      setManagement(undefined)
      if (message) notify(message)
    } catch (error) {
      if (error instanceof VaultConflict && epoch.current === attempt) {
        lock()
        notify(error.message)
      }
      throw error
    } finally {
      if (epoch.current === attempt) setBusy(false)
    }
  }

  async function backup() {
    if (!session || busy) return
    const attempt = epoch.current
    setBusy(true)
    try {
      const current = await readVault()
      if (epoch.current !== attempt || document.hidden) return
      if (current !== session.encrypted) {
        lock()
        notify(new VaultConflict().message)
        return
      }
      download(current, 'Fxxkkit-密码库-' + new Date().toISOString().slice(0, 10) + '.fxxkkit')
    } catch {
      if (epoch.current === attempt) notify('备份失败，请检查本地存储后重试。')
    } finally {
      if (epoch.current === attempt) setBusy(false)
    }
  }

  async function copy(value: string) {
    try {
      await navigator.clipboard.writeText(value)
      notify('已复制到剪贴板')
    } catch {
      notify('复制失败，请检查剪贴板权限')
    }
  }
  return (
    <>
      <div className="tool-head">
        {title}
        {session && (
          <div className="actions vault-controls">
            <button className="button" disabled={busy} onClick={backup}>
              <Archive size={16} />
              加密备份
            </button>
            <button className="button" onClick={lock}>
              <LockKeyhole size={15} />
              锁定
            </button>
            <button className="button" disabled={busy} onClick={() => setManagement('导入备份')}>
              <FileUp size={16} />导入备份
            </button>
            <button className="button" disabled={busy} onClick={() => setManagement('修改主密码')}>
              <KeyRound size={16} />修改主密码
            </button>
          </div>
        )}
      </div>
      {session ? (
        <>
          <VaultAccounts accounts={session.accounts} onSave={(accounts) => commit(() => saveVault(session, accounts))} copy={copy} notify={notify} managing={!!management} />
          {management && <ManageVault action={management} session={session} close={() => setManagement(undefined)} commit={commit} busy={busy} />}
          <div className="vault-footer">
            <LockKeyhole size={13} />
            离开密码库或闲置 5 分钟后自动锁定
          </div>
        </>
      ) : (
        <VaultGate key={gateVersion} onUnlock={setSession} />
      )}
    </>
  )
}
