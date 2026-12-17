import React, { useCallback, useEffect, useRef, useState } from 'react'
import { BUILTIN_THEMES } from '@shared/constants'
import type { OutlineItem } from '@shared/types'
import { useAppStore } from './stores/appStore'
import { TitleBar } from './components/TitleBar'
import { Sidebar } from './components/Sidebar'
import { StatusBar } from './components/StatusBar'
import { FindBar } from './components/FindBar'
import { SettingsModal } from './components/SettingsModal'
import { PdfExportModal } from './components/PdfExportModal'
import { EditorContextMenu } from './components/EditorContextMenu'
import { WysiwygEditor } from './editor/WysiwygEditor'
import { SourceEditor } from './editor/SourceEditor'
import type { EditorFormatCommand, SourceEditorHandle, WysiwygHandle } from './editor/editorTypes'
import type { DropPosition } from './editor/outlineMove'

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

export const App: React.FC = () => {
  const filePath = useAppStore((s) => s.filePath)
  const fileName = useAppStore((s) => s.fileName)
  const markdown = useAppStore((s) => s.markdown)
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
  const setSettingsOpen = useAppStore((s) => s.setSettingsOpen)
  const setPdfDialogOpen = useAppStore((s) => s.setPdfDialogOpen)
  const setPrintingState = useAppStore((s) => s.setPrintingState)
  const showToast = useAppStore((s) => s.showToast)
  const loadDocument = useAppStore((s) => s.loadDocument)
  const updateMarkdownFromEditor = useAppStore((s) => s.updateMarkdownFromEditor)
  const markSaved = useAppStore((s) => s.markSaved)
  const setExternalChanged = useAppStore((s) => s.setExternalChanged)
  const setWorkspaces = useAppStore((s) => s.setWorkspaces)
  const upsertWorkspace = useAppStore((s) => s.upsertWorkspace)
  const removeWorkspace = useAppStore((s) => s.removeWorkspace)

  const scrollContainerRef = useRef<HTMLDivElement>(null)
  const wysiwygRef = useRef<WysiwygHandle>(null)
  const sourceRef = useRef<SourceEditorHandle>(null)
  const autoSaveTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const [editorCtxMenu, setEditorCtxMenu] = useState<{ x: number; y: number } | null>(null)

  const getLatestMarkdown = useCallback((): string => {
    const state = useAppStore.getState()
    if (state.mode === 'wysiwyg' && wysiwygRef.current) {
      return wysiwygRef.current.getMarkdownNow()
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
      const currentWorkspaces = useAppStore.getState().workspaces
      const alreadyCovered = currentWorkspaces.some((w) => isPathInsideDir(targetFilePath, w.path))
      if (alreadyCovered) return
      const parentDir = getParentDir(targetFilePath)
      if (!parentDir) return
      await loadWorkspaceFolder(parentDir, { switchToFilesTab: false, silent: true })
    },
    [loadWorkspaceFolder]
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

  const saveCurrentDocument = useCallback(
    async (forceSaveAs = false): Promise<boolean> => {
      const state = useAppStore.getState()
      const content = getLatestMarkdown()

      if (!forceSaveAs && state.filePath) {
        try {
          await window.mdsr.saveFile(state.filePath, content)
          markSaved(state.filePath, state.fileName)
          return true
        } catch (err) {
          showToast(`保存失败：${err instanceof Error ? err.message : String(err)}`)
          return false
        }
      }

      const defaultName = state.fileName.endsWith('.md')
        ? state.fileName
        : `${state.fileName}.md`
      const saved = await window.mdsr.saveFileAsDialog(defaultName, content)
      if (!saved) return false
      markSaved(saved.filePath, saved.name)
      void window.mdsr.watchFile(saved.filePath)
      await patchPrefs({ lastOpenFile: saved.filePath })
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

  const confirmBeforeDiscard = useCallback(async (): Promise<boolean> => {
    const state = useAppStore.getState()
    if (!state.isDirty) return true

    // If auto-save is on and doc already has a path, flush immediately without nagging
    if (state.prefs.autoSave && state.filePath) {
      return saveCurrentDocument(false)
    }

    const choice = await window.mdsr.confirmUnsavedDialog(state.fileName)
    if (choice === 'cancel') return false
    if (choice === 'save') return saveCurrentDocument(false)
    return true
  }, [saveCurrentDocument])

  const openDocumentByPath = useCallback(
    async (targetPath: string, skipConfirm = false) => {
      if (!skipConfirm) {
        const ok = await confirmBeforeDiscard()
        if (!ok) return
      }
      try {
        const doc = await window.mdsr.readFile(targetPath)
        loadDocument({
          filePath: doc.filePath,
          name: doc.name,
          content: doc.content,
          isUntitled: false
        })
        void window.mdsr.watchFile(doc.filePath)
        await patchPrefs({ lastOpenFile: doc.filePath })
        await ensureFileDirInWorkspaces(doc.filePath)
      } catch (err) {
        showToast(`打开文件失败：${err instanceof Error ? err.message : String(err)}`)
      }
    },
    [confirmBeforeDiscard, ensureFileDirInWorkspaces, loadDocument, patchPrefs, showToast]
  )

  const handleNewFile = useCallback(async () => {
    const ok = await confirmBeforeDiscard()
    if (!ok) return
    void window.mdsr.unwatchFile()
    loadDocument({
      filePath: null,
      name: '未命名.md',
      content: '',
      isUntitled: true
    })
    void patchPrefs({ lastOpenFile: null })
  }, [confirmBeforeDiscard, loadDocument, patchPrefs])

  const handleOpenFileDialog = useCallback(async () => {
    const ok = await confirmBeforeDiscard()
    if (!ok) return
    const doc = await window.mdsr.openFileDialog()
    if (!doc) return
    loadDocument({
      filePath: doc.filePath,
      name: doc.name,
      content: doc.content,
      isUntitled: false
    })
    void window.mdsr.watchFile(doc.filePath)
    await patchPrefs({ lastOpenFile: doc.filePath })
    await ensureFileDirInWorkspaces(doc.filePath)
  }, [confirmBeforeDiscard, ensureFileDirInWorkspaces, loadDocument, patchPrefs])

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

      if (launchFile) {
        await openDocumentByPath(launchFile, true)
      } else if (loadedPrefs.lastOpenFile) {
        try {
          const doc = await window.mdsr.readFile(loadedPrefs.lastOpenFile)
          if (mounted) {
            loadDocument({
              filePath: doc.filePath,
              name: doc.name,
              content: doc.content,
              isUntitled: false
            })
            void window.mdsr.watchFile(doc.filePath)
            await ensureFileDirInWorkspaces(doc.filePath)
          }
        } catch {
          // 文件可能已被移除，静默回退到默认页面
          void patchPrefs({ lastOpenFile: null })
        }
      }
    }
    void init()

    const unsubWin = window.mdsr.onWindowStateChange((v) => setIsMaximized(v))
    const unsubThemes = window.mdsr.onThemesUpdated(() => void refreshCustomThemes())
    const unsubExtChange = window.mdsr.onExternalFileChange(() => {
      setExternalChanged(true)
    })
    const unsubClose = window.mdsr.onRequestClose(async () => {
      const ok = await confirmBeforeDiscard()
      if (ok) {
        await window.mdsr.forceClose()
      }
    })

    return () => {
      mounted = false
      unsubWin()
      unsubThemes()
      unsubExtChange()
      unsubClose()
    }
  }, [
    confirmBeforeDiscard,
    ensureFileDirInWorkspaces,
    loadDocument,
    openDocumentByPath,
    patchPrefs,
    refreshCustomThemes,
    setExternalChanged,
    setIsMaximized,
    setPrefs,
    setWorkspaces
  ])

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
    root.style.setProperty('--editor-max-width', `${prefs.editorMaxWidth}px`)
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
        void saveCurrentDocument(false).then((ok) => {
          if (ok) showToast('已保存')
        })
      } else if (key === 's' && e.shiftKey) {
        e.preventDefault()
        void saveCurrentDocument(true)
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
    handleNewFile,
    handleOpenFileDialog,
    handleOpenFolderDialog,
    handleToggleSourceMode,
    patchPrefs,
    saveCurrentDocument,
    setFindOpen,
    setPdfDialogOpen,
    setSettingsOpen,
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

        // Wait for fonts & Mermaid SVG re-render settle
        if (document.fonts) {
          await document.fonts.ready
        }
        await new Promise((r) => setTimeout(r, 380))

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
          void saveCurrentDocument(false).then((ok) => {
            if (ok) showToast('已保存')
          })
        }
        onSaveAs={() => void saveCurrentDocument(true)}
        onExecFormat={handleExecFormat}
        onToggleSourceMode={handleToggleSourceMode}
      />

      <div className="mdsr-body">
        <Sidebar
          onNewFile={() => void handleNewFile()}
          onOpenFilePath={(p) => void openDocumentByPath(p)}
          onOpenFolder={() => void handleOpenFolderDialog()}
          onRefreshFolder={(folder) => void refreshWorkspace(folder)}
          onRemoveFolder={(folder) => void removeWorkspaceFolder(folder)}
          onSelectOutline={(pos) => wysiwygRef.current?.scrollToPos(pos)}
          onMoveOutlineSection={handleMoveOutlineSection}
          onScrollDocument={handleScrollDocument}
        />

        <main
          className="mdsr-main-pane"
          onContextMenu={(e) => {
            const target = e.target as HTMLElement | null
            if (target?.closest('.mdsr-findbar, .mdsr-link-dialog, .mdsr-slash-menu')) {
              return
            }
            e.preventDefault()
            setEditorCtxMenu({ x: e.clientX, y: e.clientY })
          }}
        >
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
            <div className="mdsr-editor-scroll" ref={scrollContainerRef}>
              <div className="mdsr-editor-inner">
                <WysiwygEditor
                  ref={wysiwygRef}
                  scrollContainerRef={scrollContainerRef}
                  onRequestMarkdownSync={updateMarkdownFromEditor}
                />
              </div>
            </div>
          ) : (
            <SourceEditor
              ref={sourceRef}
              value={markdown}
              onChange={updateMarkdownFromEditor}
            />
          )}
        </main>
      </div>

      <StatusBar onToggleSourceMode={handleToggleSourceMode} />

      <SettingsModal />
      <PdfExportModal onConfirmExport={handleExportPdf} />
      <EditorContextMenu
        menu={editorCtxMenu}
        onClose={() => setEditorCtxMenu(null)}
        onExecFormat={handleExecFormat}
        onInsertText={handleInsertText}
        onCopyMarkdown={() => void handleCopyMarkdown()}
        onToggleSourceMode={handleToggleSourceMode}
      />

      {toast && <div className="mdsr-toast no-print">{toast}</div>}
    </div>
  )
}
