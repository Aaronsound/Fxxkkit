import { useEffect, useRef, useState } from 'react'
import { Files, GitCompare } from 'lucide-react'
import { Modal } from './ui'
import { readTextFile } from './readTextFile'
import JsonCompare from './CompareDialog'

type Props = {
  files: File[]
  autoDetectPaste: boolean
  close: () => void
  open: () => void
  copy: (value: string) => Promise<boolean>
}

export default function JsonPair({ files, autoDetectPaste, close, open, copy }: Props) {
  const [texts, setTexts] = useState<string[]>()
  const [reading, setReading] = useState(false)
  const [error, setError] = useState('')
  const task = useRef<AbortController | null>(null)
  useEffect(() => () => task.current?.abort(), [])

  async function compare() {
    const controller = new AbortController()
    task.current = controller
    setReading(true)
    setError('')
    const values: string[] = []
    try {
      for (const file of files) values.push(await readTextFile(file, controller.signal))
      if (!controller.signal.aborted) setTexts(values)
    } catch (cause) {
      if (!controller.signal.aborted) {
        const reason = cause instanceof Error ? cause.message : '读取失败'
        setError('第 ' + (values.length + 1) + ' 份文件 · ' + reason)
        setReading(false)
      }
    }
  }

  if (texts) {
    return <JsonCompare input={texts[0]} initialRight={texts[1]} autoDetectPaste={autoDetectPaste} close={close} copy={copy} />
  }
  return (
    <Modal title="打开两份 JSON" close={close}>
      <p>可以分别在新窗口打开，也可以按文件顺序直接对比。当前输入会保留。</p>
      {error && <p role="alert" className="failed">{error}</p>}
      <footer style={{ flexWrap: 'wrap' }}>
        <button className="button" onClick={close}>取消</button>
        <button className="button" disabled={reading} onClick={open}>
          <Files size={15} />分别打开
        </button>
        <button className="primary" disabled={reading} onClick={compare}>
          <GitCompare size={15} />{reading ? '读取中…' : '直接对比'}
        </button>
      </footer>
    </Modal>
  )
}
