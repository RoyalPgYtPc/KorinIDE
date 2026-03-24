const { app, BrowserWindow, ipcMain, dialog, Menu } = require('electron')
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
    titleBarOverlay: {
      color: '#0f0f0f',
      symbolColor: '#888888',
      height: 36
    },
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false
    }
  })

  win.loadFile(path.join(__dirname, 'index.html'))
}

// ── Open folder ──────────────────────────────────────────────
ipcMain.handle('open-folder', async () => {
  const result = await dialog.showOpenDialog({ properties: ['openDirectory'] })
  if (result.canceled || result.filePaths.length === 0) return null

  const folderPath = result.filePaths[0]
  const tree = buildFileTree(folderPath)
  return { path: folderPath, tree }
})

// ── Read file ────────────────────────────────────────────────
ipcMain.handle('read-file', async (_, filePath) => {
  try {
    const content = fs.readFileSync(filePath, 'utf8')
    return { success: true, content }
  } catch (err) {
    return { success: false, error: err.message }
  }
})

// ── Save file ────────────────────────────────────────────────
ipcMain.handle('save-file', async (_, { filePath, content }) => {
  try {
    fs.writeFileSync(filePath, content, 'utf8')
    return { success: true }
  } catch (err) {
    return { success: false, error: err.message }
  }
})

// ── Build file tree from a folder ───────────────────────────
function buildFileTree(dirPath) {
  const name = path.basename(dirPath)
  const stat = fs.statSync(dirPath)

  if (!stat.isDirectory()) {
    return { name, path: dirPath, type: 'file' }
  }

  // Skip hidden folders and node_modules
  let children = []
  try {
    children = fs.readdirSync(dirPath)
      .filter(f => !f.startsWith('.') && f !== 'node_modules')
      .map(f => buildFileTree(path.join(dirPath, f)))
      .sort((a, b) => {
        // Folders first, then files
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