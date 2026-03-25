const { app, BrowserWindow, ipcMain, dialog } = require('electron')
const path = require('path')
const fs = require('fs')

function createWindow() {
  const win = new BrowserWindow({
    width: 1200,
    height: 800,
    minWidth: 800,
    minHeight: 500,
    backgroundColor: '#0f0f0f',
    titleBarStyle: 'hidden',
    titleBarOverlay: { color: '#0f0f0f', symbolColor: '#888888', height: 36 },
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      webSecurity: false
    }
  })
  win.loadFile(path.join(__dirname, 'index.html'))
}

// ── Open folder ───────────────────────────────────────────────
ipcMain.handle('open-folder', async () => {
  const result = await dialog.showOpenDialog({ properties: ['openDirectory'] })
  if (result.canceled || result.filePaths.length === 0) return null
  const folderPath = result.filePaths[0]
  return { path: folderPath, tree: buildFileTree(folderPath) }
})

// ── Refresh folder tree ───────────────────────────────────────
ipcMain.handle('refresh-folder', async (_, folderPath) => {
  return { path: folderPath, tree: buildFileTree(folderPath) }
})

// ── Read file ─────────────────────────────────────────────────
ipcMain.handle('read-file', async (_, filePath) => {
  try { return { success: true, content: fs.readFileSync(filePath, 'utf8') } }
  catch (err) { return { success: false, error: err.message } }
})

// ── Save file ─────────────────────────────────────────────────
ipcMain.handle('save-file', async (_, { filePath, content }) => {
  try { fs.writeFileSync(filePath, content, 'utf8'); return { success: true } }
  catch (err) { return { success: false, error: err.message } }
})

// ── Create file ───────────────────────────────────────────────
ipcMain.handle('create-file', async (_, { dirPath, name }) => {
  const filePath = path.join(dirPath, name)
  try {
    if (fs.existsSync(filePath)) return { success: false, error: 'File already exists' }
    fs.writeFileSync(filePath, '', 'utf8')
    return { success: true, filePath }
  } catch (err) { return { success: false, error: err.message } }
})

// ── Create folder ─────────────────────────────────────────────
ipcMain.handle('create-folder', async (_, { dirPath, name }) => {
  const folderPath = path.join(dirPath, name)
  try {
    if (fs.existsSync(folderPath)) return { success: false, error: 'Folder already exists' }
    fs.mkdirSync(folderPath)
    return { success: true, folderPath }
  } catch (err) { return { success: false, error: err.message } }
})

// ── Delete item ───────────────────────────────────────────────
ipcMain.handle('delete-item', async (_, itemPath) => {
  try {
    const stat = fs.statSync(itemPath)
    if (stat.isDirectory()) fs.rmSync(itemPath, { recursive: true })
    else fs.unlinkSync(itemPath)
    return { success: true }
  } catch (err) { return { success: false, error: err.message } }
})

// ── Build file tree ───────────────────────────────────────────
function buildFileTree(dirPath) {
  const name = path.basename(dirPath)
  const stat = fs.statSync(dirPath)
  if (!stat.isDirectory()) return { name, path: dirPath, type: 'file' }
  let children = []
  try {
    children = fs.readdirSync(dirPath)
      .filter(f => !f.startsWith('.') && f !== 'node_modules')
      .map(f => buildFileTree(path.join(dirPath, f)))
      .sort((a, b) => {
        if (a.type === 'folder' && b.type !== 'folder') return -1
        if (a.type !== 'folder' && b.type === 'folder') return 1
        return a.name.localeCompare(b.name)
      })
  } catch (_) {}
  return { name, path: dirPath, type: 'folder', children }
}

app.whenReady().then(createWindow)
app.on('window-all-closed', () => { if (process.platform !== 'darwin') app.quit() })
app.on('activate', () => { if (BrowserWindow.getAllWindows().length === 0) createWindow() })