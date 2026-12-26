// Preserve the exact decimal value, including integers outside the safe JS range.
function decimal(text: string) {
  const [base, power = '0'] = text.toLowerCase().split('e')
  const [whole, fraction = ''] = base.split('.')
  const digits = (whole.replace('-', '') + fraction).replace(/^0+/, '')
  if (!digits) return '0'
  const significant = digits.replace(/0+$/, '')
  const exponent = BigInt(power) + BigInt(digits.length - significant.length - fraction.length)
  return (whole.startsWith('-') ? '-' : '') + significant + 'e' + exponent
}

// Keep number, string and boolean identities distinct in both the comparer
// and tree search. The input is a validated JSON scalar, never an expression.
export function scalarKey(raw: string) {
  if (raw[0] === '"') return JSON.stringify(JSON.parse(raw))
  if (/^[-0-9]/.test(raw)) return decimal(raw)
  return raw
}

type Step = { key: string; parent: 'Array' | 'Object' } |
  { key: string; parent: 'Match'; identity: string } | '*'

// Accept only child selectors and the single-field equality emitted by
// compareJson. Never evaluate a path as code or a regular expression.
export function selectors(path: string): Step[] | undefined {
  const steps: Step[] = []
  const token = /\.(\*|[\p{L}_$][\p{L}\p{N}_$]*)|\[\s*(\*|0|[1-9]\d*|"(?:[^"\\]|\\.)*"|'(?:[^'\\]|\\.)*')\s*\]/uy
  const equality = /\[\?\(@(?:\.([a-zA-Z_][a-zA-Z0-9_]*)|\[("(?:[^"\\]|\\.)*")\])==("(?:[^"\\]|\\.)*"|true|false|-?(?:0|[1-9]\d*)(?:\.\d+)?(?:[eE][+-]?\d+)?)\)\]/uy
  token.lastIndex = 1
  while (token.lastIndex < path.length) {
    if (path.startsWith('[?(', token.lastIndex)) {
      equality.lastIndex = token.lastIndex
      const filter = equality.exec(path)
      if (!filter) return
      try {
        steps.push({ parent: 'Match', key: filter[1] ?? JSON.parse(filter[2]), identity: scalarKey(filter[3]) })
      } catch {
        return
      }
      token.lastIndex = equality.lastIndex
      continue
    }
    const match = token.exec(path)
    if (!match) return
    const [, dot, bracket] = match
    if (dot === '*' || bracket === '*') steps.push('*')
    else if (dot) steps.push({ key: dot, parent: 'Object' })
    else if (/^\d/.test(bracket)) steps.push({ key: '[' + bracket + ']', parent: 'Array' })
    else {
      try {
        const quoted = bracket.startsWith("'")
          ? '"' + bracket.slice(1, -1).replace(/\\.|"/g, (c) => c === "\\'" ? "'" : c === '"' ? '\\"' : c) + '"'
          : bracket
        steps.push({ key: JSON.parse(quoted), parent: 'Object' })
      } catch {
        return
      }
    }
  }
  return steps
}
