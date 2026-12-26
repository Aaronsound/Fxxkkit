/// <reference types="vite/client" />

interface Window {
  fxxkkit?: { saveMarkdown(filename: string, content: string): Promise<boolean> }
}
