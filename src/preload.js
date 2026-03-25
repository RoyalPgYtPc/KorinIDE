const { contextBridge, ipcRenderer } = require('electron')

contextBridge.exposeInMainWorld('korin', {
  openFolder:    ()                      => ipcRenderer.invoke('open-folder'),
  refreshFolder: (folderPath)            => ipcRenderer.invoke('refresh-folder', folderPath),
  readFile:      (filePath)              => ipcRenderer.invoke('read-file', filePath),
  saveFile:      (filePath, content)     => ipcRenderer.invoke('save-file', { filePath, content }),
  createFile:    (dirPath, name)         => ipcRenderer.invoke('create-file', { dirPath, name }),
  createFolder:  (dirPath, name)         => ipcRenderer.invoke('create-folder', { dirPath, name }),
  deleteItem:    (itemPath)              => ipcRenderer.invoke('delete-item', itemPath),
})