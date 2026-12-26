import { useEffect, useState } from 'react'
import { background, isLargeText } from './background'
import { detectPaste, type PasteKind } from './detectPaste'
import { actions, type Action } from './quickActions'

function suggestion(action: Action, value: string, kind?: PasteKind | '') {
  // An already decoded URL should offer its query instead of cycling back to URL encoding.
  if (action.id === 'url' && action.mode === 1 &&
      /(?:^|\?)[^#?&=\s]+=[^#]*/.test(value.trim())) kind = 'query'
  if (!kind || kind === action.paste || kind === 'url' || kind === 'markdown') return
  if (action.id === 'base64' && !action.mode) return
  if (action.id === 'url' && !action.mode && !action.transform) return
  return actions.find((item) => item.paste === kind)
}

export function useNextAction(action: Action, value?: string) {
  const [match, setMatch] = useState<{ source: Action; text: string; next: Action }>()
  useEffect(() => {
    setMatch(undefined)
    if (!value || ['password', 'uuid', 'md', 'hash', 'time', 'number'].includes(action.id)) return
    if ((action.id === 'json' || action.id === 'xml') && !action.transform) return
    const controller = new AbortController()
    async function detect(text: string) {
      const kind = isLargeText(text)
        ? await background({ kind: 'detect', text }, controller.signal).catch(() => undefined)
        : detectPaste(text)
      if (controller.signal.aborted) return
      const next = suggestion(action, text, kind)
      if (next) setMatch({ source: action, text, next })
    }
    detect(value)
    return () => controller.abort()
  }, [action, value])
  return match?.source === action && match.text === value ? match.next : undefined
}
