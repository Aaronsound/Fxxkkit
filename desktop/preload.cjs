const { contextBridge, ipcRenderer } = require('electron')

if (process.isMainFrame) {
  contextBridge.exposeInMainWorld('fxxkkit', {
    onScreenLock(listener) {
      const handle = () => listener()
      ipcRenderer.on('fxxkkit:screen-lock', handle)
      return () => ipcRenderer.removeListener('fxxkkit:screen-lock', handle)
    },
    copyPassword(text, seconds) {
      return ipcRenderer.invoke('fxxkkit:copy-password', text, seconds)
    },
    saveDocument(filename, content, handle) {
      return ipcRenderer.invoke('fxxkkit:save-document', filename, content, handle)
    },
    saveMarkdown(filename, content) {
      return ipcRenderer.invoke('fxxkkit:save-markdown', filename, content)
    },
  })

  window.addEventListener('fxxkkit-open-file', () => {
    if (document.querySelector('dialog[open]')) return
    // A recently deactivated React Activity can briefly retain its previous attributes.
    const quick = Array.from(document.querySelectorAll('.app.minimal .quick-mode[data-active="true"]'))
      .find((view) => view.getClientRects().length)
    if (quick?.querySelector('textarea[inputmode="text"]')) {
      quick.querySelector('input[type="file"]')?.click()
      return
    }
    // Generators and the result view have no text editor for a file.
    document.querySelector('.app.minimal .quick-shell button[aria-label="返回工作区"]')?.click()
    document.querySelector('input[aria-label="在工作区打开文件"]')?.click()
  })
}
