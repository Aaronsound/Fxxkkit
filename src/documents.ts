import { useRef } from 'react'
import { download } from './catalog'
import type { Action } from './quickActions'

type Destination = { name: string; handle: string | FileSystemFileHandle }
type FilePicker = (options: { suggestedName: string }) => Promise<FileSystemFileHandle>

export function resultFilename(action: Action, filename?: string, output?: string) {
  let ext: string = action.id
  if (action.id === 'csv') ext = action.mode === 1 ? 'csv' : 'json'
  else if (action.label === 'URL 参数转 JSON') ext = 'json'
  else if (action.label === 'JSON 字符串还原') {
    try { JSON.parse(output ?? ''); ext = 'json' } catch { ext = 'txt' }
  } else if (!['json', 'xml', 'md'].includes(ext)) ext = 'txt'
  if (filename && ext === 'md' && /\.markdown$/i.test(filename)) return filename
  if (filename && filename.toLowerCase().endsWith('.' + ext)) return filename
  const base = filename?.replace(/\.[^.]+$/, '') || action.label
  return base.replace(/[\\/:*?"<>|]/g, '-') + '.' + ext
}

// A save destination belongs to this editor only. It never goes into a draft or a duplicate tab.
export function useMarkdownSave(notify: (message: string) => void) {
  const target = useRef<Destination | null>(null)
  const saving = useRef(false)
  const version = useRef(0)

  function reset() {
    version.current++
    target.current = null
  }

  async function save(name: string, content: string, saveAs = false) {
    if (saving.current) return
    const request = version.current
    const previous = target.current
    const handle = saveAs ? undefined : previous?.handle
    const suggestedName = previous?.name || name
    const picker = (window as Window & { showSaveFilePicker?: FilePicker }).showSaveFilePicker
    saving.current = true
    try {
      let saved: Destination | null
      if (window.fxxkkit) {
        saved = await window.fxxkkit.saveDocument(
          suggestedName, content, typeof handle === 'string' ? handle : undefined,
        )
      } else if (typeof handle === 'object' || (saveAs && picker)) {
        const file = typeof handle === 'object' ? handle : await picker!.call(window, { suggestedName })
        const writer = await file.createWritable()
        await writer.write(content)
        await writer.close()
        saved = { handle: file, name: file.name }
      } else {
        // A browser download can still be cancelled. Keep the editable draft until confirmed.
        download(content, suggestedName)
        notify('已请求下载，草稿状态保持不变')
        return
      }
      if (!saved || version.current !== request) return
      target.current = saved
      notify('已保存 ' + saved.name)
      return saved.name
    } catch (error) {
      if (!(error instanceof DOMException && error.name === 'AbortError'))
        notify('保存失败，请检查权限或使用另存为')
    } finally {
      saving.current = false
    }
  }
  return { save, reset }
}
