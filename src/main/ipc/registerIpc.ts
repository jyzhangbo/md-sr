import { app, BrowserWindow, clipboard, dialog, ipcMain, shell } from 'electron'
import { spawn } from 'child_process'
import { existsSync, readdirSync, statSync } from 'fs'
import path from 'path'
import type {
  AppPreferences,
  ClipboardPathItem,
  CloudConflictStrategy,
  CloudProfileInput,
  HistorySnapshotReason,
  ImageSaveMode,
  PdfExportOptions
} from '@shared/types'
import {
  loadPreferences,
  recordRecentFile,
  recordRecentFolder,
  updatePreferences
} from '../services/configStore'
import {
  createMarkdownFile,
  createSubFolder,
  isMarkdownFile,
  pastePathsIntoDirectory,
  readClipboardFilePaths,
  readDirectoryTree,
  readDocument,
  renameFileOrFolder,
  searchInWorkspaces,
  trashFileOrFolder,
  writeDocument
} from '../services/fileService'
import {
  markSelfWrite,
  unwatchWindowFile,
  watchWindowFile,
  watchWorkspaceFolders
} from '../services/fileWatcher'
import {
  cleanupUnusedImages,
  copyImageToAssets,
  saveImageFromBase64
} from '../services/assetService'
import { listCustomThemes, openThemesFolder } from '../services/themeService'
import { exportWindowToPdf } from '../services/pdfService'
import {
  deleteCloudProfile,
  getCloudProfilesState,
  resolveProfileSecret,
  saveCloudProfile,
  setActiveCloudProfile
} from '../services/cloud/cloudStore'
import {
  deleteCloudFile,
  downloadSingleFile,
  listCloudFiles,
  testCloudProfileInput,
  uploadSingleFile
} from '../services/cloud/cloudSyncService'
import { createGitHubPrivateRepo, listGitHubRepos } from '../services/cloud/providers/githubProvider'
import { createGiteePrivateRepo, listGiteeRepos } from '../services/cloud/providers/giteeProvider'
import {
  clearFileHistory,
  deleteHistorySnapshot,
  getHistoryDirInfo,
  getHistorySnapshot,
  listHistorySnapshots,
  openHistoryFolder,
  pruneAllHistory,
  recordHistorySnapshot
} from '../services/history/historyService'

export interface WindowLifecycleHooks {
  createWindow: (filePath?: string) => BrowserWindow
  getLaunchFileForWindow: (windowId: number) => string | null
  allowWindowClose: (windowId: number) => void
}

let internalCopiedPaths: string[] = []

function getSenderWindow(event: Electron.IpcMainInvokeEvent): BrowserWindow | null {
  return BrowserWindow.fromWebContents(event.sender)
}

export function registerIpcHandlers(hooks: WindowLifecycleHooks): void {
  // Window controls
  ipcMain.handle('window:minimize', (event) => {
    getSenderWindow(event)?.minimize()
  })

  ipcMain.handle('window:toggle-maximize', (event) => {
    const win = getSenderWindow(event)
    if (!win) return false
    if (win.isMaximized()) {
      win.unmaximize()
      return false
    } else {
      win.maximize()
      return true
    }
  })

  ipcMain.handle('window:close', (event) => {
    getSenderWindow(event)?.close()
  })

  ipcMain.handle('window:force-close', (event) => {
    const win = getSenderWindow(event)
    if (!win) return
    hooks.allowWindowClose(win.id)
    win.close()
  })

  ipcMain.handle('window:is-maximized', (event) => {
    return getSenderWindow(event)?.isMaximized() ?? false
  })

  ipcMain.handle('window:open-new', (_event, filePath?: string) => {
    hooks.createWindow(filePath)
  })

  ipcMain.handle('window:set-title', (event, title: string) => {
    getSenderWindow(event)?.setTitle(title)
  })

  ipcMain.handle('window:get-launch-file', (event) => {
    const win = getSenderWindow(event)
    if (!win) return null
    return hooks.getLaunchFileForWindow(win.id)
  })

  // File operations
  ipcMain.handle('file:open-dialog', async (event) => {
    const win = getSenderWindow(event)
    const result = await dialog.showOpenDialog(win ?? BrowserWindow.getFocusedWindow()!, {
      title: '打开 Markdown 文档',
      properties: ['openFile'],
      filters: [
        { name: 'Markdown 文档', extensions: ['md', 'markdown', 'mdown', 'mkd', 'txt'] },
        { name: '所有文件', extensions: ['*'] }
      ]
    })
    if (result.canceled || result.filePaths.length === 0) return null
    const filePath = result.filePaths[0]
    const doc = await readDocument(filePath)
    await recordRecentFile(filePath)
    return doc
  })

  ipcMain.handle('file:open-folder-dialog', async (event) => {
    const win = getSenderWindow(event)
    const result = await dialog.showOpenDialog(win ?? BrowserWindow.getFocusedWindow()!, {
      title: '打开工作区文件夹',
      properties: ['openDirectory']
    })
    if (result.canceled || result.filePaths.length === 0) return null
    const folderPath = result.filePaths[0]
    await recordRecentFolder(folderPath)
    return folderPath
  })

  ipcMain.handle('file:read', async (_event, filePath: string) => {
    const doc = await readDocument(filePath)
    await recordRecentFile(filePath)
    return doc
  })

  ipcMain.handle(
    'file:save',
    async (
      _event,
      filePath: string,
      content: string,
      reason: 'manual-save' | 'auto-save' = 'auto-save'
    ) => {
      markSelfWrite(filePath)
      await writeDocument(filePath, content)
      await recordRecentFile(filePath)
      void recordHistorySnapshot(filePath, content, reason).catch(() => {})
      return { ok: true }
    }
  )

  ipcMain.handle(
    'file:save-as-dialog',
    async (event, defaultName: string, content: string) => {
      const win = getSenderWindow(event)
      const result = await dialog.showSaveDialog(win ?? BrowserWindow.getFocusedWindow()!, {
        title: '保存 Markdown 文档',
        defaultPath: defaultName || '未命名.md',
        filters: [
          { name: 'Markdown 文档', extensions: ['md', 'markdown'] },
          { name: '文本文件', extensions: ['txt'] }
        ]
      })
      if (result.canceled || !result.filePath) return null
      markSelfWrite(result.filePath)
      await writeDocument(result.filePath, content)
      await recordRecentFile(result.filePath)
      return {
        filePath: result.filePath,
        name: path.basename(result.filePath),
        content
      }
    }
  )

  ipcMain.handle('file:read-dir', async (_event, dirPath: string) => {
    return readDirectoryTree(dirPath)
  })

  ipcMain.handle('file:create-file', async (_event, parentDir: string, fileName: string) => {
    return createMarkdownFile(parentDir, fileName)
  })

  ipcMain.handle('file:create-folder', async (_event, parentDir: string, folderName: string) => {
    return createSubFolder(parentDir, folderName)
  })

  ipcMain.handle('file:rename', async (_event, oldPath: string, newName: string) => {
    return renameFileOrFolder(oldPath, newName)
  })

  ipcMain.handle('file:delete', async (_event, targetPath: string) => {
    await trashFileOrFolder(targetPath)
  })

  ipcMain.handle('file:copy-path', async (_event, targetPath: string) => {
    internalCopiedPaths = [targetPath]
    // 写入纯文本路径同时清除系统剪贴板中旧的 FileNameW，确保以本次复制为准
    clipboard.writeText(targetPath)
  })

  ipcMain.handle('file:read-clipboard-paths', async (): Promise<ClipboardPathItem[]> => {
    let rawPaths = await readClipboardFilePaths()
    if (rawPaths.length === 0) {
      const currentText = clipboard.readText().trim()
      if (internalCopiedPaths.length > 0 && currentText === internalCopiedPaths[0]) {
        rawPaths = internalCopiedPaths
      }
    }
    const items: ClipboardPathItem[] = []
    for (const p of rawPaths) {
      try {
        const st = statSync(p)
        items.push({
          path: p,
          isDirectory: st.isDirectory(),
          isMarkdown: !st.isDirectory() && isMarkdownFile(p)
        })
      } catch {
        // 忽略不存在或无权访问的路径
      }
    }
    return items
  })

  ipcMain.handle('file:paste-to-dir', async (_event, targetDir: string) => {
    const clipboardPaths = await readClipboardFilePaths()
    if (clipboardPaths.length > 0) {
      return pastePathsIntoDirectory(clipboardPaths, targetDir)
    }
    // 仅当系统剪贴板文本仍与最近一次应用内复制一致时，才回退使用内部缓存，避免误粘贴陈旧文件
    const currentText = clipboard.readText().trim()
    const canUseInternal =
      internalCopiedPaths.length > 0 && currentText === internalCopiedPaths[0]
    if (!canUseInternal) {
      return { pastedPaths: [], skippedCount: 0, nonMarkdownCount: 0 }
    }
    return pastePathsIntoDirectory(internalCopiedPaths, targetDir)
  })

  ipcMain.handle(
    'file:search-workspaces',
    async (_event, folders: string[], query: string, caseSensitive = false) => {
      return searchInWorkspaces(folders, query, caseSensitive)
    }
  )

  ipcMain.handle('file:show-in-explorer', async (_event, targetPath: string) => {
    shell.showItemInFolder(targetPath)
  })

  ipcMain.handle('file:open-external', async (_event, url: string) => {
    if (/^https?:\/\//i.test(url) || /^mailto:/i.test(url)) {
      await shell.openExternal(url)
    }
  })

  ipcMain.handle('file:confirm-unsaved', async (event, fileName: string) => {
    const win = getSenderWindow(event)
    const result = await dialog.showMessageBox(win ?? BrowserWindow.getFocusedWindow()!, {
      type: 'question',
      title: 'MD-SR',
      message: `是否保存对「${fileName}」的更改？`,
      detail: '如果不保存，当前未保存的修改将会丢失。',
      buttons: ['保存', '不保存', '取消'],
      defaultId: 0,
      cancelId: 2
    })
    if (result.response === 0) return 'save'
    if (result.response === 1) return 'discard'
    return 'cancel'
  })

  // File watcher
  ipcMain.handle('file:watch', async (event, filePath: string) => {
    const win = getSenderWindow(event)
    if (!win) return
    await watchWindowFile(win.id, filePath, (changedPath) => {
      if (!win.isDestroyed()) {
        win.webContents.send('file:external-change', changedPath)
      }
    })
  })

  ipcMain.handle('file:unwatch', async (event) => {
    const win = getSenderWindow(event)
    if (!win) return
    await unwatchWindowFile(win.id)
  })

  ipcMain.handle('workspace:watch', async (event, folders: string[]) => {
    const win = getSenderWindow(event)
    if (!win) return
    await watchWorkspaceFolders(win.id, folders, () => {
      if (!win.isDestroyed()) {
        win.webContents.send('workspace:tree-changed')
      }
    })
  })

  // Image assets
  ipcMain.handle(
    'asset:save-buffer',
    async (
      _event,
      docPath: string | null,
      fileName: string,
      base64Data: string,
      mode: ImageSaveMode,
      customFolder: string
    ) => {
      return saveImageFromBase64(docPath, fileName, base64Data, mode, customFolder)
    }
  )

  ipcMain.handle(
    'asset:copy-file',
    async (
      _event,
      docPath: string | null,
      sourcePath: string,
      mode: ImageSaveMode,
      customFolder: string
    ) => {
      return copyImageToAssets(docPath, sourcePath, mode, customFolder)
    }
  )

  ipcMain.handle(
    'asset:cleanup-unused',
    async (
      _event,
      docPath: string | null,
      markdown: string,
      mode: ImageSaveMode,
      customFolder: string
    ) => {
      return cleanupUnusedImages(docPath, markdown, mode, customFolder)
    }
  )

  // Themes
  ipcMain.handle('theme:list-custom', async () => {
    return listCustomThemes()
  })

  ipcMain.handle('theme:open-folder', async () => {
    await openThemesFolder()
  })

  // PDF Export
  ipcMain.handle('export:pdf', async (event, options: PdfExportOptions) => {
    const win = getSenderWindow(event)
    if (!win) return { saved: false }
    return exportWindowToPdf(win, options)
  })

  // Preferences
  ipcMain.handle('prefs:get', async () => {
    return loadPreferences()
  })

  ipcMain.handle('prefs:save', async (_event, patch: Partial<AppPreferences>) => {
    return updatePreferences(patch)
  })

  // App uninstall (Windows NSIS)
  ipcMain.handle('app:uninstall', async (event) => {
    if (process.platform !== 'win32' || !app.isPackaged) {
      return {
        ok: false,
        reason: '当前为开发模式或非 Windows 安装版，请通过系统应用管理卸载'
      }
    }

    const installDir = path.dirname(process.execPath)
    let uninstallerPath: string | null = null

    const preferred = path.join(installDir, 'Uninstall MD-SR.exe')
    if (existsSync(preferred)) {
      uninstallerPath = preferred
    } else {
      try {
        const match = readdirSync(installDir).find((name) =>
          /^(uninstall|uninst).*\.exe$/i.test(name)
        )
        if (match) {
          uninstallerPath = path.join(installDir, match)
        }
      } catch {
        // ignore read dir error
      }
    }

    if (!uninstallerPath) {
      return {
        ok: false,
        reason: '未在安装目录找到卸载程序，请通过 Windows 设置 → 应用 进行卸载'
      }
    }

    const win = getSenderWindow(event) ?? BrowserWindow.getFocusedWindow()
    const confirmOpts: Electron.MessageBoxOptions = {
      type: 'warning',
      title: '卸载 MD-SR',
      message: '确定要卸载 MD-SR 吗？',
      detail: '确认后将关闭当前应用并启动 Windows 卸载向导（请先保存未保存的文档）。',
      buttons: ['取消', '继续卸载'],
      defaultId: 0,
      cancelId: 0
    }
    const res = win
      ? await dialog.showMessageBox(win, confirmOpts)
      : await dialog.showMessageBox(confirmOpts)

    if (res.response !== 1) {
      return { ok: false }
    }

    const child = spawn(uninstallerPath, [], {
      detached: true,
      stdio: 'ignore'
    })
    child.unref()

    // 放行所有窗口关闭拦截，确保主进程及时退出以释放文件占用
    for (const w of BrowserWindow.getAllWindows()) {
      hooks.allowWindowClose(w.id)
    }
    app.quit()

    return { ok: true }
  })

  // Third-party single-file cloud sync
  ipcMain.handle('cloud:get-profiles', async () => {
    return getCloudProfilesState()
  })

  ipcMain.handle('cloud:save-profile', async (_event, input: CloudProfileInput) => {
    return saveCloudProfile(input)
  })

  ipcMain.handle('cloud:delete-profile', async (_event, profileId: string) => {
    return deleteCloudProfile(profileId)
  })

  ipcMain.handle('cloud:set-active-profile', async (_event, profileId: string | null) => {
    return setActiveCloudProfile(profileId)
  })

  ipcMain.handle('cloud:test-profile', async (_event, input: CloudProfileInput) => {
    return testCloudProfileInput(input)
  })

  ipcMain.handle(
    'cloud:list-git-repos',
    async (_event, provider: 'github' | 'gitee', token: string, profileId?: string) => {
      const resolvedToken = await resolveProfileSecret(token, profileId)
      if (!resolvedToken) {
        return { ok: false, repos: [], message: '请先填写访问令牌（Token）' }
      }
      return provider === 'github'
        ? listGitHubRepos(resolvedToken)
        : listGiteeRepos(resolvedToken)
    }
  )

  ipcMain.handle(
    'cloud:create-git-repo',
    async (
      _event,
      provider: 'github' | 'gitee',
      token: string,
      repoName: string,
      profileId?: string
    ) => {
      const resolvedToken = await resolveProfileSecret(token, profileId)
      if (!resolvedToken) {
        return { ok: false, message: '请先填写访问令牌（Token）' }
      }
      return provider === 'github'
        ? createGitHubPrivateRepo(resolvedToken, repoName)
        : createGiteePrivateRepo(resolvedToken, repoName)
    }
  )

  ipcMain.handle('cloud:list-files', async (_event, profileId: string) => {
    return listCloudFiles(profileId)
  })

  ipcMain.handle(
    'cloud:upload-file',
    async (
      _event,
      profileId: string,
      localFilePath: string,
      strategy: CloudConflictStrategy = 'ask'
    ) => {
      return uploadSingleFile(profileId, localFilePath, strategy)
    }
  )

  ipcMain.handle(
    'cloud:download-file',
    async (
      _event,
      profileId: string,
      remoteFileName: string,
      targetDir: string,
      strategy: CloudConflictStrategy = 'ask'
    ) => {
      return downloadSingleFile(profileId, remoteFileName, targetDir, strategy)
    }
  )

  ipcMain.handle(
    'cloud:delete-file',
    async (_event, profileId: string, remoteFileName: string) => {
      return deleteCloudFile(profileId, remoteFileName)
    }
  )

  // Local file version history
  ipcMain.handle('history:list', async (_event, filePath: string) => {
    return listHistorySnapshots(filePath)
  })

  ipcMain.handle('history:get', async (_event, filePath: string, snapshotId: string) => {
    return getHistorySnapshot(filePath, snapshotId)
  })

  ipcMain.handle(
    'history:create',
    async (_event, filePath: string, content: string, reason: HistorySnapshotReason) => {
      return recordHistorySnapshot(filePath, content, reason)
    }
  )

  ipcMain.handle('history:delete', async (_event, filePath: string, snapshotId: string) => {
    return deleteHistorySnapshot(filePath, snapshotId)
  })

  ipcMain.handle('history:clear-file', async (_event, filePath: string) => {
    return clearFileHistory(filePath)
  })

  ipcMain.handle('history:prune-all', async () => {
    return pruneAllHistory()
  })

  ipcMain.handle('history:get-dir', async () => {
    return getHistoryDirInfo()
  })

  ipcMain.handle('history:select-folder', async (event) => {
    const win = getSenderWindow(event)
    const result = await dialog.showOpenDialog(win ?? BrowserWindow.getFocusedWindow()!, {
      title: '选择历史版本保存目录',
      properties: ['openDirectory', 'createDirectory']
    })
    if (result.canceled || result.filePaths.length === 0) return null
    return result.filePaths[0]
  })

  ipcMain.handle('history:open-folder', async () => {
    await openHistoryFolder()
  })
}
