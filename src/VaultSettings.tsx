import { useEffect, useState } from 'react'
import { Modal } from './ui'

const storageKey = 'fxxkkit.vault.preferences'
const idleOptions = [1, 5, 10, 15, 30]
const clearOptions = [0, 15, 30, 60]
type Preferences = { idleMinutes: number; clearSeconds: number; lockOnScreen: boolean }
const defaults: Preferences = { idleMinutes: 5, clearSeconds: 0, lockOnScreen: true }

function readSettings(): Preferences {
  try {
    const value = JSON.parse(localStorage.getItem(storageKey) || '{}')
    return {
      idleMinutes: idleOptions.includes(value.idleMinutes) ? value.idleMinutes : defaults.idleMinutes,
      clearSeconds: clearOptions.includes(value.clearSeconds) ? value.clearSeconds : defaults.clearSeconds,
      lockOnScreen: value.lockOnScreen !== false,
    }
  } catch {
    return defaults
  }
}

export function useVaultSettings(notify: (message: string) => void) {
  const [settings, setSettings] = useState(readSettings)
  useEffect(() => {
    function sync(event: StorageEvent) {
      if (event.key === storageKey || !event.key) setSettings(readSettings())
    }
    window.addEventListener('storage', sync)
    return () => window.removeEventListener('storage', sync)
  }, [])
  function save(next: Preferences) {
    setSettings(next)
    try {
      localStorage.setItem(storageKey, JSON.stringify(next))
    } catch {
      notify('安全设置仅在本次打开密码库期间生效')
    }
  }
  return { settings, save }
}

export default function VaultSettings({ settings, save, close }: {
  settings: Preferences
  save: (next: Preferences) => void
  close: () => void
}) {
  const [idleMinutes, setIdle] = useState(settings.idleMinutes)
  const [clearSeconds, setClear] = useState(settings.clearSeconds)
  const [lockOnScreen, setLockOnScreen] = useState(settings.lockOnScreen)
  return (
    <Modal title="密码库安全设置" className="vault-settings" close={close}>
      <div className="setting">
        <div>闲置自动锁定<small>离开密码库或隐藏窗口时立即锁定</small></div>
        <select aria-label="闲置自动锁定" value={idleMinutes} onChange={(e) => setIdle(Number(e.target.value))}>
          {idleOptions.map((min) => <option key={min} value={min}>{min} 分钟</option>)}
        </select>
      </div>
      {window.fxxkkit?.onScreenLock && (
        <div className="setting">
          <div>电脑锁屏时自动锁定<small>再次查看账号时需要输入主密码</small></div>
          <button
            className="switch" role="switch" aria-label="电脑锁屏时自动锁定"
            aria-checked={lockOnScreen} onClick={() => setLockOnScreen(!lockOnScreen)}
          />
        </div>
      )}
      <div className="setting">
        <div>复制密码后自动清除<small>仅清除剪贴板中未被替换的密码</small></div>
        <select aria-label="复制密码后自动清除" value={clearSeconds} onChange={(e) => setClear(Number(e.target.value))}>
          {clearOptions.map((sec) => <option key={sec} value={sec}>{sec ? sec + ' 秒' : '关闭'}</option>)}
        </select>
      </div>
      {!!clearSeconds && !window.fxxkkit?.copyPassword && (
        <p>网页版需允许读取剪贴板，并在清除时保持页面在前台。关闭页面后无法自动清除。</p>
      )}
      <footer>
        <button className="button" onClick={close}>取消</button>
        <button className="primary" onClick={() => {
          save({ idleMinutes, clearSeconds, lockOnScreen })
          close()
        }}>保存设置</button>
      </footer>
    </Modal>
  )
}
