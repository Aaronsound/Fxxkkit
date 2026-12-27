import { useEffect, useMemo, useState } from 'react'
import { background, needsConversionWorker, processText } from './background'
import { sample } from './catalog'
import type { Action } from './quickActions'
import type { JsonStep } from './jsonChain'

// A new object identifies each explicit run, even if the action and input didn't change.
type Command = { type: 'run' | 'cancel' | 'choose' } | null
type Outcome = {
  input: string
  action: Action
  indent: string
  command: Command
  jsonSteps?: JsonStep[]
  value?: string
  error?: string
}

export function useQuickResult(input: string, action: Action, indent: string, enabled: boolean,
  initialCommand?: NonNullable<Command>['type'], jsonSteps?: JsonStep[]) {
  // Restore the pause before computing busy. An effect would already have
  // scheduled a conversion of the new source with the previous operation.
  const [command, setCommand] = useState<Command>(() => initialCommand ? { type: initialCommand } : null)
  const [outcome, setOutcome] = useState<Outcome>()
  const { id, mode, from = 10, to = 16 } = action
  const generator = id === 'password' || id === 'uuid'
  const worker = useMemo(() => needsConversionWorker(id, input, indent, jsonSteps, mode), [id, input, indent, jsonSteps, mode])
  const requested = command?.type === 'run'
  const current = outcome?.input === input && outcome.action === action &&
    outcome.indent === indent && outcome.command === command && outcome.jsonSteps === jsonSteps
  const busy = enabled && !current && (requested || (!command && !generator && !!input))

  useEffect(() => {
    if (!busy) return
    const controller = new AbortController()
    const { signal } = controller
    async function convert() {
      const job = { input, action, indent, command, jsonSteps }
      const draft = { ...sample(id), input, mode, from, to, touched: true, jsonSteps }
      try {
        let value: string
        if (id === 'md') value = input
        else if (action.transform && !jsonSteps?.length) {
          value = worker && !generator && id !== 'time'
            ? await background({ kind: 'convert', id, draft, indent, extra: action.label }, signal)
            : action.transform(input, indent)
        } else value = await processText(id, draft, indent, signal, worker)
        if (!signal.aborted) setOutcome({ ...job, value })
      } catch (err) {
        if (!signal.aborted)
          setOutcome({ ...job, error: err instanceof Error ? err.message : '处理失败，请检查输入内容' })
      }
    }
    const timer = window.setTimeout(convert, requested ? 0 : worker ? 400 : 180)
    return () => {
      clearTimeout(timer)
      controller.abort()
    }
  }, [busy, command, requested, input, action, indent, id, mode, from, to, generator, jsonSteps, worker])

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
    sourceChanged: !!outcome && outcome.input !== input,
    resultInput: outcome?.input,
    result: current || (busy && !generator && outcome?.action === action) ? outcome?.value : undefined,
    error: current ? outcome.error : undefined,
    paused: command?.type === 'cancel' || command?.type === 'choose' ? command.type : undefined,
    busy,
    worker,
    reset,
    pause,
    // Preview task clicks are already parsed Markdown edits. Apply them
    // immediately so the debounce for typing doesn't swallow the next click.
    commitMarkdown(next: string) {
      if (id === 'md') setOutcome({ input: next, value: next, action, indent, command: null })
    },
    run: () => setCommand({ type: 'run' }),
  }
}
