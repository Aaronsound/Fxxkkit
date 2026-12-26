import { useEffect, useState } from 'react'
import { background, isLargeText, processText } from './background'
import { sample } from './catalog'
import type { Action } from './quickActions'

// A new object identifies each explicit run, even if the action and input didn't change.
type Command = { type: 'run' | 'cancel' | 'choose' } | null
type Outcome = {
  input: string
  action: Action
  indent: string
  command: Command
  value?: string
  error?: string
}

export function useQuickResult(input: string, action: Action, indent: string, enabled: boolean) {
  const [command, setCommand] = useState<Command>(null)
  const [outcome, setOutcome] = useState<Outcome>()
  const { id, mode, from = 10, to = 16 } = action
  const generator = id === 'password' || id === 'uuid'
  const requested = command?.type === 'run'
  const current = outcome?.input === input && outcome.action === action &&
    outcome.indent === indent && outcome.command === command
  const busy = enabled && !current && (requested || (!command && !generator && !!input))

  useEffect(() => {
    if (!busy) return
    const controller = new AbortController()
    const { signal } = controller
    async function convert() {
      const job = { input, action, indent, command }
      const draft = { ...sample(id), input, mode, from, to, touched: true }
      try {
        let value: string
        if (id === 'md') value = input
        else if (action.transform) {
          value = isLargeText(input) && !generator && id !== 'time'
            ? await background({ kind: 'convert', id, draft, indent, extra: action.label }, signal)
            : action.transform(input, indent)
        } else value = await processText(id, draft, indent, signal)
        if (!signal.aborted) setOutcome({ ...job, value })
      } catch (err) {
        if (!signal.aborted)
          setOutcome({ ...job, error: err instanceof Error ? err.message : '处理失败，请检查输入内容' })
      }
    }
    const timer = window.setTimeout(convert, requested ? 0 : isLargeText(input) ? 400 : 180)
    return () => {
      clearTimeout(timer)
      controller.abort()
    }
  }, [busy, command, requested, input, action, indent, id, mode, from, to, generator])

  function reset(clear: boolean) {
    setCommand(null)
    if (clear) setOutcome(undefined)
  }
  function pause(type: 'cancel' | 'choose') {
    setCommand({ type })
    setOutcome(undefined)
  }

  return {
    // Keep the preview in place during typing. Only a matching result can be acted on.
    result: current || (busy && !generator && outcome?.action === action) ? outcome?.value : undefined,
    error: current ? outcome.error : undefined,
    paused: command?.type === 'cancel' || command?.type === 'choose' ? command.type : undefined,
    busy,
    reset,
    pause,
    run: () => setCommand({ type: 'run' }),
  }
}
