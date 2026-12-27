import { compareText, type TextComparison } from './lineDiff'

self.onmessage = ({ data }: MessageEvent<TextComparison>) => {
  try {
    self.postMessage({ value: compareText(data) })
  } catch (error) {
    self.postMessage({ error: error instanceof Error ? error.message : '文本对比失败，请重试' })
  }
}
