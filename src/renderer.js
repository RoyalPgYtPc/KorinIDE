window.MonacoEnvironment = {
  getWorkerUrl(_, label) {
    const base = '../node_modules/monaco-editor/min/vs'
    if (label === 'json') return `${base}/language/json/json.worker.js`
    if (label === 'css' || label === 'scss' || label === 'less') return `${base}/language/css/css.worker.js`
    if (label === 'html' || label === 'handlebars') return `${base}/language/html/html.worker.js`
    if (label === 'typescript' || label === 'javascript') return `${base}/language/typescript/ts.worker.js`
    return `${base}/base/worker/workerMain.js`
  },
}

const monacoScript = document.createElement('script')
monacoScript.src = '../node_modules/monaco-editor/min/vs/loader.js'
monacoScript.onload = () => {
  require.config({ paths: { vs: '../node_modules/monaco-editor/min/vs' } })
  require(['vs/editor/editor.main'], initEditor)
}
document.head.appendChild(monacoScript)

const AI_SETTINGS_STORAGE_KEY = 'korin-ai-settings'
const APP_SETTINGS_STORAGE_KEY = 'korin-app-settings'
const APP_THEME_PRESETS = {
  violet: {
    label: 'Neon Violet',
    monacoTheme: 'korin-violet',
  },
  slate: {
    label: 'Steel Slate',
    monacoTheme: 'korin-slate',
  },
  ember: {
    label: 'Ember Night',
    monacoTheme: 'korin-ember',
  },
}
const AI_PROVIDER_PRESETS = {
  openai: {
    label: 'OpenAI / Codex',
    endpoint: 'https://api.openai.com/v1/responses',
    model: 'gpt-4.1-mini',
    keyLabel: 'API Key',
    keyPlaceholder: 'sk-...',
    note: 'Use OpenAI or Codex-compatible model names on the Responses API.',
  },
  copilot: {
    label: 'GitHub Copilot',
    endpoint: 'https://api.githubcopilot.com/chat/completions',
    model: 'gpt-4o-mini',
    keyLabel: 'Copilot Token',
    keyPlaceholder: 'GitHub Copilot token',
    note: 'Targets a Copilot-style chat completions endpoint. Depending on your account, auth requirements may vary.',
  },
  'github-models': {
    label: 'GitHub Models',
    endpoint: 'https://models.inference.ai.azure.com/chat/completions',
    model: 'gpt-4o-mini',
    keyLabel: 'GitHub Token',
    keyPlaceholder: 'github_pat_...',
    note: 'Uses the GitHub Models chat completions endpoint with a GitHub token.',
  },
  custom: {
    label: 'Custom',
    endpoint: '',
    model: '',
    keyLabel: 'Token',
    keyPlaceholder: 'Bearer token',
    note: 'Bring your own OpenAI-style endpoint and model.',
  },
}

const state = {
  openTabs: [],
  activeTabId: null,
  editor: null,
  rootPath: null,
  rootName: '',
  treeData: null,
  expandedFolders: new Set(),
  selectedItemPath: null,
  selectedItemType: null,
  treeFilter: '',
  sidebarWidth: 240,
  terminal: {
    visible: false,
    cwd: '',
    activeId: null,
    history: [],
    historyIndex: -1,
  },
  panel: {
    visible: false,
    view: 'preview',
  },
  preview: {
    sourcePath: '',
    renderVersion: 0,
    timer: null,
  },
  ai: {
    settings: loadAiSettings(),
    response: '',
    busy: false,
    git: {
      rootPath: '',
      available: false,
      loading: false,
      branch: '',
      remote: '',
      status: '',
      diff: '',
      error: '',
    },
  },
  settings: loadAppSettings(),
  python: {
    checked: false,
    checking: false,
    runtime: null,
  },
}

let tabIdCounter = 0
let transientStatus = null
let statusTimer = null
let hasRegisteredIntellisense = false

const bodyEl = document.body
const sidebarEl = document.getElementById('sidebar')
const resizeHandleEl = document.getElementById('sidebar-resize-handle')
const fileTreeEl = document.getElementById('file-tree')
const tabsBar = document.getElementById('tabs-bar')
const noTabsHint = document.getElementById('no-tabs-hint')
const utilityPanelEl = document.getElementById('utility-panel')
const previewTabBtn = document.getElementById('preview-tab-btn')
const assistantTabBtn = document.getElementById('assistant-tab-btn')
const utilityHideBtn = document.getElementById('utility-hide-btn')
const previewTargetEl = document.getElementById('preview-target')
const previewEmptyEl = document.getElementById('preview-empty')
const previewFrameEl = document.getElementById('preview-frame')
const previewRefreshBtn = document.getElementById('preview-refresh-btn')
const assistantViewEl = document.getElementById('assistant-view')
const previewViewEl = document.getElementById('preview-view')
const aiContextEl = document.getElementById('ai-context')
const aiProviderSelect = document.getElementById('ai-provider-select')
const aiEndpointInput = document.getElementById('ai-endpoint-input')
const aiModelInput = document.getElementById('ai-model-input')
const aiKeyLabel = document.getElementById('ai-key-label')
const aiKeyInput = document.getElementById('ai-key-input')
const aiProviderNote = document.getElementById('ai-provider-note')
const aiIncludeGitToggle = document.getElementById('ai-include-git-toggle')
const aiRefreshGitBtn = document.getElementById('ai-refresh-git-btn')
const aiGitSummaryEl = document.getElementById('ai-git-summary')
const aiPromptInput = document.getElementById('ai-prompt-input')
const aiSendBtn = document.getElementById('ai-send-btn')
const aiInsertBtn = document.getElementById('ai-insert-btn')
const aiClearBtn = document.getElementById('ai-clear-btn')
const aiResponseEl = document.getElementById('ai-response')
const aiPromptButtons = Array.from(document.querySelectorAll('.ai-prompt-btn'))
const treeSearchInput = document.getElementById('tree-search')
const selectionContextEl = document.getElementById('selection-context')
const folderNameEl = document.getElementById('folder-name')
const folderPathEl = document.getElementById('folder-path')
const statusFile = document.getElementById('status-file')
const statusTabs = document.getElementById('status-tabs')
const statusCursor = document.getElementById('status-cursor')
const statusSaved = document.getElementById('status-saved')
const statusLang = document.getElementById('status-lang')
const togglePreviewBtn = document.getElementById('toggle-preview-btn')
const toggleAssistantBtn = document.getElementById('toggle-assistant-btn')
const runPythonBtn = document.getElementById('run-python-btn')
const toggleTerminalBtn = document.getElementById('toggle-terminal-btn')
const terminalPanelEl = document.getElementById('terminal-panel')
const terminalCwdEl = document.getElementById('terminal-cwd')
const terminalOutputEl = document.getElementById('terminal-output')
const terminalFormEl = document.getElementById('terminal-form')
const terminalInputEl = document.getElementById('terminal-input')
const terminalClearBtn = document.getElementById('terminal-clear-btn')
const terminalStopBtn = document.getElementById('terminal-stop-btn')
const terminalHideBtn = document.getElementById('terminal-hide-btn')
const inputOverlay = document.getElementById('input-overlay')
const inputLabel = document.getElementById('input-label')
const inputField = document.getElementById('input-field')
const inputConfirm = document.getElementById('input-confirm')
const inputCancel = document.getElementById('input-cancel')
const openSettingsBtn = document.getElementById('open-settings-btn')
const openSettingsStatusBtn = document.getElementById('open-settings-status-btn')
const settingsOverlay = document.getElementById('settings-overlay')
const settingsResetBtn = document.getElementById('settings-reset-btn')
const settingsCloseBtn = document.getElementById('settings-close-btn')
const settingThemeSelect = document.getElementById('setting-theme-select')
const settingFontSizeInput = document.getElementById('setting-font-size-input')
const settingFontSizeValue = document.getElementById('setting-font-size-value')
const settingWordWrapToggle = document.getElementById('setting-word-wrap-toggle')
const settingMinimapToggle = document.getElementById('setting-minimap-toggle')
const settingPreviewAutoRefreshToggle = document.getElementById('setting-preview-auto-refresh-toggle')
const settingTerminalHeightInput = document.getElementById('setting-terminal-height-input')
const settingTerminalHeightValue = document.getElementById('setting-terminal-height-value')
const themeOptionButtons = Array.from(document.querySelectorAll('[data-theme-option]'))

const ICONS = {
  folder: `<svg class="item-icon" viewBox="0 0 16 16" fill="none" xmlns="http://www.w3.org/2000/svg"><path d="M2 4.5A1.5 1.5 0 013.5 3h3l1.5 1.5H12.5A1.5 1.5 0 0114 6v5.5A1.5 1.5 0 0112.5 13h-9A1.5 1.5 0 012 11.5V4.5z" fill="currentColor" opacity="0.28"/><path d="M2 4.5A1.5 1.5 0 013.5 3h3l1.5 1.5H12.5A1.5 1.5 0 0114 6v5.5A1.5 1.5 0 0112.5 13h-9A1.5 1.5 0 012 11.5V4.5z" stroke="currentColor" stroke-width="1.1" stroke-linejoin="round"/></svg>`,
  folderOpen: `<svg class="item-icon" viewBox="0 0 16 16" fill="none" xmlns="http://www.w3.org/2000/svg"><path d="M2 5.5A1.5 1.5 0 013.5 4h3l1.5 1.5H12.5A1.5 1.5 0 0114 7v.5H3L2 10V5.5z" fill="currentColor" opacity="0.26"/><path d="M2 10l1.5-4.5h10L12 13H3L2 10z" stroke="currentColor" stroke-width="1.1" stroke-linejoin="round"/></svg>`,
  chevronRight: `<svg class="item-icon" style="width:10px;height:10px" viewBox="0 0 10 10" fill="none" xmlns="http://www.w3.org/2000/svg"><path d="M3 2l4 3-4 3" stroke="currentColor" stroke-width="1.3" stroke-linecap="round" stroke-linejoin="round"/></svg>`,
  chevronDown: `<svg class="item-icon" style="width:10px;height:10px" viewBox="0 0 10 10" fill="none" xmlns="http://www.w3.org/2000/svg"><path d="M2 3l3 4 3-4" stroke="currentColor" stroke-width="1.3" stroke-linecap="round" stroke-linejoin="round"/></svg>`,
  file: `<svg class="item-icon" viewBox="0 0 16 16" fill="none" xmlns="http://www.w3.org/2000/svg"><path d="M9 2H4a1 1 0 00-1 1v10a1 1 0 001 1h8a1 1 0 001-1V6L9 2z" stroke="currentColor" stroke-width="1.1" stroke-linejoin="round"/><path d="M9 2v4h4" stroke="currentColor" stroke-width="1.1" stroke-linejoin="round"/></svg>`,
  rename: `<svg viewBox="0 0 12 12" fill="none" xmlns="http://www.w3.org/2000/svg"><path d="M2 10h2l5.5-5.5-2-2L2.5 8v2z" stroke="currentColor" stroke-width="1.1" stroke-linejoin="round"/><path d="M6.8 3.2l2 2" stroke="currentColor" stroke-width="1.1" stroke-linecap="round"/></svg>`,
  duplicate: `<svg viewBox="0 0 12 12" fill="none" xmlns="http://www.w3.org/2000/svg"><path d="M4 4h5v6H4z" stroke="currentColor" stroke-width="1.1" stroke-linejoin="round"/><path d="M3 8H2V2h6v1" stroke="currentColor" stroke-width="1.1" stroke-linecap="round" stroke-linejoin="round"/></svg>`,
  trash: `<svg viewBox="0 0 12 12" fill="none" xmlns="http://www.w3.org/2000/svg"><path d="M2 3h8M5 3V2h2v1M4 3v6h4V3" stroke="currentColor" stroke-width="1.1" stroke-linecap="round" stroke-linejoin="round"/></svg>`,
  close: `<svg viewBox="0 0 10 10" fill="none" xmlns="http://www.w3.org/2000/svg" style="width:10px;height:10px"><path d="M2 2l6 6M8 2l-6 6" stroke="currentColor" stroke-width="1.3" stroke-linecap="round"/></svg>`,
}

document.getElementById('open-folder-btn').addEventListener('click', openFolder)
document.getElementById('refresh-btn').addEventListener('click', () => refreshFolder())
document.getElementById('new-file-btn').addEventListener('click', () => promptCreate('file'))
document.getElementById('new-folder-btn').addEventListener('click', () => promptCreate('folder'))
openSettingsBtn.addEventListener('click', openSettingsModal)
openSettingsStatusBtn.addEventListener('click', openSettingsModal)
settingsCloseBtn.addEventListener('click', closeSettingsModal)
settingsResetBtn.addEventListener('click', resetAppSettings)
settingsOverlay.addEventListener('click', (event) => {
  if (event.target === settingsOverlay) closeSettingsModal()
})
settingThemeSelect.addEventListener('change', () => {
  persistAppSettings()
  setStatusMessage(`Theme: ${getThemeLabel(state.settings.theme)}`)
})
themeOptionButtons.forEach((button) => {
  button.addEventListener('click', () => {
    settingThemeSelect.value = button.dataset.themeOption
    persistAppSettings()
    setStatusMessage(`Theme: ${getThemeLabel(state.settings.theme)}`)
  })
})
settingFontSizeInput.addEventListener('input', persistAppSettings)
settingWordWrapToggle.addEventListener('change', persistAppSettings)
settingMinimapToggle.addEventListener('change', persistAppSettings)
settingPreviewAutoRefreshToggle.addEventListener('change', persistAppSettings)
settingTerminalHeightInput.addEventListener('input', persistAppSettings)
treeSearchInput.addEventListener('input', (event) => {
  state.treeFilter = event.target.value.trim()
  renderTreeFromState()
})
treeSearchInput.addEventListener('keydown', (event) => {
  if (event.key !== 'Escape') return
  event.preventDefault()
  treeSearchInput.value = ''
  state.treeFilter = ''
  renderTreeFromState()
  treeSearchInput.blur()
})
document.addEventListener('keydown', handleGlobalKeydown)
togglePreviewBtn.addEventListener('click', () => toggleUtilityPanel('preview'))
toggleAssistantBtn.addEventListener('click', () => toggleUtilityPanel('assistant'))
runPythonBtn.addEventListener('click', runActivePythonFile)
toggleTerminalBtn.addEventListener('click', () => toggleTerminal())
previewTabBtn.addEventListener('click', () => setUtilityView('preview'))
assistantTabBtn.addEventListener('click', () => setUtilityView('assistant'))
utilityHideBtn.addEventListener('click', closeUtilityPanel)
previewRefreshBtn.addEventListener('click', () => renderPreview(true))
terminalClearBtn.addEventListener('click', clearTerminalOutput)
terminalStopBtn.addEventListener('click', stopTerminalCommand)
terminalHideBtn.addEventListener('click', () => toggleTerminal(false))
terminalFormEl.addEventListener('submit', runTerminalCommand)
terminalInputEl.addEventListener('keydown', handleTerminalInputKeydown)
aiProviderSelect.addEventListener('change', handleAiProviderChange)
aiEndpointInput.addEventListener('input', persistAiSettings)
aiModelInput.addEventListener('input', persistAiSettings)
aiKeyInput.addEventListener('input', persistAiSettings)
aiIncludeGitToggle.addEventListener('change', persistAiSettings)
aiRefreshGitBtn.addEventListener('click', () => refreshAiGitContext(true))
aiPromptInput.addEventListener('input', renderAiState)
aiPromptInput.addEventListener('keydown', (event) => {
  if (!(event.ctrlKey || event.metaKey) || event.key !== 'Enter') return
  event.preventDefault()
  sendAiPrompt()
})
aiSendBtn.addEventListener('click', () => sendAiPrompt())
aiInsertBtn.addEventListener('click', insertAiResponseIntoEditor)
aiClearBtn.addEventListener('click', clearAiResponse)
aiPromptButtons.forEach((button) => {
  button.addEventListener('click', () => {
    aiPromptInput.value = button.dataset.prompt || ''
    renderAiState()
    aiPromptInput.focus()
    aiPromptInput.select()
  })
})

window.korin.onTerminalData(handleTerminalData)
window.korin.onTerminalExit(handleTerminalExit)

terminalPanelEl.setAttribute('aria-hidden', 'true')
hydrateAiSettingsInputs()
hydrateSettingsControls()
applyAppSettings()
initSidebarResize()
updateSelectionContext()
updateTerminalContext()
renderUtilityPanel()
renderPreviewState()
renderAiState()
renderPythonState()
renderTerminalState()
renderTreeFromState()
renderStatusBar()

async function openFolder() {
  if (!confirmContinueWithUnsaved('Open another folder and discard those changes')) return

  const result = await window.korin.openFolder()
  if (!result) return

  closeAllTabs({ force: true })
  state.rootPath = result.path
  state.rootName = result.tree.name
  state.treeData = result.tree
  state.treeFilter = ''
  state.expandedFolders.clear()
  state.preview.sourcePath = findPreferredPreviewFile(result.tree)
  state.python.checked = false
  state.python.checking = false
  state.python.runtime = null
  resetAiGitContext()
  treeSearchInput.value = ''
  folderNameEl.textContent = result.tree.name
  folderPathEl.textContent = result.path
  setSelectedItem(result.path, 'folder')
  renderTreeFromState()
  syncWorkspaceState()
  renderAiState()
  renderPythonState()
  refreshAiGitContext(true)
  schedulePreviewRefresh(true)
  setStatusMessage('Workspace loaded')
}

async function refreshFolder(options = {}) {
  if (!state.rootPath) return
  const result = await window.korin.refreshFolder(state.rootPath)
  if (!result) return

  state.treeData = result.tree
  state.rootName = result.tree.name
  folderNameEl.textContent = result.tree.name
  folderPathEl.textContent = result.path
  pruneTreeSelection()
  prunePreviewSource()
  renderTreeFromState()
  renderAiState()
  renderPythonState()
  refreshAiGitContext(true)
  renderStatusBar()
  schedulePreviewRefresh(true)
  if (!options.silent) setStatusMessage('Explorer refreshed')
}

function renderTreeFromState() {
  fileTreeEl.innerHTML = ''

  if (!state.rootPath || !state.treeData) {
    fileTreeEl.innerHTML = '<p class="hint">Open a folder to start editing</p>'
    return
  }

  const visibleTree = state.treeFilter ? filterTree(state.treeData, state.treeFilter) : state.treeData
  if (!visibleTree?.children?.length) {
    const message = state.treeFilter
      ? `No files match "${escapeHtml(state.treeFilter)}"`
      : 'This folder is empty'
    fileTreeEl.innerHTML = `<p class="hint">${message}</p>`
    return
  }

  visibleTree.children.forEach((child) => fileTreeEl.appendChild(createTreeItem(child, 0, Boolean(state.treeFilter))))
  highlightTreeSelection()
}

function createTreeItem(node, depth, forceExpanded) {
  if (node.type === 'folder') {
    const wrapper = document.createElement('div')
    const expanded = forceExpanded || state.expandedFolders.has(node.path)
    wrapper.className = expanded ? 'tree-folder' : 'tree-folder collapsed'

    const row = document.createElement('div')
    row.className = 'tree-item'
    row.dataset.path = node.path
    row.dataset.type = 'folder'
    row.title = node.path
    row.style.paddingLeft = `${10 + depth * 16}px`
    row.innerHTML = `<span class="chevron">${expanded ? ICONS.chevronDown : ICONS.chevronRight}</span><span class="folder-icon-slot">${expanded ? ICONS.folderOpen : ICONS.folder}</span><span class="label">${highlightSearchMatch(node.name)}</span><span class="tree-item-actions"><button class="tree-action-btn tree-rename-btn" type="button" title="Rename">${ICONS.rename}</button><button class="tree-action-btn tree-duplicate-btn" type="button" title="Duplicate">${ICONS.duplicate}</button><button class="tree-delete-btn" type="button" title="Delete">${ICONS.trash}</button></span>`

    const childrenEl = document.createElement('div')
    childrenEl.className = 'tree-children'
    node.children?.forEach((child) => childrenEl.appendChild(createTreeItem(child, depth + 1, forceExpanded)))

    row.addEventListener('click', (event) => {
      if (event.target.closest('.tree-delete-btn')) return
      setSelectedItem(node.path, 'folder')
      if (forceExpanded) return
      const collapsed = wrapper.classList.toggle('collapsed')
      if (collapsed) state.expandedFolders.delete(node.path)
      else state.expandedFolders.add(node.path)
      row.querySelector('.chevron').innerHTML = collapsed ? ICONS.chevronRight : ICONS.chevronDown
      row.querySelector('.folder-icon-slot').innerHTML = collapsed ? ICONS.folder : ICONS.folderOpen
    })

    row.querySelector('.tree-delete-btn').addEventListener('click', async (event) => {
      event.stopPropagation()
      await deleteItem(node.path, node.name)
    })

    row.querySelector('.tree-rename-btn').addEventListener('click', (event) => {
      event.stopPropagation()
      promptRenameItem(node.path, node.name, 'folder')
    })

    row.querySelector('.tree-duplicate-btn').addEventListener('click', (event) => {
      event.stopPropagation()
      promptDuplicateItem(node.path, node.name, 'folder')
    })

    wrapper.appendChild(row)
    wrapper.appendChild(childrenEl)
    return wrapper
  }

  const item = document.createElement('div')
  item.className = 'tree-item'
  item.dataset.path = node.path
  item.dataset.type = 'file'
  item.title = node.path
  item.style.paddingLeft = `${24 + depth * 16}px`
  item.innerHTML = `${ICONS.file}<span class="label">${highlightSearchMatch(node.name)}</span><span class="tree-item-actions"><button class="tree-action-btn tree-rename-btn" type="button" title="Rename">${ICONS.rename}</button><button class="tree-action-btn tree-duplicate-btn" type="button" title="Duplicate">${ICONS.duplicate}</button><button class="tree-delete-btn" type="button" title="Delete">${ICONS.trash}</button></span>`

  item.addEventListener('click', async (event) => {
    if (event.target.closest('.tree-delete-btn')) return
    setSelectedItem(node.path, 'file')
    await openFile(node.path, node.name)
  })

  item.querySelector('.tree-delete-btn').addEventListener('click', async (event) => {
    event.stopPropagation()
    await deleteItem(node.path, node.name)
  })

  item.querySelector('.tree-rename-btn').addEventListener('click', (event) => {
    event.stopPropagation()
    promptRenameItem(node.path, node.name, 'file')
  })

  item.querySelector('.tree-duplicate-btn').addEventListener('click', (event) => {
    event.stopPropagation()
    promptDuplicateItem(node.path, node.name, 'file')
  })

  return item
}

async function promptCreate(type) {
  const targetDir = getCreationTargetDir()
  if (!targetDir) {
    setStatusMessage('Open a folder first', true)
    return
  }

  const targetLabel = normalizePath(targetDir) === normalizePath(state.rootPath) ? 'project root' : pathBaseName(targetDir)
  promptForValue({
    label: `${type === 'file' ? 'New file' : 'New folder'} in ${targetLabel}`,
    confirmText: type === 'file' ? 'Create file' : 'Create folder',
    placeholder: type === 'file' ? 'example.js' : 'new-folder',
    onConfirm: async (name) => {
      if (type === 'file') {
        const result = await window.korin.createFile(targetDir, name)
        if (!result.success) return setStatusMessage(result.error || 'Could not create file', true)
        expandAncestors(result.filePath)
        await refreshFolder({ silent: true })
        setStatusMessage('File created')
        await openFile(result.filePath, pathBaseName(result.filePath))
        return
      }

      const result = await window.korin.createFolder(targetDir, name)
      if (!result.success) return setStatusMessage(result.error || 'Could not create folder', true)
      expandAncestors(result.folderPath)
      state.expandedFolders.add(result.folderPath)
      await refreshFolder({ silent: true })
      setSelectedItem(result.folderPath, 'folder')
      setStatusMessage('Folder created')
    },
  })
}

function promptForValue({ label, confirmText, placeholder = '', initialValue = '', onConfirm }) {
  inputLabel.textContent = label
  inputConfirm.textContent = confirmText
  inputField.placeholder = placeholder
  inputField.value = initialValue
  inputOverlay.classList.remove('hidden')
  inputField.focus()
  inputField.select()

  const confirmValue = async () => {
    const value = inputField.value.trim()
    if (!value) return
    inputOverlay.classList.add('hidden')
    cleanup()
    await onConfirm(value)
  }

  const cancelValue = () => {
    inputOverlay.classList.add('hidden')
    cleanup()
  }

  const onKeydown = (event) => {
    if (event.key === 'Enter') confirmValue()
    if (event.key === 'Escape') cancelValue()
  }

  const cleanup = () => {
    inputConfirm.removeEventListener('click', confirmValue)
    inputCancel.removeEventListener('click', cancelValue)
    inputField.removeEventListener('keydown', onKeydown)
  }

  inputConfirm.addEventListener('click', confirmValue)
  inputCancel.addEventListener('click', cancelValue)
  inputField.addEventListener('keydown', onKeydown)
}

function promptRenameItem(itemPath, name, itemType) {
  promptForValue({
    label: `Rename ${itemType}`,
    confirmText: 'Rename',
    placeholder: name,
    initialValue: name,
    onConfirm: async (newName) => {
      const result = await window.korin.renameItem(itemPath, newName)
      if (!result.success) return setStatusMessage(result.error || 'Rename failed', true)

      updatePathsAfterRename(itemPath, result.newPath)
      await refreshFolder({ silent: true })
      setSelectedItem(result.newPath, itemType)
      setStatusMessage(`${capitalize(itemType)} renamed`)
    },
  })
}

function promptDuplicateItem(itemPath, name, itemType) {
  promptForValue({
    label: `Duplicate ${itemType}`,
    confirmText: 'Duplicate',
    placeholder: suggestDuplicateName(name),
    initialValue: suggestDuplicateName(name),
    onConfirm: async (newName) => {
      const result = await window.korin.duplicateItem(itemPath, newName)
      if (!result.success) return setStatusMessage(result.error || 'Duplicate failed', true)

      expandAncestors(result.newPath)
      await refreshFolder({ silent: true })
      setSelectedItem(result.newPath, itemType)

      if (itemType === 'file') await openFile(result.newPath, pathBaseName(result.newPath))
      setStatusMessage(`${capitalize(itemType)} duplicated`)
    },
  })
}

async function deleteItem(itemPath, name) {
  const affectedTabs = state.openTabs.filter((tab) => isSameOrDescendantPath(tab.path, itemPath))
  const unsavedCount = affectedTabs.filter((tab) => tab.unsaved).length
  const message = unsavedCount
    ? `Delete "${name}" and discard unsaved changes in ${unsavedCount} open tab${unsavedCount === 1 ? '' : 's'}?`
    : `Delete "${name}"?`
  if (!window.confirm(message)) return

  const result = await window.korin.deleteItem(itemPath)
  if (!result.success) return setStatusMessage(result.error || 'Delete failed', true)

  closeTabsForPath(itemPath)
  if (state.selectedItemPath && isSameOrDescendantPath(state.selectedItemPath, itemPath)) setSelectedItem(state.rootPath, 'folder')
  await refreshFolder({ silent: true })
  setStatusMessage(`Deleted ${name}`)
}

async function openFile(filePath, fileName) {
  const existing = state.openTabs.find((tab) => tab.path === filePath)
  if (existing) return activateTab(existing.id)

  const result = await window.korin.readFile(filePath)
  if (!result.success) return setStatusMessage(result.error || 'Could not open file', true)

  const language = langFromName(fileName)
  const tab = {
    id: `tab-${++tabIdCounter}`,
    name: fileName,
    path: filePath,
    language,
    content: result.content,
    model: state.editor ? createModelForTab(filePath, result.content, language) : null,
    unsaved: false,
  }

  state.openTabs.push(tab)
  addTabToBar(tab)
  activateTab(tab.id)
  syncWorkspaceState()
}

function addTabToBar(tab) {
  const el = document.createElement('div')
  el.className = 'tab'
  el.dataset.id = tab.id
  el.title = tab.path
  el.innerHTML = `${ICONS.file}<span class="tab-name">${escapeHtml(tab.name)}</span><span class="tab-close">${ICONS.close}</span>`
  el.addEventListener('click', (event) => {
    if (event.target.closest('.tab-close')) return closeTab(tab.id)
    activateTab(tab.id)
  })
  tabsBar.appendChild(el)
}

function activateTab(id) {
  state.activeTabId = id
  document.querySelectorAll('.tab').forEach((el) => el.classList.toggle('active', el.dataset.id === id))

  const tab = state.openTabs.find((entry) => entry.id === id)
  if (!tab) return renderStatusBar()

  if (state.editor) {
    if (!tab.model) tab.model = createModelForTab(tab.path, tab.content, tab.language)
    state.editor.setModel(tab.model)
    state.editor.focus()
  }

  if (tab.language === 'html') state.preview.sourcePath = tab.path
  if (tab.language === 'python' && !state.python.checked) ensurePythonRuntime()
  setSelectedItem(tab.path, 'file')
  renderAiState()
  renderPythonState()
  schedulePreviewRefresh(true)
  renderStatusBar()
}

function closeTab(id, options = {}) {
  const index = state.openTabs.findIndex((tab) => tab.id === id)
  if (index === -1) return false

  const tab = state.openTabs[index]
  if (!options.force && tab.unsaved && !window.confirm(`Close "${tab.name}" and discard unsaved changes?`)) return false

  tab.model?.dispose()
  state.openTabs.splice(index, 1)
  tabsBar.querySelector(`.tab[data-id="${id}"]`)?.remove()

  if (state.activeTabId === id) {
    const next = state.openTabs[index] || state.openTabs[index - 1]
    if (next) activateTab(next.id)
    else {
      state.activeTabId = null
      state.editor?.setModel(null)
    }
  }

  prunePreviewSource()
  syncWorkspaceState()
  renderAiState()
  renderPythonState()
  schedulePreviewRefresh(true)
  return true
}

function closeAllTabs(options = {}) {
  const ids = state.openTabs.map((tab) => tab.id).reverse()
  for (const id of ids) if (!closeTab(id, options)) return false
  return true
}

function closeTabsForPath(itemPath) {
  state.openTabs
    .filter((tab) => isSameOrDescendantPath(tab.path, itemPath))
    .map((tab) => tab.id)
    .reverse()
    .forEach((id) => closeTab(id, { force: true }))
}

async function saveActiveTab() {
  const tab = state.openTabs.find((entry) => entry.id === state.activeTabId)
  if (tab) await saveTab(tab)
}

async function saveAllTabs() {
  const dirtyTabs = state.openTabs.filter((tab) => tab.unsaved)
  if (!dirtyTabs.length) return setStatusMessage('Everything is already saved')
  for (const tab of dirtyTabs) {
    const saved = await saveTab(tab, true)
    if (!saved) return
  }
  setStatusMessage(`Saved ${dirtyTabs.length} file${dirtyTabs.length === 1 ? '' : 's'}`)
}

async function saveTab(tab, silent = false) {
  const content = tab.model ? tab.model.getValue() : tab.content
  const result = await window.korin.saveFile(tab.path, content)
  if (!result.success) return setStatusMessage(result.error || 'Save failed', true)
  tab.content = content
  markTabDirty(tab, false)
  schedulePreviewRefresh()
  if (!silent) setStatusMessage('Saved')
  return true
}

function getActiveTab() {
  return state.openTabs.find((entry) => entry.id === state.activeTabId) || null
}

function getTabByPath(filePath) {
  const needle = normalizePath(filePath)
  return state.openTabs.find((tab) => normalizePath(tab.path) === needle) || null
}

function getBufferedTabContent(tab) {
  if (!tab) return ''
  return tab.model ? tab.model.getValue() : tab.content
}

function toggleUtilityPanel(view) {
  if (state.panel.visible && state.panel.view === view) {
    closeUtilityPanel()
    return
  }

  setUtilityView(view)
}

function setUtilityView(view) {
  state.panel.visible = true
  state.panel.view = view
  renderUtilityPanel()

  if (view === 'preview') {
    renderPreview(true)
    return
  }

  if (state.rootPath && state.ai.settings.includeGitContext && state.ai.git.rootPath !== state.rootPath) {
    refreshAiGitContext(true)
  }
  aiPromptInput.focus()
}

function closeUtilityPanel() {
  state.panel.visible = false
  renderUtilityPanel()
}

function renderUtilityPanel() {
  const previewActive = state.panel.visible && state.panel.view === 'preview'
  const assistantActive = state.panel.visible && state.panel.view === 'assistant'

  bodyEl.classList.toggle('utility-panel-open', state.panel.visible)
  utilityPanelEl.setAttribute('aria-hidden', state.panel.visible ? 'false' : 'true')
  previewTabBtn.classList.toggle('active', previewActive)
  assistantTabBtn.classList.toggle('active', assistantActive)
  previewViewEl.classList.toggle('active', previewActive)
  assistantViewEl.classList.toggle('active', assistantActive)
  togglePreviewBtn.classList.toggle('active', previewActive)
  toggleAssistantBtn.classList.toggle('active', assistantActive)
}

function renderPreviewState(message = '') {
  const hasSource = Boolean(state.preview.sourcePath)
  previewTargetEl.textContent = message || (hasSource ? pathBaseName(state.preview.sourcePath) : 'Open an HTML file to preview it')
  previewTargetEl.title = hasSource ? state.preview.sourcePath : ''
  previewEmptyEl.hidden = hasSource
  previewFrameEl.hidden = !hasSource
}

async function renderPreview(force = false) {
  const sourcePath = choosePreviewSourcePath()
  if (!sourcePath) {
    state.preview.sourcePath = ''
    previewFrameEl.srcdoc = ''
    renderPreviewState()
    return
  }

  state.preview.sourcePath = sourcePath
  renderPreviewState('Rendering preview...')

  const requestId = ++state.preview.renderVersion
  const result = await getPreviewMarkup(sourcePath)
  if (requestId !== state.preview.renderVersion) return

  if (!result.success) {
    previewFrameEl.srcdoc = buildPreviewErrorMarkup(result.error || 'Preview could not be rendered.')
    renderPreviewState(force ? 'Preview error' : pathBaseName(sourcePath))
    setStatusMessage(result.error || 'Preview could not be rendered', true, 3600)
    return
  }

  previewFrameEl.srcdoc = result.markup
  renderPreviewState(pathBaseName(sourcePath))
}

function schedulePreviewRefresh(immediate = false) {
  clearTimeout(state.preview.timer)
  if (!(state.panel.visible && state.panel.view === 'preview')) return
  if (!immediate && !state.settings.previewAutoRefresh) return

  state.preview.timer = setTimeout(() => {
    renderPreview()
  }, immediate ? 0 : 180)
}

function choosePreviewSourcePath() {
  const activeTab = getActiveTab()
  if (activeTab?.language === 'html') return activeTab.path

  if (state.preview.sourcePath && previewSourceExists(state.preview.sourcePath)) {
    return state.preview.sourcePath
  }

  const openHtmlTab = state.openTabs.find((tab) => tab.language === 'html')
  if (openHtmlTab) return openHtmlTab.path

  return findPreferredPreviewFile(state.treeData)
}

function previewSourceExists(filePath) {
  if (!filePath) return false
  if (getTabByPath(filePath)) return true
  if (!state.treeData) return false
  return collectTreePaths(state.treeData).has(filePath)
}

function findPreferredPreviewFile(node) {
  if (!node) return ''
  if (node.type === 'file' && /index\.html?$/i.test(node.name)) return node.path

  for (const child of node.children || []) {
    const preferred = findPreferredPreviewFile(child)
    if (preferred) return preferred
  }

  if (node.type === 'file' && /\.html?$/i.test(node.name)) return node.path
  return ''
}

async function getPreviewMarkup(sourcePath) {
  const sourceTab = getTabByPath(sourcePath)
  const sourceContent = sourceTab ? getBufferedTabContent(sourceTab) : await readFileContent(sourcePath)
  if (sourceContent == null) {
    return { success: false, error: `Could not read ${pathBaseName(sourcePath)} for preview.` }
  }

  const baseHref = ensureTrailingSlash(toFileUrl(dirnameFromPath(sourcePath)))
  let markup = injectBaseHref(sourceContent, baseHref)

  markup = markup.replace(/<link\b([^>]*href=["']([^"']+)["'][^>]*)>/gi, (match, _attrs, href) => {
    if (!/\brel=["'][^"']*stylesheet/i.test(match)) return match
    const tab = getOpenLinkedTab(sourcePath, href, ['css', 'scss', 'less'])
    if (!tab) return match
    return `<style data-korin-preview="${escapeAttribute(tab.path)}">\n${getBufferedTabContent(tab)}\n</style>`
  })

  markup = markup.replace(/<script\b([^>]*src=["']([^"']+)["'][^>]*)><\/script>/gi, (match, _attrs, src) => {
    const tab = getOpenLinkedTab(sourcePath, src, ['js', 'mjs', 'cjs'])
    if (!tab) return match
    return `<script data-korin-preview="${escapeAttribute(tab.path)}">\n${getBufferedTabContent(tab)}\n</script>`
  })

  return { success: true, markup }
}

function getOpenLinkedTab(sourcePath, reference, extensions) {
  const resolvedPath = resolvePreviewReference(sourcePath, reference)
  if (!resolvedPath) return null

  const tab = getTabByPath(resolvedPath)
  if (!tab) return null

  const extension = pathBaseName(resolvedPath).split('.').pop().toLowerCase()
  return extensions.includes(extension) ? tab : null
}

function resolvePreviewReference(sourcePath, reference) {
  const sanitized = String(reference || '').split('#')[0].split('?')[0].trim()
  if (!sanitized) return ''
  if (/^(https?:|data:|file:|blob:|mailto:)/i.test(sanitized) || sanitized.startsWith('//')) return ''

  if (sanitized.startsWith('/')) {
    return state.rootPath ? resolvePathSegments(state.rootPath, sanitized.slice(1)) : ''
  }

  return resolvePathSegments(dirnameFromPath(sourcePath), sanitized)
}

function resolvePathSegments(basePath, targetPath) {
  const parts = normalizePath(basePath).split('/').filter(Boolean)
  for (const segment of normalizePath(targetPath).split('/')) {
    if (!segment || segment === '.') continue
    if (segment === '..') {
      if (parts.length > 1 || !/^[A-Za-z]:$/.test(parts[0] || '')) parts.pop()
      continue
    }

    parts.push(segment)
  }

  return parts.join('/')
}

async function readFileContent(filePath) {
  const result = await window.korin.readFile(filePath)
  return result.success ? result.content : null
}

function injectBaseHref(markup, baseHref) {
  const baseTag = `<base href="${escapeAttribute(baseHref)}">`
  if (/<head[^>]*>/i.test(markup)) {
    return markup.replace(/<head([^>]*)>/i, `<head$1>${baseTag}`)
  }

  if (/<html[^>]*>/i.test(markup)) {
    return markup.replace(/<html([^>]*)>/i, `<html$1><head>${baseTag}</head>`)
  }

  return `<head>${baseTag}</head>${markup}`
}

function buildPreviewErrorMarkup(message) {
  return `<!DOCTYPE html><html lang="en"><head><meta charset="UTF-8"><style>html,body{margin:0;height:100%;background:#0f0f0f;color:#e8e8e8;font-family:Segoe UI,system-ui,sans-serif}body{display:flex;align-items:center;justify-content:center;padding:24px}section{max-width:420px;padding:20px;border:1px solid #2a2a2a;border-radius:10px;background:#161616}h1{margin:0 0 8px;font-size:18px;color:#7c6af7}p{margin:0;color:#a0a0a0;line-height:1.5}</style></head><body><section><h1>Preview unavailable</h1><p>${escapeHtml(message)}</p></section></body></html>`
}

function toFileUrl(filePath) {
  const normalized = normalizePath(filePath)
  if (/^[A-Za-z]:\//.test(normalized)) return `file:///${encodeURI(normalized)}`
  return `file://${encodeURI(normalized)}`
}

function ensureTrailingSlash(value) {
  return value.endsWith('/') ? value : `${value}/`
}

async function ensurePythonRuntime(force = false) {
  if (state.python.checking) return null
  if (!force && state.python.checked) return state.python.runtime

  state.python.checking = true
  renderPythonState()

  const result = await window.korin.detectPythonRuntime()
  state.python.checked = true
  state.python.checking = false
  state.python.runtime = result.success ? result : null
  renderPythonState()

  if (!result.success) return null
  return state.python.runtime
}

function renderPythonState() {
  const activeTab = getActiveTab()
  const isPythonFile = activeTab?.language === 'python'

  runPythonBtn.disabled = !isPythonFile || state.python.checking || Boolean(state.terminal.activeId)
  runPythonBtn.textContent = state.python.checking ? 'Finding Python...' : state.python.runtime ? 'Run Python' : 'Run Python'
  runPythonBtn.title = !isPythonFile
    ? 'Open a Python file to run it'
    : state.python.runtime
      ? `${state.python.runtime.command} (${state.python.runtime.version})`
      : state.python.checked
        ? 'Python runtime not found'
        : 'Detecting a Python runtime'
}

async function runActivePythonFile() {
  const tab = getActiveTab()
  if (!tab || tab.language !== 'python') {
    setStatusMessage('Open a Python file first', true)
    return
  }

  const runtime = await ensurePythonRuntime()
  if (!runtime) {
    setStatusMessage('Python runtime not found', true, 3600)
    return
  }

  if (tab.unsaved) {
    const saved = await saveTab(tab, true)
    if (!saved) return
  }

  if (!state.terminal.visible) toggleTerminal(true)
  const command = `${runtime.command} ${quoteShellArg(tab.path)}`
  const cwd = dirnameFromPath(tab.path)
  const started = await startTerminalCommand(command, cwd)
  if (started) setStatusMessage(`Running ${tab.name}`)
}

function loadAppSettings() {
  const defaults = getDefaultAppSettings()

  try {
    const raw = localStorage.getItem(APP_SETTINGS_STORAGE_KEY)
    if (!raw) return defaults

    const parsed = JSON.parse(raw)
    return {
      ...defaults,
      ...parsed,
      theme: APP_THEME_PRESETS[parsed.theme] ? parsed.theme : defaults.theme,
      fontSize: clamp(Number(parsed.fontSize) || defaults.fontSize, 12, 20),
      terminalHeight: clamp(Number(parsed.terminalHeight) || defaults.terminalHeight, 160, 360),
      wordWrap: Boolean(parsed.wordWrap),
      minimap: Boolean(parsed.minimap),
      previewAutoRefresh: parsed.previewAutoRefresh !== false,
    }
  } catch (_) {
    return defaults
  }
}

function hydrateSettingsControls() {
  settingThemeSelect.value = state.settings.theme
  settingFontSizeInput.value = String(state.settings.fontSize)
  settingWordWrapToggle.checked = state.settings.wordWrap
  settingMinimapToggle.checked = state.settings.minimap
  settingPreviewAutoRefreshToggle.checked = state.settings.previewAutoRefresh
  settingTerminalHeightInput.value = String(state.settings.terminalHeight)
  updateSettingsValueLabels()
  renderThemeOptions()
}

function persistAppSettings() {
  state.settings = {
    theme: settingThemeSelect.value,
    fontSize: clamp(Number(settingFontSizeInput.value) || 14, 12, 20),
    wordWrap: settingWordWrapToggle.checked,
    minimap: settingMinimapToggle.checked,
    previewAutoRefresh: settingPreviewAutoRefreshToggle.checked,
    terminalHeight: clamp(Number(settingTerminalHeightInput.value) || 220, 160, 360),
  }

  localStorage.setItem(APP_SETTINGS_STORAGE_KEY, JSON.stringify(state.settings))
  updateSettingsValueLabels()
  renderThemeOptions()
  applyAppSettings()
}

function applyAppSettings() {
  bodyEl.dataset.theme = state.settings.theme
  terminalPanelEl.style.height = `${state.settings.terminalHeight}px`

  if (!state.editor) return

  state.editor.updateOptions({
    fontSize: state.settings.fontSize,
    wordWrap: state.settings.wordWrap ? 'on' : 'off',
    minimap: { enabled: state.settings.minimap },
  })
  monaco.editor.setTheme(getMonacoThemeName(state.settings.theme))
}

function updateSettingsValueLabels() {
  settingFontSizeValue.textContent = `${state.settings.fontSize}px`
  settingTerminalHeightValue.textContent = `${state.settings.terminalHeight}px`
}

function openSettingsModal() {
  bodyEl.classList.add('settings-open')
  settingsOverlay.classList.remove('hidden')
  settingThemeSelect.focus()
}

function closeSettingsModal() {
  bodyEl.classList.remove('settings-open')
  settingsOverlay.classList.add('hidden')
}

function resetAppSettings() {
  state.settings = getDefaultAppSettings()
  localStorage.setItem(APP_SETTINGS_STORAGE_KEY, JSON.stringify(state.settings))
  hydrateSettingsControls()
  applyAppSettings()
  setStatusMessage('Settings reset')
}

function renderThemeOptions() {
  themeOptionButtons.forEach((button) => {
    button.classList.toggle('active', button.dataset.themeOption === state.settings.theme)
  })
}

function getThemeLabel(theme) {
  return APP_THEME_PRESETS[theme]?.label || APP_THEME_PRESETS.violet.label
}

function getMonacoThemeName(theme) {
  return APP_THEME_PRESETS[theme]?.monacoTheme || APP_THEME_PRESETS.violet.monacoTheme
}

function getDefaultAppSettings() {
  return {
    theme: 'violet',
    fontSize: 14,
    wordWrap: false,
    minimap: false,
    previewAutoRefresh: true,
    terminalHeight: 220,
  }
}

function loadAiSettings() {
  const preset = getAiProviderPreset('openai')
  const defaults = {
    provider: 'openai',
    endpoint: preset.endpoint,
    model: preset.model,
    apiKey: '',
    includeGitContext: true,
  }

  try {
    const raw = localStorage.getItem(AI_SETTINGS_STORAGE_KEY)
    if (!raw) return defaults

    const parsed = JSON.parse(raw)
    const provider = AI_PROVIDER_PRESETS[parsed.provider] ? parsed.provider : defaults.provider
    const providerPreset = getAiProviderPreset(provider)
    return {
      ...defaults,
      ...parsed,
      provider,
      endpoint: parsed.endpoint || providerPreset.endpoint,
      model: parsed.model || providerPreset.model,
      includeGitContext: parsed.includeGitContext !== false,
    }
  } catch (_) {
    return defaults
  }
}

function getAiProviderPreset(provider) {
  return AI_PROVIDER_PRESETS[provider] || AI_PROVIDER_PRESETS.openai
}

function hydrateAiSettingsInputs() {
  aiProviderSelect.value = state.ai.settings.provider || 'openai'
  aiEndpointInput.value = state.ai.settings.endpoint || ''
  aiModelInput.value = state.ai.settings.model || ''
  aiKeyInput.value = state.ai.settings.apiKey || ''
  aiIncludeGitToggle.checked = state.ai.settings.includeGitContext !== false
  renderAiProviderSettings()
}

function handleAiProviderChange() {
  const preset = getAiProviderPreset(aiProviderSelect.value)
  if (aiProviderSelect.value !== 'custom') {
    aiEndpointInput.value = preset.endpoint
    aiModelInput.value = preset.model
  }

  renderAiProviderSettings()
  persistAiSettings()
}

function renderAiProviderSettings() {
  const preset = getAiProviderPreset(aiProviderSelect.value || state.ai.settings.provider)
  aiKeyLabel.textContent = preset.keyLabel
  aiKeyInput.placeholder = preset.keyPlaceholder
  aiEndpointInput.placeholder = preset.endpoint || 'https://example.com/v1/chat/completions'
  aiModelInput.placeholder = preset.model || 'your-model-name'
  aiProviderNote.textContent = preset.note
}

function persistAiSettings() {
  state.ai.settings = {
    provider: aiProviderSelect.value || 'openai',
    endpoint: aiEndpointInput.value.trim() || getAiProviderPreset(aiProviderSelect.value || 'openai').endpoint,
    model: aiModelInput.value.trim() || getAiProviderPreset(aiProviderSelect.value || 'openai').model,
    apiKey: aiKeyInput.value.trim(),
    includeGitContext: aiIncludeGitToggle.checked,
  }

  localStorage.setItem(AI_SETTINGS_STORAGE_KEY, JSON.stringify(state.ai.settings))
  renderAiProviderSettings()
  renderAiState()
}

function resetAiGitContext() {
  state.ai.git = {
    rootPath: state.rootPath || '',
    available: false,
    loading: false,
    branch: '',
    remote: '',
    status: '',
    diff: '',
    error: '',
  }
}

async function refreshAiGitContext(force = false) {
  if (!state.rootPath) {
    resetAiGitContext()
    renderAiState()
    return null
  }

  if (state.ai.git.loading) return null
  if (!force && state.ai.git.rootPath === state.rootPath && (state.ai.git.available || state.ai.git.error)) {
    return state.ai.git
  }

  state.ai.git.loading = true
  state.ai.git.rootPath = state.rootPath
  renderAiState()

  const result = await window.korin.getGitContext(state.rootPath)
  state.ai.git.loading = false

  if (!result.success) {
    state.ai.git.available = false
    state.ai.git.branch = ''
    state.ai.git.remote = ''
    state.ai.git.status = ''
    state.ai.git.diff = ''
    state.ai.git.error = result.error || 'Git context unavailable.'
    renderAiState()
    return null
  }

  state.ai.git.available = true
  state.ai.git.branch = result.branch || ''
  state.ai.git.remote = result.remote || ''
  state.ai.git.status = result.status || ''
  state.ai.git.diff = result.diff || ''
  state.ai.git.error = ''
  renderAiState()
  return state.ai.git
}

function renderAiState() {
  const activeTab = getActiveTab()
  const selectionText = getEditorSelectionText()
  const provider = getAiProviderPreset(state.ai.settings.provider)
  const fileContext = activeTab
    ? `${pathBaseName(activeTab.path)}${selectionText ? ` • ${selectionText.length} chars selected` : ' • Current file context ready'}`
    : state.rootPath
      ? `${pathBaseName(state.rootPath)} • Workspace context ready`
      : 'Open a file or folder to give the assistant context'

  aiContextEl.textContent = `${provider.label} • ${fileContext}`
  aiSendBtn.disabled = state.ai.busy
  aiInsertBtn.disabled = !state.ai.response || !activeTab || !state.editor
  aiClearBtn.disabled = !state.ai.response && !aiPromptInput.value
  aiRefreshGitBtn.disabled = !state.rootPath || state.ai.git.loading
  aiIncludeGitToggle.disabled = !state.rootPath
  aiRefreshGitBtn.textContent = state.ai.git.loading ? 'Refreshing...' : 'Refresh Git'

  if (!state.rootPath) {
    aiGitSummaryEl.textContent = 'Open a Git-backed workspace for commit, PR, and review help.'
  } else if (state.ai.git.loading) {
    aiGitSummaryEl.textContent = 'Refreshing Git context...'
  } else if (state.ai.git.available) {
    aiGitSummaryEl.textContent = [
      `Branch: ${state.ai.git.branch || '(detached HEAD)'}`,
      state.ai.git.remote ? `Remote: ${state.ai.git.remote}` : '',
      state.ai.git.status ? truncateText(state.ai.git.status, 800) : 'No pending status lines.',
    ].filter(Boolean).join('\n')
  } else {
    aiGitSummaryEl.textContent = state.ai.git.error || 'Git context unavailable.'
  }

  aiResponseEl.textContent = state.ai.response || 'AI responses will appear here.'
  aiResponseEl.dataset.empty = state.ai.response ? 'false' : 'true'
  aiSendBtn.textContent = state.ai.busy ? `Asking ${provider.label}...` : 'Ask AI'
}

async function sendAiPrompt(promptOverride = '') {
  const activeTab = getActiveTab()
  if (!activeTab && !state.rootPath) {
    setStatusMessage('Open a file or workspace before using the AI assistant', true)
    return
  }

  const prompt = (promptOverride || aiPromptInput.value).trim()
  if (!prompt) {
    setStatusMessage('Enter an AI prompt first', true)
    return
  }

  persistAiSettings()
  let gitContext = null
  if (state.ai.settings.includeGitContext && state.rootPath) {
    gitContext = await refreshAiGitContext()
  }

  state.ai.busy = true
  state.ai.response = ''
  renderAiState()
  setUtilityView('assistant')

  const result = await window.korin.askAi({
    ...state.ai.settings,
    instructions: buildAiInstructions(),
    prompt: buildAiPrompt(prompt, activeTab, gitContext),
  })

  state.ai.busy = false
  if (!result.success) {
    state.ai.response = `AI request failed.\n\n${result.error || 'Unknown error.'}`
    renderAiState()
    setStatusMessage(result.error || 'AI request failed', true, 3600)
    return
  }

  state.ai.response = result.text.trim()
  renderAiState()
  setStatusMessage('AI response ready')
}

function buildAiInstructions() {
  return 'You are a focused coding assistant inside a desktop IDE. Be concise, practical, and specific to the provided workspace, file, selection, and Git context. If you return code, prefer fenced code blocks.'
}

function buildAiPrompt(prompt, activeTab, gitContext) {
  const selection = getEditorSelectionText()
  const sections = [
    `User request: ${prompt}`,
    '',
    `Workspace: ${state.rootPath || 'No workspace open'}`,
  ]

  if (activeTab) {
    sections.push(
      `Active file: ${activeTab.path}`,
      `Language: ${activeTab.language}`,
      '',
      'Selection:',
      selection || 'No active selection.',
      '',
      'File contents:',
      truncateText(getBufferedTabContent(activeTab), 16000)
    )
  } else {
    sections.push('Active file: None')
  }

  if (state.ai.settings.includeGitContext) {
    if (gitContext?.available) {
      sections.push(
        '',
        'Git context:',
        `Branch: ${gitContext.branch || '(detached HEAD)'}`,
        gitContext.remote ? `Remote: ${gitContext.remote}` : 'Remote: not configured',
        '',
        'Git status:',
        truncateText(gitContext.status || 'No status output.', 4000),
        '',
        'Git diff:',
        truncateText(gitContext.diff || 'No diff output.', 16000)
      )
    } else if (state.rootPath) {
      sections.push('', `Git context unavailable: ${state.ai.git.error || 'Not a Git repository or no Git metadata available.'}`)
    }
  }

  return sections.join('\n')
}

function clearAiResponse() {
  state.ai.response = ''
  aiPromptInput.value = ''
  renderAiState()
}

function insertAiResponseIntoEditor() {
  if (!state.ai.response || !state.editor) return

  const selection = state.editor.getSelection()
  const range = selection && !selection.isEmpty()
    ? selection
    : new monaco.Range(
        state.editor.getPosition().lineNumber,
        state.editor.getPosition().column,
        state.editor.getPosition().lineNumber,
        state.editor.getPosition().column
      )

  state.editor.executeEdits('korin-ai', [{
    range,
    text: state.ai.response,
    forceMoveMarkers: true,
  }])
  state.editor.focus()

  const activeTab = getActiveTab()
  if (activeTab?.model) markTabDirty(activeTab, activeTab.model.getValue() !== activeTab.content)
  setStatusMessage('AI result inserted')
}

function getEditorSelectionText() {
  if (!state.editor) return ''
  const model = state.editor.getModel()
  const selection = state.editor.getSelection()
  if (!model || !selection || selection.isEmpty()) return ''
  return model.getValueInRange(selection)
}

async function startTerminalCommand(command, cwd, options = {}) {
  if (!command?.trim()) return false
  if (state.terminal.activeId) {
    setStatusMessage('A terminal command is already running', true)
    return false
  }

  if (!state.terminal.visible) toggleTerminal(true)
  state.terminal.cwd = cwd || getTerminalCwd() || ''
  updateTerminalContext()
  appendTerminalEntry(`${state.terminal.cwd || '.'}> ${command}`, 'command')

  const result = await window.korin.runTerminalCommand(command, cwd || state.terminal.cwd)
  if (!result.success) {
    appendTerminalEntry(result.error || 'Command failed to start', 'stderr')
    setStatusMessage(result.error || 'Command failed to start', true)
    return false
  }

  state.terminal.activeId = result.terminalId
  state.terminal.cwd = result.cwd
  if (options.addToHistory !== false) {
    state.terminal.history.push(command)
    state.terminal.historyIndex = state.terminal.history.length
  }
  updateTerminalContext()
  renderTerminalState()
  return true
}

function quoteShellArg(value) {
  const text = String(value)
  if (navigator.userAgent.includes('Windows')) {
    return `"${text.replace(/`/g, '``').replace(/"/g, '`"')}"`
  }

  return `'${text.replace(/'/g, `'\\''`)}'`
}

function truncateText(value, limit) {
  const text = String(value || '')
  if (text.length <= limit) return text
  return `${text.slice(0, limit)}\n\n[truncated ${text.length - limit} characters]`
}

function defineKorinTheme() {
  const sharedRules = [
    { token: '', foreground: 'e8e8e8' },
    { token: 'comment', foreground: '4a5568', fontStyle: 'italic' },
    { token: 'storage', foreground: 'a78bfa' },
    { token: 'storage.type', foreground: 'a78bfa' },
    { token: 'entity.name.function', foreground: '60d9fa' },
    { token: 'support.function', foreground: '60d9fa' },
    { token: 'entity.name.class', foreground: 'f0abfc' },
    { token: 'support.type', foreground: 'f0abfc' },
    { token: 'variable.parameter', foreground: 'c4b5fd', fontStyle: 'italic' },
    { token: 'string', foreground: '86efac' },
    { token: 'string.escape', foreground: 'fde68a' },
    { token: 'constant.numeric', foreground: 'fda4af' },
    { token: 'number', foreground: 'fda4af' },
    { token: 'constant.language', foreground: 'fb923c' },
    { token: 'delimiter', foreground: '6b7280' },
    { token: 'delimiter.bracket', foreground: '8b8fa8' },
    { token: 'tag', foreground: 'a78bfa' },
    { token: 'attribute.name', foreground: '60d9fa' },
    { token: 'attribute.value', foreground: '86efac' },
    { token: 'key', foreground: '60d9fa' },
    { token: 'string.key', foreground: '60d9fa' },
    { token: 'meta.decorator', foreground: 'fde68a' },
    { token: 'invalid', foreground: 'ff6b6b', fontStyle: 'underline' },
  ]

  const themeVariants = {
    violet: {
      accent: 'a78bfa',
      accentDim: '7c6af7',
      operator: 'c084fc',
      selection: '#3d2f7a',
      inactiveSelection: '#2a2060',
      match: '#4a3fb0',
      lineHighlight: '#252535',
      lineBorder: '#2a2a45',
      indent: '#3a3260',
      widgetBorder: '#3a3260',
    },
    slate: {
      accent: '7cc6ff',
      accentDim: '5db1ff',
      operator: '8fd6ff',
      selection: '#27415f',
      inactiveSelection: '#203347',
      match: '#24527f',
      lineHighlight: '#24303d',
      lineBorder: '#2c3948',
      indent: '#365068',
      widgetBorder: '#365068',
    },
    ember: {
      accent: 'ffbd7a',
      accentDim: 'ff9f43',
      operator: 'ffb36b',
      selection: '#5a3717',
      inactiveSelection: '#412911',
      match: '#8b5121',
      lineHighlight: '#31251c',
      lineBorder: '#3b2b1f',
      indent: '#6b4323',
      widgetBorder: '#6b4323',
    },
  }

  Object.entries(themeVariants).forEach(([name, palette]) => {
    monaco.editor.defineTheme(`korin-${name}`, {
      base: 'vs-dark',
      inherit: true,
      rules: [
        ...sharedRules,
        { token: 'keyword', foreground: palette.accent },
        { token: 'keyword.control', foreground: palette.accent },
        { token: 'keyword.operator', foreground: palette.operator },
        { token: 'operator', foreground: palette.operator },
      ],
      colors: {
        'editor.background': '#1e1e1e',
        'editor.foreground': '#e8e8e8',
        'editorCursor.foreground': `#${palette.accent}`,
        'editor.lineHighlightBackground': palette.lineHighlight,
        'editor.lineHighlightBorder': palette.lineBorder,
        'editor.selectionBackground': palette.selection,
        'editor.inactiveSelectionBackground': palette.inactiveSelection,
        'editor.findMatchBackground': palette.match,
        'editor.findMatchHighlightBackground': palette.inactiveSelection,
        'editorGutter.background': '#1a1a1a',
        'editorLineNumber.foreground': '#3a3a4a',
        'editorLineNumber.activeForeground': `#${palette.accentDim}`,
        'editorIndentGuide.background': '#252525',
        'editorIndentGuide.activeBackground': palette.indent,
        'editorBracketMatch.background': palette.selection,
        'editorBracketMatch.border': `#${palette.accentDim}`,
        'editorBracketHighlight.foreground1': `#${palette.accent}`,
        'editorBracketHighlight.foreground2': '#60d9fa',
        'editorBracketHighlight.foreground3': '#86efac',
        'editorBracketHighlight.foreground4': '#fda4af',
        'editorWidget.background': '#161616',
        'editorWidget.border': palette.widgetBorder,
        'editorSuggestWidget.background': '#161616',
        'editorSuggestWidget.border': palette.widgetBorder,
        'editorSuggestWidget.selectedBackground': palette.inactiveSelection,
        'editorSuggestWidget.highlightForeground': `#${palette.accent}`,
        'editorHoverWidget.background': '#161616',
        'editorHoverWidget.border': palette.widgetBorder,
        'scrollbarSlider.background': '#2a2a2a88',
        'scrollbarSlider.hoverBackground': `${palette.widgetBorder}88`,
      },
    })
  })
}

function configureEditorLanguages() {
  const compilerOptions = {
    allowJs: true,
    checkJs: true,
    allowNonTsExtensions: true,
    target: monaco.languages.typescript.ScriptTarget.ES2020,
    module: monaco.languages.typescript.ModuleKind.ESNext,
    moduleResolution: monaco.languages.typescript.ModuleResolutionKind.NodeJs,
    jsx: monaco.languages.typescript.JsxEmit.ReactJSX,
    resolveJsonModule: true,
  }

  const diagnosticsOptions = {
    noSyntaxValidation: false,
    noSemanticValidation: false,
  }

  monaco.languages.typescript.javascriptDefaults.setCompilerOptions(compilerOptions)
  monaco.languages.typescript.javascriptDefaults.setDiagnosticsOptions(diagnosticsOptions)
  monaco.languages.typescript.javascriptDefaults.setEagerModelSync(true)
  monaco.languages.typescript.typescriptDefaults.setCompilerOptions(compilerOptions)
  monaco.languages.typescript.typescriptDefaults.setDiagnosticsOptions(diagnosticsOptions)
  monaco.languages.typescript.typescriptDefaults.setEagerModelSync(true)

  if (monaco.languages.json?.jsonDefaults) {
    monaco.languages.json.jsonDefaults.setDiagnosticsOptions({
      validate: true,
      allowComments: true,
      trailingCommas: 'ignore',
    })
  }

  if (hasRegisteredIntellisense) return
  hasRegisteredIntellisense = true

  registerPythonCompletionProvider()
  ;['javascript', 'typescript', 'python', 'html', 'css'].forEach((language) => {
    registerWorkspacePathCompletionProvider(language)
  })
}

function registerPythonCompletionProvider() {
  const keywordSuggestions = [
    ['def', 'Define a function'],
    ['class', 'Define a class'],
    ['return', 'Return a value'],
    ['import', 'Import a module'],
    ['from', 'Import names from a module'],
    ['if', 'Conditional branch'],
    ['elif', 'Secondary branch'],
    ['else', 'Fallback branch'],
    ['for', 'For loop'],
    ['while', 'While loop'],
    ['with', 'Context manager'],
    ['try', 'Try block'],
    ['except', 'Exception handler'],
    ['finally', 'Cleanup block'],
    ['async', 'Asynchronous declaration'],
    ['await', 'Await an async result'],
  ]

  const snippets = [
    {
      label: 'ifmain',
      insertText: "if __name__ == '__main__':\n    ${1:main()}",
      documentation: 'Main entry point guard',
    },
    {
      label: 'dataclass',
      insertText: "from dataclasses import dataclass\n\n@dataclass\nclass ${1:Name}:\n    ${2:field}: ${3:str}",
      documentation: 'Dataclass scaffold',
    },
    {
      label: 'pytest',
      insertText: "def test_${1:behavior}():\n    ${2:assert True}",
      documentation: 'Pytest test stub',
    },
  ]

  monaco.languages.registerCompletionItemProvider('python', {
    triggerCharacters: ['.', '"', "'", '/'],
    provideCompletionItems(model, position) {
      const pathSuggestions = buildWorkspacePathSuggestions(model, position, 'python')
      if (pathSuggestions.length) return { suggestions: pathSuggestions }

      const word = model.getWordUntilPosition(position)
      const range = new monaco.Range(position.lineNumber, word.startColumn, position.lineNumber, word.endColumn)
      const suggestions = [
        ...keywordSuggestions.map(([label, documentation]) => ({
          label,
          kind: monaco.languages.CompletionItemKind.Keyword,
          insertText: label,
          documentation,
          range,
        })),
        ...snippets.map((item) => ({
          label: item.label,
          kind: monaco.languages.CompletionItemKind.Snippet,
          insertText: item.insertText,
          insertTextRules: monaco.languages.CompletionItemInsertTextRule.InsertAsSnippet,
          documentation: item.documentation,
          range,
        })),
        ...['pathlib', 'typing', 'dataclasses', 'asyncio', 'json', 'datetime', 'collections'].map((label) => ({
          label,
          kind: monaco.languages.CompletionItemKind.Module,
          insertText: label,
          documentation: 'Common Python standard library module',
          range,
        })),
      ]

      return { suggestions }
    },
  })
}

function registerWorkspacePathCompletionProvider(language) {
  monaco.languages.registerCompletionItemProvider(language, {
    triggerCharacters: ['/', '"', "'"],
    provideCompletionItems(model, position) {
      return { suggestions: buildWorkspacePathSuggestions(model, position, language) }
    },
  })
}

function buildWorkspacePathSuggestions(model, position, language) {
  if (!state.treeData) return []

  const linePrefix = model.getLineContent(position.lineNumber).slice(0, position.column - 1)
  const match = linePrefix.match(/(['"])([^'"]*)$/)
  if (!match) return []

  const currentValue = match[2]
  const context = linePrefix.slice(0, linePrefix.length - match[0].length)
  if (!isWorkspacePathContext(language, context)) return []

  const currentFilePath = monacoUriToPath(model.uri)
  const fromDir = dirnameFromPath(currentFilePath)
  const range = new monaco.Range(position.lineNumber, position.column - currentValue.length, position.lineNumber, position.column)

  return collectWorkspaceEntries(state.treeData)
    .filter((entry) => normalizePath(entry.path) !== normalizePath(currentFilePath))
    .map((entry) => {
      let relative = relativePath(fromDir, entry.path)
      if (!relative.startsWith('.')) relative = `./${relative}`
      if (entry.type === 'folder') relative = ensureTrailingSlash(relative)
      return {
        label: relative,
        insertText: relative,
        kind: entry.type === 'folder' ? monaco.languages.CompletionItemKind.Folder : monaco.languages.CompletionItemKind.File,
        detail: entry.path,
        range,
      }
    })
    .filter((entry) => !currentValue || entry.label.toLowerCase().startsWith(currentValue.toLowerCase()))
    .slice(0, 80)
}

function isWorkspacePathContext(language, context) {
  const trimmed = context.trimEnd()
  if (language === 'python') return /(?:\bopen\b|\bPath\b|\bread_text\b|\bwrite_text\b)/.test(trimmed)
  if (language === 'javascript' || language === 'typescript') return /(?:\bfrom\b|\bimport\b|\brequire\b|\bimport\()/.test(trimmed)
  if (language === 'html') return /(?:\bsrc\s*=\s*|\bhref\s*=\s*)$/i.test(trimmed)
  if (language === 'css') return /\burl\(\s*$/i.test(trimmed)
  return false
}

function collectWorkspaceEntries(node, entries = []) {
  if (!node) return entries
  if (node.type !== 'folder' || normalizePath(node.path) !== normalizePath(state.rootPath || node.path)) {
    entries.push({ path: node.path, type: node.type })
  }

  node.children?.forEach((child) => collectWorkspaceEntries(child, entries))
  return entries
}

function monacoUriToPath(uri) {
  return normalizePath(uri.fsPath || uri.path.replace(/^\/([A-Za-z]:)/, '$1'))
}

function relativePath(fromDir, targetPath) {
  const fromParts = normalizePath(fromDir).replace(/\/$/, '').split('/')
  const toParts = normalizePath(targetPath).replace(/\/$/, '').split('/')
  let index = 0

  while (index < fromParts.length && index < toParts.length && fromParts[index] === toParts[index]) index += 1

  const up = new Array(Math.max(fromParts.length - index, 0)).fill('..')
  const down = toParts.slice(index)
  return [...up, ...down].join('/') || '.'
}

function initEditor() {
  defineKorinTheme()
  configureEditorLanguages()
  state.editor = monaco.editor.create(document.getElementById('monaco-container'), {
    theme: getMonacoThemeName(state.settings.theme),
    fontSize: state.settings.fontSize,
    fontFamily: "'Cascadia Code', 'JetBrains Mono', 'Fira Code', monospace",
    fontLigatures: true,
    lineHeight: 22,
    minimap: { enabled: state.settings.minimap },
    scrollBeyondLastLine: false,
    smoothScrolling: true,
    cursorBlinking: 'phase',
    cursorSmoothCaretAnimation: 'on',
    renderLineHighlight: 'gutter',
    bracketPairColorization: { enabled: true },
    guides: { bracketPairs: true, highlightActiveIndentation: true },
    stickyScroll: { enabled: true },
    padding: { top: 18, bottom: 18 },
    automaticLayout: true,
    tabSize: 2,
    insertSpaces: true,
    formatOnPaste: true,
    formatOnType: true,
    wordWrap: state.settings.wordWrap ? 'on' : 'off',
    roundedSelection: true,
    snippetSuggestions: 'top',
    suggestOnTriggerCharacters: true,
    quickSuggestions: { other: true, comments: false, strings: true },
    inlineSuggest: { enabled: true },
    parameterHints: { enabled: true },
    tabCompletion: 'on',
    wordBasedSuggestions: 'matchingDocuments',
  })

  state.editor.addCommand(monaco.KeyMod.CtrlCmd | monaco.KeyCode.KeyS, saveActiveTab)
  state.editor.addCommand(monaco.KeyMod.CtrlCmd | monaco.KeyMod.Shift | monaco.KeyCode.KeyS, saveAllTabs)
  state.editor.addCommand(monaco.KeyMod.CtrlCmd | monaco.KeyCode.KeyW, () => state.activeTabId && closeTab(state.activeTabId))
  state.editor.addCommand(monaco.KeyCode.F5, runActivePythonFile)
  state.editor.addCommand(monaco.KeyMod.CtrlCmd | monaco.KeyCode.Enter, runActivePythonFile)
  state.editor.onDidChangeModelContent(() => {
    const tab = state.openTabs.find((entry) => entry.id === state.activeTabId)
    if (!tab?.model) return
    markTabDirty(tab, tab.model.getValue() !== tab.content)
    renderAiState()
    schedulePreviewRefresh()
  })
  state.editor.onDidChangeCursorPosition(renderStatusBar)
  state.editor.onDidChangeCursorSelection(renderAiState)
  state.editor.onDidChangeModel(() => {
    renderStatusBar()
    renderAiState()
    renderPythonState()
    schedulePreviewRefresh(true)
  })

  state.openTabs.forEach((tab) => {
    if (!tab.model) tab.model = createModelForTab(tab.path, tab.content, tab.language)
  })
  if (state.activeTabId) activateTab(state.activeTabId)
  else renderStatusBar()
}

function createModelForTab(filePath, content, language) {
  const uri = monaco.Uri.file(filePath)
  return monaco.editor.getModel(uri) || monaco.editor.createModel(content, language, uri)
}

function syncWorkspaceState() {
  const hasTabs = state.openTabs.length > 0
  bodyEl.classList.toggle('has-open-tabs', hasTabs)
  noTabsHint.style.display = hasTabs ? 'none' : 'flex'
  renderStatusBar()
}

function renderStatusBar() {
  const activeTab = state.openTabs.find((tab) => tab.id === state.activeTabId)
  const model = activeTab?.model
  const cursor = model && state.editor?.getModel() === model ? state.editor.getPosition() : null

  statusFile.textContent = activeTab ? activeTab.path : state.rootPath ? `Workspace: ${state.rootName}` : 'No file open'
  statusTabs.textContent = state.openTabs.length ? `${state.openTabs.length} tab${state.openTabs.length === 1 ? '' : 's'}` : state.rootPath ? 'Workspace ready' : ''
  statusCursor.textContent = cursor ? `Ln ${cursor.lineNumber}, Col ${cursor.column}` : ''
  statusLang.textContent = activeTab ? humanizeLanguage(model?.getLanguageId() || activeTab.language) : ''

  if (transientStatus) {
    statusSaved.textContent = transientStatus.message
    statusSaved.dataset.state = transientStatus.error ? 'error' : 'notice'
    return
  }

  if (!activeTab) {
    statusSaved.textContent = ''
    delete statusSaved.dataset.state
    return
  }

  statusSaved.textContent = activeTab.unsaved ? 'Unsaved' : 'All changes saved'
  statusSaved.dataset.state = activeTab.unsaved ? 'dirty' : 'saved'
}

function markTabDirty(tab, isDirty) {
  tab.unsaved = isDirty
  tabsBar.querySelector(`.tab[data-id="${tab.id}"]`)?.classList.toggle('unsaved', isDirty)
  renderStatusBar()
}

function setSelectedItem(path, type) {
  state.selectedItemPath = path
  state.selectedItemType = type
  highlightTreeSelection()
  updateSelectionContext()
  updateTerminalContext()
}

function highlightTreeSelection() {
  document.querySelectorAll('.tree-item').forEach((item) => {
    item.classList.toggle('active', item.dataset.path === state.selectedItemPath && item.dataset.type === state.selectedItemType)
  })
}

function updateSelectionContext() {
  if (!state.rootPath) {
    selectionContextEl.textContent = 'Open a folder to create files'
    selectionContextEl.title = ''
    return
  }

  const targetDir = getCreationTargetDir()
  const label = normalizePath(targetDir) === normalizePath(state.rootPath) ? 'project root' : pathBaseName(targetDir)
  selectionContextEl.textContent = `Create in ${label}`
  selectionContextEl.title = targetDir
}

function pruneTreeSelection() {
  if (!state.treeData || !state.selectedItemPath) return
  if (collectTreePaths(state.treeData).has(state.selectedItemPath)) return
  setSelectedItem(state.rootPath, 'folder')
}

function prunePreviewSource() {
  if (!state.preview.sourcePath) return
  if (previewSourceExists(state.preview.sourcePath)) return
  state.preview.sourcePath = findPreferredPreviewFile(state.treeData)
}

function getCreationTargetDir() {
  if (!state.rootPath) return null
  if (state.selectedItemType === 'folder' && state.selectedItemPath) return state.selectedItemPath
  if (state.selectedItemType === 'file' && state.selectedItemPath) return dirnameFromPath(state.selectedItemPath)
  return state.rootPath
}

function expandAncestors(itemPath) {
  if (!state.rootPath) return
  let current = dirnameFromPath(itemPath)
  while (current && isSameOrDescendantPath(current, state.rootPath)) {
    state.expandedFolders.add(current)
    if (normalizePath(current) === normalizePath(state.rootPath)) break
    const next = dirnameFromPath(current)
    if (next === current) break
    current = next
  }
}

function filterTree(node, query) {
  const needle = query.toLowerCase()
  if (node.type === 'file') return node.name.toLowerCase().includes(needle) ? node : null
  const children = (node.children || []).map((child) => filterTree(child, needle)).filter(Boolean)
  if (node.name.toLowerCase().includes(needle) || children.length) return { ...node, children }
  return null
}

function collectTreePaths(node, paths = new Set()) {
  paths.add(node.path)
  node.children?.forEach((child) => collectTreePaths(child, paths))
  return paths
}

function updatePathsAfterRename(oldPath, newPath) {
  const wasSelected = state.selectedItemPath && isSameOrDescendantPath(state.selectedItemPath, oldPath)
  const nextExpandedFolders = new Set()

  state.expandedFolders.forEach((folderPath) => {
    nextExpandedFolders.add(
      isSameOrDescendantPath(folderPath, oldPath)
        ? remapPath(folderPath, oldPath, newPath)
        : folderPath
    )
  })
  state.expandedFolders = nextExpandedFolders

  state.openTabs.forEach((tab) => {
    if (!isSameOrDescendantPath(tab.path, oldPath)) return

    const currentValue = tab.model ? tab.model.getValue() : tab.content
    const wasDirty = tab.unsaved
    tab.path = remapPath(tab.path, oldPath, newPath)
    tab.name = pathBaseName(tab.path)
    tab.language = langFromName(tab.name)

    if (tab.model) {
      tab.model.dispose()
      tab.model = createModelForTab(tab.path, currentValue, tab.language)
    }

    const tabEl = tabsBar.querySelector(`.tab[data-id="${tab.id}"]`)
    if (tabEl) {
      tabEl.title = tab.path
      const nameEl = tabEl.querySelector('.tab-name')
      if (nameEl) nameEl.textContent = tab.name
    }

    markTabDirty(tab, wasDirty)

    if (tab.id === state.activeTabId && state.editor) {
      state.editor.setModel(tab.model)
    }
  })

  if (state.preview.sourcePath && isSameOrDescendantPath(state.preview.sourcePath, oldPath)) {
    state.preview.sourcePath = remapPath(state.preview.sourcePath, oldPath, newPath)
  }

  if (wasSelected) setSelectedItem(remapPath(state.selectedItemPath, oldPath, newPath), state.selectedItemType)
}

function updateTerminalContext() {
  const cwd = getTerminalCwd() || state.terminal.cwd
  state.terminal.cwd = cwd || ''
  terminalCwdEl.textContent = cwd || 'No workspace selected'
  terminalCwdEl.title = cwd || ''
}

function getTerminalCwd() {
  return getCreationTargetDir() || state.rootPath || ''
}

function toggleTerminal(force) {
  state.terminal.visible = typeof force === 'boolean' ? force : !state.terminal.visible
  bodyEl.classList.toggle('terminal-open', state.terminal.visible)
  terminalPanelEl.setAttribute('aria-hidden', state.terminal.visible ? 'false' : 'true')
  toggleTerminalBtn.textContent = state.terminal.visible ? 'Hide Terminal' : 'Terminal'
  renderTerminalState()

  if (state.terminal.visible) {
    updateTerminalContext()
    terminalInputEl.focus()
  }
}

function renderTerminalState() {
  terminalStopBtn.disabled = !state.terminal.activeId
  terminalInputEl.disabled = false
  terminalInputEl.placeholder = state.terminal.activeId
    ? 'Command running... wait for it to finish or stop it'
    : 'Run a command in the selected folder'
}

function clearTerminalOutput() {
  terminalOutputEl.innerHTML = ''
}

function appendTerminalEntry(content, type = 'stdout') {
  const entry = document.createElement('div')
  entry.className = `terminal-entry ${type === 'stderr' ? 'terminal-stderr' : type === 'command' ? 'terminal-command' : type === 'system' ? 'terminal-system' : ''}`.trim()
  entry.textContent = content
  terminalOutputEl.appendChild(entry)
  terminalOutputEl.scrollTop = terminalOutputEl.scrollHeight
}

async function runTerminalCommand(event) {
  event.preventDefault()

  const command = terminalInputEl.value.trim()
  if (!command) return

  const cwd = getTerminalCwd()
  const started = await startTerminalCommand(command, cwd)
  if (started) terminalInputEl.value = ''
}

async function stopTerminalCommand() {
  if (!state.terminal.activeId) return

  const result = await window.korin.stopTerminalCommand(state.terminal.activeId)
  if (!result.success) {
    setStatusMessage(result.error || 'Could not stop command', true)
    return
  }

  appendTerminalEntry('Stopping command...', 'system')
}

function handleTerminalData({ terminalId, stream, chunk }) {
  if (terminalId !== state.terminal.activeId) return
  appendTerminalEntry(chunk, stream)
}

function handleTerminalExit({ terminalId, code, signal }) {
  if (terminalId !== state.terminal.activeId) return

  state.terminal.activeId = null
  renderTerminalState()

  const detail = signal ? `signal ${signal}` : `code ${code ?? 0}`
  appendTerminalEntry(`Process exited with ${detail}`, 'system')
  setStatusMessage(`Terminal finished (${detail})`)
}

function handleTerminalInputKeydown(event) {
  if (!state.terminal.history.length) return

  if (event.key === 'ArrowUp') {
    event.preventDefault()
    state.terminal.historyIndex = Math.max(0, state.terminal.historyIndex - 1)
    terminalInputEl.value = state.terminal.history[state.terminal.historyIndex] || ''
  }

  if (event.key === 'ArrowDown') {
    event.preventDefault()
    state.terminal.historyIndex = Math.min(state.terminal.history.length, state.terminal.historyIndex + 1)
    terminalInputEl.value = state.terminal.history[state.terminal.historyIndex] || ''
  }
}

function handleGlobalKeydown(event) {
  if (!settingsOverlay.classList.contains('hidden')) {
    if (event.key === 'Escape') {
      event.preventDefault()
      closeSettingsModal()
    }
    return
  }
  if (!inputOverlay.classList.contains('hidden')) return
  if (event.key === 'F5') {
    event.preventDefault()
    runActivePythonFile()
    return
  }
  if (!(event.ctrlKey || event.metaKey)) return
  const key = event.key.toLowerCase()
  if (key === 's' && !event.shiftKey) {
    event.preventDefault()
    saveActiveTab()
  }
  if (key === 'w') {
    event.preventDefault()
    if (state.activeTabId) closeTab(state.activeTabId)
  }
  if (key === 's' && event.shiftKey) {
    event.preventDefault()
    saveAllTabs()
  }
  if (key === 'enter') {
    event.preventDefault()
    runActivePythonFile()
  }
  if (event.key === '`') {
    event.preventDefault()
    toggleTerminal()
  }
  if (key === 'p' && event.altKey) {
    event.preventDefault()
    toggleUtilityPanel('preview')
  }
  if (key === 'i' && event.altKey) {
    event.preventDefault()
    toggleUtilityPanel('assistant')
  }
  if (key === ',') {
    event.preventDefault()
    openSettingsModal()
  }
}

function initSidebarResize() {
  sidebarEl.style.width = `${state.sidebarWidth}px`
  resizeHandleEl.addEventListener('pointerdown', (event) => {
    event.preventDefault()
    bodyEl.classList.add('is-resizing')
    resizeHandleEl.setPointerCapture(event.pointerId)
    const startX = event.clientX
    const startWidth = state.sidebarWidth

    const onMove = (moveEvent) => {
      state.sidebarWidth = clamp(startWidth + moveEvent.clientX - startX, 220, 420)
      sidebarEl.style.width = `${state.sidebarWidth}px`
    }
    const onUp = () => {
      bodyEl.classList.remove('is-resizing')
      resizeHandleEl.removeEventListener('pointermove', onMove)
      resizeHandleEl.removeEventListener('pointerup', onUp)
      resizeHandleEl.removeEventListener('lostpointercapture', onUp)
    }

    resizeHandleEl.addEventListener('pointermove', onMove)
    resizeHandleEl.addEventListener('pointerup', onUp)
    resizeHandleEl.addEventListener('lostpointercapture', onUp)
  })
}

function confirmContinueWithUnsaved(action) {
  const dirtyCount = state.openTabs.filter((tab) => tab.unsaved).length
  if (!dirtyCount) return true
  return window.confirm(`${dirtyCount} unsaved tab${dirtyCount === 1 ? '' : 's'} will lose changes. ${action}?`)
}

function setStatusMessage(message, error = false, duration = 2400) {
  transientStatus = { message, error }
  renderStatusBar()
  clearTimeout(statusTimer)
  statusTimer = setTimeout(() => {
    transientStatus = null
    renderStatusBar()
  }, duration)
}

function highlightSearchMatch(label) {
  if (!state.treeFilter) return escapeHtml(label)
  const text = label.toLowerCase()
  const query = state.treeFilter.toLowerCase()
  const index = text.indexOf(query)
  if (index === -1) return escapeHtml(label)
  const before = escapeHtml(label.slice(0, index))
  const match = escapeHtml(label.slice(index, index + state.treeFilter.length))
  const after = escapeHtml(label.slice(index + state.treeFilter.length))
  return `${before}<mark>${match}</mark>${after}`
}

function langFromName(name) {
  const ext = name.split('.').pop().toLowerCase()
  const map = { js: 'javascript', jsx: 'javascript', ts: 'typescript', tsx: 'typescript', html: 'html', htm: 'html', css: 'css', scss: 'scss', less: 'less', json: 'json', md: 'markdown', py: 'python', sh: 'shell', yml: 'yaml', yaml: 'yaml', xml: 'xml', sql: 'sql', c: 'c', cpp: 'cpp', cs: 'csharp', java: 'java', rs: 'rust', go: 'go', rb: 'ruby', php: 'php', kt: 'kotlin', swift: 'swift', txt: 'plaintext' }
  return map[ext] || 'plaintext'
}

function humanizeLanguage(languageId) {
  const map = { javascript: 'JavaScript', typescript: 'TypeScript', html: 'HTML', css: 'CSS', scss: 'SCSS', less: 'LESS', json: 'JSON', markdown: 'Markdown', python: 'Python', shell: 'Shell', yaml: 'YAML', xml: 'XML', sql: 'SQL', csharp: 'C#', plaintext: 'Plain Text' }
  return map[languageId] || languageId
}

function escapeHtml(value) {
  return String(value).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
}

function escapeAttribute(value) {
  return escapeHtml(value).replace(/"/g, '&quot;')
}

function pathBaseName(value) {
  const parts = normalizePath(value).split('/').filter(Boolean)
  return parts[parts.length - 1] || value
}

function remapPath(sourcePath, oldBase, newBase) {
  const normalizedSource = normalizePath(sourcePath)
  const normalizedOldBase = normalizePath(oldBase).replace(/\/$/, '')
  const normalizedNewBase = normalizePath(newBase).replace(/\/$/, '')

  if (normalizedSource === normalizedOldBase) return normalizedNewBase
  return `${normalizedNewBase}${normalizedSource.slice(normalizedOldBase.length)}`
}

function dirnameFromPath(value) {
  return value.replace(/[\\/][^\\/]+$/, '') || value
}

function normalizePath(value) {
  return String(value).replace(/\\/g, '/').replace(/\/+/g, '/')
}

function isSameOrDescendantPath(candidate, target) {
  const left = normalizePath(candidate).replace(/\/$/, '')
  const right = normalizePath(target).replace(/\/$/, '')
  return left === right || left.startsWith(`${right}/`)
}

function suggestDuplicateName(name) {
  const extensionIndex = name.lastIndexOf('.')
  if (extensionIndex <= 0) return `${name} copy`
  return `${name.slice(0, extensionIndex)} copy${name.slice(extensionIndex)}`
}

function capitalize(value) {
  return value.charAt(0).toUpperCase() + value.slice(1)
}

function clamp(value, min, max) {
  return Math.min(max, Math.max(min, value))
}
