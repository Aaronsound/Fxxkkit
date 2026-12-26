import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type FormEvent,
  type ReactNode,
} from 'react'
import { Archive, FileUp, KeyRound, LockKeyhole, Settings2, Vault as VaultIcon } from 'lucide-react'
import { Modal, usePendingOperation } from './ui'
import { download } from './catalog'
import { localTime } from './time'
import VaultAccounts from './VaultAccounts'
import VaultReview, { type ImportPreview } from './VaultReview'
import { accountReferences } from './VaultSite'
import VaultSettings, { useVaultSettings } from './VaultSettings'
import { copyVaultText } from './vaultClipboard'
import {
  createVault,
  changeMaster,
  importSummary,
  mergeImport,
  planImport,
  readVault,
  restoreVault,
  saveVault,
  unlockVault,
  VaultConflict,
  type Session,
  type ImportSelection,
} from './vaultStore'
import './vault.css'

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
        {creating && <small>密码库加密保存在本机，忘记主密码将无法找回。</small>}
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

function ManageVault({ action, session, close, commit, busy, backup }: {
  action: Management
  session: Session
  close: () => void
  commit: (write: () => Promise<Session>, message: string) => Promise<void>
  busy: boolean
  backup: () => Promise<boolean>
}) {
  const [error, setError] = useState('')
  const [preview, setPreview] = useState<ImportPreview>()
  const [selected, setSelected] = useState<ImportSelection>(new Map())
  const [reading, setReading] = useState(false)
  const [exported, setExported] = useState(false)
  const alive = useRef(false)
  useLayoutEffect(() => {
    alive.current = true
    return () => { alive.current = false }
  }, [])
  const importing = action === '导入备份'
  const disabled = busy || reading
  const nothingToImport = !!preview && !preview.additions.length && !selected.size
  const { requestClose, confirmation } = usePendingOperation(close, busy,
    preview && selected.size ? `已为 ${selected.size} 个账号选择导入方式。退出后需要重新选择，本机账号保持不变。` : '')
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (disabled || nothingToImport) return
    const form = new FormData(event.currentTarget)
    const master = String(form.get('master') ?? '')
    setError('')
    try {
      if (preview) {
        const { added, replacing } = importSummary(preview, selected)
        await commit(
          () => saveVault(session, mergeImport(session.accounts, preview, selected)),
          '已新增 ' + added + ' 个账号，更新 ' + replacing.size + ' 个账号',
        )
      } else if (importing) {
        const file = form.get('backup')
        if (!(file instanceof File) || !file.size) throw new Error('请选择加密备份文件。')
        setReading(true)
        // File reads and decryption may finish after cancellation or a lock.
        // Only this open dialog may start the next step or show its preview.
        const text = await file.text()
        if (!alive.current) return
        const backup = await unlockVault(text, master)
        // Include unchanged records in numbering, even if the review lists
        // only one of several identical-looking accounts.
        if (alive.current) setPreview({
          ...planImport(session.accounts, backup.accounts),
          localRefs: accountReferences(session.accounts),
          backupRefs: accountReferences(backup.accounts),
        })
      } else {
        const next = String(form.get('next'))
        if (Array.from(next.trim()).length < minMasterLength) throw new Error('新主密码至少需要 8 个字符。')
        if (next !== form.get('confirm')) throw new Error('两次输入的新主密码不一致。')
        if (next === master) throw new Error('请输入不同于当前主密码的新密码。')
        await commit(() => changeMaster(session, master, next), '主密码已更新')
      }
    } catch (cause) {
      if (alive.current) setError(cause instanceof Error ? cause.message : '操作失败，请重试。')
    } finally {
      if (alive.current) setReading(false)
    }
  }
  return (
    <Modal title={action} className={preview ? 'va-modal vault-review-modal' : 'va-modal'} close={requestClose}>
      <form autoComplete="off" onSubmit={submit}>
        {preview ? (
          <VaultReview plan={preview} selected={selected} setSelected={setSelected} disabled={disabled} />
        ) : (
          <fieldset disabled={disabled}>
            {importing && (
              <label>加密备份文件<input name="backup" type="file" accept=".fxxkkit,.workkit" required /></label>
            )}
            {!importing && (
              <div className="vault-backup-tip">
                <div role="status">
                  {exported ? '已发起下载，请确认备份已保存。' : '建议修改主密码前先导出加密备份。'}
                  <small>这份备份仍需用当前主密码解锁。</small>
                </div>
                <button type="button" onClick={async () => {
                  setError('')
                  if (await backup()) setExported(true)
                  else setError('备份失败，请检查本地存储后重试。')
                }}>
                  <Archive size={15} />导出加密备份
                </button>
              </div>
            )}
            <label>
              {importing ? '备份主密码' : '当前主密码'}
              <input name="master" type="password" autoComplete="off" required autoFocus={!importing} />
            </label>
            {importing ? (
              <p>先核对新增和变更的账号，确认后再导入。已有账号默认保留本机版本。</p>
            ) : (
              <>
                <label>新主密码<input name="next" type="password" autoComplete="new-password" required placeholder="至少 8 个字符" /></label>
                <label>确认新主密码<input name="confirm" type="password" autoComplete="new-password" required /></label>
              </>
            )}
          </fieldset>
        )}
        {error && <div className="va-error" role="alert">{error}</div>}
        <footer>
          <button type="button" className="button" disabled={busy} onClick={requestClose}>取消</button>
          <button type="submit" className="primary" disabled={disabled || nothingToImport}>
            {disabled ? '处理中…' : preview ? '确认导入' : importing ? '检查备份' : '确认修改'}
          </button>
        </footer>
      </form>
      {confirmation}
    </Modal>
  )
}

export default function Vault({ title, notify }: VaultProps) {
  const [session, setSession] = useState<Session>()
  const [gateVersion, setGateVersion] = useState(0)
  const [management, setManagement] = useState<Management | '安全设置'>()
  const { settings, save } = useVaultSettings(notify)
  const idleLimit = settings.idleMinutes * 60 * 1000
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

  useLayoutEffect(() => {
    if (settings.lockOnScreen) return window.fxxkkit?.onScreenLock?.(lock)
  }, [settings.lockOnScreen, lock])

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
  }, [session, lock, idleLimit])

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
    if (!session || busy) return false
    const attempt = epoch.current
    setBusy(true)
    try {
      const current = await readVault()
      if (epoch.current !== attempt || document.hidden) return false
      if (current !== session.encrypted) {
        lock()
        notify(new VaultConflict().message)
        return false
      }
      const stamp = localTime(new Date(), true).replace(' ', '_').replace(/[:.]/g, '-')
      download(current, 'Fxxkkit-密码库-' + stamp + '.fxxkkit')
      return true
    } catch {
      if (epoch.current === attempt) notify('备份失败，请检查本地存储后重试。')
      return false
    } finally {
      if (epoch.current === attempt) setBusy(false)
    }
  }

  function copy(value: string, password: boolean) {
    return copyVaultText(value, password, settings.clearSeconds, notify)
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
          {management === '安全设置' ? (
            <VaultSettings settings={settings} save={save} close={() => setManagement(undefined)} />
          ) : management && (
            <ManageVault key={management} action={management} session={session} close={() => setManagement(undefined)} commit={commit} busy={busy} backup={backup} />
          )}
          <div className="vault-footer">
            <LockKeyhole size={13} />
            离开密码库或闲置 {settings.idleMinutes} 分钟后自动锁定
            <button disabled={busy} onClick={() => setManagement('安全设置')}>
              <Settings2 size={14} />安全设置
            </button>
          </div>
        </>
      ) : (
        <VaultGate key={gateVersion} onUnlock={setSession} />
      )}
    </>
  )
}
