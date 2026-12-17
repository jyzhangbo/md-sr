import { create } from 'zustand'
import { DEFAULT_PREFERENCES, WELCOME_MARKDOWN } from '@shared/constants'
import type {
  AppPreferences,
  EditorMode,
  FileTreeNode,
  OutlineItem,
  SidebarTab,
  ThemeInfo,
  WorkspaceRoot
} from '@shared/types'
import { computeDocumentStats, type DocumentStats } from '../utils/wordCount'

interface AppState {
  // Document
  filePath: string | null
  fileName: string
  markdown: string
  docLoadToken: number
  isDirty: boolean
  isUntitled: boolean
  externalChanged: boolean
  lastSavedAt: number | null

  // Editor
  mode: EditorMode
  outline: OutlineItem[]
  activeHeadingIndex: number
  stats: DocumentStats
  findOpen: boolean
  findReplaceVisible: boolean

  // Workspace (multi-root)
  workspaces: WorkspaceRoot[]

  // UI & Preferences
  prefs: AppPreferences
  customThemes: ThemeInfo[]
  isMaximized: boolean
  settingsOpen: boolean
  pdfDialogOpen: boolean
  isPrinting: boolean
  printLightOverride: boolean
  toast: string | null

  // Actions
  setPrefs: (prefs: AppPreferences) => void
  patchPrefs: (patch: Partial<AppPreferences>) => Promise<void>
  setCustomThemes: (themes: ThemeInfo[]) => void
  setIsMaximized: (v: boolean) => void
  setMode: (mode: EditorMode) => void
  toggleMode: () => void
  setSidebarVisible: (visible: boolean) => void
  setSidebarTab: (tab: SidebarTab) => void
  setOutline: (items: OutlineItem[]) => void
  setActiveHeadingIndex: (idx: number) => void
  setFindOpen: (open: boolean, showReplace?: boolean) => void
  setSettingsOpen: (open: boolean) => void
  setPdfDialogOpen: (open: boolean) => void
  setPrintingState: (isPrinting: boolean, lightOverride?: boolean) => void
  showToast: (message: string) => void

  loadDocument: (payload: {
    filePath: string | null
    name: string
    content: string
    isUntitled?: boolean
  }) => void
  updateMarkdownFromEditor: (markdown: string) => void
  markSaved: (filePath: string, fileName: string) => void
  setExternalChanged: (changed: boolean) => void
  setWorkspaces: (workspaces: WorkspaceRoot[]) => void
  upsertWorkspace: (folder: string, tree: FileTreeNode[]) => void
  removeWorkspace: (folder: string) => void
}

let toastTimer: ReturnType<typeof setTimeout> | null = null

export const useAppStore = create<AppState>((set, get) => ({
  filePath: null,
  fileName: '欢迎使用 MD-SR.md',
  markdown: WELCOME_MARKDOWN,
  docLoadToken: 1,
  isDirty: false,
  isUntitled: true,
  externalChanged: false,
  lastSavedAt: null,

  mode: 'wysiwyg',
  outline: [],
  activeHeadingIndex: -1,
  stats: computeDocumentStats(WELCOME_MARKDOWN),
  findOpen: false,
  findReplaceVisible: false,

  workspaces: [],

  prefs: { ...DEFAULT_PREFERENCES },
  customThemes: [],
  isMaximized: false,
  settingsOpen: false,
  pdfDialogOpen: false,
  isPrinting: false,
  printLightOverride: false,
  toast: null,

  setPrefs: (prefs) => set({ prefs }),

  patchPrefs: async (patch) => {
    const optimistic = { ...get().prefs, ...patch }
    set({ prefs: optimistic })
    try {
      const saved = await window.mdsr.savePreferences(patch)
      set({ prefs: saved })
    } catch {
      // Keep optimistic state if IPC unavailable in tests
    }
  },

  setCustomThemes: (customThemes) => set({ customThemes }),
  setIsMaximized: (isMaximized) => set({ isMaximized }),

  setMode: (mode) => set({ mode }),
  toggleMode: () => set((s) => ({ mode: s.mode === 'wysiwyg' ? 'source' : 'wysiwyg' })),

  setSidebarVisible: (visible) => {
    void get().patchPrefs({ sidebarVisible: visible })
  },

  setSidebarTab: (tab) => {
    void get().patchPrefs({ sidebarTab: tab, sidebarVisible: true })
  },

  setOutline: (outline) => set({ outline }),
  setActiveHeadingIndex: (activeHeadingIndex) => set({ activeHeadingIndex }),

  setFindOpen: (open, showReplace) =>
    set((s) => ({
      findOpen: open,
      findReplaceVisible: showReplace !== undefined ? showReplace : s.findReplaceVisible
    })),

  setSettingsOpen: (settingsOpen) => set({ settingsOpen }),
  setPdfDialogOpen: (pdfDialogOpen) => set({ pdfDialogOpen }),

  setPrintingState: (isPrinting, lightOverride = false) =>
    set({ isPrinting, printLightOverride: lightOverride }),

  showToast: (message) => {
    if (toastTimer) clearTimeout(toastTimer)
    set({ toast: message })
    toastTimer = setTimeout(() => {
      set({ toast: null })
    }, 2400)
  },

  loadDocument: ({ filePath, name, content, isUntitled = false }) =>
    set((s) => ({
      filePath,
      fileName: name,
      markdown: content,
      docLoadToken: s.docLoadToken + 1,
      isDirty: false,
      isUntitled,
      externalChanged: false,
      stats: computeDocumentStats(content)
    })),

  updateMarkdownFromEditor: (markdown) =>
    set({
      markdown,
      isDirty: true,
      stats: computeDocumentStats(markdown)
    }),

  markSaved: (filePath, fileName) =>
    set({
      filePath,
      fileName,
      isDirty: false,
      isUntitled: false,
      externalChanged: false,
      lastSavedAt: Date.now()
    }),

  setExternalChanged: (externalChanged) => set({ externalChanged }),
  setWorkspaces: (workspaces) => set({ workspaces }),
  upsertWorkspace: (folder, tree) =>
    set((s) => {
      const key = folder.replace(/[\\/]+$/, '').toLowerCase()
      const idx = s.workspaces.findIndex(
        (w) => w.path.replace(/[\\/]+$/, '').toLowerCase() === key
      )
      if (idx === -1) {
        return { workspaces: [...s.workspaces, { path: folder, tree }] }
      }
      const next = s.workspaces.slice()
      next[idx] = { path: s.workspaces[idx].path, tree }
      return { workspaces: next }
    }),
  removeWorkspace: (folder) =>
    set((s) => {
      const key = folder.replace(/[\\/]+$/, '').toLowerCase()
      return {
        workspaces: s.workspaces.filter(
          (w) => w.path.replace(/[\\/]+$/, '').toLowerCase() !== key
        )
      }
    })
}))
