import { contextBridge, ipcRenderer, webUtils } from 'electron'
import type {
  AppPreferences,
  CloudConflictStrategy,
  CloudProfileInput,
  HistorySnapshotReason,
  ImageSaveMode,
  MdsrApi,
  PdfExportOptions
} from '@shared/types'

const api: MdsrApi = {
  minimize: () => ipcRenderer.invoke('window:minimize'),
  toggleMaximize: () => ipcRenderer.invoke('window:toggle-maximize'),
  close: () => ipcRenderer.invoke('window:close'),
  forceClose: () => ipcRenderer.invoke('window:force-close'),
  isMaximized: () => ipcRenderer.invoke('window:is-maximized'),
  openNewWindow: (filePath?: string) => ipcRenderer.invoke('window:open-new', filePath),
  setWindowTitle: (title: string) => ipcRenderer.invoke('window:set-title', title),

  onWindowStateChange: (cb) => {
    const listener = (_event: Electron.IpcRendererEvent, isMax: boolean) => cb(isMax)
    ipcRenderer.on('window:state-change', listener)
    return () => ipcRenderer.removeListener('window:state-change', listener)
  },

  onRequestClose: (cb) => {
    const listener = () => cb()
    ipcRenderer.on('window:request-close', listener)
    return () => ipcRenderer.removeListener('window:request-close', listener)
  },

  getLaunchFilePath: () => ipcRenderer.invoke('window:get-launch-file'),
  openFileDialog: () => ipcRenderer.invoke('file:open-dialog'),
  openFolderDialog: () => ipcRenderer.invoke('file:open-folder-dialog'),
  readFile: (filePath: string) => ipcRenderer.invoke('file:read', filePath),
  saveFile: (filePath: string, content: string, reason?: 'manual-save' | 'auto-save') =>
    ipcRenderer.invoke('file:save', filePath, content, reason),
  saveFileAsDialog: (defaultName: string, content: string) =>
    ipcRenderer.invoke('file:save-as-dialog', defaultName, content),
  readDirectory: (dirPath: string) => ipcRenderer.invoke('file:read-dir', dirPath),
  createFile: (parentDir: string, fileName: string) =>
    ipcRenderer.invoke('file:create-file', parentDir, fileName),
  createFolder: (parentDir: string, folderName: string) =>
    ipcRenderer.invoke('file:create-folder', parentDir, folderName),
  renamePath: (oldPath: string, newName: string) =>
    ipcRenderer.invoke('file:rename', oldPath, newName),
  deletePath: (targetPath: string) => ipcRenderer.invoke('file:delete', targetPath),
  copyPathToClipboard: (targetPath: string) =>
    ipcRenderer.invoke('file:copy-path', targetPath),
  readClipboardFiles: () => ipcRenderer.invoke('file:read-clipboard-paths'),
  pasteFilesToDir: (targetDir: string) =>
    ipcRenderer.invoke('file:paste-to-dir', targetDir),
  searchWorkspaces: (folders: string[], query: string, caseSensitive = false) =>
    ipcRenderer.invoke('file:search-workspaces', folders, query, caseSensitive),
  showInExplorer: (targetPath: string) =>
    ipcRenderer.invoke('file:show-in-explorer', targetPath),
  openExternalUrl: (url: string) => ipcRenderer.invoke('file:open-external', url),
  confirmUnsavedDialog: (fileName: string) =>
    ipcRenderer.invoke('file:confirm-unsaved', fileName),

  watchFile: (filePath: string) => ipcRenderer.invoke('file:watch', filePath),
  unwatchFile: () => ipcRenderer.invoke('file:unwatch'),
  watchWorkspaces: (folders: string[]) => ipcRenderer.invoke('workspace:watch', folders),

  onExternalFileChange: (cb) => {
    const listener = (_event: Electron.IpcRendererEvent, changedPath: string) => cb(changedPath)
    ipcRenderer.on('file:external-change', listener)
    return () => ipcRenderer.removeListener('file:external-change', listener)
  },

  onWorkspaceTreeChanged: (cb) => {
    const listener = () => cb()
    ipcRenderer.on('workspace:tree-changed', listener)
    return () => ipcRenderer.removeListener('workspace:tree-changed', listener)
  },

  onOpenFileFromOS: (cb) => {
    const listener = (_event: Electron.IpcRendererEvent, filePath: string) => cb(filePath)
    ipcRenderer.on('file:open-from-os', listener)
    return () => ipcRenderer.removeListener('file:open-from-os', listener)
  },

  getPathForFile: (file: File) => webUtils.getPathForFile(file),

  saveImageBuffer: (
    docPath: string | null,
    fileName: string,
    base64Data: string,
    mode: ImageSaveMode,
    customFolder: string
  ) => ipcRenderer.invoke('asset:save-buffer', docPath, fileName, base64Data, mode, customFolder),

  copyImageFile: (
    docPath: string | null,
    sourcePath: string,
    mode: ImageSaveMode,
    customFolder: string
  ) => ipcRenderer.invoke('asset:copy-file', docPath, sourcePath, mode, customFolder),

  cleanupUnusedImages: (
    docPath: string | null,
    markdown: string,
    mode: ImageSaveMode,
    customFolder: string
  ) => ipcRenderer.invoke('asset:cleanup-unused', docPath, markdown, mode, customFolder),

  listCustomThemes: () => ipcRenderer.invoke('theme:list-custom'),
  openThemesFolder: () => ipcRenderer.invoke('theme:open-folder'),
  onThemesUpdated: (cb) => {
    const listener = () => cb()
    ipcRenderer.on('theme:updated', listener)
    return () => ipcRenderer.removeListener('theme:updated', listener)
  },

  exportPdf: (options: PdfExportOptions) => ipcRenderer.invoke('export:pdf', options),

  getPreferences: () => ipcRenderer.invoke('prefs:get'),
  savePreferences: (patch: Partial<AppPreferences>) => ipcRenderer.invoke('prefs:save', patch),

  uninstallApp: () => ipcRenderer.invoke('app:uninstall'),

  cloudGetProfiles: () => ipcRenderer.invoke('cloud:get-profiles'),
  cloudSaveProfile: (input: CloudProfileInput) => ipcRenderer.invoke('cloud:save-profile', input),
  cloudDeleteProfile: (profileId: string) => ipcRenderer.invoke('cloud:delete-profile', profileId),
  cloudSetActiveProfile: (profileId: string | null) =>
    ipcRenderer.invoke('cloud:set-active-profile', profileId),
  cloudTestProfile: (input: CloudProfileInput) => ipcRenderer.invoke('cloud:test-profile', input),
  cloudListGitRepos: (provider: 'github' | 'gitee', token: string, profileId?: string) =>
    ipcRenderer.invoke('cloud:list-git-repos', provider, token, profileId),
  cloudCreateGitRepo: (
    provider: 'github' | 'gitee',
    token: string,
    repoName: string,
    profileId?: string
  ) => ipcRenderer.invoke('cloud:create-git-repo', provider, token, repoName, profileId),
  cloudListFiles: (profileId: string) => ipcRenderer.invoke('cloud:list-files', profileId),
  cloudUploadFile: (
    profileId: string,
    localFilePath: string,
    strategy: CloudConflictStrategy = 'ask'
  ) => ipcRenderer.invoke('cloud:upload-file', profileId, localFilePath, strategy),
  cloudDownloadFile: (
    profileId: string,
    remoteFileName: string,
    targetDir: string,
    strategy: CloudConflictStrategy = 'ask'
  ) => ipcRenderer.invoke('cloud:download-file', profileId, remoteFileName, targetDir, strategy),
  cloudDeleteFile: (profileId: string, remoteFileName: string) =>
    ipcRenderer.invoke('cloud:delete-file', profileId, remoteFileName),

  historyList: (filePath: string) => ipcRenderer.invoke('history:list', filePath),
  historyGet: (filePath: string, snapshotId: string) =>
    ipcRenderer.invoke('history:get', filePath, snapshotId),
  historyCreate: (filePath: string, content: string, reason: HistorySnapshotReason) =>
    ipcRenderer.invoke('history:create', filePath, content, reason),
  historyDelete: (filePath: string, snapshotId: string) =>
    ipcRenderer.invoke('history:delete', filePath, snapshotId),
  historyClearFile: (filePath: string) => ipcRenderer.invoke('history:clear-file', filePath),
  historyPruneAll: () => ipcRenderer.invoke('history:prune-all'),
  historyGetDir: () => ipcRenderer.invoke('history:get-dir'),
  historySelectFolder: () => ipcRenderer.invoke('history:select-folder'),
  historyOpenFolder: () => ipcRenderer.invoke('history:open-folder')
}

contextBridge.exposeInMainWorld('mdsr', api)
