export type Jump = { offset: number }

// Keep offsets in the original text until the target page is known. Both editors
// normalize CRLF to LF, but TextPages splits the unmodified string.
export function errorOffset(input: string, message?: string) {
  const at = message?.match(/第 (\d+) 行，第 (\d+) 列/)
  if (!at) return
  const breaks = /\r\n?|\n/g
  for (let line = 1; line < Number(at[1]); line++) {
    if (!breaks.exec(input)) return input.length
  }
  const start = breaks.lastIndex
  const end = breaks.exec(input)?.index ?? input.length
  return Math.min(end, start + Math.max(0, Number(at[2]) - 1))
}

export function localOffset(part: string, start: number, offset?: number) {
  if (offset === undefined || offset < start || offset > start + part.length) return
  return part.slice(0, offset - start).replace(/\r\n/g, '\n').length
}

// Measure the actual wrapped row in a copy of the textarea's text layout.
// A background scrolls with the textarea without intercepting clicks or
// selecting the entire line when the user just wants to insert a character.
export function measureRow(el: HTMLTextAreaElement, offset: number, error = true) {
  const css = getComputedStyle(el)
  const paddingLeft = parseFloat(css.paddingLeft)
  const lineHeight = parseFloat(css.lineHeight)
  const mirror = document.createElement('div')
  Object.assign(mirror.style, {
    position: 'fixed', visibility: 'hidden', top: '0', left: '0', pointerEvents: 'none',
    font: css.font, lineHeight: css.lineHeight, letterSpacing: css.letterSpacing,
    wordSpacing: css.wordSpacing, whiteSpace: css.whiteSpace, tabSize: css.tabSize,
    overflowWrap: css.overflowWrap, wordBreak: css.wordBreak,
    width: el.clientWidth - paddingLeft - parseFloat(css.paddingRight) + 'px',
  })
  const node = document.createTextNode(el.value + '\u200b')
  mirror.append(node)
  document.body.append(mirror)
  try {
    const range = document.createRange()
    const pos = Math.min(offset, el.value.length)
    range.setStart(node, pos)
    range.setEnd(node, pos + 1)
    const box = range.getBoundingClientRect()
    const bounds = mirror.getBoundingClientRect()
    const y = box.top - bounds.top + (box.height - lineHeight) / 2 + parseFloat(css.paddingTop)
    if (!error) return y
    el.style.setProperty('--error-top', y + 'px')
    el.style.setProperty('--error-left', box.left - bounds.left + paddingLeft + 'px')
    el.style.setProperty('--error-width', Math.max(7, box.width) + 'px')
    return y
  } finally {
    mirror.remove()
  }
}
