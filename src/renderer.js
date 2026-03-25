// ── Monaco workers ────────────────────────────────────────────
window.MonacoEnvironment = {
  getWorkerUrl(moduleId, label) {
    const base = '../node_modules/monaco-editor/min/vs'
    if (label === 'json')                               return `${base}/language/json/json.worker.js`
    if (label === 'css' || label === 'scss' || label === 'less') return `${base}/language/css/css.worker.js`
    if (label === 'html' || label === 'handlebars')     return `${base}/language/html/html.worker.js`
    if (label === 'typescript' || label === 'javascript') return `${base}/language/typescript/ts.worker.js`
    return `${base}/base/worker/workerMain.js`
  }
}

// ── Load Monaco ───────────────────────────────────────────────
const monacoScript = document.createElement('script')
monacoScript.src = '../node_modules/monaco-editor/min/vs/loader.js'
monacoScript.onload = () => {
  require.config({ paths: { vs: '../node_modules/monaco-editor/min/vs' } })
  require(['vs/editor/editor.main'], initEditor)
}
document.head.appendChild(monacoScript)

// ── State ─────────────────────────────────────────────────────
const state = {
  openTabs: [],
  activeTabId: null,
  editor: null,
  rootPath: null   // currently open folder
}

// ── DOM refs ──────────────────────────────────────────────────
const fileTreeEl    = document.getElementById('file-tree')
const tabsBar       = document.getElementById('tabs-bar')
const noTabsHint    = document.getElementById('no-tabs-hint')
const folderNameEl  = document.getElementById('folder-name')
const statusFile    = document.getElementById('status-file')
const statusSaved   = document.getElementById('status-saved')
const statusLang    = document.getElementById('status-lang')
const inputOverlay  = document.getElementById('input-overlay')
const inputLabel    = document.getElementById('input-label')
const inputField    = document.getElementById('input-field')
const inputConfirm  = document.getElementById('input-confirm')
const inputCancel   = document.getElementById('input-cancel')

// ── SVG icons ─────────────────────────────────────────────────
const ICONS = {
  folder: `<svg class="item-icon" viewBox="0 0 16 16" fill="none" xmlns="http://www.w3.org/2000/svg">
    <path d="M2 4.5A1.5 1.5 0 013.5 3h3l1.5 1.5H12.5A1.5 1.5 0 0114 6v5.5A1.5 1.5 0 0112.5 13h-9A1.5 1.5 0 012 11.5V4.5z" fill="currentColor" opacity="0.35"/>
    <path d="M2 4.5A1.5 1.5 0 013.5 3h3l1.5 1.5H12.5A1.5 1.5 0 0114 6v5.5A1.5 1.5 0 0112.5 13h-9A1.5 1.5 0 012 11.5V4.5z" stroke="currentColor" stroke-width="1.1" stroke-linejoin="round"/>
  </svg>`,
  folderOpen: `<svg class="item-icon" viewBox="0 0 16 16" fill="none" xmlns="http://www.w3.org/2000/svg">
    <path d="M2 5.5A1.5 1.5 0 013.5 4h3l1.5 1.5H12.5A1.5 1.5 0 0114 7v.5H3L2 10V5.5z" fill="currentColor" opacity="0.35"/>
    <path d="M2 10l1.5-4.5h10L12 13H3L2 10z" stroke="currentColor" stroke-width="1.1" stroke-linejoin="round"/>
  </svg>`,
  chevronRight: `<svg class="item-icon" style="width:10px;height:10px;transition:transform 0.1s" viewBox="0 0 10 10" fill="none" xmlns="http://www.w3.org/2000/svg">
    <path d="M3 2l4 3-4 3" stroke="currentColor" stroke-width="1.3" stroke-linecap="round" stroke-linejoin="round"/>
  </svg>`,
  chevronDown: `<svg class="item-icon" style="width:10px;height:10px" viewBox="0 0 10 10" fill="none" xmlns="http://www.w3.org/2000/svg">
    <path d="M2 3l3 4 3-4" stroke="currentColor" stroke-width="1.3" stroke-linecap="round" stroke-linejoin="round"/>
  </svg>`,
  file: `<svg class="item-icon" viewBox="0 0 16 16" fill="none" xmlns="http://www.w3.org/2000/svg">
    <path d="M9 2H4a1 1 0 00-1 1v10a1 1 0 001 1h8a1 1 0 001-1V6L9 2z" stroke="currentColor" stroke-width="1.1" stroke-linejoin="round"/>
    <path d="M9 2v4h4" stroke="currentColor" stroke-width="1.1" stroke-linejoin="round"/>
  </svg>`,
  fileJs: `<svg class="item-icon" viewBox="0 0 16 16" fill="none" xmlns="http://www.w3.org/2000/svg">
    <path d="M9 2H4a1 1 0 00-1 1v10a1 1 0 001 1h8a1 1 0 001-1V6L9 2z" stroke="#f0d060" stroke-width="1.1" stroke-linejoin="round"/>
    <path d="M9 2v4h4" stroke="#f0d060" stroke-width="1.1" stroke-linejoin="round"/>
    <text x="4.5" y="12.5" font-size="5" fill="#f0d060" font-family="monospace" font-weight="bold">JS</text>
  </svg>`,
  fileTs: `<svg class="item-icon" viewBox="0 0 16 16" fill="none" xmlns="http://www.w3.org/2000/svg">
    <path d="M9 2H4a1 1 0 00-1 1v10a1 1 0 001 1h8a1 1 0 001-1V6L9 2z" stroke="#60a0f0" stroke-width="1.1" stroke-linejoin="round"/>
    <path d="M9 2v4h4" stroke="#60a0f0" stroke-width="1.1" stroke-linejoin="round"/>
    <text x="4.5" y="12.5" font-size="5" fill="#60a0f0" font-family="monospace" font-weight="bold">TS</text>
  </svg>`,
  filePy: `<svg class="item-icon" viewBox="0 0 16 16" fill="none" xmlns="http://www.w3.org/2000/svg">
    <path d="M9 2H4a1 1 0 00-1 1v10a1 1 0 001 1h8a1 1 0 001-1V6L9 2z" stroke="#5bc0a0" stroke-width="1.1" stroke-linejoin="round"/>
    <path d="M9 2v4h4" stroke="#5bc0a0" stroke-width="1.1" stroke-linejoin="round"/>
    <text x="4.5" y="12.5" font-size="5" fill="#5bc0a0" font-family="monospace" font-weight="bold">PY</text>
  </svg>`,
  fileHtml: `<svg class="item-icon" viewBox="0 0 16 16" fill="none" xmlns="http://www.w3.org/2000/svg">
    <path d="M9 2H4a1 1 0 00-1 1v10a1 1 0 001 1h8a1 1 0 001-1V6L9 2z" stroke="#e07840" stroke-width="1.1" stroke-linejoin="round"/>
    <path d="M9 2v4h4" stroke="#e07840" stroke-width="1.1" stroke-linejoin="round"/>
    <text x="3" y="12.5" font-size="4.5" fill="#e07840" font-family="monospace" font-weight="bold">HTM</text>
  </svg>`,
  fileCss: `<svg class="item-icon" viewBox="0 0 16 16" fill="none" xmlns="http://www.w3.org/2000/svg">
    <path d="M9 2H4a1 1 0 00-1 1v10a1 1 0 001 1h8a1 1 0 001-1V6L9 2z" stroke="#60a8e0" stroke-width="1.1" stroke-linejoin="round"/>
    <path d="M9 2v4h4" stroke="#60a8e0" stroke-width="1.1" stroke-linejoin="round"/>
    <text x="3.5" y="12.5" font-size="4.5" fill="#60a8e0" font-family="monospace" font-weight="bold">CSS</text>
  </svg>`,
  fileJson: `<svg class="item-icon" viewBox="0 0 16 16" fill="none" xmlns="http://www.w3.org/2000/svg">
    <path d="M9 2H4a1 1 0 00-1 1v10a1 1 0 001 1h8a1 1 0 001-1V6L9 2z" stroke="#c0a060" stroke-width="1.1" stroke-linejoin="round"/>
    <path d="M9 2v4h4" stroke="#c0a060" stroke-width="1.1" stroke-linejoin="round"/>
    <text x="2.5" y="12.5" font-size="4" fill="#c0a060" font-family="monospace" font-weight="bold">JSON</text>
  </svg>`,
  fileMd: `<svg class="item-icon" viewBox="0 0 16 16" fill="none" xmlns="http://www.w3.org/2000/svg">
    <path d="M9 2H4a1 1 0 00-1 1v10a1 1 0 001 1h8a1 1 0 001-1V6L9 2z" stroke="#a0a0c0" stroke-width="1.1" stroke-linejoin="round"/>
    <path d="M9 2v4h4" stroke="#a0a0c0" stroke-width="1.1" stroke-linejoin="round"/>
    <text x="3.5" y="12.5" font-size="4.5" fill="#a0a0c0" font-family="monospace" font-weight="bold">MD</text>
  </svg>`,
  trashIcon: `<svg viewBox="0 0 12 12" fill="none" xmlns="http://www.w3.org/2000/svg">
    <path d="M2 3h8M5 3V2h2v1M4 3v6h4V3" stroke="currentColor" stroke-width="1.1" stroke-linecap="round" stroke-linejoin="round"/>
  </svg>`,
  closeIcon: `<svg viewBox="0 0 10 10" fill="none" xmlns="http://www.w3.org/2000/svg" style="width:10px;height:10px">
    <path d="M2 2l6 6M8 2l-6 6" stroke="currentColor" stroke-width="1.3" stroke-linecap="round"/>
  </svg>`
}

function fileIcon(name) {
  const ext = name.split('.').pop().toLowerCase()
  const map = { js: 'fileJs', jsx: 'fileJs', ts: 'fileTs', tsx: 'fileTs', py: 'filePy', html: 'fileHtml', htm: 'fileHtml', css: 'fileCss', scss: 'fileCss', json: 'fileJson', md: 'fileMd' }
  return ICONS[map[ext] || 'file']
}

// ── Bind sidebar buttons immediately (no Monaco needed) ───────
document.getElementById('open-folder-btn').addEventListener('click', openFolder)
document.getElementById('refresh-btn').addEventListener('click', refreshFolder)
document.getElementById('new-file-btn').addEventListener('click', () => promptCreate('file'))
document.getElementById('new-folder-btn').addEventListener('click', () => promptCreate('folder'))

// ── Open folder ───────────────────────────────────────────────
async function openFolder() {
  const result = await window.korin.openFolder()
  if (!result) return
  state.rootPath = result.path
  folderNameEl.textContent = result.tree.name
  renderTree(result.tree, fileTreeEl, 0)
}

async function refreshFolder() {
  if (!state.rootPath) return
  const result = await window.korin.refreshFolder(state.rootPath)
  if (result) renderTree(result.tree, fileTreeEl, 0)
}

// ── Render file tree ──────────────────────────────────────────
function renderTree(node, container, depth) {
  container.innerHTML = ''
  if (node.type === 'folder' && node.children)
    node.children.forEach(child => container.appendChild(createTreeItem(child, depth)))
}

function createTreeItem(node, depth) {
  if (node.type === 'folder') {
    const wrapper = document.createElement('div')
    wrapper.className = 'tree-folder'

    const row = document.createElement('div')
    row.className = 'tree-item'
    row.style.paddingLeft = `${8 + depth * 14}px`
    row.innerHTML = `
      <span class="chevron">${ICONS.chevronRight}</span>
      ${ICONS.folder}
      <span class="label">${escapeHtml(node.name)}</span>
      <span class="tree-item-actions">
        <button class="tree-delete-btn" title="Delete">${ICONS.trashIcon}</button>
      </span>`

    const childrenEl = document.createElement('div')
    childrenEl.className = 'tree-children'
    node.children?.forEach(child => childrenEl.appendChild(createTreeItem(child, depth + 1)))

    row.addEventListener('click', (e) => {
      if (e.target.closest('.tree-delete-btn')) return
      const collapsed = wrapper.classList.toggle('collapsed')
      row.querySelector('.chevron').innerHTML = collapsed ? ICONS.chevronRight : ICONS.chevronDown
      row.querySelector('.item-icon').outerHTML  // folder icon stays (open/closed could be added)
    })

    row.querySelector('.tree-delete-btn').addEventListener('click', (e) => {
      e.stopPropagation()
      deleteItem(node.path, node.name)
    })

    wrapper.appendChild(row)
    wrapper.appendChild(childrenEl)
    return wrapper
  }

  // ── File item ──────────────────────────────────────────────
  const item = document.createElement('div')
  item.className = 'tree-item'
  item.style.paddingLeft = `${20 + depth * 14}px`
  item.innerHTML = `
    ${fileIcon(node.name)}
    <span class="label">${escapeHtml(node.name)}</span>
    <span class="tree-item-actions">
      <button class="tree-delete-btn" title="Delete">${ICONS.trashIcon}</button>
    </span>`

  item.addEventListener('click', (e) => {
    if (e.target.closest('.tree-delete-btn')) return
    openFile(node.path, node.name, item)
  })
  item.querySelector('.tree-delete-btn').addEventListener('click', (e) => {
    e.stopPropagation()
    deleteItem(node.path, node.name)
  })
  return item
}

// ── Prompt for new file/folder name ──────────────────────────
function promptCreate(type) {
  const targetDir = state.rootPath
  if (!targetDir) { statusSaved.textContent = '⚠ Open a folder first'; setTimeout(() => statusSaved.textContent = '', 2000); return }

  inputLabel.textContent = type === 'file' ? 'New file name' : 'New folder name'
  inputField.value = ''
  inputOverlay.classList.remove('hidden')
  inputField.focus()

  const confirm = async () => {
    const name = inputField.value.trim()
    if (!name) return
    inputOverlay.classList.add('hidden')
    cleanup()

    if (type === 'file') {
      const result = await window.korin.createFile(targetDir, name)
      if (result.success) { await refreshFolder(); openFile(result.filePath, name, null) }
      else { statusSaved.textContent = `⚠ ${result.error}`; setTimeout(() => statusSaved.textContent = '', 3000) }
    } else {
      const result = await window.korin.createFolder(targetDir, name)
      if (result.success) await refreshFolder()
      else { statusSaved.textContent = `⚠ ${result.error}`; setTimeout(() => statusSaved.textContent = '', 3000) }
    }
  }

  const cancel = () => { inputOverlay.classList.add('hidden'); cleanup() }
  const onKey = (e) => { if (e.key === 'Enter') confirm(); if (e.key === 'Escape') cancel() }

  const cleanup = () => {
    inputConfirm.removeEventListener('click', confirm)
    inputCancel.removeEventListener('click', cancel)
    inputField.removeEventListener('keydown', onKey)
  }

  inputConfirm.addEventListener('click', confirm)
  inputCancel.addEventListener('click', cancel)
  inputField.addEventListener('keydown', onKey)
}

// ── Delete item ───────────────────────────────────────────────
async function deleteItem(itemPath, name) {
  if (!confirm(`Delete "${name}"?`)) return
  const result = await window.korin.deleteItem(itemPath)
  if (result.success) {
    // close any open tab for this file
    const tab = state.openTabs.find(t => t.path === itemPath)
    if (tab) closeTab(tab.id)
    await refreshFolder()
  } else {
    statusSaved.textContent = `⚠ ${result.error}`
    setTimeout(() => statusSaved.textContent = '', 3000)
  }
}

// ── Open a file ───────────────────────────────────────────────
async function openFile(filePath, fileName, treeItemEl) {
  const existing = state.openTabs.find(t => t.path === filePath)
  if (existing) { activateTab(existing.id); highlightTreeItem(treeItemEl); return }

  const result = await window.korin.readFile(filePath)
  if (!result.success) { statusSaved.textContent = '⚠ Could not open file'; return }

  const language = langFromName(fileName)
  const model = state.editor
    ? monaco.editor.createModel(result.content, language)
    : null

  const tab = { id: Date.now().toString(), name: fileName, path: filePath, model, content: result.content, language, unsaved: false }
  state.openTabs.push(tab)
  addTabToBar(tab)
  activateTab(tab.id)
  highlightTreeItem(treeItemEl)
}

// ── Tabs ──────────────────────────────────────────────────────
function addTabToBar(tab) {
  noTabsHint.style.display = 'none'
  const el = document.createElement('div')
  el.className = 'tab'
  el.dataset.id = tab.id
  el.innerHTML = `${fileIcon(tab.name)}<span class="tab-name">${escapeHtml(tab.name)}</span><span class="tab-close">${ICONS.closeIcon}</span>`
  el.addEventListener('click', e => {
    if (e.target.closest('.tab-close')) closeTab(tab.id)
    else activateTab(tab.id)
  })
  tabsBar.appendChild(el)
}

function activateTab(id) {
  state.activeTabId = id
  document.querySelectorAll('.tab').forEach(el => el.classList.toggle('active', el.dataset.id === id))
  const tab = state.openTabs.find(t => t.id === id)
  if (!tab) return

  if (state.editor) {
    if (!tab.model) tab.model = monaco.editor.createModel(tab.content, tab.language)
    state.editor.setModel(tab.model)
    statusLang.textContent = tab.model.getLanguageId()
    state.editor.focus()
  }
  statusFile.textContent = tab.path
}

function closeTab(id) {
  const idx = state.openTabs.findIndex(t => t.id === id)
  if (idx === -1) return
  const tab = state.openTabs[idx]
  tab.model?.dispose()
  state.openTabs.splice(idx, 1)
  tabsBar.querySelector(`.tab[data-id="${id}"]`)?.remove()

  if (state.activeTabId === id) {
    const next = state.openTabs[Math.min(idx, state.openTabs.length - 1)]
    if (next) { activateTab(next.id) }
    else {
      state.activeTabId = null
      state.editor?.setModel(null)
      statusFile.textContent = 'No file open'
      statusLang.textContent = ''
      noTabsHint.style.display = 'flex'
    }
  }
}

// ── Save ──────────────────────────────────────────────────────
async function saveActiveTab() {
  const tab = state.openTabs.find(t => t.id === state.activeTabId)
  if (!tab) return
  const content = tab.model ? tab.model.getValue() : tab.content
  const result = await window.korin.saveFile(tab.path, content)
  if (result.success) {
    tab.unsaved = false
    tabsBar.querySelector(`.tab[data-id="${tab.id}"]`)?.classList.remove('unsaved')
    statusSaved.textContent = '✓ Saved'
    setTimeout(() => { statusSaved.textContent = '' }, 2000)
  } else {
    statusSaved.textContent = '⚠ Save failed'
  }
}

// ── Init Monaco ───────────────────────────────────────────────
function defineKorinTheme() {
  monaco.editor.defineTheme('korin-dark', {
    base: 'vs-dark', inherit: true,
    rules: [
      { token: '',                          foreground: 'e8e8e8' },
      { token: 'comment',                   foreground: '4a5568', fontStyle: 'italic' },
      { token: 'keyword',                   foreground: 'a78bfa' },
      { token: 'keyword.control',           foreground: 'a78bfa' },
      { token: 'keyword.operator',          foreground: 'c084fc' },
      { token: 'storage',                   foreground: 'a78bfa' },
      { token: 'storage.type',              foreground: 'a78bfa' },
      { token: 'entity.name.function',      foreground: '60d9fa' },
      { token: 'support.function',          foreground: '60d9fa' },
      { token: 'entity.name.class',         foreground: 'f0abfc' },
      { token: 'support.type',              foreground: 'f0abfc' },
      { token: 'variable.parameter',        foreground: 'c4b5fd', fontStyle: 'italic' },
      { token: 'string',                    foreground: '86efac' },
      { token: 'string.escape',             foreground: 'fde68a' },
      { token: 'constant.numeric',          foreground: 'fda4af' },
      { token: 'number',                    foreground: 'fda4af' },
      { token: 'constant.language',         foreground: 'fb923c' },
      { token: 'operator',                  foreground: 'c084fc' },
      { token: 'delimiter',                 foreground: '6b7280' },
      { token: 'delimiter.bracket',         foreground: '8b8fa8' },
      { token: 'tag',                       foreground: 'a78bfa' },
      { token: 'attribute.name',            foreground: '60d9fa' },
      { token: 'attribute.value',           foreground: '86efac' },
      { token: 'key',                       foreground: '60d9fa' },
      { token: 'string.key',                foreground: '60d9fa' },
      { token: 'meta.decorator',            foreground: 'fde68a' },
      { token: 'invalid',                   foreground: 'ff6b6b', fontStyle: 'underline' },
    ],
    colors: {
      'editor.background':                   '#1e1e1e',
      'editor.foreground':                   '#e8e8e8',
      'editorCursor.foreground':             '#a78bfa',
      'editor.lineHighlightBackground':      '#252535',
      'editor.lineHighlightBorder':          '#2a2a45',
      'editor.selectionBackground':          '#3d2f7a',
      'editor.inactiveSelectionBackground':  '#2a2060',
      'editor.findMatchBackground':          '#4a3fb0',
      'editor.findMatchHighlightBackground': '#2a2060',
      'editorGutter.background':             '#1a1a1a',
      'editorLineNumber.foreground':         '#3a3a4a',
      'editorLineNumber.activeForeground':   '#7c6af7',
      'editorIndentGuide.background':        '#252525',
      'editorIndentGuide.activeBackground':  '#3a3260',
      'editorBracketMatch.background':       '#3a2f7a',
      'editorBracketMatch.border':           '#7c6af7',
      'editorBracketHighlight.foreground1':  '#a78bfa',
      'editorBracketHighlight.foreground2':  '#60d9fa',
      'editorBracketHighlight.foreground3':  '#86efac',
      'editorBracketHighlight.foreground4':  '#fda4af',
      'editorWidget.background':             '#161616',
      'editorWidget.border':                 '#3a3260',
      'editorSuggestWidget.background':      '#161616',
      'editorSuggestWidget.border':          '#3a3260',
      'editorSuggestWidget.selectedBackground': '#2a2460',
      'editorSuggestWidget.highlightForeground': '#a78bfa',
      'editorHoverWidget.background':        '#161616',
      'editorHoverWidget.border':            '#3a3260',
      'scrollbarSlider.background':          '#2a2a2a88',
      'scrollbarSlider.hoverBackground':     '#3a326088',
    }
  })
}

function initEditor() {
  defineKorinTheme()

  state.editor = monaco.editor.create(document.getElementById('monaco-container'), {
    theme: 'korin-dark',
    fontSize: 14,
    fontFamily: "'Cascadia Code', 'Fira Code', 'JetBrains Mono', monospace",
    fontLigatures: true,
    lineHeight: 22,
    minimap: { enabled: false },
    scrollBeyondLastLine: false,
    smoothScrolling: true,
    cursorBlinking: 'smooth',
    cursorSmoothCaretAnimation: 'on',
    renderLineHighlight: 'gutter',
    bracketPairColorization: { enabled: true },
    padding: { top: 16, bottom: 16 },
    automaticLayout: true,
    tabSize: 2,
    insertSpaces: true,
    formatOnPaste: true,
  })

  state.editor.addCommand(monaco.KeyMod.CtrlCmd | monaco.KeyCode.KeyS, saveActiveTab)

  state.editor.onDidChangeModelContent(() => {
    const tab = state.openTabs.find(t => t.id === state.activeTabId)
    if (!tab || tab.unsaved) return
    tab.unsaved = true
    tabsBar.querySelector(`.tab[data-id="${tab.id}"]`)?.classList.add('unsaved')
  })

  // Recreate models for any tabs opened before Monaco was ready
  state.openTabs.forEach(tab => {
    if (!tab.model) {
      tab.model = monaco.editor.createModel(tab.content, tab.language)
    }
  })
  if (state.activeTabId) activateTab(state.activeTabId)
}

// ── Helpers ───────────────────────────────────────────────────
function langFromName(name) {
  const ext = name.split('.').pop().toLowerCase()
  const map = { js:'javascript', ts:'typescript', jsx:'javascript', tsx:'typescript', html:'html', htm:'html', css:'css', scss:'scss', less:'less', json:'json', md:'markdown', py:'python', sh:'shell', yml:'yaml', yaml:'yaml', xml:'xml', sql:'sql', c:'c', cpp:'cpp', cs:'csharp', java:'java', rs:'rust', go:'go', rb:'ruby', php:'php', kt:'kotlin', swift:'swift', txt:'plaintext' }
  return map[ext] || 'plaintext'
}

function highlightTreeItem(el) {
  document.querySelectorAll('.tree-item.active').forEach(i => i.classList.remove('active'))
  if (el) el.classList.add('active')
}

function escapeHtml(str) {
  return str.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
}