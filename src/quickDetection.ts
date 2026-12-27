import type { PasteKind } from './detectPaste'
import { actions, type Action } from './quickActions'

export function resolveDetectedAction(
  current: Action,
  detected: PasteKind | undefined,
  manuallySelected: boolean,
): Action {
  if (!detected) return current
  const suggested = actions.find((item) => item.paste === detected)
  if (!suggested) return current
  if (!manuallySelected) return suggested

  // Match the input format. One tool can have opposite directions or different units.
  if (detected === 'json' && (current.id === 'json' || (current.id === 'csv' && current.mode === 1)))
    return current
  if (detected === 'xml' && current.id === 'xml') return current
  if (detected === 'sql' && current.id === 'sql') return current
  if (current.id === 'number' && suggested.id === 'number' && current.from === suggested.from)
    return current
  return suggested
}
