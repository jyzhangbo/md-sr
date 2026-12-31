import React, { Suspense, lazy, useCallback, useEffect, useRef, useState } from 'react'
import { BUILTIN_THEMES } from '@shared/constants'
import type { FileTreeNode, OutlineItem } from '@shared/types'
import { useAppStore } from './stores/appStore'
import { TitleBar } from './components/TitleBar'
import { Sidebar } from './components/Sidebar'
import { TabBar } from './components/TabBar'
import { QuickOpenModal } from './components/QuickOpenModal'
import { StatusBar } from './components/StatusBar'
import { FindBar } from './components/FindBar'
import { SettingsModal } from './components/SettingsModal'
import { PdfExportModal } from './components/PdfExportModal'
import { CloudConflictModal, type CloudConflictInfo } from './components/CloudConflictModal'
import { HistoryModal } from './components/HistoryModal'
import { EditorContextMenu, type EditorContextMenuState } from './components/EditorContextMenu'
import { WysiwygEditor } from './editor/WysiwygEditor'
import type { ExcalidrawHandle } from './editor/ExcalidrawEditor'
import { isExcalidrawDocument } from './editor/excalidrawFormat'
import type { EditorFormatCommand, SourceEditorHandle, WysiwygHandle } from './editor/editorTypes'
import type { DropPosition } from './editor/outlineMove'

const SourceEditor = lazy(() =>
  import('./editor/SourceEditor').then((m) => ({ default: m.SourceEditor }))
)

const ExcalidrawEditor = lazy(() =>
  import('./editor/ExcalidrawEditor').then((m) => ({ default: m.ExcalidrawEditor }))
)

const CUSTOM_THEME_STYLE_ID = 'mdsr-custom-theme-style'

function isMarkdownPath(p: string): boolean {
  return /\.(md|markdown|mdown|mkd|mkdn|txt)$/i.test(p)
}

function normalizePathForCompare(p: string): string {
  return p.replace(/\\/g, '/').replace(/\/+$/, '').toLowerCase()
}

function getParentDir(filePath: string): string | null {
  const trimmed = filePath.replace(/[\\/]+$/, '')
  const lastSep = Math.max(trimmed.lastIndexOf('\\'), trimmed.lastIndexOf('/'))
  if (lastSep <= 0) return null
  const parent = trimmed.slice(0, lastSep)
  return /^[a-zA-Z]:$/.test(parent) ? `${parent}\\` : parent
}

function isPathInsideDir(filePath: string, dirPath: string): boolean {
  const f = normalizePathForCompare(filePath)
  const d = normalizePathForCompare(dirPath)
  return f === d || f.startsWith(`${d}/`)
}

function treeContainsFile(nodes: FileTreeNode[], targetKey: string): boolean {
  for (const n of nodes) {
    if (!n.isDirectory) {
      if (normalizePathForCompare(n.path) === targetKey) return true
    } else if (n.children && treeContainsFile(n.children, targetKey)) {
      return true
    }
  }
  return false
}

function resolveRelativeLocalPath(currentDocPath: string | null, rawHref: string): string | null {
  let decoded = rawHref.trim()
  try {
    decoded = decodeURIComponent(decoded)
  } catch {
    // keep raw
  }
  if (!decoded) return null
  // 已是 Windows 盘符绝对路径
  if (/^[a-zA-Z]:[\\/]/.test(decoded)) {
    return decoded.replace(/\//g, '\\')
  }
  const baseDir = currentDocPath ? getParentDir(currentDocPath) : null
  if (!baseDir) return null

  const normalizedBase = baseDir.replace(/\\/g, '/').replace(/\/+$/, '')
  const segments = normalizedBase.split('/')
  const relParts = decoded.replace(/\\/g, '/').split('/')
  for (const part of relParts) {
    if (!part || part === '.') continue
    if (part === '..') {
      if (segments.length > 1) segments.pop()
    } else {
      segments.push(part)
    }
  }
  return segments.join('\\')
}

export const App: React.FC = () => {
  const filePath = useAppStore((s) => s.filePath)
  const fileName = useAppStore((s) => s.fileName)
  const markdown = useAppStore((s) => s.markdown)
  const docLoadToken = useAppStore((s) => s.docLoadToken)
  const isDirty = useAppStore((s) => s.isDirty)
  const externalChanged = useAppStore((s) => s.externalChanged)
  const mode = useAppStore((s) => s.mode)
  const prefs = useAppStore((s) => s.prefs)
  const customThemes = useAppStore((s) => s.customThemes)
  const printLightOverride = useAppStore((s) => s.printLightOverride)
  const toast = useAppStore((s) => s.toast)

  const setPrefs = useAppStore((s) => s.setPrefs)
  const patchPrefs = useAppStore((s) => s.patchPrefs)
  const setCustomThemes = useAppStore((s) => s.setCustomThemes)
  const setIsMaximized = useAppStore((s) => s.setIsMaximized)
  const setMode = useAppStore((s) => s.setMode)
  const setFindOpen = useAppStore((s) => s.setFindOpen)
  const setQuickOpenOpen = useAppStore((s) => s.setQuickOpenOpen)
  const setSidebarTab = useAppStore((s) => s.setSidebarTab)
  const setSettingsOpen = useAppStore((s) => s.setSettingsOpen)
  const setPdfDialogOpen = useAppStore((s) => s.setPdfDialogOpen)
  const setPrintingState = useAppStore((s) => s.setPrintingState)
  const showToast = useAppStore((s) => s.showToast)
  const openInTab = useAppStore((s) => s.openInTab)
  const createNewTab = useAppStore((s) => s.createNewTab)
  const switchTab = useAppStore((s) => s.switchTab)
  const closeTab = useAppStore((s) => s.closeTab)
  const updateMarkdownFromEditor = useAppStore((s) => s.updateMarkdownFromEditor)
  const markSaved = useAppStore((s) => s.markSaved)
  const setExternalChanged = useAppStore((s) => s.setExternalChanged)
  const workspaces = useAppStore((s) => s.workspaces)
  const setWorkspaces = useAppStore((s) => s.setWorkspaces)
  const upsertWorkspace = useAppStore((s) => s.upsertWorkspace)
  const removeWorkspace = useAppStore((s) => s.removeWorkspace)

  const scrollContainerRef = useRef<HTMLDivElement>(null)
  const wysiwygRef = useRef<WysiwygHandle>(null)
  const excalidrawRef = useRef<ExcalidrawHandle>(null)
  const sourceRef = useRef<SourceEditorHandle>(null)
  const autoSaveTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const [editorCtxMenu, setEditorCtxMenu] = useState<EditorContextMenuState | null>(null)
  const [historyFilePath, setHistoryFilePath] = useState<string | null>(null)
  const [cloudRefreshToken, setCloudRefreshToken] = useState(0)
  const [cloudConflict, setCloudConflict] = useState<CloudConflictInfo | null>(null)
  const [cloudBusy, setCloudBusy] = useState(false)
  const pendingCloudActionRef = useRef<
    | { kind: 'upload'; profileId: string; localFilePath: string }
    | { kind: 'download'; profileId: string; remoteFileName: string; targetDir: string }
    | null
  >(null)

  const getLatestMarkdown = useCallback((): string => {
    const state = useAppStore.getState()
    if (state.mode === 'wysiwyg') {
      if (isExcalidrawDocument(state.filePath, state.markdown) && excalidrawRef.current) {
        return excalidrawRef.current.getMarkdownNow()
      }
      if (wysiwygRef.current) {
        return wysiwygRef.current.getMarkdownNow()
      }
    }
    return state.markdown
  }, [])

  const refreshCustomThemes = useCallback(async () => {
    try {
      const themes = await window.mdsr.listCustomThemes()
      setCustomThemes(themes)
    } catch {
      // ignore
    }
  }, [setCustomThemes])

  const loadWorkspaceFolder = useCallback(
    async (folderPath: string, options?: { switchToFilesTab?: boolean; silent?: boolean }) => {
      const switchToFilesTab = options?.switchToFilesTab ?? true
      try {
        const tree = await window.mdsr.readDirectory(folderPath)
        upsertWorkspace(folderPath, tree)
        const nextFolders = useAppStore.getState().workspaces.map((w) => w.path)
        await patchPrefs({
          ...(switchToFilesTab ? { sidebarVisible: true, sidebarTab: 'files' } : {}),
          workspaceFolders: nextFolders,
          lastWorkspaceFolder: folderPath
        })
      } catch (err) {
        if (!options?.silent) {
          showToast(`无法打开文件夹：${err instanceof Error ? err.message : String(err)}`)
        }
      }
    },
    [patchPrefs, showToast, upsertWorkspace]
  )

  const ensureFileDirInWorkspaces = useCallback(
    async (targetFilePath: string) => {
      const targetKey = normalizePathForCompare(targetFilePath)
      const currentWorkspaces = useAppStore.getState().workspaces
      const coveringWs = currentWorkspaces.find((w) => isPathInsideDir(targetFilePath, w.path))

      if (coveringWs) {
        if (treeContainsFile(coveringWs.tree, targetKey)) return
        // 先刷新一次覆盖它的工作区，确保新复制/新建的文件出现在树中
        try {
          const freshTree = await window.mdsr.readDirectory(coveringWs.path)
          upsertWorkspace(coveringWs.path, freshTree)
          if (treeContainsFile(freshTree, targetKey)) return
        } catch {
          // 刷新失败则回退挂载父目录
        }
      }

      // 未被任何工作区覆盖，或位于被忽略的隐藏子目录/超深子目录中时，直接挂载父目录
      const parentDir = getParentDir(targetFilePath)
      if (!parentDir) return
      await loadWorkspaceFolder(parentDir, { switchToFilesTab: false, silent: true })
    },
    [loadWorkspaceFolder, upsertWorkspace]
  )

  const removeWorkspaceFolder = useCallback(
    async (folderPath: string) => {
      removeWorkspace(folderPath)
      const nextFolders = useAppStore.getState().workspaces.map((w) => w.path)
      await patchPrefs({
        workspaceFolders: nextFolders,
        lastWorkspaceFolder: nextFolders[nextFolders.length - 1] ?? null
      })
    },
    [patchPrefs, removeWorkspace]
  )

  const refreshWorkspace = useCallback(
    async (targetFolder?: string) => {
      const list = useAppStore.getState().workspaces
      if (list.length === 0) return
      const targets = targetFolder
        ? list.filter(
            (w) => normalizePathForCompare(w.path) === normalizePathForCompare(targetFolder)
          )
        : list
      await Promise.all(
        targets.map(async (w) => {
          try {
            const tree = await window.mdsr.readDirectory(w.path)
            upsertWorkspace(w.path, tree)
          } catch {
            // ignore
          }
        })
      )
    },
    [upsertWorkspace]
  )

  const saveTabById = useCallback(
    async (
      targetTabId: string,
      forceSaveAs = false,
      saveReason: 'manual-save' | 'auto-save' = 'auto-save'
    ): Promise<boolean> => {
      const state = useAppStore.getState()
      const targetTab = state.tabs.find((t) => t.id === targetTabId)
      if (!targetTab) return true

      const isActive = targetTab.id === state.activeTabId
      const content = isActive ? getLatestMarkdown() : targetTab.markdown

      if (!forceSaveAs && targetTab.filePath) {
        try {
          await window.mdsr.saveFile(targetTab.filePath, content, saveReason)
          markSaved(targetTab.filePath, targetTab.fileName, targetTab.id)
          return true
        } catch (err) {
          showToast(`保存失败：${err instanceof Error ? err.message : String(err)}`)
          return false
        }
      }

      const defaultName = targetTab.fileName.endsWith('.md')
        ? targetTab.fileName
        : `${targetTab.fileName}.md`
      const saved = await window.mdsr.saveFileAsDialog(defaultName, content)
      if (!saved) return false
      markSaved(saved.filePath, saved.name, targetTab.id)
      void window.mdsr.historyCreate(saved.filePath, content, 'manual-save').catch(() => {})
      if (useAppStore.getState().activeTabId === targetTab.id) {
        void window.mdsr.watchFile(saved.filePath)
        await patchPrefs({ lastOpenFile: saved.filePath })
      }
      await ensureFileDirInWorkspaces(saved.filePath)
      void refreshWorkspace()
      showToast(`已保存：${saved.name}`)
      return true
    },
    [
      ensureFileDirInWorkspaces,
      getLatestMarkdown,
      markSaved,
      patchPrefs,
      refreshWorkspace,
      showToast
    ]
  )

  const saveCurrentDocument = useCallback(
    async (
      forceSaveAs = false,
      saveReason: 'manual-save' | 'auto-save' = 'auto-save'
    ): Promise<boolean> => {
      return saveTabById(useAppStore.getState().activeTabId, forceSaveAs, saveReason)
    },
    [saveTabById]
  )

  const confirmBeforeDiscardTab = useCallback(
    async (targetTabId: string): Promise<boolean> => {
      const state = useAppStore.getState()
      const target = state.tabs.find((t) => t.id === targetTabId)
      if (!target || !target.isDirty) return true

      // If auto-save is on and doc already has a path, flush that exact tab directly without touching other tabs
      if (state.prefs.autoSave && target.filePath) {
        return saveTabById(target.id, false)
      }

      const choice = await window.mdsr.confirmUnsavedDialog(target.fileName)
      if (choice === 'cancel') return false
      if (choice === 'save') return saveTabById(target.id, false)
      return true
    },
    [saveTabById]
  )

  const flushActiveTabAutoSave = useCallback(() => {
    const state = useAppStore.getState()
    if (!state.prefs.autoSave || !state.filePath || !state.isDirty) return
    void saveTabById(state.activeTabId, false)
  }, [saveTabById])

  const persistTabsMeta = useCallback(() => {
    const s = useAppStore.getState()
    const tabPaths = s.tabs.map((t) => t.filePath).filter((p): p is string => Boolean(p))
    void patchPrefs({
      lastOpenTabs: tabPaths,
      lastOpenFile: s.filePath
    })
  }, [patchPrefs])

  const restoreScrollTop = useCallback((scrollTop: number) => {
    requestAnimationFrame(() => {
      if (scrollContainerRef.current) {
        scrollContainerRef.current.scrollTop = scrollTop
      }
    })
  }, [])

  const syncWatcherForPath = useCallback((targetPath: string | null) => {
    if (targetPath) {
      void window.mdsr.watchFile(targetPath)
    } else {
      void window.mdsr.unwatchFile()
    }
  }, [])

  const openDocumentByPath = useCallback(
    async (targetPath: string, forceReload = false) => {
      const state = useAppStore.getState()
      const targetKey = normalizePathForCompare(targetPath)
      const existing = state.tabs.find(
        (t) => t.filePath && normalizePathForCompare(t.filePath) === targetKey
      )

      if (existing && !forceReload) {
        const switched = switchTab(
          existing.id,
          getLatestMarkdown(),
          scrollContainerRef.current?.scrollTop ?? 0
        )
        if (switched) {
          syncWatcherForPath(switched.filePath)
          restoreScrollTop(switched.scrollTop)
          persistTabsMeta()
          if (switched.filePath) {
            await ensureFileDirInWorkspaces(switched.filePath)
          }
        }
        return
      }

      try {
        const doc = await window.mdsr.readFile(targetPath)
        const opened = openInTab({
          filePath: doc.filePath,
          name: doc.name,
          content: doc.content,
          currentMarkdown: getLatestMarkdown(),
          currentScrollTop: scrollContainerRef.current?.scrollTop ?? 0,
          forceReload
        })
        syncWatcherForPath(opened.filePath)
        restoreScrollTop(opened.scrollTop)
        persistTabsMeta()
        await ensureFileDirInWorkspaces(doc.filePath)
      } catch (err) {
        showToast(`打开文件失败：${err instanceof Error ? err.message : String(err)}`)
      }
    },
    [
      ensureFileDirInWorkspaces,
      getLatestMarkdown,
      openInTab,
      persistTabsMeta,
      restoreScrollTop,
      showToast,
      switchTab,
      syncWatcherForPath
    ]
  )

  const handleNewFile = useCallback(async () => {
    createNewTab(getLatestMarkdown(), scrollContainerRef.current?.scrollTop ?? 0)
    syncWatcherForPath(null)
    restoreScrollTop(0)
    persistTabsMeta()
  }, [createNewTab, getLatestMarkdown, persistTabsMeta, restoreScrollTop, syncWatcherForPath])

  const handleSelectTab = useCallback(
    (tabId: string) => {
      if (tabId === useAppStore.getState().activeTabId) return
      flushActiveTabAutoSave()
      const switched = switchTab(
        tabId,
        getLatestMarkdown(),
        scrollContainerRef.current?.scrollTop ?? 0
      )
      if (!switched) return
      syncWatcherForPath(switched.filePath)
      restoreScrollTop(switched.scrollTop)
      persistTabsMeta()
    },
    [
      flushActiveTabAutoSave,
      getLatestMarkdown,
      persistTabsMeta,
      restoreScrollTop,
      switchTab,
      syncWatcherForPath
    ]
  )

  const handleCloseTab = useCallback(
    async (tabId: string) => {
      const state = useAppStore.getState()
      const target = state.tabs.find((t) => t.id === tabId)
      if (!target) return

      if (target.isDirty) {
        const ok = await confirmBeforeDiscardTab(tabId)
        if (!ok) return
      }

      const nextActive = closeTab(tabId)
      syncWatcherForPath(nextActive.filePath)
      restoreScrollTop(nextActive.scrollTop)
      persistTabsMeta()
    },
    [
      closeTab,
      confirmBeforeDiscardTab,
      persistTabsMeta,
      restoreScrollTop,
      syncWatcherForPath
    ]
  )

  const confirmAllTabsBeforeWindowClose = useCallback(async (): Promise<boolean> => {
    const dirtyIds = useAppStore
      .getState()
      .tabs.filter((t) => t.isDirty)
      .map((t) => t.id)

    for (const id of dirtyIds) {
      const ok = await confirmBeforeDiscardTab(id)
      if (!ok) return false
    }
    return true
  }, [confirmBeforeDiscardTab])

  const handleOpenFileDialog = useCallback(async () => {
    const doc = await window.mdsr.openFileDialog()
    if (!doc) return
    const opened = openInTab({
      filePath: doc.filePath,
      name: doc.name,
      content: doc.content,
      currentMarkdown: getLatestMarkdown(),
      currentScrollTop: scrollContainerRef.current?.scrollTop ?? 0
    })
    syncWatcherForPath(opened.filePath)
    restoreScrollTop(opened.scrollTop)
    persistTabsMeta()
    await ensureFileDirInWorkspaces(doc.filePath)
  }, [
    ensureFileDirInWorkspaces,
    getLatestMarkdown,
    openInTab,
    persistTabsMeta,
    restoreScrollTop,
    syncWatcherForPath
  ])

  const handleOpenLocalLink = useCallback(
    async (relativeHref: string, anchor?: string) => {
      const currentPath = useAppStore.getState().filePath
      const resolved = resolveRelativeLocalPath(currentPath, relativeHref)
      if (!resolved) {
        showToast(`无法解析相对路径：${relativeHref}`)
        return
      }
      const targetPath = isMarkdownPath(resolved) ? resolved : `${resolved}.md`
      await openDocumentByPath(targetPath)
      if (anchor) {
        setTimeout(() => {
          wysiwygRef.current?.scrollToHeadingAnchor(anchor)
        }, 80)
      }
    },
    [openDocumentByPath, showToast]
  )

  const handleOpenLinkHref = useCallback(
    (href: string) => {
      const trimmed = href.trim()
      if (!trimmed) return
      if (trimmed.startsWith('#')) {
        wysiwygRef.current?.scrollToHeadingAnchor(trimmed)
      } else if (/^(https?:|mailto:|tel:)/i.test(trimmed)) {
        void window.mdsr.openExternalUrl(trimmed)
      } else {
        const hashIdx = trimmed.indexOf('#')
        const filePart = hashIdx >= 0 ? trimmed.slice(0, hashIdx) : trimmed
        const anchorPart = hashIdx >= 0 ? trimmed.slice(hashIdx + 1) : undefined
        void handleOpenLocalLink(filePart, anchorPart)
      }
    },
    [handleOpenLocalLink]
  )

  const handleOpenSearchMatch = useCallback(
    async (targetPath: string, query: string, caseSensitive: boolean) => {
      await openDocumentByPath(targetPath)
      setTimeout(() => {
        if (useAppStore.getState().mode === 'wysiwyg') {
          wysiwygRef.current?.searchUpdate(query, caseSensitive, false)
        } else {
          sourceRef.current?.searchUpdate(query, caseSensitive, false)
        }
      }, 90)
    },
    [openDocumentByPath]
  )

  const handleOpenFolderDialog = useCallback(async () => {
    const folder = await window.mdsr.openFolderDialog()
    if (!folder) return
    await loadWorkspaceFolder(folder)
  }, [loadWorkspaceFolder])

  const handleToggleSourceMode = useCallback(() => {
    const state = useAppStore.getState()
    if (state.mode === 'wysiwyg') {
      const latest = wysiwygRef.current?.getMarkdownNow() ?? state.markdown
      useAppStore.setState({ markdown: latest, mode: 'source' })
    } else {
      useAppStore.setState((s) => ({
        mode: 'wysiwyg',
        docLoadToken: s.docLoadToken + 1
      }))
    }
  }, [])

  // Initial bootstrap
  useEffect(() => {
    let mounted = true
    const init = async () => {
      const [loadedPrefs, maxState, launchFile] = await Promise.all([
        window.mdsr.getPreferences(),
        window.mdsr.isMaximized(),
        window.mdsr.getLaunchFilePath()
      ])
      if (!mounted) return
      setPrefs(loadedPrefs)
      setIsMaximized(maxState)
      await refreshCustomThemes()

      // 恢复上次打开的多目录工作区（兼容旧版单目录 lastWorkspaceFolder）
      const savedFolders =
        loadedPrefs.workspaceFolders.length > 0
          ? loadedPrefs.workspaceFolders
          : loadedPrefs.lastWorkspaceFolder
            ? [loadedPrefs.lastWorkspaceFolder]
            : loadedPrefs.recentFolders[0]
              ? [loadedPrefs.recentFolders[0]]
              : []

      if (savedFolders.length > 0) {
        const results = await Promise.all(
          savedFolders.map(async (folder) => {
            try {
              const tree = await window.mdsr.readDirectory(folder)
              return { path: folder, tree }
            } catch {
              return null
            }
          })
        )
        const validWorkspaces = results.filter(
          (item): item is { path: string; tree: Awaited<ReturnType<typeof window.mdsr.readDirectory>> } =>
            item !== null
        )
        if (mounted) {
          setWorkspaces(validWorkspaces)
          if (validWorkspaces.length !== savedFolders.length) {
            void patchPrefs({
              workspaceFolders: validWorkspaces.map((w) => w.path),
              lastWorkspaceFolder: validWorkspaces[validWorkspaces.length - 1]?.path ?? null
            })
          }
        }
      }

      // 恢复上次打开的多标签页（若为空则回退恢复 lastOpenFile）
      const tabsToRestore =
        loadedPrefs.lastOpenTabs.length > 0
          ? loadedPrefs.lastOpenTabs
          : loadedPrefs.lastOpenFile
            ? [loadedPrefs.lastOpenFile]
            : []

      const restoredValidPaths: string[] = []
      for (const tabPath of tabsToRestore) {
        if (!mounted) break
        try {
          const doc = await window.mdsr.readFile(tabPath)
          if (!mounted) break
          openInTab({
            filePath: doc.filePath,
            name: doc.name,
            content: doc.content
          })
          restoredValidPaths.push(doc.filePath)
        } catch {
          // 跳过已删除的历史标签
        }
      }

      if (launchFile) {
        await openDocumentByPath(launchFile, true)
      } else if (loadedPrefs.lastOpenFile && restoredValidPaths.length > 0) {
        const lastKey = normalizePathForCompare(loadedPrefs.lastOpenFile)
        const targetTab = useAppStore
          .getState()
          .tabs.find((t) => t.filePath && normalizePathForCompare(t.filePath) === lastKey)
        if (targetTab) {
          switchTab(targetTab.id)
          syncWatcherForPath(targetTab.filePath)
        }
      } else if (restoredValidPaths.length > 0) {
        syncWatcherForPath(useAppStore.getState().filePath)
      }

      if (mounted && restoredValidPaths.length !== tabsToRestore.length) {
        persistTabsMeta()
      }
    }
    void init()

    const unsubWin = window.mdsr.onWindowStateChange((v) => setIsMaximized(v))
    const unsubThemes = window.mdsr.onThemesUpdated(() => void refreshCustomThemes())
    const unsubWsTree = window.mdsr.onWorkspaceTreeChanged(() => void refreshWorkspace())
    const unsubExtChange = window.mdsr.onExternalFileChange((changedPath) => {
      setExternalChanged(true, changedPath)
    })
    const unsubClose = window.mdsr.onRequestClose(async () => {
      const ok = await confirmAllTabsBeforeWindowClose()
      if (ok) {
        await window.mdsr.forceClose()
      }
    })

    return () => {
      mounted = false
      unsubWin()
      unsubThemes()
      unsubWsTree()
      unsubExtChange()
      unsubClose()
    }
  }, [
    confirmAllTabsBeforeWindowClose,
    openDocumentByPath,
    openInTab,
    patchPrefs,
    persistTabsMeta,
    refreshCustomThemes,
    refreshWorkspace,
    setExternalChanged,
    setIsMaximized,
    setPrefs,
    setWorkspaces,
    switchTab,
    syncWatcherForPath
  ])

  // 当工作区目录列表变化时，同步主进程实时目录监听
  useEffect(() => {
    const folders = workspaces.map((w) => w.path)
    void window.mdsr.watchWorkspaces(folders)
  }, [workspaces])

  // Sync window title
  useEffect(() => {
    const title = `${fileName}${isDirty ? ' *' : ''} - MD-SR`
    document.title = title
    void window.mdsr.setWindowTitle(title)
  }, [fileName, isDirty])

  // Apply built-in or custom CSS theme
  useEffect(() => {
    const root = document.documentElement
    const activeThemeId = printLightOverride ? 'github' : prefs.theme
    const builtin = BUILTIN_THEMES.find((t) => t.id === activeThemeId)

    let styleEl = document.getElementById(CUSTOM_THEME_STYLE_ID) as HTMLStyleElement | null
    if (builtin) {
      root.setAttribute('data-theme', builtin.id)
      if (styleEl) styleEl.textContent = ''
    } else {
      const custom = customThemes.find((t) => t.id === activeThemeId)
      root.setAttribute('data-theme', custom?.isDark ? 'night' : 'github')
      if (!styleEl) {
        styleEl = document.createElement('style')
        styleEl.id = CUSTOM_THEME_STYLE_ID
        document.head.appendChild(styleEl)
      }
      styleEl.textContent = custom?.css ?? ''
    }

    root.style.setProperty('--editor-font-size', `${prefs.fontSize}px`)
    root.style.setProperty(
      '--editor-max-width',
      prefs.editorMaxWidth > 0 ? `${prefs.editorMaxWidth}px` : 'none'
    )
  }, [prefs.theme, prefs.fontSize, prefs.editorMaxWidth, customThemes, printLightOverride])

  // Smart debounced auto-save for existing files
  useEffect(() => {
    if (autoSaveTimerRef.current) {
      clearTimeout(autoSaveTimerRef.current)
      autoSaveTimerRef.current = null
    }
    if (!prefs.autoSave || !filePath || !isDirty) return

    autoSaveTimerRef.current = setTimeout(() => {
      void saveCurrentDocument(false)
    }, prefs.autoSaveDelayMs)

    return () => {
      if (autoSaveTimerRef.current) clearTimeout(autoSaveTimerRef.current)
    }
  }, [markdown, isDirty, filePath, prefs.autoSave, prefs.autoSaveDelayMs, saveCurrentDocument])

  // Global keyboard shortcuts (Typora-compatible)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const ctrl = e.ctrlKey || e.metaKey
      const key = e.key.toLowerCase()

      if (e.key === 'F8') {
        e.preventDefault()
        void patchPrefs({ focusMode: !useAppStore.getState().prefs.focusMode })
        return
      }
      if (e.key === 'F9') {
        e.preventDefault()
        void patchPrefs({ typewriterMode: !useAppStore.getState().prefs.typewriterMode })
        return
      }

      if (!ctrl) return

      if (key === 's' && !e.shiftKey) {
        e.preventDefault()
        void saveCurrentDocument(false, 'manual-save').then((ok) => {
          if (ok) showToast('已保存')
        })
      } else if (key === 's' && e.shiftKey) {
        e.preventDefault()
        void saveCurrentDocument(true, 'manual-save')
      } else if (key === 'h' && e.altKey && !e.shiftKey) {
        e.preventDefault()
        const fp = useAppStore.getState().filePath
        if (fp) setHistoryFilePath(fp)
        else showToast('请先保存文档到本地后再查看历史版本')
      } else if (key === 'o' && !e.shiftKey) {
        e.preventDefault()
        void handleOpenFileDialog()
      } else if (key === 'o' && e.shiftKey) {
        e.preventDefault()
        void handleOpenFolderDialog()
      } else if (key === 'n' && !e.shiftKey) {
        e.preventDefault()
        void handleNewFile()
      } else if (key === 'n' && e.shiftKey) {
        e.preventDefault()
        void window.mdsr.openNewWindow()
      } else if (key === '/') {
        e.preventDefault()
        handleToggleSourceMode()
      } else if (key === 'l' && e.shiftKey) {
        e.preventDefault()
        void patchPrefs({ sidebarVisible: !useAppStore.getState().prefs.sidebarVisible })
      } else if (key === 'f' && !e.shiftKey) {
        e.preventDefault()
        setFindOpen(true, false)
      } else if (key === 'f' && e.shiftKey) {
        e.preventDefault()
        setSidebarTab('search')
      } else if (key === 'p' && !e.shiftKey) {
        e.preventDefault()
        setQuickOpenOpen(true)
      } else if (key === 'w' && !e.shiftKey) {
        e.preventDefault()
        void handleCloseTab(useAppStore.getState().activeTabId)
      } else if (e.key === 'Tab') {
        e.preventDefault()
        const s = useAppStore.getState()
        if (s.tabs.length > 1) {
          const idx = s.tabs.findIndex((t) => t.id === s.activeTabId)
          const delta = e.shiftKey ? -1 : 1
          const next = s.tabs[(idx + delta + s.tabs.length) % s.tabs.length]
          if (next) handleSelectTab(next.id)
        }
      } else if (key === 'h' && !e.shiftKey) {
        e.preventDefault()
        setFindOpen(true, true)
      } else if (key === ',') {
        e.preventDefault()
        setSettingsOpen(true)
      } else if (key === 'e' && e.shiftKey) {
        e.preventDefault()
        setPdfDialogOpen(true)
      } else if (useAppStore.getState().mode === 'wysiwyg') {
        if (!e.shiftKey && key >= '1' && key <= '6') {
          e.preventDefault()
          wysiwygRef.current?.execCommand(`heading-${key}` as EditorFormatCommand)
        } else if (!e.shiftKey && key === '0') {
          e.preventDefault()
          wysiwygRef.current?.execCommand('paragraph')
        } else if (!e.shiftKey && key === 'k') {
          e.preventDefault()
          wysiwygRef.current?.execCommand('link')
        } else if (e.shiftKey && key === 'k') {
          e.preventDefault()
          wysiwygRef.current?.execCommand('codeBlock')
        } else if (e.shiftKey && key === 'm') {
          e.preventDefault()
          wysiwygRef.current?.execCommand('mathBlock')
        } else if (e.shiftKey && key === 'q') {
          e.preventDefault()
          wysiwygRef.current?.execCommand('blockquote')
        } else if (!e.shiftKey && key === 't') {
          e.preventDefault()
          wysiwygRef.current?.execCommand('table')
        } else if (e.shiftKey && key === '`') {
          e.preventDefault()
          wysiwygRef.current?.execCommand('code')
        }
      }
    }

    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [
    handleCloseTab,
    handleNewFile,
    handleOpenFileDialog,
    handleOpenFolderDialog,
    handleSelectTab,
    handleToggleSourceMode,
    patchPrefs,
    saveCurrentDocument,
    setFindOpen,
    setPdfDialogOpen,
    setQuickOpenOpen,
    setSettingsOpen,
    setSidebarTab,
    showToast
  ])

  // Drag & Drop .md file or folder onto window
  const handleWindowDragOver = (e: React.DragEvent) => {
    if (e.dataTransfer.types.includes('Files')) {
      e.preventDefault()
    }
  }

  const handleWindowDrop = async (e: React.DragEvent) => {
    const files = Array.from(e.dataTransfer.files)
    if (files.length === 0) return
    // Let editor handle images
    if (files.every((f) => f.type.startsWith('image/'))) return

    e.preventDefault()
    const first = files[0]
    let droppedPath = ''
    try {
      droppedPath = window.mdsr.getPathForFile(first)
    } catch {
      return
    }
    if (!droppedPath) return

    if (isMarkdownPath(droppedPath)) {
      await openDocumentByPath(droppedPath)
    } else if (!first.type) {
      // Likely a folder dropped onto window
      await loadWorkspaceFolder(droppedPath)
    }
  }

  const handleExecFormat = useCallback((cmd: EditorFormatCommand) => {
    if (useAppStore.getState().mode === 'wysiwyg') {
      wysiwygRef.current?.execCommand(cmd)
    }
  }, [])

  const handleInsertText = useCallback((text: string) => {
    if (useAppStore.getState().mode === 'wysiwyg') {
      wysiwygRef.current?.insertText(text)
    } else {
      sourceRef.current?.insertText(text)
    }
  }, [])

  const handleCopyMarkdown = useCallback(async () => {
    try {
      const md = getLatestMarkdown()
      await navigator.clipboard.writeText(md)
      showToast('已复制全文 Markdown 到剪贴板')
    } catch {
      showToast('复制失败')
    }
  }, [getLatestMarkdown, showToast])

  const handleScrollDocument = useCallback((where: 'top' | 'bottom') => {
    const el = scrollContainerRef.current
    if (!el) return
    el.scrollTo({
      top: where === 'top' ? 0 : el.scrollHeight,
      behavior: 'smooth'
    })
  }, [])

  const handleMoveOutlineSection = useCallback(
    (source: OutlineItem, target: OutlineItem, position: DropPosition) => {
      const moved = wysiwygRef.current?.moveSection(source, target, position)
      if (moved) {
        showToast('已重排章节（Ctrl+Z 可撤销）')
      }
    },
    [showToast]
  )

  // Search handlers unified across WYSIWYG and Source modes
  const handleSearchChange = useCallback(
    (query: string, caseSensitive: boolean, useRegex: boolean) => {
      if (useAppStore.getState().mode === 'wysiwyg') {
        return wysiwygRef.current?.searchUpdate(query, caseSensitive, useRegex) ?? { count: 0, active: 0 }
      }
      return sourceRef.current?.searchUpdate(query, caseSensitive, useRegex) ?? { count: 0, active: 0 }
    },
    []
  )

  const handleSearchStep = useCallback((delta: 1 | -1) => {
    if (useAppStore.getState().mode === 'wysiwyg') {
      return wysiwygRef.current?.searchStep(delta) ?? { count: 0, active: 0 }
    }
    return sourceRef.current?.searchStep(delta) ?? { count: 0, active: 0 }
  }, [])

  const handleReplaceOne = useCallback((replacement: string) => {
    if (useAppStore.getState().mode === 'wysiwyg') {
      return wysiwygRef.current?.replaceCurrent(replacement) ?? { count: 0, active: 0 }
    }
    return sourceRef.current?.replaceCurrent(replacement) ?? { count: 0, active: 0 }
  }, [])

  const handleReplaceAll = useCallback(
    (query: string, replacement: string, caseSensitive: boolean, useRegex: boolean) => {
      if (useAppStore.getState().mode === 'wysiwyg') {
        return wysiwygRef.current?.replaceAll(query, replacement, caseSensitive, useRegex) ?? 0
      }
      return sourceRef.current?.replaceAll(query, replacement, caseSensitive, useRegex) ?? 0
    },
    []
  )

  const handleClearSearch = useCallback(() => {
    wysiwygRef.current?.clearSearch()
    sourceRef.current?.clearSearch()
  }, [])

  // ============================================================
  // Third-party single-file cloud sync handlers
  // ============================================================

  const performCloudUpload = useCallback(
    async (
      profileId: string,
      localFilePath: string,
      strategy: 'ask' | 'overwrite' | 'rename'
    ) => {
      setCloudBusy(true)
      try {
        // Flush active tab changes before uploading that file
        const state = useAppStore.getState()
        const matchingTab = state.tabs.find(
          (t) =>
            t.filePath &&
            normalizePathForCompare(t.filePath) === normalizePathForCompare(localFilePath)
        )
        if (matchingTab && matchingTab.isDirty) {
          await saveTabById(matchingTab.id, false)
        }

        const res = await window.mdsr.cloudUploadFile(profileId, localFilePath, strategy)
        if (res.status === 'conflict') {
          pendingCloudActionRef.current = { kind: 'upload', profileId, localFilePath }
          setCloudConflict({
            direction: 'upload',
            fileName: res.remoteName || localFilePath.split(/[\\/]/).pop() || '',
            suggestedRename: res.suggestedRename || ''
          })
          return
        }

        setCloudConflict(null)
        pendingCloudActionRef.current = null
        if (res.status === 'uploaded') {
          setCloudRefreshToken((n) => n + 1)
          const assetTip =
            res.uploadedAssetsCount && res.uploadedAssetsCount > 0
              ? `（含 ${res.uploadedAssetsCount} 张图片）`
              : ''
          const skipTip =
            res.skippedAssets && res.skippedAssets.length > 0
              ? `，跳过 ${res.skippedAssets.length} 个缺失/超限资源`
              : ''
          showToast(`已上传至云端：${res.remoteName}${assetTip}${skipTip}`)
        }
      } catch (err) {
        setCloudConflict(null)
        pendingCloudActionRef.current = null
        showToast(`上传失败：${err instanceof Error ? err.message : String(err)}`)
      } finally {
        setCloudBusy(false)
      }
    },
    [saveTabById, showToast]
  )

  const handleUploadFileToCloud = useCallback(
    async (localFilePath: string) => {
      try {
        const profilesState = await window.mdsr.cloudGetProfiles()
        if (!profilesState.activeProfileId) {
          setSidebarTab('cloud')
          showToast('请先在左侧「云同步」面板添加第三方账号')
          return
        }
        await performCloudUpload(profilesState.activeProfileId, localFilePath, 'ask')
      } catch (err) {
        showToast(`上传失败：${err instanceof Error ? err.message : String(err)}`)
      }
    },
    [performCloudUpload, setSidebarTab, showToast]
  )

  const performCloudDownload = useCallback(
    async (
      profileId: string,
      remoteFileName: string,
      targetDir: string,
      strategy: 'ask' | 'overwrite' | 'rename'
    ) => {
      setCloudBusy(true)
      try {
        const res = await window.mdsr.cloudDownloadFile(
          profileId,
          remoteFileName,
          targetDir,
          strategy
        )
        if (res.status === 'conflict') {
          pendingCloudActionRef.current = {
            kind: 'download',
            profileId,
            remoteFileName,
            targetDir
          }
          setCloudConflict({
            direction: 'download',
            fileName: remoteFileName,
            suggestedRename: res.suggestedRename || remoteFileName
          })
          return
        }

        setCloudConflict(null)
        pendingCloudActionRef.current = null
        if (res.status === 'downloaded' && res.localPath) {
          await openDocumentByPath(res.localPath, true)
          await refreshWorkspace(targetDir)
          const assetTip =
            res.downloadedAssetsCount && res.downloadedAssetsCount > 0
              ? `（含 ${res.downloadedAssetsCount} 张图片）`
              : ''
          const skipTip =
            res.skippedAssets && res.skippedAssets.length > 0
              ? `，未找到 ${res.skippedAssets.length} 张云端图片`
              : ''
          showToast(
            `已下载到 ${res.localPath.split(/[\\/]/).pop()}${assetTip}${skipTip}`
          )
        }
      } catch (err) {
        setCloudConflict(null)
        pendingCloudActionRef.current = null
        showToast(`下载失败：${err instanceof Error ? err.message : String(err)}`)
      } finally {
        setCloudBusy(false)
      }
    },
    [openDocumentByPath, refreshWorkspace, showToast]
  )

  const resolveCloudConflict = useCallback(
    (strategy: 'overwrite' | 'rename') => {
      const action = pendingCloudActionRef.current
      if (!action) {
        setCloudConflict(null)
        return
      }
      if (action.kind === 'upload') {
        void performCloudUpload(action.profileId, action.localFilePath, strategy)
      } else {
        void performCloudDownload(
          action.profileId,
          action.remoteFileName,
          action.targetDir,
          strategy
        )
      }
    },
    [performCloudDownload, performCloudUpload]
  )

  const getCurrentLiveContent = useCallback(
    async (targetPath: string): Promise<string> => {
      const state = useAppStore.getState()
      const targetKey = normalizePathForCompare(targetPath)
      if (state.filePath && normalizePathForCompare(state.filePath) === targetKey) {
        return getLatestMarkdown()
      }
      const openTab = state.tabs.find(
        (t) => t.filePath && normalizePathForCompare(t.filePath) === targetKey
      )
      if (openTab) return openTab.markdown
      const doc = await window.mdsr.readFile(targetPath)
      return doc.content
    },
    [getLatestMarkdown]
  )

  const handleOpenHistoryForPath = useCallback(
    (targetPath: string | null) => {
      if (!targetPath) {
        showToast('请先保存文档到本地后再查看历史版本')
        return
      }
      setHistoryFilePath(targetPath)
    },
    [showToast]
  )

  // PDF Export flow (preserves theme, KaTeX, Mermaid)
  const handleExportPdf = useCallback(
    async (opts: { pageSize: 'A4' | 'Letter'; marginMm: number; keepDarkBackground: boolean }) => {
      const state = useAppStore.getState()
      const wasSource = state.mode === 'source'
      const activeTheme =
        BUILTIN_THEMES.find((t) => t.id === state.prefs.theme) ||
        state.customThemes.find((t) => t.id === state.prefs.theme)
      const needsLightOverride = Boolean(activeTheme?.isDark) && !opts.keepDarkBackground

      try {
        if (wasSource) {
          useAppStore.setState((s) => ({ mode: 'wysiwyg', docLoadToken: s.docLoadToken + 1 }))
        }
        setPrintingState(true, needsLightOverride)

        // Wait for fonts & lazy KaTeX/Mermaid SVG re-render settle
        if (document.fonts) {
          await document.fonts.ready
        }
        await new Promise((r) => setTimeout(r, wasSource ? 700 : 380))

        const result = await window.mdsr.exportPdf({
          pageSize: opts.pageSize,
          marginMm: opts.marginMm,
          keepDarkBackground: opts.keepDarkBackground,
          defaultFileName: state.fileName
        })

        if (result.saved && result.filePath) {
          showToast(`PDF 已导出：${result.filePath.split(/[\\/]/).pop()}`)
        }
      } catch (err) {
        showToast(`PDF 导出失败：${err instanceof Error ? err.message : String(err)}`)
      } finally {
        setPrintingState(false, false)
        if (wasSource) {
          setMode('source')
        }
      }
    },
    [setMode, setPrintingState, showToast]
  )

  return (
    <div
      className="mdsr-shell"
      onDragOver={handleWindowDragOver}
      onDrop={(e) => void handleWindowDrop(e)}
    >
      <TitleBar
        onNewFile={() => void handleNewFile()}
        onOpenFile={() => void handleOpenFileDialog()}
        onOpenFolder={() => void handleOpenFolderDialog()}
        onOpenRecentFile={(p) => void openDocumentByPath(p)}
        onOpenRecentFolder={(p) => void loadWorkspaceFolder(p)}
        onSave={() =>
          void saveCurrentDocument(false, 'manual-save').then((ok) => {
            if (ok) showToast('已保存')
          })
        }
        onSaveAs={() => void saveCurrentDocument(true, 'manual-save')}
        onOpenHistory={() => handleOpenHistoryForPath(useAppStore.getState().filePath)}
        onExecFormat={handleExecFormat}
        onToggleSourceMode={handleToggleSourceMode}
      />

      <div className="mdsr-body">
        <Sidebar
          onNewFile={() => void handleNewFile()}
          onOpenFilePath={(p) => void openDocumentByPath(p)}
          onOpenSearchMatch={(p, q, cs) => void handleOpenSearchMatch(p, q, cs)}
          onOpenFolder={() => void handleOpenFolderDialog()}
          onOpenFolderPath={(folder) => void loadWorkspaceFolder(folder)}
          onRefreshFolder={(folder) => void refreshWorkspace(folder)}
          onRemoveFolder={(folder) => void removeWorkspaceFolder(folder)}
          onSelectOutline={(pos) => wysiwygRef.current?.scrollToPos(pos)}
          onMoveOutlineSection={handleMoveOutlineSection}
          onScrollDocument={handleScrollDocument}
          onUploadFileToCloud={(p) => void handleUploadFileToCloud(p)}
          onOpenFileHistory={(p) => handleOpenHistoryForPath(p)}
          onRequestCloudDownload={(profileId, remoteName, targetDir) =>
            void performCloudDownload(profileId, remoteName, targetDir, 'ask')
          }
          cloudRefreshToken={cloudRefreshToken}
          onCloudProfilesChanged={() => setCloudRefreshToken((n) => n + 1)}
        />

        <main
          className="mdsr-main-pane"
          onContextMenu={(e) => {
            const rawTarget = e.target as Node | null
            const target = rawTarget instanceof Element ? rawTarget : rawTarget?.parentElement ?? null
            if (
              target?.closest(
                '.mdsr-findbar, .mdsr-link-dialog, .mdsr-slash-menu, .mdsr-tabbar, .mdsr-excalidraw-host'
              )
            ) {
              return
            }
            e.preventDefault()
            const linkHref = target?.closest('a')?.getAttribute('href')?.trim() || undefined
            const selectedText = window.getSelection()?.toString() || undefined
            setEditorCtxMenu({ x: e.clientX, y: e.clientY, linkHref, selectedText })
          }}
        >
          <TabBar
            onSelectTab={handleSelectTab}
            onCloseTab={(id) => void handleCloseTab(id)}
            onNewTab={() => void handleNewFile()}
          />
          {externalChanged && filePath && (
            <div className="mdsr-external-banner no-print">
              <span>当前文档在外部发生了修改，是否重新加载磁盘上的最新内容？</span>
              <div className="mdsr-external-banner-actions">
                <button
                  type="button"
                  className="mdsr-primary-btn"
                  onClick={() => void openDocumentByPath(filePath, true)}
                >
                  重新加载
                </button>
                <button
                  type="button"
                  className="mdsr-secondary-btn"
                  onClick={() => setExternalChanged(false)}
                >
                  忽略
                </button>
              </div>
            </div>
          )}

          <FindBar
            onSearchChange={handleSearchChange}
            onStep={handleSearchStep}
            onReplaceOne={handleReplaceOne}
            onReplaceAll={handleReplaceAll}
            onClear={handleClearSearch}
          />

          {mode === 'wysiwyg' ? (
            isExcalidrawDocument(filePath, markdown) ? (
              <Suspense
                fallback={
                  <div style={{ padding: 24, color: 'var(--text-muted)', fontSize: 13 }}>
                    正在加载 Excalidraw 画布...
                  </div>
                }
              >
                <ExcalidrawEditor
                  ref={excalidrawRef}
                  markdown={markdown}
                  docLoadToken={docLoadToken}
                  onRequestMarkdownSync={updateMarkdownFromEditor}
                  onSwitchToSource={handleToggleSourceMode}
                />
              </Suspense>
            ) : (
              <div className="mdsr-editor-scroll" ref={scrollContainerRef}>
                <div className="mdsr-editor-inner">
                  <WysiwygEditor
                    ref={wysiwygRef}
                    scrollContainerRef={scrollContainerRef}
                    onRequestMarkdownSync={updateMarkdownFromEditor}
                    onOpenLocalLink={(href, anchor) => void handleOpenLocalLink(href, anchor)}
                  />
                </div>
              </div>
            )
          ) : (
            <Suspense
              fallback={
                <div style={{ padding: 24, color: 'var(--text-muted)', fontSize: 13 }}>
                  正在加载源码编辑器...
                </div>
              }
            >
              <SourceEditor
                ref={sourceRef}
                value={markdown}
                onChange={updateMarkdownFromEditor}
              />
            </Suspense>
          )}
        </main>
      </div>

      <StatusBar onToggleSourceMode={handleToggleSourceMode} />

      <SettingsModal />
      <PdfExportModal onConfirmExport={handleExportPdf} />
      <QuickOpenModal onSelectFile={(p) => void openDocumentByPath(p)} />
      <CloudConflictModal
        conflict={cloudConflict}
        busy={cloudBusy}
        onOverwrite={() => resolveCloudConflict('overwrite')}
        onRename={() => resolveCloudConflict('rename')}
        onCancel={() => {
          setCloudConflict(null)
          pendingCloudActionRef.current = null
        }}
      />
      <HistoryModal
        filePath={historyFilePath}
        getCurrentLiveContent={getCurrentLiveContent}
        onClose={() => setHistoryFilePath(null)}
        onRestored={async (fp) => {
          await openDocumentByPath(fp, true)
          showToast('已恢复到所选历史版本（恢复前内容已自动备份）')
        }}
      />
      <EditorContextMenu
        menu={editorCtxMenu}
        onClose={() => setEditorCtxMenu(null)}
        onExecFormat={handleExecFormat}
        onInsertText={handleInsertText}
        onCopyMarkdown={() => void handleCopyMarkdown()}
        onOpenLink={handleOpenLinkHref}
        onToggleSourceMode={handleToggleSourceMode}
        onUploadCurrentToCloud={() => {
          const fp = useAppStore.getState().filePath
          if (fp) void handleUploadFileToCloud(fp)
        }}
        onOpenHistory={() => handleOpenHistoryForPath(useAppStore.getState().filePath)}
      />

      {toast && <div className="mdsr-toast no-print">{toast}</div>}
    </div>
  )
}
