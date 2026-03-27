const { contextBridge, ipcRenderer } = require('electron')

contextBridge.exposeInMainWorld('korin', {
  openFolder:    ()                      => ipcRenderer.invoke('open-folder'),
  refreshFolder: (folderPath)            => ipcRenderer.invoke('refresh-folder', folderPath),
  readFile:      (filePath)              => ipcRenderer.invoke('read-file', filePath),
  saveFile:      (filePath, content)     => ipcRenderer.invoke('save-file', { filePath, content }),
  createFile:    (dirPath, name)         => ipcRenderer.invoke('create-file', { dirPath, name }),
  createFolder:  (dirPath, name)         => ipcRenderer.invoke('create-folder', { dirPath, name }),
  deleteItem:    (itemPath)              => ipcRenderer.invoke('delete-item', itemPath),
  renameItem:    (itemPath, newName)     => ipcRenderer.invoke('rename-item', { itemPath, newName }),
  duplicateItem: (itemPath, newName)     => ipcRenderer.invoke('duplicate-item', { itemPath, newName }),
  runTerminalCommand: (command, cwd)     => ipcRenderer.invoke('run-terminal-command', { command, cwd }),
  stopTerminalCommand: (terminalId)      => ipcRenderer.invoke('stop-terminal-command', terminalId),
  detectPythonRuntime: ()                => ipcRenderer.invoke('detect-python-runtime'),
  getGitContext: (rootPath)              => ipcRenderer.invoke('get-git-context', rootPath),
  connectGitHub: (token)                 => ipcRenderer.invoke('connect-github', { token }),
  useGitHubCliLogin: ()                  => ipcRenderer.invoke('use-github-cli-login'),
  askAi: (payload)                       => ipcRenderer.invoke('ask-ai', payload),
  onTerminalData: (callback) => {
    const listener = (_, payload) => callback(payload)
    ipcRenderer.on('terminal:data', listener)
    return () => ipcRenderer.removeListener('terminal:data', listener)
  },
  onTerminalExit: (callback) => {
    const listener = (_, payload) => callback(payload)
    ipcRenderer.on('terminal:exit', listener)
    return () => ipcRenderer.removeListener('terminal:exit', listener)
  },
})
