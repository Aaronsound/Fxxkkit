import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'
import { flushSync } from 'react-dom'
import { Files } from 'lucide-react'
import { DraftStore, hasQuickInput, type DraftBody, type DraftInfo, type DraftRow, type DraftSet } from './draftStore'
import DraftManager from './DraftManager'
import { Modal } from './ui'

function count({ tabs, quick }: DraftSet) {
  // Keep the exit warning for temporary inputs even though DraftStore never writes them.
  return tabs.filter((tab) => tab.draft.touched && (tab.id === 'md' || tab.draft.input)).length +
    quick.filter((item) => hasQuickInput(item.draft)).length
}

export function useDrafts(
  enabled: boolean,
  snapshot: DraftSet,
  restore: (data: DraftSet) => void,
  recover: (doc: DraftBody) => void,
  visit: (row: DraftRow) => void,
  notify: (message: string) => void,
) {
  const [store] = useState(() => new DraftStore())
  const [ready, setReady] = useState(false)
  const [pending, setPending] = useState<DraftInfo[]>([])
  const [failed, setFailed] = useState(false)
  const [restored, setRestored] = useState('')
  const [manager, setManager] = useState(false)
  const moving = useRef(false)
  const latest = useRef(snapshot)
  const timer = useRef(0)
  const active = useRef(false)

  const flush = useCallback(() => {
    clearTimeout(timer.current)
    timer.current = 0
    if (active.current && !moving.current) store.write(latest.current).catch(() => setFailed(true))
  }, [store])
  const schedule = useCallback(
    (immediate: boolean) => {
      if (!active.current) return
      if (immediate) flush()
      else if (!timer.current) timer.current = window.setTimeout(flush, 350)
    },
    [flush],
  )

  useEffect(() => {
    let alive = true
    store
      .open()
      .then((list) => {
        if (!alive) return store.close()
        // Do not interrupt an edit if the storage service started slowly.
        if (!count(latest.current) && !latest.current.tabs.length) setPending(list)
        setReady(true)
      })
      .catch(() => setFailed(true))
    return () => {
      alive = false
      store.close()
    }
  }, [store])

  useLayoutEffect(() => {
    active.current = ready && enabled
    if (!ready) return
    if (!enabled) {
      setPending([])
      store
        .clear()
        .then(() => setFailed(false))
        .catch(() => setFailed(true))
      return
    }
    const hide = () => {
      if (document.hidden) flush()
    }
    window.addEventListener('beforeunload', flush)
    window.addEventListener('pagehide', flush)
    document.addEventListener('visibilitychange', hide)
    return () => {
      clearTimeout(timer.current)
      timer.current = 0
      window.removeEventListener('beforeunload', flush)
      window.removeEventListener('pagehide', flush)
      document.removeEventListener('visibilitychange', hide)
    }
  }, [ready, enabled, store, flush])

  useLayoutEffect(() => {
    const before = count(latest.current)
    latest.current = snapshot
    schedule(!before || before !== count(snapshot))
  }, [snapshot, ready, enabled, schedule])

  useEffect(() => {
    if (failed && enabled) notify('无法自动保存草稿，请手动保存重要内容')
    if (failed && !enabled) notify('无法清除本地草稿，请检查存储权限')
  }, [failed, enabled])

  async function choose(info: DraftInfo, discard: boolean) {
    try {
      const session = await store.take(info, discard)
      if (session) {
        latest.current = session
        setRestored(info.id)
        restore(session)
        setPending([])
      } else {
        setPending((all) => all.filter((item) => item !== info))
        notify('已丢弃草稿')
      }
    } catch (err) {
      setPending([])
      notify(
        err instanceof Error && !(err instanceof DOMException) ? err.message : '草稿处理失败，请重试',
      )
    }
  }

  const openManager = () => {
    setPending([])
    setManager(true)
  }
  const inspect = useCallback(async () => {
    if (!active.current) return []
    if (timer.current) {
      clearTimeout(timer.current)
      timer.current = 0
      await store.write(latest.current)
    }
    return store.inspect()
  }, [store])
  async function manage(row: DraftRow, discard: boolean) {
    if (!active.current) throw new Error('自动保存已关闭')
    if (!discard && row.live) {
      setManager(false)
      visit(row)
      return
    }
    await store.manage(row, () => latest.current, discard ? undefined : doc => {
      // Let the existing window reducers assign fresh IDs. The store writes
      // their merged snapshot in the same transaction that removes the old copy.
      moving.current = true
      try {
        flushSync(() => recover(doc))
      } finally {
        moving.current = false
      }
    })
    if (!discard) {
      setManager(false)
      notify('已恢复草稿')
    }
  }

  return {
    dirtyCount: count(snapshot),
    restored,
    failed,
    openManager,
    prompt: manager ? (
      <DraftManager enabled={enabled} ready={ready} failed={failed} inspect={inspect} manage={manage} close={() => setManager(false)} />
    ) : enabled && pending.length > 0 && (
      <Recovery key={pending[0].id} pending={pending} choose={choose} defer={() => setPending([])} openManager={openManager} />
    ),
  }
}

function Recovery({
  pending,
  choose,
  defer,
  openManager,
}: {
  pending: DraftInfo[]
  choose: (info: DraftInfo, discard: boolean) => Promise<void>
  defer: () => void
  openManager: () => void
}) {
  const [index, setIndex] = useState(0)
  const [discard, setDiscard] = useState(false)
  const [busy, setBusy] = useState(false)
  const selected = pending[index] || pending[0]
  const count = selected.keys.length
  const stamp = (info: DraftInfo) =>
    new Date(info.savedAt).toLocaleString('zh-CN', {
      month: 'long',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    })
  return (
    <Modal
      title={discard ? '丢弃这些草稿？' : '恢复上次编辑？'}
      className="draft-recovery"
      close={() => {
        if (!busy) defer()
      }}
    >
      <div className="draft-summary">
        <Files size={22} />
        <div>
          <strong>{count} 份未保存的草稿</strong>
          {pending.length > 1 && !discard ? (
            <select
              aria-label="选择要恢复的窗口"
              value={index}
              onChange={(e) => setIndex(Number(e.target.value))}
            >
              {pending.map((info, i) => (
                <option key={info.id} value={i}>
                  {stamp(info)} · 窗口 {i + 1}
                </option>
              ))}
            </select>
          ) : (
            <small>{stamp(selected)} · 本机</small>
          )}
        </div>
      </div>
      <p>
        {discard ? '本机的这些草稿将被删除，无法撤销。' : '可全部恢复，也可在草稿箱里逐份查看。按 Esc 稍后处理。'}
      </p>
      <footer>
        {!discard && <button className="subtle" disabled={busy} onClick={openManager}>草稿箱</button>}
        <button className="button" disabled={busy} onClick={() => setDiscard(!discard)}>
          {discard ? '取消' : '丢弃草稿'}
        </button>
        <button
          className={discard ? 'primary discard-drafts' : 'primary'}
          disabled={busy}
          onClick={async () => {
            setBusy(true)
            await choose(selected, discard)
            setIndex(0)
            setDiscard(false)
            setBusy(false)
          }}
        >
          {discard ? '确认丢弃' : '恢复草稿'}
        </button>
      </footer>
    </Modal>
  )
}
