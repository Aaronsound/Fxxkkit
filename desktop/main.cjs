const { app, BrowserWindow, Menu, dialog, clipboard, ipcMain, powerMonitor, session, shell } = require('electron')
const path = require('node:path')
const { pathToFileURL } = require('node:url')
const { chmod, lstat, rename, unlink, writeFile, stat } = require('node:fs/promises')
const { mkdirSync } = require('node:fs')
const { randomUUID } = require('node:crypto')

const mac = process.platform === 'darwin'
// The old product name is part of the Chromium profile path. Share that profile
// across upgrades and keep explicit paths for isolated sessions and tests.
if (app.isPackaged && !app.commandLine.hasSwitch('user-data-dir')) {
  const profile = path.join(app.getPath('appData'), 'WorkKit')
  mkdirSync(profile, { recursive: true })
  app.setPath('userData', profile)
  app.setPath('sessionData', profile)
}
const entry = pathToFileURL(path.join(__dirname, '..', 'dist', 'index.html')).href
let mainWindow
let saveQueue = Promise.resolve()

function isAppWindow(contents) {
  return !!mainWindow && contents === mainWindow.webContents && contents.getURL() === entry
}

// Only a filename suggestion can come from the renderer. The OS picker supplies the path.
function suggestedName(name) {
  return name.replace(/[\\/:*?"<>|\x00-\x1f]/g, '-').replace(/^[. ]+|[. ]+$/g, '') || '未命名'
}

const savedDocuments = new Map()
let clearClipboard
function copyPassword(event, text, seconds) {
  if (!isAppWindow(event.sender) || event.senderFrame !== event.sender.mainFrame ||
      typeof text !== 'string' || ![0, 15, 30, 60].includes(seconds))
    throw new Error('复制请求无效')
  clipboard.writeText(text)
  clearClipboard?.(false)
  if (!seconds) return
  const timer = setTimeout(() => clearClipboard?.(), seconds * 1000)
  clearClipboard = (check = true) => {
    clearTimeout(timer)
    clearClipboard = undefined
    if (check && clipboard.readText() === text) clipboard.clear()
  }
}

function saveDocument(event, filename, content, handle) {
  // Keep native pickers and writes in request order, including saves from different tabs.
  // Recheck the sender and the destination when each job reaches the front.
  const job = saveQueue.then(async () => {
    if (
      !isAppWindow(event.sender) ||
      event.senderFrame !== event.sender.mainFrame ||
      typeof filename !== 'string' ||
      typeof content !== 'string'
    )
      throw new Error('保存请求无效')
    // Renderer code can reuse only the destination approved by this window's OS picker.
    // If another app (or another tab) has changed it, ask where to save again.
    const existing = savedDocuments.get(handle)
    let filePath
    if (existing) {
      const info = await stat(existing.path).catch(() => null)
      if (info && info.mtimeMs === existing.modified && info.size === existing.size &&
          info.ino === existing.ino) filePath = existing.path
    }
    if (!filePath) {
      const suffix = filename.match(/\.(md|markdown)$/i)?.[0] || '.md'
      const name = suggestedName(filename.replace(/\.(md|markdown)$/i, '')) + suffix
      const chosen = await dialog.showSaveDialog(mainWindow, {
        title: existing ? '文件已在其他位置更改，请确认保存位置' : '保存 Markdown 文档',
        defaultPath: existing?.path ?? path.join(app.getPath('documents'), name),
        filters: [{ name: 'Markdown 文档', extensions: ['md', 'markdown'] }],
        buttonLabel: '保存',
        properties: ['createDirectory', 'showOverwriteConfirmation'],
      })
      if (chosen.canceled || !chosen.filePath) return null
      filePath = chosen.filePath
      if (!/\.(md|markdown)$/i.test(filePath)) throw new Error('请保存为 Markdown 文件')
    }
    // Finish the UTF-8 write before replacing an existing document.
    const temp = path.join(path.dirname(filePath), '.fxxkkit-' + randomUUID() + '.tmp')
    try {
      await writeFile(temp, content, { encoding: 'utf8', flag: 'wx', mode: 0o600 })
      // Keep new documents private. For an existing regular file, restore
      // its POSIX permissions after writing so umask doesn't drop group access.
      if (process.platform !== 'win32') {
        const previous = await lstat(filePath).catch(error => {
          if (error.code !== 'ENOENT') throw error
        })
        if (previous?.isFile()) await chmod(temp, previous.mode & 0o777)
      }
      await rename(temp, filePath)
    } catch {
      await unlink(temp).catch(() => {})
      throw new Error('文档保存失败，请检查文件权限和可用空间')
    }
    const info = await stat(filePath)
    const key = existing ? handle : randomUUID()
    if (savedDocuments.size >= 256) savedDocuments.delete(savedDocuments.keys().next().value)
    savedDocuments.set(key, { path: filePath, modified: info.mtimeMs, size: info.size, ino: info.ino })
    return { name: path.basename(filePath), handle: key }
  })
  // The caller receives the failure. Other documents can still save after it.
  saveQueue = job.catch(() => {})
  return job
}

function configureSession() {
  const local = session.defaultSession
  const permitted = (contents, permission, details) =>
    isAppWindow(contents) &&
    details.isMainFrame &&
    ['clipboard-read', 'clipboard-sanitized-write'].includes(permission)
  local.setPermissionCheckHandler((contents, permission, _origin, details) =>
    permitted(contents, permission, details),
  )
  local.setPermissionRequestHandler((contents, permission, respond, details) =>
    respond(permitted(contents, permission, details)),
  )
  local.on('will-download', (event, item, contents) => {
    if (!isAppWindow(contents) || !item.getURL().startsWith('blob:')) {
      event.preventDefault()
      return
    }
    item.setSaveDialogOptions({
      title: '另存为',
      buttonLabel: '保存',
      defaultPath: path.join(app.getPath('downloads'), suggestedName(item.getFilename())),
      properties: ['createDirectory', 'showOverwriteConfirmation'],
    })
    item.once('done', (_, state) => {
      if (state === 'interrupted') dialog.showErrorBox('保存失败', '请检查文件权限和可用空间后重试。')
    })
  })
}

function showWindow() {
  if (mainWindow) {
    if (mainWindow.isMinimized()) mainWindow.restore()
    mainWindow.show()
    mainWindow.focus()
    return mainWindow
  }
  const win = new BrowserWindow({
    title: 'Fxxkkit',
    width: 1280,
    height: 845,
    minWidth: 840,
    minHeight: 600,
    show: false,
    autoHideMenuBar: !mac,
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      sandbox: true,
      contextIsolation: true,
      nodeIntegration: false,
      spellcheck: false,
    },
  })
  mainWindow = win
  win.once('closed', () => {
    savedDocuments.clear()
    mainWindow = undefined
  })
  win.once('ready-to-show', () => win.show())
  const contents = win.webContents
  contents.on('will-frame-navigate', (event) => event.preventDefault())
  contents.on('will-attach-webview', (event) => event.preventDefault())
  contents.setWindowOpenHandler(({ url }) => {
    if (isAppWindow(contents) && URL.canParse(url)) {
      const link = new URL(url)
      if (['https:', 'http:'].includes(link.protocol) && !link.username && !link.password) {
        shell
          .openExternal(link.href)
          .catch(() => dialog.showErrorBox('打开失败', '无法在浏览器中打开链接。'))
      }
    }
    return { action: 'deny' }
  })
  contents.on('will-prevent-unload', (event) => {
    const choice = dialog.showMessageBoxSync(win, {
      type: 'question',
      message: '还有未保存的内容，要关闭窗口吗？',
      detail: '已暂存的随手记可在下次打开面板时继续编辑。其他已保存的草稿可从草稿箱恢复。未暂存的更改会丢失。',
      buttons: ['继续编辑', '关闭窗口'],
      defaultId: 0,
      cancelId: 0,
      noLink: true,
    })
    // Electron inverts this event: preventing it allows the requested close.
    if (choice === 1) event.preventDefault()
  })
  win.loadURL(entry).catch(() => {
    if (win.isDestroyed()) return
    dialog.showErrorBox('无法启动 Fxxkkit', '应用文件加载失败，请重新安装。')
    app.quit()
  })
  return win
}

function dispatchMenuAction(action) {
  const contents = showWindow().webContents
  const dispatch = () => {
    if (isAppWindow(contents)) {
      // Only the file chooser needs a user gesture.
      contents
        .executeJavaScript(`window.dispatchEvent(new Event(${JSON.stringify(action)}))`, action === 'fxxkkit-open-file')
        .catch(() => {})
    }
  }
  if (contents.isLoadingMainFrame()) contents.once('did-finish-load', dispatch)
  else dispatch()
}

// Menu commands can run while the source is unfocused (for example after
// a tree edit). Let the active document handle them before native text fields.
function editHistory(redo) {
  const contents = mainWindow?.webContents
  if (!contents || !isAppWindow(contents)) return
  const action = redo ? 'fxxkkit-redo' : 'fxxkkit-undo'
  contents.executeJavaScript(`window.dispatchEvent(new Event("${action}", { cancelable: true }))`)
    .then((native) => {
      if (native && isAppWindow(contents)) {
        if (redo) contents.redo()
        else contents.undo()
      }
    }).catch(() => {})
}

function installMenu() {
  const about = { id: 'about', label: '关于 Fxxkkit', click: () => dispatchMenuAction('fxxkkit-about') }
  const menu = [
    {
      label: '文件',
      submenu: [
        { id: 'open-file', label: '打开文件…', accelerator: 'CmdOrCtrl+O', click: () => dispatchMenuAction('fxxkkit-open-file') },
        { type: 'separator' },
        { label: '关闭应用窗口', role: 'close', accelerator: mac ? 'Cmd+Shift+W' : 'Alt+F4' },
      ],
    },
    {
      label: '编辑',
      submenu: [
        { id: 'undo', label: '撤销', accelerator: 'CmdOrCtrl+Z', click: () => editHistory(false) },
        { id: 'redo', label: '重做', accelerator: mac ? 'Cmd+Shift+Z' : 'Ctrl+Y', click: () => editHistory(true) },
        { type: 'separator' },
        { label: '剪切', role: 'cut' },
        { label: '复制', role: 'copy' },
        { label: '粘贴', role: 'paste' },
        { label: '全选', role: 'selectAll' },
      ],
    },
    {
      label: '窗口',
      submenu: [
        { label: '最小化', role: 'minimize' },
        { label: '切换全屏', role: 'togglefullscreen' },
        { type: 'separator' },
        { label: '显示 Fxxkkit', click: showWindow },
      ],
    },
  ]
  if (mac)
    menu.unshift({
      label: 'Fxxkkit',
      submenu: [
        about,
        { type: 'separator' },
        { label: '隐藏 Fxxkkit', role: 'hide' },
        { label: '隐藏其他应用', role: 'hideOthers' },
        { label: '显示全部', role: 'unhide' },
        { type: 'separator' },
        { label: '退出 Fxxkkit', role: 'quit' },
      ],
    })
  else menu.push({ label: '帮助', submenu: [about] })
  Menu.setApplicationMenu(Menu.buildFromTemplate(menu))
}

if (!app.requestSingleInstanceLock()) {
  app.quit()
} else {
  if (process.platform === 'win32') app.setAppUserModelId('com.workkit.desktop')
  app.on('second-instance', () => {
    if (app.isReady()) showWindow()
  })
  app.on('window-all-closed', () => {
    if (!mac) app.quit()
  })
  app.whenReady().then(() => {
    configureSession()
    powerMonitor.on('lock-screen', () => {
      const contents = mainWindow?.webContents
      if (contents && !contents.isDestroyed() && isAppWindow(contents))
        contents.send('fxxkkit:screen-lock')
    })
    ipcMain.handle('fxxkkit:save-markdown', async (event, name, content) =>
      !!(await saveDocument(event, name, content)))
    ipcMain.handle('fxxkkit:save-document', saveDocument)
    ipcMain.handle('fxxkkit:copy-password', copyPassword)
    app.on('will-quit', () => clearClipboard?.())
    installMenu()
    showWindow()
    app.on('activate', showWindow)
  })
}
