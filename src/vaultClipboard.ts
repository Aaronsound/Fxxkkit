type Notify = (message: string) => void

// Keep the browser timer independent of the unlocked vault, including after switching tools.
// Only a fingerprint is retained until the deadline, not the account or its password.
let revision = 0
let timer = 0

async function fingerprint(value: string) {
  const bytes = new TextEncoder().encode(value)
  try {
    return new Uint8Array(await crypto.subtle.digest('SHA-256', bytes))
  } finally {
    bytes.fill(0)
  }
}

function schedule(expected: Uint8Array, seconds: number, request: number, notify: Notify) {
  function warn() {
    if (request === revision) notify('无法自动清除密码，请手动检查剪贴板')
  }
  timer = window.setTimeout(async () => {
    if (request !== revision) return
    if (document.hidden || !document.hasFocus()) {
      window.addEventListener('focus', warn, { once: true })
      return
    }
    try {
      const current = await navigator.clipboard.readText()
      const actual = await fingerprint(current)
      if (request !== revision || !actual.every((byte, index) => byte === expected[index])) return
      // The clipboard may have changed during the asynchronous comparison.
      if ((await navigator.clipboard.readText()) === current && request === revision)
        await navigator.clipboard.writeText('')
    } catch {
      warn()
    }
  }, seconds * 1000)
}

export async function copyVaultText(value: string, password: boolean, seconds: number, notify: Notify) {
  try {
    if (password && window.fxxkkit?.copyPassword) {
      await window.fxxkkit.copyPassword(value, seconds)
    } else {
      await navigator.clipboard.writeText(value)
      clearTimeout(timer)
      const request = ++revision
      if (password && seconds) {
        try {
          if (!navigator.clipboard.readText) throw new Error()
          const expected = await fingerprint(value)
          if (request !== revision) return
          schedule(expected, seconds, request, notify)
        } catch {
          notify('已复制密码，当前浏览器不支持自动清除')
          return
        }
      }
    }
    notify(password && seconds ? '已复制密码，' + seconds + ' 秒后尝试清除' : '已复制到剪贴板')
  } catch {
    notify('复制失败，请检查剪贴板权限')
  }
}
