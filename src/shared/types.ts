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
export type SidebarTab = 'files' | 'outline'
export type EditorMode = 'wysiwyg' | 'source'

export interface AppPreferences {
  theme: string
  autoSave: boolean
  autoSaveDelayMs: number
  imageSaveMode: ImageSaveMode
  imageCustomFolder: string
  fontSize: number
  editorMaxWidth: number
  showLineNumbersInCode: boolean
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
  saveFile: (filePath: string, content: string) => Promise<{ ok: boolean }>
  saveFileAsDialog: (defaultName: string, content: string) => Promise<DocumentPayload | null>
  readDirectory: (dirPath: string) => Promise<FileTreeNode[]>
  createFile: (parentDir: string, fileName: string) => Promise<string>
  createFolder: (parentDir: string, folderName: string) => Promise<string>
  renamePath: (oldPath: string, newName: string) => Promise<string>
  deletePath: (targetPath: string) => Promise<void>
  copyPathToClipboard: (targetPath: string) => Promise<void>
  pasteFilesToDir: (targetDir: string) => Promise<PasteFilesResult>
  showInExplorer: (targetPath: string) => Promise<void>
  openExternalUrl: (url: string) => Promise<void>
  confirmUnsavedDialog: (fileName: string) => Promise<'save' | 'discard' | 'cancel'>

  // File watcher & OS events
  watchFile: (filePath: string) => Promise<void>
  unwatchFile: () => Promise<void>
  onExternalFileChange: (cb: (filePath: string) => void) => () => void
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
}

declare global {
  interface Window {
    mdsr: MdsrApi
  }
}
