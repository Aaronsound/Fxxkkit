import { useEffect, useMemo, useState } from 'react'
import { background, isLargeText } from './background'
import { detectPaste, type PasteKind } from './detectPaste'
import { urlQuery } from './extraActions'
import { actions, type Action } from './quickActions'

// Keep the decoded preview intact, but feed the query parser the first layer
// with literal delimiters. A fully encoded URL needs its outer layer removed.
function querySource(input: string, decoded: string) {
  return /[?=&/#]/.test(input) ? input : decoded
}

export function urlQueryStep(action: Action, input: string, decoded: string) {
  if (action.paste !== 'encodedUrl') return
  const source = querySource(input, decoded)
  if (/^\s*[{[<]/.test(source) || !urlQuery(source).includes('=')) return
  return actions.find((item) => item.paste === 'query')
}

export function nextActionInput(action: Action, input: string, result: string, next: Action) {
  return action.paste === 'encodedUrl' && next.paste === 'query' ? querySource(input, result) : result
}

function suggestion(action: Action, kind?: PasteKind | '') {
  if (!kind || kind === action.paste || kind === 'url' || kind === 'markdown') return
  if (action.id === 'base64' && !action.mode) return
  if (action.id === 'url' && !action.mode && !action.transform) return
  return actions.find((item) => item.paste === kind)
}

export function useNextAction(action: Action, value: string | undefined, input: string) {
  const [match, setMatch] = useState<{ source: Action; text: string; next: Action }>()
  const query = useMemo(() => value ? urlQueryStep(action, input, value) : undefined, [action, input, value])
  useEffect(() => {
    setMatch(undefined)
    if (!value || query || ['password', 'uuid', 'md', 'hash', 'time', 'number', 'sql'].includes(action.id)) return
    if ((action.id === 'json' || action.id === 'xml') && !action.transform) return
    const controller = new AbortController()
    async function detect(text: string) {
      const kind = isLargeText(text)
        ? await background({ kind: 'detect', text }, controller.signal).catch(() => undefined)
        : detectPaste(text)
      if (controller.signal.aborted) return
      const next = suggestion(action, kind)
      if (next) setMatch({ source: action, text, next })
    }
    detect(value)
    return () => controller.abort()
  }, [action, value, query])
  return query ?? (match?.source === action && match.text === value ? match.next : undefined)
}
