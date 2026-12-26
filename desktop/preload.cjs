const { contextBridge, ipcRenderer } = require('electron')

if (process.isMainFrame) {
  contextBridge.exposeInMainWorld('fxxkkit', {
    saveMarkdown(filename, content) {
      return ipcRenderer.invoke('fxxkkit:save-markdown', filename, content)
    },
  })

  window.addEventListener('fxxkkit-open-file', () => {
    if (document.querySelector('dialog[open]')) return
    const quick = document.querySelector('.app.minimal .quick-mode[data-active="true"]')
    if (quick?.querySelector('textarea[inputmode="text"]')) {
      quick.querySelector('input[type="file"]')?.click()
      return
    }
    // Generators and the result view have no text editor for a file.
    document.querySelector('.app.minimal .quick-shell button[aria-label="返回工作区"]')?.click()
    document.querySelector('input[aria-label="在工作区打开文件"]')?.click()
  })
}
