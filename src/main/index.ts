import { app, BrowserWindow, net, protocol, shell } from 'electron'
import { existsSync } from 'fs'
import path from 'path'
import { pathToFileURL } from 'url'
import { registerIpcHandlers } from './ipc/registerIpc'
import { loadHardwareAccelerationSync } from './services/configStore'
import { isMarkdownFile } from './services/fileService'
import { unwatchWindowFile, unwatchWorkspaceFolders } from './services/fileWatcher'
import { closeThemesWatcher, ensureThemesDir, watchThemesDir } from './services/themeService'

// 默认关闭独立 GPU 进程以显著降低内存占用，可在「偏好设置」中手动开启（重启生效）
if (!loadHardwareAccelerationSync()) {
  app.disableHardwareAcceleration()
}

protocol.registerSchemesAsPrivileged([
  {
    scheme: 'mdsr-file',
    privileges: {
      standard: true,
      secure: true,
      supportFetchAPI: true,
      bypassCSP: true
    }
  }
])

const windowLaunchFiles = new Map<number, string | null>()
const forceCloseAllowed = new Set<number>()

function extractMarkdownFileArg(argv: string[]): string | null {
  const candidates = argv.slice(app.isPackaged ? 1 : 2)
  for (const arg of candidates) {
    if (!arg || arg.startsWith('-')) continue
    try {
      const resolved = path.resolve(arg)
      if (existsSync(resolved) && isMarkdownFile(resolved)) {
        return resolved
      }
    } catch {
      // ignore invalid path arg
    }
  }
  return null
}

function resolveAppIconPath(): string | undefined {
  const candidates = [
    path.join(app.getAppPath(), 'build', 'icon.png'),
    path.join(__dirname, '../../build/icon.png')
  ]
  for (const p of candidates) {
    if (existsSync(p)) return p
  }
  return undefined
}

function createWindow(filePath?: string): BrowserWindow {
  const win = new BrowserWindow({
    width: 1200,
    height: 800,
    minWidth: 720,
    minHeight: 500,
    frame: false,
    show: false,
    backgroundColor: '#ffffff',
    title: 'MD-SR',
    icon: resolveAppIconPath(),
    webPreferences: {
      preload: path.join(__dirname, '../preload/index.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false
    }
  })

  windowLaunchFiles.set(win.id, filePath ?? null)

  win.once('ready-to-show', () => {
    win.show()
  })

  win.on('maximize', () => {
    if (!win.isDestroyed()) win.webContents.send('window:state-change', true)
  })

  win.on('unmaximize', () => {
    if (!win.isDestroyed()) win.webContents.send('window:state-change', false)
  })

  win.on('close', (event) => {
    if (forceCloseAllowed.has(win.id)) {
      forceCloseAllowed.delete(win.id)
      return
    }
    event.preventDefault()
    if (!win.isDestroyed()) {
      win.webContents.send('window:request-close')
    }
  })

  win.on('closed', () => {
    windowLaunchFiles.delete(win.id)
    forceCloseAllowed.delete(win.id)
    void unwatchWindowFile(win.id)
    void unwatchWorkspaceFolders(win.id)
  })

  win.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https?:\/\//i.test(url)) {
      void shell.openExternal(url)
    }
    return { action: 'deny' }
  })

  if (process.env.ELECTRON_RENDERER_URL) {
    void win.loadURL(process.env.ELECTRON_RENDERER_URL)
  } else {
    void win.loadFile(path.join(__dirname, '../renderer/index.html'))
  }

  return win
}

const gotSingleInstanceLock = app.requestSingleInstanceLock()

if (!gotSingleInstanceLock) {
  app.quit()
} else {
  app.on('second-instance', (_event, commandLine) => {
    const fileArg = extractMarkdownFileArg(commandLine)
    if (fileArg) {
      createWindow(fileArg)
      return
    }
    const existing = BrowserWindow.getAllWindows()[0]
    if (existing) {
      if (existing.isMinimized()) existing.restore()
      existing.focus()
    } else {
      createWindow()
    }
  })

  void app.whenReady().then(async () => {
    await ensureThemesDir()

    protocol.handle('mdsr-file', async (request) => {
      try {
        const url = new URL(request.url)
        const rawPath = url.searchParams.get('path') || ''
        const docPath = url.searchParams.get('doc') || ''
        if (!rawPath) {
          return new Response('Missing path', { status: 400 })
        }

        const decodedPath = decodeURIComponent(rawPath)
        let resolved: string
        if (path.isAbsolute(decodedPath)) {
          resolved = decodedPath
        } else if (docPath) {
          resolved = path.resolve(path.dirname(docPath), decodedPath)
        } else {
          resolved = path.resolve(decodedPath)
        }

        if (!existsSync(resolved)) {
          return new Response('Not Found', { status: 404 })
        }

        return net.fetch(pathToFileURL(resolved).href)
      } catch {
        return new Response('Invalid file URL', { status: 400 })
      }
    })

    registerIpcHandlers({
      createWindow,
      getLaunchFileForWindow: (windowId) => windowLaunchFiles.get(windowId) ?? null,
      allowWindowClose: (windowId) => {
        forceCloseAllowed.add(windowId)
      }
    })

    await watchThemesDir(() => {
      for (const win of BrowserWindow.getAllWindows()) {
        if (!win.isDestroyed()) {
          win.webContents.send('theme:updated')
        }
      }
    })

    const initialFile = extractMarkdownFileArg(process.argv)
    createWindow(initialFile ?? undefined)
  })

  app.on('window-all-closed', () => {
    void closeThemesWatcher()
    app.quit()
  })
}
