const { app, BrowserWindow, ipcMain, dialog } = require('electron')
const path = require('path')
const fs = require('fs')
const { spawn } = require('child_process')

const terminalProcesses = new Map()
let terminalIdCounter = 0
const MIN_SPLASH_MS = 3000
const APP_ID = 'com.korin.ide'

function getWindowIconPath() {
  return path.join(__dirname, '..', 'build', 'icon.png')
}

function createMainWindow() {
  const win = new BrowserWindow({
    width: 1280,
    height: 820,
    minWidth: 900,
    minHeight: 560,
    show: false,
    autoHideMenuBar: true,
    backgroundColor: '#0f0f0f',
    icon: getWindowIconPath(),
    title: 'Korin IDE',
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
  return win
}

function createSplashWindow() {
  const splash = new BrowserWindow({
    width: 960,
    height: 540,
    show: false,
    frame: false,
    resizable: false,
    minimizable: false,
    maximizable: false,
    movable: true,
    fullscreenable: false,
    backgroundColor: '#0f0f0f',
    autoHideMenuBar: true,
    skipTaskbar: true,
    alwaysOnTop: true,
    icon: getWindowIconPath(),
    webPreferences: {
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false,
    }
  })

  splash.loadFile(path.join(__dirname, 'splash.html'))
  splash.once('ready-to-show', () => splash.show())
  return splash
}

function launchMainWindowWithSplash() {
  const splash = createSplashWindow()
  const win = createMainWindow()
  const startedAt = Date.now()
  let revealTimer = null
  let fallbackTimer = null
  let didScheduleReveal = false

  const revealMainWindow = () => {
    if (revealTimer) {
      clearTimeout(revealTimer)
      revealTimer = null
    }

    if (fallbackTimer) {
      clearTimeout(fallbackTimer)
      fallbackTimer = null
    }

    if (!splash.isDestroyed()) splash.close()
    if (!win.isDestroyed()) win.show()
  }

  const scheduleReveal = () => {
    if (didScheduleReveal) return
    didScheduleReveal = true

    const remaining = Math.max(0, MIN_SPLASH_MS - (Date.now() - startedAt))
    revealTimer = setTimeout(revealMainWindow, remaining)
  }

  win.once('ready-to-show', scheduleReveal)
  win.webContents.once('did-finish-load', scheduleReveal)
  win.webContents.once('did-fail-load', scheduleReveal)

  fallbackTimer = setTimeout(scheduleReveal, MIN_SPLASH_MS + 1500)

  return win
}

// ── Open folder ───────────────────────────────────────────────
ipcMain.handle('open-folder', async () => {
  const result = await dialog.showOpenDialog({ properties: ['openDirectory'] })
  if (result.canceled || result.filePaths.length === 0) return null
  const folderPath = result.filePaths[0]
  try {
    return { success: true, path: folderPath, tree: buildFileTree(folderPath) }
  } catch (err) {
    return { success: false, error: err.message }
  }
})

// ── Refresh folder tree ───────────────────────────────────────
ipcMain.handle('refresh-folder', async (_, folderPath) => {
  try {
    return { success: true, path: folderPath, tree: buildFileTree(folderPath) }
  } catch (err) {
    return { success: false, error: err.message }
  }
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
    fs.mkdirSync(path.dirname(filePath), { recursive: true })
    fs.writeFileSync(filePath, '', 'utf8')
    return { success: true, filePath }
  } catch (err) { return { success: false, error: err.message } }
})

// ── Create folder ─────────────────────────────────────────────
ipcMain.handle('create-folder', async (_, { dirPath, name }) => {
  const folderPath = path.join(dirPath, name)
  try {
    if (fs.existsSync(folderPath)) return { success: false, error: 'Folder already exists' }
    fs.mkdirSync(folderPath, { recursive: true })
    return { success: true, folderPath }
  } catch (err) { return { success: false, error: err.message } }
})

// ── Delete item ───────────────────────────────────────────────
ipcMain.handle('delete-item', async (_, itemPath) => {
  try {
    const stat = fs.statSync(itemPath)
    if (stat.isDirectory()) fs.rmSync(itemPath, { recursive: true, force: true })
    else fs.unlinkSync(itemPath)
    return { success: true }
  } catch (err) { return { success: false, error: err.message } }
})

ipcMain.handle('rename-item', async (_, { itemPath, newName }) => {
  try {
    const nextPath = path.join(path.dirname(itemPath), newName)
    if (fs.existsSync(nextPath) && path.resolve(nextPath) !== path.resolve(itemPath)) {
      return { success: false, error: 'An item with that name already exists' }
    }

    fs.mkdirSync(path.dirname(nextPath), { recursive: true })
    fs.renameSync(itemPath, nextPath)
    return { success: true, newPath: nextPath }
  } catch (err) {
    return { success: false, error: err.message }
  }
})

ipcMain.handle('duplicate-item', async (_, { itemPath, newName }) => {
  try {
    const nextPath = path.join(path.dirname(itemPath), newName)
    if (fs.existsSync(nextPath)) {
      return { success: false, error: 'An item with that name already exists' }
    }

    fs.mkdirSync(path.dirname(nextPath), { recursive: true })

    const stat = fs.statSync(itemPath)
    if (stat.isDirectory()) fs.cpSync(itemPath, nextPath, { recursive: true, force: false, errorOnExist: true })
    else fs.copyFileSync(itemPath, nextPath, fs.constants.COPYFILE_EXCL)

    return { success: true, newPath: nextPath, itemType: stat.isDirectory() ? 'folder' : 'file' }
  } catch (err) {
    return { success: false, error: err.message }
  }
})

ipcMain.handle('run-terminal-command', async (event, { command, cwd }) => {
  try {
    if (!command || !command.trim()) return { success: false, error: 'Command is empty' }

    const terminalId = `terminal-${++terminalIdCounter}`
    const shellConfig = getShellConfig(command)
    const resolvedCwd = resolveTerminalCwd(cwd)
    const child = spawn(shellConfig.command, shellConfig.args, {
      cwd: resolvedCwd,
      env: process.env,
      windowsHide: true,
    })

    terminalProcesses.set(terminalId, child)

    child.stdout?.on('data', (chunk) => {
      if (!event.sender.isDestroyed()) {
        event.sender.send('terminal:data', { terminalId, stream: 'stdout', chunk: String(chunk) })
      }
    })

    child.stderr?.on('data', (chunk) => {
      if (!event.sender.isDestroyed()) {
        event.sender.send('terminal:data', { terminalId, stream: 'stderr', chunk: String(chunk) })
      }
    })

    child.on('error', (err) => {
      if (!event.sender.isDestroyed()) {
        event.sender.send('terminal:data', { terminalId, stream: 'stderr', chunk: `${err.message}\n` })
      }
    })

    child.on('close', (code, signal) => {
      terminalProcesses.delete(terminalId)
      if (!event.sender.isDestroyed()) {
        event.sender.send('terminal:exit', { terminalId, code, signal })
      }
    })

    return { success: true, terminalId, cwd: resolvedCwd }
  } catch (err) {
    return { success: false, error: err.message }
  }
})

ipcMain.handle('stop-terminal-command', async (_, terminalId) => {
  const child = terminalProcesses.get(terminalId)
  if (!child) return { success: false, error: 'No running command' }

  terminateProcess(child)
  return { success: true }
})

ipcMain.handle('detect-python-runtime', async () => {
  return detectPythonRuntime()
})

ipcMain.handle('get-git-context', async (_, rootPath) => {
  return getGitContext(rootPath)
})

ipcMain.handle('connect-github', async (_, { token }) => {
  return validateGitHubToken(token)
})

ipcMain.handle('use-github-cli-login', async () => {
  return useGitHubCliLogin()
})

ipcMain.handle('ask-ai', async (_, payload) => {
  return requestAiResponse(payload)
})

// ── Build file tree ───────────────────────────────────────────
const EXCLUDED_NAMES = new Set(['node_modules', '.git'])

function buildFileTree(dirPath) {
  const name = path.basename(dirPath)
  const stat = fs.statSync(dirPath)
  if (!stat.isDirectory()) return { name, path: dirPath, type: 'file' }
  let children = []
  try {
    children = fs.readdirSync(dirPath, { withFileTypes: true })
      .filter(entry => !entry.name.startsWith('.') && !EXCLUDED_NAMES.has(entry.name))
      .map(entry => buildFileTree(path.join(dirPath, entry.name)))
      .sort((a, b) => {
        if (a.type === 'folder' && b.type !== 'folder') return -1
        if (a.type !== 'folder' && b.type === 'folder') return 1
        return a.name.localeCompare(b.name, undefined, { numeric: true, sensitivity: 'base' })
      })
  } catch (_) {}
  return { name, path: dirPath, type: 'folder', children }
}

function resolveTerminalCwd(cwd) {
  try {
    if (cwd && fs.existsSync(cwd) && fs.statSync(cwd).isDirectory()) return cwd
  } catch (_) {}
  return process.cwd()
}

function getShellConfig(command) {
  if (process.platform === 'win32') {
    return {
      command: 'powershell.exe',
      args: ['-NoLogo', '-NoProfile', '-ExecutionPolicy', 'Bypass', '-Command', command],
    }
  }

  const shellPath = process.env.SHELL || '/bin/bash'
  return {
    command: shellPath,
    args: ['-lc', command],
  }
}

function terminateProcess(child) {
  if (!child || child.killed) return

  if (process.platform === 'win32') {
    spawn('taskkill', ['/pid', String(child.pid), '/T', '/F'], { windowsHide: true })
    return
  }

  child.kill('SIGTERM')
}

function terminateAllTerminalProcesses() {
  for (const child of terminalProcesses.values()) terminateProcess(child)
  terminalProcesses.clear()
}

async function detectPythonRuntime() {
  const candidates = process.platform === 'win32'
    ? [
        { command: 'py', args: ['-3', '--version'], label: 'py -3' },
        { command: 'python', args: ['--version'], label: 'python' },
        { command: 'python3', args: ['--version'], label: 'python3' },
      ]
    : [
        { command: 'python3', args: ['--version'], label: 'python3' },
        { command: 'python', args: ['--version'], label: 'python' },
      ]

  for (const candidate of candidates) {
    const result = await captureCommandOutput(candidate.command, candidate.args)
    if (result.code !== 0) continue

    const version = `${result.stdout}\n${result.stderr}`.trim().split(/\r?\n/).find(Boolean) || candidate.label
    return { success: true, command: candidate.label, version }
  }

  return { success: false, error: 'Python runtime not found. Install Python and make sure it is available on PATH.' }
}

async function getGitContext(rootPath) {
  if (!rootPath) return { success: false, error: 'Open a folder first.' }

  const repoCheck = await captureCommandOutput('git', ['-C', rootPath, 'rev-parse', '--is-inside-work-tree'])
  if (repoCheck.code !== 0 || !repoCheck.stdout.trim().includes('true')) {
    return { success: false, error: 'This workspace is not a Git repository.' }
  }

  const [branchResult, statusResult, unstagedDiffResult, stagedDiffResult, remoteResult] = await Promise.all([
    captureCommandOutput('git', ['-C', rootPath, 'branch', '--show-current']),
    captureCommandOutput('git', ['-C', rootPath, 'status', '--short', '--branch', '--untracked-files=all']),
    captureCommandOutput('git', ['-C', rootPath, 'diff', '--unified=1', '--no-ext-diff', '--', '.']),
    captureCommandOutput('git', ['-C', rootPath, 'diff', '--cached', '--unified=1', '--no-ext-diff', '--', '.']),
    captureCommandOutput('git', ['-C', rootPath, 'remote', 'get-url', 'origin']),
  ])

  const diffSections = []
  if (stagedDiffResult.stdout.trim()) diffSections.push(`Staged changes:\n${stagedDiffResult.stdout.trim()}`)
  if (unstagedDiffResult.stdout.trim()) diffSections.push(`Working tree changes:\n${unstagedDiffResult.stdout.trim()}`)

  return {
    success: true,
    repoName: path.basename(rootPath),
    branch: branchResult.stdout.trim() || '(detached HEAD)',
    remote: remoteResult.code === 0 ? remoteResult.stdout.trim() : '',
    status: statusResult.stdout.trim(),
    diff: diffSections.join('\n\n'),
  }
}

function captureCommandOutput(command, args) {
  return new Promise((resolve) => {
    const child = spawn(command, args, { windowsHide: true, env: process.env })
    let stdout = ''
    let stderr = ''

    child.stdout?.on('data', (chunk) => {
      stdout += String(chunk)
    })

    child.stderr?.on('data', (chunk) => {
      stderr += String(chunk)
    })

    child.on('error', (error) => {
      resolve({ code: -1, stdout, stderr: stderr || error.message })
    })

    child.on('close', (code) => {
      resolve({ code: code ?? 0, stdout, stderr })
    })
  })
}

async function validateGitHubToken(token) {
  try {
    if (typeof fetch !== 'function') {
      return { success: false, error: 'This Electron build does not expose fetch in the main process.' }
    }

    const apiToken = String(token || '').trim()
    if (!apiToken) return { success: false, error: 'Enter a GitHub token first.' }

    const controller = new AbortController()
    const timeout = setTimeout(() => controller.abort(), 20000)
    const response = await fetch('https://api.github.com/user', {
      method: 'GET',
      headers: {
        Accept: 'application/vnd.github+json',
        Authorization: `Bearer ${apiToken}`,
        'User-Agent': 'KorinIDE/0.2.0',
        'X-GitHub-Api-Version': '2022-11-28',
      },
      signal: controller.signal,
    }).finally(() => clearTimeout(timeout))

    const rawText = await response.text()
    let data = {}

    try {
      data = rawText ? JSON.parse(rawText) : {}
    } catch (_) {
      data = { rawText }
    }

    if (!response.ok) {
      return { success: false, error: extractAiError(data, response.status, response.statusText) }
    }

    return {
      success: true,
      login: typeof data.login === 'string' ? data.login : '',
      name: typeof data.name === 'string' ? data.name : '',
    }
  } catch (error) {
    if (error?.name === 'AbortError') {
      return { success: false, error: 'GitHub validation timed out after 20 seconds.' }
    }

    return { success: false, error: error?.message || 'GitHub validation failed.' }
  }
}

async function useGitHubCliLogin() {
  const tokenResult = await captureCommandOutput('gh', ['auth', 'token'])
  const token = tokenResult.stdout.trim() || ''

  if (tokenResult.code !== 0 || !token) {
    return {
      success: false,
      error: 'GitHub CLI is not ready. Install gh and run `gh auth login` first, then try again.',
    }
  }

  const validation = await validateGitHubToken(token)
  if (!validation.success) return validation

  return {
    ...validation,
    token,
  }
}

async function requestAiResponse(payload = {}) {
  try {
    if (typeof fetch !== 'function') {
      return { success: false, error: 'This Electron build does not expose fetch in the main process.' }
    }

    const provider = normalizeAiProvider(payload.provider)
    const endpoint = String(payload.endpoint || 'https://api.openai.com/v1/responses').trim()
    const apiKey = String(payload.apiKey || '').trim()
    const model = String(payload.model || 'gpt-4.1-mini').trim()
    const prompt = String(payload.prompt || '').trim()
    const instructions = String(payload.instructions || 'You are a helpful coding assistant.').trim()

    if (!endpoint) return { success: false, error: 'AI endpoint is missing.' }
    if (!apiKey) return { success: false, error: 'Add an API key before using the AI assistant.' }
    if (!model) return { success: false, error: 'Choose a model before using the AI assistant.' }
    if (!prompt) return { success: false, error: 'Enter a prompt before asking the AI assistant.' }

    const controller = new AbortController()
    const timeout = setTimeout(() => controller.abort(), 60000)
    const requestConfig = buildAiRequest(provider, endpoint, apiKey, model, instructions, prompt)

    const response = await fetch(requestConfig.endpoint, {
      method: 'POST',
      headers: requestConfig.headers,
      body: JSON.stringify(requestConfig.body),
      signal: controller.signal,
    }).finally(() => clearTimeout(timeout))

    const rawText = await response.text()
    let data = {}

    try {
      data = rawText ? JSON.parse(rawText) : {}
    } catch (_) {
      data = { rawText }
    }

    if (!response.ok) {
      return { success: false, error: extractAiError(data, response.status, response.statusText) }
    }

    const text = extractAiText(data)
    if (!text) return { success: false, error: 'The AI endpoint returned a response, but no text could be extracted.' }

    return { success: true, text }
  } catch (error) {
    if (error?.name === 'AbortError') {
      return { success: false, error: 'The AI request timed out after 60 seconds.' }
    }

    return { success: false, error: error?.message || 'The AI request failed.' }
  }
}

function normalizeAiProvider(provider) {
  return ['openai', 'gemini', 'copilot', 'github-models', 'custom'].includes(provider) ? provider : 'openai'
}

function buildAiRequest(provider, endpoint, apiKey, model, instructions, prompt) {
  if (provider === 'gemini') {
    return {
      endpoint: buildGeminiEndpoint(endpoint, model),
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json',
        'x-goog-api-key': apiKey,
      },
      body: {
        systemInstruction: {
          parts: [{ text: instructions }],
        },
        contents: [
          {
            role: 'user',
            parts: [{ text: prompt }],
          },
        ],
        generationConfig: {
          temperature: 0.2,
        },
      },
    }
  }

  const headers = {
    'Content-Type': 'application/json',
    Accept: 'application/json',
    Authorization: `Bearer ${apiKey}`,
  }

  const useResponsesApi = provider === 'openai' || /\/responses\/?$/i.test(endpoint)
  if (provider === 'copilot') {
    headers['Editor-Version'] = 'KorinIDE/0.2.0'
    headers['User-Agent'] = 'KorinIDE/0.2.0'
  }

  if (provider === 'github-models') {
    headers['X-GitHub-Api-Version'] = '2022-11-28'
  }

  if (useResponsesApi) {
    return {
      endpoint,
      headers,
      body: {
        model,
        instructions,
        input: prompt,
      },
    }
  }

  return {
    endpoint,
    headers,
    body: {
      model,
      messages: [
        { role: 'system', content: instructions },
        { role: 'user', content: prompt },
      ],
      temperature: 0.2,
    },
  }
}

function buildGeminiEndpoint(endpoint, model) {
  const trimmed = String(endpoint || '').trim()
  const encodedModel = encodeURIComponent(model)

  if (!trimmed) return `https://generativelanguage.googleapis.com/v1beta/models/${encodedModel}:generateContent`
  if (trimmed.includes('{model}')) return trimmed.replaceAll('{model}', encodedModel)
  if (/\/models\/[^/:]+:generateContent\/?$/i.test(trimmed)) return trimmed
  if (/\/models\/[^/:]+\/?$/i.test(trimmed)) return `${trimmed.replace(/\/+$/, '')}:generateContent`
  if (/generativelanguage\.googleapis\.com/i.test(trimmed)) {
    return `${trimmed.replace(/\/+$/, '')}/models/${encodedModel}:generateContent`
  }

  return trimmed
}

function extractAiText(payload) {
  if (!payload || typeof payload !== 'object') return ''
  if (typeof payload.output_text === 'string' && payload.output_text.trim()) return payload.output_text.trim()
  if (typeof payload.text === 'string' && payload.text.trim()) return payload.text.trim()
  if (typeof payload.response === 'string' && payload.response.trim()) return payload.response.trim()

  if (Array.isArray(payload.output)) {
    const collected = payload.output.flatMap((item) => {
      if (!Array.isArray(item?.content)) return []
      return item.content
        .map((entry) => {
          if (typeof entry?.text === 'string') return entry.text
          if (typeof entry?.output_text === 'string') return entry.output_text
          return ''
        })
        .filter(Boolean)
    }).join('\n\n').trim()

    if (collected) return collected
  }

  if (Array.isArray(payload.candidates)) {
    const collected = payload.candidates.flatMap((candidate) => {
      if (!Array.isArray(candidate?.content?.parts)) return []
      return candidate.content.parts
        .map((part) => (typeof part?.text === 'string' ? part.text : ''))
        .filter(Boolean)
    }).join('\n\n').trim()

    if (collected) return collected
  }

  if (Array.isArray(payload.choices)) {
    const collected = payload.choices.map((choice) => {
      const content = choice?.message?.content
      if (typeof content === 'string') return content
      if (Array.isArray(content)) {
        return content.map((entry) => entry?.text || '').filter(Boolean).join('\n')
      }
      return ''
    }).filter(Boolean).join('\n\n').trim()

    if (collected) return collected
  }

  if (typeof payload.rawText === 'string') return payload.rawText.trim()
  return ''
}

function extractAiError(payload, status, statusText) {
  if (payload?.error?.message) return payload.error.message
  if (payload?.promptFeedback?.blockReasonMessage) return payload.promptFeedback.blockReasonMessage
  if (payload?.promptFeedback?.blockReason) return `Request blocked: ${payload.promptFeedback.blockReason}`
  if (typeof payload?.message === 'string' && payload.message.trim()) return payload.message.trim()
  if (typeof payload?.rawText === 'string' && payload.rawText.trim()) return payload.rawText.trim()
  return `AI request failed (${status} ${statusText})`
}

app.setName('Korin IDE')
if (process.platform === 'win32') app.setAppUserModelId(APP_ID)

app.whenReady().then(launchMainWindowWithSplash)
app.on('before-quit', terminateAllTerminalProcesses)
app.on('window-all-closed', () => { if (process.platform !== 'darwin') app.quit() })
app.on('activate', () => {
  if (BrowserWindow.getAllWindows().length !== 0) return

  const win = createMainWindow()
  win.once('ready-to-show', () => win.show())
})
