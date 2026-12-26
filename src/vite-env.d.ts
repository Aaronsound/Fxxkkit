/// <reference types="vite/client" />

interface Window {
  fxxkkit?: {
    onScreenLock(listener: () => void): () => void
    saveMarkdown(filename: string, content: string): Promise<boolean>
    saveDocument(filename: string, content: string, handle?: string): Promise<{ name: string; handle: string } | null>
    copyPassword(text: string, clearAfterSeconds: number): Promise<void>
  }
}
