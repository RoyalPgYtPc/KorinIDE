const { contextBridge, ipcRenderer } = require('electron')

// Expose safe APIs to the renderer (index.html / renderer.js)
contextBridge.exposeInMainWorld('korin', {
  openFolder: () => ipcRenderer.invoke('open-folder'),
  readFile:   (filePath) => ipcRenderer.invoke('read-file', filePath),
  saveFile:   (filePath, content) => ipcRenderer.invoke('save-file', { filePath, content })
})