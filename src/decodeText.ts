export async function decodeText(file: File): Promise<string> {
  const data = await file.arrayBuffer().catch(() => {
    throw new Error('文件读取失败')
  })
  // File.text() silently substitutes invalid bytes, which changes hashes and exports.
  let text: string
  try {
    // Expose a leading BOM to the document reader, on both worker and UI paths.
    text = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(data)
  } catch {
    throw new Error('文件编码无法识别，请另存为 UTF-8 后再打开')
  }
  if (text.includes('\0')) throw new Error('请选择 UTF-8 文本文件')
  return text
}
