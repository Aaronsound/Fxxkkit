const { app, BrowserWindow, Menu, dialog, ipcMain, session, shell } = require('electron')
const path = require('node:path')
const { pathToFileURL } = require('node:url')
const { rename, unlink, writeFile } = require('node:fs/promises')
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
let saving = false

function isAppWindow(contents) {
  return !!mainWindow && contents === mainWindow.webContents && contents.getURL() === entry
}

// Only a filename suggestion can come from the renderer. The OS picker supplies the path.
function suggestedName(name) {
  return name.replace(/[\\/:*?"<>|\x00-\x1f]/g, '-').replace(/^[. ]+|[. ]+$/g, '') || '未命名'
}

async function saveMarkdown(event, filename, content) {
  if (
    !isAppWindow(event.sender) ||
    event.senderFrame !== event.sender.mainFrame ||
    typeof filename !== 'string' ||
    typeof content !== 'string'
  )
    throw new Error('保存请求无效')
  if (saving) return false
  saving = true
  try {
    const name = suggestedName(filename.replace(/\.(md|markdown)$/i, '')) + '.md'
    const { canceled, filePath } = await dialog.showSaveDialog(mainWindow, {
      title: '保存 Markdown 文档',
      defaultPath: path.join(app.getPath('documents'), name),
      filters: [{ name: 'Markdown 文档', extensions: ['md'] }],
      buttonLabel: '保存',
      properties: ['createDirectory', 'showOverwriteConfirmation'],
    })
    if (canceled || !filePath) return false
    if (path.extname(filePath).toLowerCase() !== '.md') throw new Error('请保存为 .md 文件')

    // Finish the UTF-8 write before replacing an existing document.
    const temp = path.join(path.dirname(filePath), '.fxxkkit-' + randomUUID() + '.tmp')
    try {
      await writeFile(temp, content, { encoding: 'utf8', flag: 'wx', mode: 0o600 })
      await rename(temp, filePath)
    } catch {
      await unlink(temp).catch(() => {})
      throw new Error('文档保存失败，请检查文件权限和可用空间')
    }
    return true
  } finally {
    saving = false
  }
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
      detail: '启用草稿恢复后，下次打开可恢复已暂存的内容。尚未暂存的更改会丢失。',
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

function openFile() {
  const contents = showWindow().webContents
  // Preserve a user gesture for the existing file chooser, without reading files in Node.
  const choose = () => {
    if (isAppWindow(contents)) {
      contents
        .executeJavaScript('window.dispatchEvent(new Event("fxxkkit-open-file"))', true)
        .catch(() => {})
    }
  }
  if (contents.isLoadingMainFrame()) contents.once('did-finish-load', choose)
  else choose()
}

function installMenu() {
  const menu = [
    {
      label: '文件',
      submenu: [
        { id: 'open-file', label: '打开文件…', accelerator: 'CmdOrCtrl+O', click: openFile },
        { type: 'separator' },
        { label: '关闭窗口', role: 'close' },
      ],
    },
    {
      label: '编辑',
      submenu: [
        { label: '撤销', role: 'undo' },
        { label: '重做', role: 'redo' },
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
        { label: '关于 Fxxkkit', role: 'about' },
        { type: 'separator' },
        { label: '隐藏 Fxxkkit', role: 'hide' },
        { label: '隐藏其他应用', role: 'hideOthers' },
        { label: '显示全部', role: 'unhide' },
        { type: 'separator' },
        { label: '退出 Fxxkkit', role: 'quit' },
      ],
    })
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
    ipcMain.handle('fxxkkit:save-markdown', saveMarkdown)
    installMenu()
    showWindow()
    app.on('activate', showWindow)
  })
}
