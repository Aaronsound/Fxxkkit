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

export function highlightLine(el: HTMLTextAreaElement, offset: number) {
  const text = el.value
  const start = offset ? text.lastIndexOf('\n', offset - 1) + 1 : 0
  const end = text.indexOf('\n', offset)
  el.focus()
  el.setSelectionRange(start, end < 0 ? text.length : end)
  // A hidden mirror locates wrapped lines, including a very long minified document.
  const mirror = document.createElement('div')
  const css = getComputedStyle(el)
  Object.assign(mirror.style, {
    position: 'fixed', visibility: 'hidden', top: '0', left: '0',
    font: css.font, letterSpacing: css.letterSpacing, whiteSpace: 'pre-wrap',
    overflowWrap: 'break-word', tabSize: css.tabSize,
    width: el.clientWidth - parseFloat(css.paddingLeft) - parseFloat(css.paddingRight) + 'px',
  })
  mirror.textContent = text.slice(0, offset) + '\u200b'
  document.body.appendChild(mirror)
  el.scrollTop = Math.max(0, mirror.offsetHeight - el.clientHeight / 2)
  mirror.remove()
}
