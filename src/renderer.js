// ── State ────────────────────────────────────────────────────
const state = {
  openTabs: [],      // [{ id, name, path, content, unsaved }]
  activeTabId: null
}

// ── DOM refs ─────────────────────────────────────────────────
const fileTree     = document.getElementById('file-tree')
const tabsBar      = document.getElementById('tabs-bar')
const noTabsHint   = document.getElementById('no-tabs-hint')
const editor       = document.getElementById('editor')
const folderName   = document.getElementById('folder-name')
const statusFile   = document.getElementById('status-file')
const statusSaved  = document.getElementById('status-saved')

// ── Open folder ───────────────────────────────────────────────
document.getElementById('open-folder-btn').addEventListener('click', async () => {
  const result = await window.korin.openFolder()
  if (!result) return
  folderName.textContent = result.path
  renderFileTree(result.tree, fileTree, 0)
})

// ── Render file tree (recursive) ─────────────────────────────
function renderFileTree(node, container, depth) {
  container.innerHTML = ''

  if (node.type === 'folder' && node.children) {
    node.children.forEach(child => {
      const item = createTreeItem(child, depth)
      container.appendChild(item)
    })
  }
}

function createTreeItem(node, depth) {
  if (node.type === 'folder') {
    const wrapper = document.createElement('div')
    wrapper.className = 'tree-folder'

    const row = document.createElement('div')
    row.className = 'tree-item'
    row.style.paddingLeft = `${12 + depth * 14}px`
    row.innerHTML = `<span class="icon">▶</span><span class="label">${escapeHtml(node.name)}</span>`

    const children = document.createElement('div')
    children.className = 'tree-children'
    node.children?.forEach(child => {
      children.appendChild(createTreeItem(child, depth + 1))
    })

    row.addEventListener('click', () => {
      wrapper.classList.toggle('collapsed')
      row.querySelector('.icon').textContent =
        wrapper.classList.contains('collapsed') ? '▶' : '▼'
    })

    wrapper.appendChild(row)
    wrapper.appendChild(children)
    return wrapper
  }

  // File
  const item = document.createElement('div')
  item.className = 'tree-item'
  item.style.paddingLeft = `${12 + depth * 14}px`
  item.innerHTML = `<span class="icon">${fileIcon(node.name)}</span><span class="label">${escapeHtml(node.name)}</span>`
  item.dataset.path = node.path

  item.addEventListener('click', () => openFile(node.path, node.name, item))
  return item
}

// ── Open file in a tab ────────────────────────────────────────
async function openFile(filePath, fileName, treeItemEl) {
  // Check if already open
  const existing = state.openTabs.find(t => t.path === filePath)
  if (existing) {
    activateTab(existing.id)
    highlightTreeItem(treeItemEl)
    return
  }

  const result = await window.korin.readFile(filePath)
  if (!result.success) {
    statusSaved.textContent = '⚠ Could not open file'
    return
  }

  const tab = {
    id: Date.now().toString(),
    name: fileName,
    path: filePath,
    content: result.content,
    unsaved: false
  }

  state.openTabs.push(tab)
  addTabToBar(tab)
  activateTab(tab.id)
  highlightTreeItem(treeItemEl)
}

// ── Tab bar ───────────────────────────────────────────────────
function addTabToBar(tab) {
  noTabsHint.style.display = 'none'

  const el = document.createElement('div')
  el.className = 'tab'
  el.dataset.id = tab.id
  el.innerHTML = `
    <span class="tab-name">${escapeHtml(tab.name)}</span>
    <span class="tab-close" title="Close">✕</span>
  `

  el.addEventListener('click', (e) => {
    if (e.target.classList.contains('tab-close')) {
      closeTab(tab.id)
    } else {
      activateTab(tab.id)
    }
  })

  tabsBar.appendChild(el)
}

function activateTab(id) {
  // Save current tab's editor content
  const prev = state.openTabs.find(t => t.id === state.activeTabId)
  if (prev) prev.content = editor.value

  state.activeTabId = id

  // Update tab highlights
  document.querySelectorAll('.tab').forEach(el => {
    el.classList.toggle('active', el.dataset.id === id)
  })

  const tab = state.openTabs.find(t => t.id === id)
  if (!tab) return

  editor.value = tab.content
  editor.disabled = false
  statusFile.textContent = tab.path
}

function closeTab(id) {
  const idx = state.openTabs.findIndex(t => t.id === id)
  if (idx === -1) return

  state.openTabs.splice(idx, 1)

  const tabEl = tabsBar.querySelector(`.tab[data-id="${id}"]`)
  if (tabEl) tabEl.remove()

  if (state.activeTabId === id) {
    // Activate nearest tab
    const next = state.openTabs[Math.min(idx, state.openTabs.length - 1)]
    if (next) {
      activateTab(next.id)
    } else {
      editor.value = ''
      editor.disabled = true
      state.activeTabId = null
      statusFile.textContent = 'No file open'
      noTabsHint.style.display = 'flex'
    }
  }
}

// ── Auto-save on Ctrl+S ───────────────────────────────────────
document.addEventListener('keydown', async (e) => {
  if ((e.ctrlKey || e.metaKey) && e.key === 's') {
    e.preventDefault()
    const tab = state.openTabs.find(t => t.id === state.activeTabId)
    if (!tab) return

    tab.content = editor.value
    const result = await window.korin.saveFile(tab.path, tab.content)

    if (result.success) {
      tab.unsaved = false
      const tabEl = tabsBar.querySelector(`.tab[data-id="${tab.id}"]`)
      if (tabEl) tabEl.classList.remove('unsaved')
      statusSaved.textContent = '✓ Saved'
      setTimeout(() => { statusSaved.textContent = '' }, 2000)
    } else {
      statusSaved.textContent = '⚠ Save failed'
    }
  }
})

// ── Mark tab unsaved on edit ──────────────────────────────────
editor.addEventListener('input', () => {
  const tab = state.openTabs.find(t => t.id === state.activeTabId)
  if (!tab) return
  if (!tab.unsaved) {
    tab.unsaved = true
    const tabEl = tabsBar.querySelector(`.tab[data-id="${tab.id}"]`)
    if (tabEl) tabEl.classList.add('unsaved')
  }
})

// ── Helpers ───────────────────────────────────────────────────
function highlightTreeItem(el) {
  document.querySelectorAll('.tree-item.active').forEach(i => i.classList.remove('active'))
  if (el) el.classList.add('active')
}

function fileIcon(name) {
  const ext = name.split('.').pop().toLowerCase()
  const map = {
    js: '🟨', ts: '🔷', html: '🟧', css: '🟦', py: '🐍',
    json: '📋', md: '📝', txt: '📄', png: '🖼', jpg: '🖼',
    jpeg: '🖼', svg: '🎨', gif: '🖼'
  }
  return map[ext] || '📄'
}

function escapeHtml(str) {
  return str.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
}

// ── Init ──────────────────────────────────────────────────────
editor.disabled = true