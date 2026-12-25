import { create } from 'zustand'
import { DEFAULT_PREFERENCES, WELCOME_MARKDOWN } from '@shared/constants'
import type {
  AppPreferences,
  DocumentTab,
  EditorMode,
  FileTreeNode,
  OutlineItem,
  SidebarTab,
  ThemeInfo,
  WorkspaceRoot
} from '@shared/types'
import { computeDocumentStats, type DocumentStats } from '../utils/wordCount'

let tabSeq = 1
function nextTabId(): string {
  tabSeq += 1
  return `tab-${Date.now()}-${tabSeq}`
}

function normPath(p: string | null): string {
  return p ? p.replace(/\\/g, '/').replace(/\/+$/, '').toLowerCase() : ''
}

function createInitialWelcomeTab(): DocumentTab {
  return {
    id: 'tab-welcome',
    filePath: null,
    fileName: '欢迎使用 MD-SR.md',
    markdown: WELCOME_MARKDOWN,
    isDirty: false,
    isUntitled: true,
    externalChanged: false,
    lastSavedAt: null,
    scrollTop: 0
  }
}

function createEmptyTab(): DocumentTab {
  return {
    id: nextTabId(),
    filePath: null,
    fileName: '未命名.md',
    markdown: '',
    isDirty: false,
    isUntitled: true,
    externalChanged: false,
    lastSavedAt: null,
    scrollTop: 0
  }
}

function applyTabToMirror(tab: DocumentTab, prevToken: number) {
  return {
    activeTabId: tab.id,
    filePath: tab.filePath,
    fileName: tab.fileName,
    markdown: tab.markdown,
    docLoadToken: prevToken + 1,
    isDirty: tab.isDirty,
    isUntitled: tab.isUntitled,
    externalChanged: tab.externalChanged,
    lastSavedAt: tab.lastSavedAt,
    stats: computeDocumentStats(tab.markdown)
  }
}

interface AppState {
  // Multi-tab documents
  tabs: DocumentTab[]
  activeTabId: string

  // Active document mirror (keeps existing selectors compatible)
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
  quickOpenOpen: boolean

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
  setQuickOpenOpen: (open: boolean) => void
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
  openInTab: (payload: {
    filePath: string
    name: string
    content: string
    currentMarkdown?: string
    currentScrollTop?: number
    forceReload?: boolean
  }) => DocumentTab
  createNewTab: (currentMarkdown?: string, currentScrollTop?: number) => DocumentTab
  switchTab: (tabId: string, currentMarkdown?: string, currentScrollTop?: number) => DocumentTab | null
  closeTab: (tabId: string) => DocumentTab
  updateMarkdownFromEditor: (markdown: string) => void
  markSaved: (filePath: string, fileName: string, targetTabId?: string) => void
  setExternalChanged: (changed: boolean, targetFilePath?: string) => void
  setWorkspaces: (workspaces: WorkspaceRoot[]) => void
  upsertWorkspace: (folder: string, tree: FileTreeNode[]) => void
  removeWorkspace: (folder: string) => void
}

let toastTimer: ReturnType<typeof setTimeout> | null = null
const initialTab = createInitialWelcomeTab()

export const useAppStore = create<AppState>((set, get) => ({
  tabs: [initialTab],
  activeTabId: initialTab.id,

  filePath: initialTab.filePath,
  fileName: initialTab.fileName,
  markdown: initialTab.markdown,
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
  quickOpenOpen: false,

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

  setQuickOpenOpen: (quickOpenOpen) => set({ quickOpenOpen }),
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
    set((s) => {
      const updatedTabs = s.tabs.map((t) =>
        t.id === s.activeTabId
          ? {
              ...t,
              filePath,
              fileName: name,
              markdown: content,
              isDirty: false,
              isUntitled,
              externalChanged: false
            }
          : t
      )
      const active = updatedTabs.find((t) => t.id === s.activeTabId) ?? updatedTabs[0]
      return {
        tabs: updatedTabs,
        ...applyTabToMirror(active, s.docLoadToken)
      }
    }),

  openInTab: ({
    filePath,
    name,
    content,
    currentMarkdown,
    currentScrollTop,
    forceReload = false
  }) => {
    const s = get()
    const savedTabs = s.tabs.map((t) =>
      t.id === s.activeTabId
        ? {
            ...t,
            markdown: currentMarkdown ?? t.markdown,
            scrollTop: currentScrollTop ?? t.scrollTop
          }
        : t
    )

    const targetKey = normPath(filePath)
    const existing = savedTabs.find((t) => t.filePath && normPath(t.filePath) === targetKey)
    if (existing) {
      const nextTabs = forceReload
        ? savedTabs.map((t) =>
            t.id === existing.id
              ? {
                  ...t,
                  fileName: name,
                  markdown: content,
                  isDirty: false,
                  externalChanged: false
                }
              : t
          )
        : savedTabs
      const finalTab = nextTabs.find((t) => t.id === existing.id)!
      set({
        tabs: nextTabs,
        ...applyTabToMirror(finalTab, s.docLoadToken)
      })
      return finalTab
    }

    // 仅存在一个未修改的欢迎页或空未命名页时，直接复用该标签
    const active = savedTabs.find((t) => t.id === s.activeTabId)
    if (savedTabs.length === 1 && active && active.isUntitled && !active.isDirty) {
      const replaced: DocumentTab = {
        ...active,
        filePath,
        fileName: name,
        markdown: content,
        isDirty: false,
        isUntitled: false,
        externalChanged: false,
        scrollTop: 0
      }
      set({
        tabs: [replaced],
        ...applyTabToMirror(replaced, s.docLoadToken)
      })
      return replaced
    }

    const newTab: DocumentTab = {
      id: nextTabId(),
      filePath,
      fileName: name,
      markdown: content,
      isDirty: false,
      isUntitled: false,
      externalChanged: false,
      lastSavedAt: null,
      scrollTop: 0
    }
    set({
      tabs: [...savedTabs, newTab],
      ...applyTabToMirror(newTab, s.docLoadToken)
    })
    return newTab
  },

  createNewTab: (currentMarkdown, currentScrollTop) => {
    const s = get()
    const savedTabs = s.tabs.map((t) =>
      t.id === s.activeTabId
        ? {
            ...t,
            markdown: currentMarkdown ?? t.markdown,
            scrollTop: currentScrollTop ?? t.scrollTop
          }
        : t
    )
    const newTab = createEmptyTab()
    set({
      tabs: [...savedTabs, newTab],
      ...applyTabToMirror(newTab, s.docLoadToken)
    })
    return newTab
  },

  switchTab: (tabId, currentMarkdown, currentScrollTop) => {
    const s = get()
    if (tabId === s.activeTabId) {
      return s.tabs.find((t) => t.id === tabId) ?? null
    }
    const savedTabs = s.tabs.map((t) =>
      t.id === s.activeTabId
        ? {
            ...t,
            markdown: currentMarkdown ?? t.markdown,
            scrollTop: currentScrollTop ?? t.scrollTop
          }
        : t
    )
    const target = savedTabs.find((t) => t.id === tabId)
    if (!target) return null
    set({
      tabs: savedTabs,
      ...applyTabToMirror(target, s.docLoadToken)
    })
    return target
  },

  closeTab: (tabId) => {
    const s = get()
    const idx = s.tabs.findIndex((t) => t.id === tabId)
    const remaining = s.tabs.filter((t) => t.id !== tabId)
    if (remaining.length === 0) {
      const empty = createEmptyTab()
      set({
        tabs: [empty],
        ...applyTabToMirror(empty, s.docLoadToken)
      })
      return empty
    }
    if (tabId !== s.activeTabId) {
      set({ tabs: remaining })
      return remaining.find((t) => t.id === s.activeTabId) ?? remaining[0]
    }
    const nextIdx = Math.min(idx, remaining.length - 1)
    const nextActive = remaining[Math.max(0, nextIdx)]
    set({
      tabs: remaining,
      ...applyTabToMirror(nextActive, s.docLoadToken)
    })
    return nextActive
  },

  updateMarkdownFromEditor: (markdown) =>
    set((s) => ({
      markdown,
      isDirty: true,
      stats: computeDocumentStats(markdown),
      tabs: s.tabs.map((t) => (t.id === s.activeTabId ? { ...t, markdown, isDirty: true } : t))
    })),

  markSaved: (filePath, fileName, targetTabId) =>
    set((s) => {
      const now = Date.now()
      const tabId = targetTabId ?? s.activeTabId
      const isActive = tabId === s.activeTabId
      return {
        ...(isActive
          ? {
              filePath,
              fileName,
              isDirty: false,
              isUntitled: false,
              externalChanged: false,
              lastSavedAt: now
            }
          : {}),
        tabs: s.tabs.map((t) =>
          t.id === tabId
            ? {
                ...t,
                filePath,
                fileName,
                isDirty: false,
                isUntitled: false,
                externalChanged: false,
                lastSavedAt: now
              }
            : t
        )
      }
    }),

  setExternalChanged: (externalChanged, targetFilePath) =>
    set((s) => {
      if (targetFilePath) {
        const targetKey = normPath(targetFilePath)
        const activeMatches = normPath(s.filePath) === targetKey
        return {
          ...(activeMatches ? { externalChanged } : {}),
          tabs: s.tabs.map((t) =>
            t.filePath && normPath(t.filePath) === targetKey ? { ...t, externalChanged } : t
          )
        }
      }
      return {
        externalChanged,
        tabs: s.tabs.map((t) => (t.id === s.activeTabId ? { ...t, externalChanged } : t))
      }
    }),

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
