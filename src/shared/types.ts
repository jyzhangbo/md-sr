export interface FileTreeNode {
  name: string
  path: string
  isDirectory: boolean
  children?: FileTreeNode[]
}

export interface WorkspaceRoot {
  path: string
  tree: FileTreeNode[]
}

export type ImageSaveMode = 'assets' | 'filename-assets' | 'custom'
export type SidebarTab = 'files' | 'outline' | 'search' | 'cloud'
export type EditorMode = 'wysiwyg' | 'source'

export type CloudProviderType = 'webdav' | 'github' | 'gitee'
export type CloudConflictStrategy = 'ask' | 'overwrite' | 'rename'

export interface CloudProfilePublic {
  id: string
  name: string
  provider: CloudProviderType
  webdavUrl?: string
  username?: string
  owner?: string
  repo?: string
  branch?: string
  remotePath: string
  hasSecret: boolean
  accountLabel?: string
  createdAt: number
  updatedAt: number
}

export interface CloudProfileInput
  extends Omit<CloudProfilePublic, 'id' | 'hasSecret' | 'createdAt' | 'updatedAt'> {
  id?: string
  secret?: string
}

export interface CloudProfilesState {
  profiles: CloudProfilePublic[]
  activeProfileId: string | null
}

export interface CloudRemoteFile {
  name: string
  remotePath: string
  size: number
  lastModified?: string
  sha?: string
}

export interface CloudRepoInfo {
  owner: string
  name: string
  fullName: string
  isPrivate: boolean
  defaultBranch: string
}

export interface CloudTestResult {
  ok: boolean
  accountLabel?: string
  message?: string
}

export interface CloudUploadResult {
  status: 'uploaded' | 'conflict' | 'cancelled'
  remoteName?: string
  suggestedRename?: string
  uploadedAssetsCount?: number
  skippedAssets?: string[]
}

export interface CloudDownloadResult {
  status: 'downloaded' | 'conflict' | 'cancelled'
  localPath?: string
  suggestedRename?: string
  downloadedAssetsCount?: number
  skippedAssets?: string[]
}

export type HistorySnapshotReason =
  | 'manual-save'
  | 'auto-save'
  | 'before-restore'
  | 'before-cloud-overwrite'
  | 'manual-snapshot'

export interface HistorySnapshotMeta {
  id: string
  filePath: string
  fileName: string
  createdAt: number
  sizeBytes: number
  charCount: number
  lineCount: number
  sha256: string
  reason: HistorySnapshotReason
}

export interface HistorySnapshotDetail extends HistorySnapshotMeta {
  content: string
}

export interface HistoryCleanupResult {
  removedSnapshots: number
  remainingSnapshots: number
}

export interface HistoryDirInfo {
  path: string
  defaultPath: string
  isCustom: boolean
}

export interface DocumentTab {
  id: string
  filePath: string | null
  fileName: string
  markdown: string
  isDirty: boolean
  isUntitled: boolean
  externalChanged: boolean
  lastSavedAt: number | null
  scrollTop: number
}

export interface WorkspaceSearchMatch {
  line: number
  text: string
  matchStart: number
  matchEnd: number
}

export interface WorkspaceSearchFileResult {
  filePath: string
  fileName: string
  matches: WorkspaceSearchMatch[]
}

export interface CleanupImagesResult {
  removedCount: number
  removedFiles: string[]
  targetDir: string
}

export interface AppPreferences {
  theme: string
  autoSave: boolean
  autoSaveDelayMs: number
  historyEnabled: boolean
  /** 历史版本保留天数，0 表示不限天数 */
  historyRetentionDays: number
  /** 单个文件最多保留历史版本条数，0 表示不限条数 */
  historyMaxSnapshots: number
  /** 自定义本地历史版本保存目录，空字符串表示默认应用数据目录 */
  historyStoragePath: string
  imageSaveMode: ImageSaveMode
  imageCustomFolder: string
  fontSize: number
  editorMaxWidth: number
  showLineNumbersInCode: boolean
  /** 是否开启 GPU 硬件加速（关闭可显著降低内存占用，重启生效） */
  hardwareAcceleration: boolean
  focusMode: boolean
  typewriterMode: boolean
  sidebarVisible: boolean
  sidebarTab: SidebarTab
  sidebarWidth: number
  recentFiles: string[]
  recentFolders: string[]
  workspaceFolders: string[]
  lastWorkspaceFolder: string | null
  lastOpenFile: string | null
  lastOpenTabs: string[]
}

export interface ThemeInfo {
  id: string
  name: string
  isBuiltin: boolean
  isDark: boolean
  css?: string
  filePath?: string
}

export interface PdfExportOptions {
  pageSize: 'A4' | 'Letter'
  marginMm: number
  keepDarkBackground: boolean
  defaultFileName?: string
}

export interface DocumentPayload {
  filePath: string
  name: string
  content: string
}

export interface SaveImageResult {
  relativePath: string
  absolutePath: string
}

export interface ClipboardPathItem {
  path: string
  isDirectory: boolean
  isMarkdown: boolean
}

export interface PasteFilesResult {
  pastedPaths: string[]
  skippedCount: number
  nonMarkdownCount: number
}

export interface OutlineItem {
  id: string
  level: number
  text: string
  pos: number
  endPos: number
  index: number
}

export interface MdsrApi {
  // Window controls
  minimize: () => Promise<void>
  toggleMaximize: () => Promise<boolean>
  close: () => Promise<void>
  forceClose: () => Promise<void>
  isMaximized: () => Promise<boolean>
  openNewWindow: (filePath?: string) => Promise<void>
  setWindowTitle: (title: string) => Promise<void>
  onWindowStateChange: (cb: (isMaximized: boolean) => void) => () => void
  onRequestClose: (cb: () => void) => () => void

  // File & workspace operations
  getLaunchFilePath: () => Promise<string | null>
  openFileDialog: () => Promise<DocumentPayload | null>
  openFolderDialog: () => Promise<string | null>
  readFile: (filePath: string) => Promise<DocumentPayload>
  saveFile: (
    filePath: string,
    content: string,
    reason?: 'manual-save' | 'auto-save'
  ) => Promise<{ ok: boolean }>
  saveFileAsDialog: (defaultName: string, content: string) => Promise<DocumentPayload | null>
  readDirectory: (dirPath: string) => Promise<FileTreeNode[]>
  createFile: (parentDir: string, fileName: string) => Promise<string>
  createFolder: (parentDir: string, folderName: string) => Promise<string>
  renamePath: (oldPath: string, newName: string) => Promise<string>
  deletePath: (targetPath: string) => Promise<void>
  copyPathToClipboard: (targetPath: string) => Promise<void>
  readClipboardFiles: () => Promise<ClipboardPathItem[]>
  pasteFilesToDir: (targetDir: string) => Promise<PasteFilesResult>
  searchWorkspaces: (
    folders: string[],
    query: string,
    caseSensitive?: boolean
  ) => Promise<WorkspaceSearchFileResult[]>
  showInExplorer: (targetPath: string) => Promise<void>
  openExternalUrl: (url: string) => Promise<void>
  confirmUnsavedDialog: (fileName: string) => Promise<'save' | 'discard' | 'cancel'>

  // File watcher & OS events
  watchFile: (filePath: string) => Promise<void>
  unwatchFile: () => Promise<void>
  watchWorkspaces: (folders: string[]) => Promise<void>
  onExternalFileChange: (cb: (filePath: string) => void) => () => void
  onWorkspaceTreeChanged: (cb: () => void) => () => void
  onOpenFileFromOS: (cb: (filePath: string) => void) => () => void

  // Image & assets
  getPathForFile: (file: File) => string
  saveImageBuffer: (
    docPath: string | null,
    fileName: string,
    base64Data: string,
    mode: ImageSaveMode,
    customFolder: string
  ) => Promise<SaveImageResult>
  copyImageFile: (
    docPath: string | null,
    sourcePath: string,
    mode: ImageSaveMode,
    customFolder: string
  ) => Promise<SaveImageResult>
  cleanupUnusedImages: (
    docPath: string | null,
    markdown: string,
    mode: ImageSaveMode,
    customFolder: string
  ) => Promise<CleanupImagesResult>

  // Themes
  listCustomThemes: () => Promise<ThemeInfo[]>
  openThemesFolder: () => Promise<void>
  onThemesUpdated: (cb: () => void) => () => void

  // Export
  exportPdf: (options: PdfExportOptions) => Promise<{ saved: boolean; filePath?: string }>

  // Preferences
  getPreferences: () => Promise<AppPreferences>
  savePreferences: (patch: Partial<AppPreferences>) => Promise<AppPreferences>

  // App lifecycle
  uninstallApp: () => Promise<{ ok: boolean; reason?: string }>

  // Third-party single-file cloud sync
  cloudGetProfiles: () => Promise<CloudProfilesState>
  cloudSaveProfile: (input: CloudProfileInput) => Promise<CloudProfilesState>
  cloudDeleteProfile: (profileId: string) => Promise<CloudProfilesState>
  cloudSetActiveProfile: (profileId: string | null) => Promise<CloudProfilesState>
  cloudTestProfile: (input: CloudProfileInput) => Promise<CloudTestResult>
  cloudListGitRepos: (
    provider: 'github' | 'gitee',
    token: string,
    profileId?: string
  ) => Promise<{ ok: boolean; accountLabel?: string; repos: CloudRepoInfo[]; message?: string }>
  cloudCreateGitRepo: (
    provider: 'github' | 'gitee',
    token: string,
    repoName: string,
    profileId?: string
  ) => Promise<{ ok: boolean; repo?: CloudRepoInfo; message?: string }>
  cloudListFiles: (profileId: string) => Promise<CloudRemoteFile[]>
  cloudUploadFile: (
    profileId: string,
    localFilePath: string,
    strategy?: CloudConflictStrategy
  ) => Promise<CloudUploadResult>
  cloudDownloadFile: (
    profileId: string,
    remoteFileName: string,
    targetDir: string,
    strategy?: CloudConflictStrategy
  ) => Promise<CloudDownloadResult>
  cloudDeleteFile: (profileId: string, remoteFileName: string) => Promise<{ ok: boolean }>

  // Local file version history
  historyList: (filePath: string) => Promise<HistorySnapshotMeta[]>
  historyGet: (filePath: string, snapshotId: string) => Promise<HistorySnapshotDetail | null>
  historyCreate: (
    filePath: string,
    content: string,
    reason: HistorySnapshotReason
  ) => Promise<HistorySnapshotMeta | null>
  historyDelete: (filePath: string, snapshotId: string) => Promise<{ ok: boolean }>
  historyClearFile: (filePath: string) => Promise<{ removedCount: number }>
  historyPruneAll: () => Promise<HistoryCleanupResult>
  historyGetDir: () => Promise<HistoryDirInfo>
  historySelectFolder: () => Promise<string | null>
  historyOpenFolder: () => Promise<void>
}

declare global {
  interface Window {
    mdsr: MdsrApi
  }
}
