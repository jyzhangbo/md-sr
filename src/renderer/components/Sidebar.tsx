import React, { useEffect, useRef, useState } from 'react'
import {
  ChevronDown,
  ChevronRight,
  ClipboardPaste,
  FilePlus,
  FileText,
  Folder,
  FolderOpen,
  FolderPlus,
  GripVertical,
  ListTree,
  RefreshCw,
  X
} from 'lucide-react'
import type { FileTreeNode, OutlineItem } from '@shared/types'
import { useAppStore } from '../stores/appStore'
import type { DropPosition } from '../editor/outlineMove'
import { WorkspaceSearchPanel } from './WorkspaceSearchPanel'
import { CloudSyncPanel } from './CloudSyncPanel'

interface SidebarProps {
  onNewFile: () => void
  onOpenFilePath: (filePath: string) => void
  onOpenSearchMatch: (filePath: string, query: string, caseSensitive: boolean) => void
  onOpenFolder: () => void
  onOpenFolderPath: (folderPath: string) => void
  onRefreshFolder: (folderPath?: string) => void
  onRemoveFolder: (folderPath: string) => void
  onSelectOutline: (pos: number) => void
  onMoveOutlineSection: (source: OutlineItem, target: OutlineItem, position: DropPosition) => void
  onScrollDocument: (where: 'top' | 'bottom') => void
  onUploadFileToCloud: (filePath: string) => void
  onOpenFileHistory: (filePath: string) => void
  onRequestCloudDownload: (profileId: string, remoteFileName: string, targetDir: string) => void
  cloudRefreshToken: number
  onCloudProfilesChanged: () => void
}

type ContextMenuState =
  | { kind: 'node'; x: number; y: number; node: FileTreeNode }
  | { kind: 'workspace-root'; x: number; y: number; rootPath: string }
  | { kind: 'blank-files'; x: number; y: number }
  | { kind: 'blank-outline'; x: number; y: number }

function clampMenuPos(x: number, y: number, estW = 200, estH = 260): { x: number; y: number } {
  return {
    x: Math.min(Math.max(6, x), Math.max(6, window.innerWidth - estW - 8)),
    y: Math.min(Math.max(6, y), Math.max(6, window.innerHeight - estH - 8))
  }
}

function collectAllDirPaths(nodes: FileTreeNode[], acc: string[] = []): string[] {
  for (const n of nodes) {
    if (n.isDirectory) {
      acc.push(n.path)
      if (n.children) collectAllDirPaths(n.children, acc)
    }
  }
  return acc
}

function normalizePathForCompare(p: string): string {
  return p.replace(/\\/g, '/').replace(/\/+$/, '').toLowerCase()
}

function collectAncestorDirs(
  nodes: FileTreeNode[],
  targetNorm: string,
  chain: string[] = []
): string[] | null {
  for (const n of nodes) {
    if (!n.isDirectory) {
      if (normalizePathForCompare(n.path) === targetNorm) return chain
    } else if (n.children) {
      const found = collectAncestorDirs(n.children, targetNorm, [...chain, n.path])
      if (found) return found
    }
  }
  return null
}

function getFolderDisplayName(folderPath: string): string {
  return folderPath.split(/[\\/]/).filter(Boolean).pop() || folderPath
}

function getParentDirPath(targetPath: string): string {
  const trimmed = targetPath.replace(/[\\/]+$/, '')
  const lastSep = Math.max(trimmed.lastIndexOf('\\'), trimmed.lastIndexOf('/'))
  if (lastSep <= 0) return targetPath
  const parent = trimmed.slice(0, lastSep)
  return /^[a-zA-Z]:$/.test(parent) ? `${parent}\\` : parent
}

export const Sidebar: React.FC<SidebarProps> = ({
  onNewFile,
  onOpenFilePath,
  onOpenSearchMatch,
  onOpenFolder,
  onOpenFolderPath,
  onRefreshFolder,
  onRemoveFolder,
  onSelectOutline,
  onMoveOutlineSection,
  onScrollDocument,
  onUploadFileToCloud,
  onOpenFileHistory,
  onRequestCloudDownload,
  cloudRefreshToken,
  onCloudProfilesChanged
}) => {
  const prefs = useAppStore((s) => s.prefs)
  const patchPrefs = useAppStore((s) => s.patchPrefs)
  const setSidebarTab = useAppStore((s) => s.setSidebarTab)
  const workspaces = useAppStore((s) => s.workspaces)
  const activeFilePath = useAppStore((s) => s.filePath)
  const outline = useAppStore((s) => s.outline)
  const activeHeadingIndex = useAppStore((s) => s.activeHeadingIndex)
  const mode = useAppStore((s) => s.mode)
  const showToast = useAppStore((s) => s.showToast)

  const [expandedDirs, setExpandedDirs] = useState<Set<string>>(new Set())
  const [collapsedRoots, setCollapsedRoots] = useState<Set<string>>(new Set())
  const [ctxMenu, setCtxMenu] = useState<ContextMenuState | null>(null)
  const selectedDirRef = useRef<string | null>(null)
  const [inlinePrompt, setInlinePrompt] = useState<{
    kind: 'new-file' | 'new-folder' | 'rename'
    parentOrTarget: string
    value: string
  } | null>(null)

  // 当前活动文件变化时，自动展开其所在的根目录和祖先子文件夹
  useEffect(() => {
    if (!activeFilePath || workspaces.length === 0) return
    const targetNorm = normalizePathForCompare(activeFilePath)
    for (const ws of workspaces) {
      const ancestors = collectAncestorDirs(ws.tree, targetNorm)
      if (ancestors !== null) {
        setCollapsedRoots((prev) => {
          if (!prev.has(ws.path)) return prev
          const next = new Set(prev)
          next.delete(ws.path)
          return next
        })
        if (ancestors.length > 0) {
          setExpandedDirs((prev) => {
            const next = new Set(prev)
            for (const dir of ancestors) next.add(dir)
            return next
          })
        }
        break
      }
    }
  }, [activeFilePath, workspaces])

  // Outline drag state
  const [dragSourceIdx, setDragSourceIdx] = useState<number | null>(null)
  const [dropTarget, setDropTarget] = useState<{ idx: number; pos: DropPosition } | null>(null)

  // Sidebar resize drag
  const resizingRef = useRef(false)
  const widthRef = useRef(prefs.sidebarWidth)
  widthRef.current = prefs.sidebarWidth

  useEffect(() => {
    const closeCtx = () => setCtxMenu(null)
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setCtxMenu(null)
    }
    window.addEventListener('click', closeCtx)
    window.addEventListener('keydown', onKey)
    return () => {
      window.removeEventListener('click', closeCtx)
      window.removeEventListener('keydown', onKey)
    }
  }, [])

  const startResize = (e: React.MouseEvent) => {
    e.preventDefault()
    resizingRef.current = true
    const startX = e.clientX
    const startW = widthRef.current

    const onMove = (ev: MouseEvent) => {
      if (!resizingRef.current) return
      const next = Math.min(440, Math.max(180, startW + (ev.clientX - startX)))
      useAppStore.setState((s) => ({ prefs: { ...s.prefs, sidebarWidth: next } }))
    }

    const onUp = () => {
      if (!resizingRef.current) return
      resizingRef.current = false
      document.removeEventListener('mousemove', onMove)
      document.removeEventListener('mouseup', onUp)
      void patchPrefs({ sidebarWidth: useAppStore.getState().prefs.sidebarWidth })
    }

    document.addEventListener('mousemove', onMove)
    document.addEventListener('mouseup', onUp)
  }

  const toggleDir = (dirPath: string) => {
    setExpandedDirs((prev) => {
      const next = new Set(prev)
      if (next.has(dirPath)) next.delete(dirPath)
      else next.add(dirPath)
      return next
    })
  }

  const toggleRoot = (rootPath: string) => {
    selectedDirRef.current = rootPath
    setCollapsedRoots((prev) => {
      const next = new Set(prev)
      if (next.has(rootPath)) next.delete(rootPath)
      else next.add(rootPath)
      return next
    })
  }

  const handleCopyPath = async (targetPath: string) => {
    try {
      await window.mdsr.copyPathToClipboard(targetPath)
      showToast(`已复制：${getFolderDisplayName(targetPath)}`)
    } catch (err) {
      showToast(`复制失败：${err instanceof Error ? err.message : String(err)}`)
    }
  }

  const handlePasteOpenFromClipboard = async () => {
    try {
      const items = await window.mdsr.readClipboardFiles()
      if (items.length === 0) {
        showToast('剪贴板中没有可打开的文件')
        return
      }

      let openedDocs = 0
      let addedFolders = 0
      let skippedNonMd = 0

      for (const item of items) {
        if (item.isDirectory) {
          onOpenFolderPath(item.path)
          addedFolders += 1
        } else if (item.isMarkdown) {
          onOpenFilePath(item.path)
          openedDocs += 1
        } else {
          skippedNonMd += 1
        }
      }

      if (openedDocs === 0 && addedFolders === 0 && skippedNonMd > 0) {
        showToast('剪贴板中的文件不是 Markdown 文档，无法直接打开')
      } else if (skippedNonMd > 0) {
        showToast(`已打开 ${openedDocs + addedFolders} 项（跳过 ${skippedNonMd} 个非 Markdown 文件）`)
      }
    } catch (err) {
      showToast(`打开剪贴板文件失败：${err instanceof Error ? err.message : String(err)}`)
    }
  }

  const handlePasteIntoDir = async (targetDir: string) => {
    try {
      const res = await window.mdsr.pasteFilesToDir(targetDir)
      if (res.pastedPaths.length === 0) {
        if (res.skippedCount > 0) {
          showToast('粘贴失败：源文件不存在或无法粘贴到自身子目录')
        } else {
          showToast('剪贴板中没有可粘贴的文件')
        }
        return
      }

      // 展开目标目录并刷新文件树，使粘贴后的文件立即可见
      setCollapsedRoots((prev) => {
        if (!prev.has(targetDir)) return prev
        const next = new Set(prev)
        next.delete(targetDir)
        return next
      })
      setExpandedDirs((prev) => {
        const next = new Set(prev)
        next.add(targetDir)
        return next
      })
      onRefreshFolder()

      const total = res.pastedPaths.length
      if (res.nonMarkdownCount === total) {
        showToast(`已粘贴 ${total} 个文件（仅 Markdown 文件和文件夹会显示在目录栏）`)
      } else if (res.nonMarkdownCount > 0) {
        showToast(`已粘贴 ${total} 个项目（其中 ${res.nonMarkdownCount} 个非 Markdown 文件不显示）`)
      } else {
        showToast(`已粘贴 ${total} 个项目`)
      }
    } catch (err) {
      showToast(`粘贴失败：${err instanceof Error ? err.message : String(err)}`)
    }
  }

  const submitInlinePrompt = async () => {
    if (!inlinePrompt) return
    const name = inlinePrompt.value.trim()
    if (!name) {
      setInlinePrompt(null)
      return
    }
    try {
      if (inlinePrompt.kind === 'new-file') {
        const created = await window.mdsr.createFile(inlinePrompt.parentOrTarget, name)
        onRefreshFolder()
        onOpenFilePath(created)
      } else if (inlinePrompt.kind === 'new-folder') {
        await window.mdsr.createFolder(inlinePrompt.parentOrTarget, name)
        onRefreshFolder()
      } else if (inlinePrompt.kind === 'rename') {
        await window.mdsr.renamePath(inlinePrompt.parentOrTarget, name)
        onRefreshFolder()
      }
    } catch (err) {
      showToast(`操作失败：${err instanceof Error ? err.message : String(err)}`)
    } finally {
      setInlinePrompt(null)
    }
  }

  const renderTreeNodes = (nodes: FileTreeNode[], depth = 0): React.ReactNode => {
    return nodes.map((node) => {
      const isExpanded = expandedDirs.has(node.path)
      const isActive =
        !node.isDirectory &&
        activeFilePath !== null &&
        normalizePathForCompare(activeFilePath) === normalizePathForCompare(node.path)

      return (
        <div key={node.path}>
          <div
            className={`mdsr-tree-row ${isActive ? 'active' : ''}`}
            style={{ paddingLeft: `${10 + depth * 14}px` }}
            title={node.path}
            onClick={() => {
              if (node.isDirectory) {
                selectedDirRef.current = node.path
                toggleDir(node.path)
              } else {
                selectedDirRef.current = getParentDirPath(node.path)
                onOpenFilePath(node.path)
              }
            }}
            onContextMenu={(e) => {
              e.preventDefault()
              e.stopPropagation()
              const pos = clampMenuPos(e.clientX, e.clientY)
              setCtxMenu({ kind: 'node', x: pos.x, y: pos.y, node })
            }}
          >
            {node.isDirectory ? (
              <>
                <span className="mdsr-tree-chevron">
                  {isExpanded ? <ChevronDown size={13} /> : <ChevronRight size={13} />}
                </span>
                {isExpanded ? (
                  <FolderOpen size={14} className="mdsr-tree-icon folder" />
                ) : (
                  <Folder size={14} className="mdsr-tree-icon folder" />
                )}
              </>
            ) : (
              <>
                <span className="mdsr-tree-chevron" />
                <FileText size={14} className="mdsr-tree-icon file" />
              </>
            )}
            <span className="mdsr-tree-name">{node.name}</span>
          </div>
          {node.isDirectory && isExpanded && node.children && node.children.length > 0 && (
            <div>{renderTreeNodes(node.children, depth + 1)}</div>
          )}
        </div>
      )
    })
  }

  if (!prefs.sidebarVisible) return null

  const primaryWorkspace = workspaces[0]?.path ?? null

  return (
    <aside
      className="mdsr-sidebar no-print"
      style={{ width: `${prefs.sidebarWidth}px` }}
    >
      <div className="mdsr-sidebar-tabs">
        <button
          type="button"
          className={prefs.sidebarTab === 'files' ? 'active' : ''}
          onClick={() => setSidebarTab('files')}
        >
          文件
        </button>
        <button
          type="button"
          className={prefs.sidebarTab === 'outline' ? 'active' : ''}
          onClick={() => setSidebarTab('outline')}
        >
          大纲
        </button>
        <button
          type="button"
          className={prefs.sidebarTab === 'search' ? 'active' : ''}
          onClick={() => setSidebarTab('search')}
        >
          搜索
        </button>
        <button
          type="button"
          className={prefs.sidebarTab === 'cloud' ? 'active' : ''}
          onClick={() => setSidebarTab('cloud')}
        >
          云同步
        </button>
      </div>

      {prefs.sidebarTab === 'cloud' ? (
        <CloudSyncPanel
          refreshToken={cloudRefreshToken}
          onUploadCurrentFile={() => {
            if (activeFilePath) onUploadFileToCloud(activeFilePath)
          }}
          onRequestDownloadFile={onRequestCloudDownload}
          onProfilesChanged={onCloudProfilesChanged}
        />
      ) : prefs.sidebarTab === 'search' ? (
        <WorkspaceSearchPanel onOpenMatch={onOpenSearchMatch} />
      ) : prefs.sidebarTab === 'files' ? (
        <div
          className="mdsr-sidebar-body"
          tabIndex={-1}
          onClick={(e) => {
            const el = e.target as HTMLElement | null
            // 点击目录栏空白处时清除已选文件夹，使 Ctrl+V 变为直接打开剪贴板文件
            if (!el?.closest('.mdsr-tree-row, .mdsr-ws-root-header')) {
              selectedDirRef.current = null
            }
          }}
          onKeyDown={(e) => {
            if ((e.target as HTMLElement)?.tagName === 'INPUT') return
            if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'v') {
              e.preventDefault()
              if (selectedDirRef.current) {
                void handlePasteIntoDir(selectedDirRef.current)
              } else {
                void handlePasteOpenFromClipboard()
              }
            }
          }}
          onContextMenu={(e) => {
            e.preventDefault()
            selectedDirRef.current = null
            const pos = clampMenuPos(e.clientX, e.clientY, 210, 290)
            setCtxMenu({ kind: 'blank-files', x: pos.x, y: pos.y })
          }}
        >
          {workspaces.length > 0 ? (
            <>
              <div className="mdsr-workspace-header">
                <span className="mdsr-workspace-name">
                  目录 ({workspaces.length})
                </span>
                <div className="mdsr-workspace-actions">
                  <button type="button" title="添加文件夹到目录栏" onClick={onOpenFolder}>
                    <FolderPlus size={14} />
                  </button>
                  <button type="button" title="刷新全部目录" onClick={() => onRefreshFolder()}>
                    <RefreshCw size={13} />
                  </button>
                </div>
              </div>

              {inlinePrompt && (
                <div className="mdsr-inline-prompt">
                  <input
                    autoFocus
                    value={inlinePrompt.value}
                    onChange={(e) => setInlinePrompt({ ...inlinePrompt, value: e.target.value })}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') void submitInlinePrompt()
                      if (e.key === 'Escape') setInlinePrompt(null)
                    }}
                    onBlur={() => setInlinePrompt(null)}
                  />
                </div>
              )}

              <div className="mdsr-tree-scroll">
                {workspaces.map((ws) => {
                  const isCollapsed = collapsedRoots.has(ws.path)
                  const title = getFolderDisplayName(ws.path)
                  return (
                    <div key={ws.path} className="mdsr-ws-group">
                      <div
                        className="mdsr-ws-root-header"
                        title={ws.path}
                        onClick={() => toggleRoot(ws.path)}
                        onContextMenu={(e) => {
                          e.preventDefault()
                          e.stopPropagation()
                          const pos = clampMenuPos(e.clientX, e.clientY)
                          setCtxMenu({ kind: 'workspace-root', x: pos.x, y: pos.y, rootPath: ws.path })
                        }}
                      >
                        <span className="mdsr-tree-chevron">
                          {isCollapsed ? <ChevronRight size={13} /> : <ChevronDown size={13} />}
                        </span>
                        <span className="mdsr-ws-root-name">{title}</span>
                        <div
                          className="mdsr-ws-root-actions"
                          onClick={(e) => e.stopPropagation()}
                        >
                          <button
                            type="button"
                            title="在此目录新建文档"
                            onClick={() =>
                              setInlinePrompt({
                                kind: 'new-file',
                                parentOrTarget: ws.path,
                                value: '新建文档.md'
                              })
                            }
                          >
                            <FilePlus size={13} />
                          </button>
                          <button
                            type="button"
                            title="在此目录新建文件夹"
                            onClick={() =>
                              setInlinePrompt({
                                kind: 'new-folder',
                                parentOrTarget: ws.path,
                                value: '新文件夹'
                              })
                            }
                          >
                            <FolderPlus size={13} />
                          </button>
                          <button
                            type="button"
                            title="粘贴文件到此目录 (Ctrl+V)"
                            onClick={() => void handlePasteIntoDir(ws.path)}
                          >
                            <ClipboardPaste size={13} />
                          </button>
                          <button
                            type="button"
                            title="刷新此目录"
                            onClick={() => onRefreshFolder(ws.path)}
                          >
                            <RefreshCw size={12} />
                          </button>
                          <button
                            type="button"
                            title="从目录栏移除"
                            onClick={() => onRemoveFolder(ws.path)}
                          >
                            <X size={13} />
                          </button>
                        </div>
                      </div>

                      {!isCollapsed && (
                        ws.tree.length > 0 ? (
                          renderTreeNodes(ws.tree, 1)
                        ) : (
                          <div className="mdsr-ws-empty">暂无 Markdown 文件</div>
                        )
                      )}
                    </div>
                  )
                })}
              </div>
            </>
          ) : (
            <div className="mdsr-sidebar-empty-box">
              <FolderOpen size={28} strokeWidth={1.5} />
              <p>尚未打开工作区文件夹</p>
              <button type="button" className="mdsr-primary-btn" onClick={onOpenFolder}>
                打开文件夹
              </button>
            </div>
          )}
        </div>
      ) : (
        <div
          className="mdsr-sidebar-body"
          onContextMenu={(e) => {
            e.preventDefault()
            const pos = clampMenuPos(e.clientX, e.clientY, 190, 210)
            setCtxMenu({ kind: 'blank-outline', x: pos.x, y: pos.y })
          }}
        >
          <div className="mdsr-outline-hint">
            <ListTree size={13} />
            <span>{mode === 'wysiwyg' ? '拖动标题可重排整节内容' : '切回所见即所得可拖拽重排'}</span>
          </div>
          <div className="mdsr-outline-scroll">
            {outline.length === 0 ? (
              <div className="mdsr-sidebar-empty">当前文档暂无标题大纲</div>
            ) : (
              outline.map((item, idx) => {
                const isDragging = dragSourceIdx === idx
                const isDropBefore = dropTarget?.idx === idx && dropTarget.pos === 'before'
                const isDropAfter = dropTarget?.idx === idx && dropTarget.pos === 'after'

                return (
                  <div
                    key={item.id}
                    draggable={mode === 'wysiwyg'}
                    className={`mdsr-outline-item level-${item.level} ${
                      activeHeadingIndex === idx ? 'active' : ''
                    } ${isDragging ? 'dragging' : ''} ${isDropBefore ? 'drop-before' : ''} ${
                      isDropAfter ? 'drop-after' : ''
                    }`}
                    style={{ paddingLeft: `${10 + (item.level - 1) * 14}px` }}
                    onClick={() => onSelectOutline(item.pos)}
                    onDragStart={(e) => {
                      if (mode !== 'wysiwyg') return
                      setDragSourceIdx(idx)
                      e.dataTransfer.effectAllowed = 'move'
                      e.dataTransfer.setData('text/plain', String(idx))
                    }}
                    onDragOver={(e) => {
                      if (dragSourceIdx === null || dragSourceIdx === idx) return
                      e.preventDefault()
                      e.dataTransfer.dropEffect = 'move'
                      const rect = e.currentTarget.getBoundingClientRect()
                      const pos: DropPosition =
                        e.clientY - rect.top < rect.height / 2 ? 'before' : 'after'
                      setDropTarget({ idx, pos })
                    }}
                    onDragLeave={() => {
                      setDropTarget((prev) => (prev?.idx === idx ? null : prev))
                    }}
                    onDrop={(e) => {
                      e.preventDefault()
                      if (dragSourceIdx !== null && dragSourceIdx !== idx && dropTarget) {
                        const source = outline[dragSourceIdx]
                        const target = outline[idx]
                        if (source && target) {
                          onMoveOutlineSection(source, target, dropTarget.pos)
                        }
                      }
                      setDragSourceIdx(null)
                      setDropTarget(null)
                    }}
                    onDragEnd={() => {
                      setDragSourceIdx(null)
                      setDropTarget(null)
                    }}
                  >
                    {mode === 'wysiwyg' && (
                      <GripVertical size={12} className="mdsr-outline-grip" />
                    )}
                    <span className="mdsr-outline-text">{item.text}</span>
                  </div>
                )
              })
            )}
          </div>
        </div>
      )}

      {ctxMenu && (
        <div
          className="mdsr-context-menu"
          style={{ left: ctxMenu.x, top: ctxMenu.y }}
          onClick={(e) => e.stopPropagation()}
        >
          {ctxMenu.kind === 'node' && (
            <>
              {!ctxMenu.node.isDirectory && (
                <>
                  <button
                    type="button"
                    onClick={() => {
                      const target = ctxMenu.node.path
                      setCtxMenu(null)
                      onUploadFileToCloud(target)
                    }}
                  >
                    上传到云端
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      const target = ctxMenu.node.path
                      setCtxMenu(null)
                      onOpenFileHistory(target)
                    }}
                  >
                    查看历史版本...
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      void window.mdsr.openNewWindow(ctxMenu.node.path)
                      setCtxMenu(null)
                    }}
                  >
                    在新窗口中打开
                  </button>
                </>
              )}
              {ctxMenu.node.isDirectory && (
                <>
                  <button
                    type="button"
                    onClick={() => {
                      setInlinePrompt({
                        kind: 'new-file',
                        parentOrTarget: ctxMenu.node.path,
                        value: '新建文档.md'
                      })
                      setCtxMenu(null)
                    }}
                  >
                    在此新建文档
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setInlinePrompt({
                        kind: 'new-folder',
                        parentOrTarget: ctxMenu.node.path,
                        value: '新文件夹'
                      })
                      setCtxMenu(null)
                    }}
                  >
                    在此新建文件夹
                  </button>
                </>
              )}
              <button
                type="button"
                onClick={() => {
                  const target = ctxMenu.node.path
                  setCtxMenu(null)
                  void handleCopyPath(target)
                }}
              >
                复制
              </button>
              <button
                type="button"
                onClick={() => {
                  const targetDir = ctxMenu.node.isDirectory
                    ? ctxMenu.node.path
                    : getParentDirPath(ctxMenu.node.path)
                  setCtxMenu(null)
                  void handlePasteIntoDir(targetDir)
                }}
              >
                {ctxMenu.node.isDirectory ? '粘贴到此文件夹' : '粘贴到所在目录'}
              </button>
              <button
                type="button"
                onClick={() => {
                  setInlinePrompt({
                    kind: 'rename',
                    parentOrTarget: ctxMenu.node.path,
                    value: ctxMenu.node.name
                  })
                  setCtxMenu(null)
                }}
              >
                重命名
              </button>
              <button
                type="button"
                onClick={() => {
                  void window.mdsr.showInExplorer(ctxMenu.node.path)
                  setCtxMenu(null)
                }}
              >
                在文件资源管理器中显示
              </button>
              <div className="mdsr-dropdown-sep" />
              <button
                type="button"
                className="danger"
                onClick={async () => {
                  const target = ctxMenu.node.path
                  setCtxMenu(null)
                  await window.mdsr.deletePath(target)
                  onRefreshFolder()
                  showToast('已移至回收站')
                }}
              >
                移至回收站
              </button>
            </>
          )}

          {ctxMenu.kind === 'workspace-root' && (
            <>
              <button
                type="button"
                onClick={() => {
                  setInlinePrompt({
                    kind: 'new-file',
                    parentOrTarget: ctxMenu.rootPath,
                    value: '新建文档.md'
                  })
                  setCtxMenu(null)
                }}
              >
                在此新建文档
              </button>
              <button
                type="button"
                onClick={() => {
                  setInlinePrompt({
                    kind: 'new-folder',
                    parentOrTarget: ctxMenu.rootPath,
                    value: '新文件夹'
                  })
                  setCtxMenu(null)
                }}
              >
                在此新建文件夹
              </button>
              <button
                type="button"
                onClick={() => {
                  const root = ctxMenu.rootPath
                  setCtxMenu(null)
                  void handlePasteIntoDir(root)
                }}
              >
                粘贴到此目录
              </button>
              <button
                type="button"
                onClick={() => {
                  onRefreshFolder(ctxMenu.rootPath)
                  setCtxMenu(null)
                }}
              >
                刷新此目录
              </button>
              <button
                type="button"
                onClick={() => {
                  void window.mdsr.showInExplorer(ctxMenu.rootPath)
                  setCtxMenu(null)
                }}
              >
                在资源管理器中打开
              </button>
              <div className="mdsr-dropdown-sep" />
              <button
                type="button"
                className="danger"
                onClick={() => {
                  onRemoveFolder(ctxMenu.rootPath)
                  setCtxMenu(null)
                }}
              >
                从目录栏移除
              </button>
            </>
          )}

          {ctxMenu.kind === 'blank-files' && (
            <>
              <button
                type="button"
                onClick={() => {
                  setCtxMenu(null)
                  void handlePasteOpenFromClipboard()
                }}
              >
                粘贴并打开文件
              </button>
              {primaryWorkspace ? (
                <>
                  <button
                    type="button"
                    onClick={() => {
                      onOpenFolder()
                      setCtxMenu(null)
                    }}
                  >
                    添加文件夹到目录栏...
                  </button>
                  <div className="mdsr-dropdown-sep" />
                  <button
                    type="button"
                    onClick={() => {
                      setCollapsedRoots(new Set())
                      const allDirs = workspaces.flatMap((w) => collectAllDirPaths(w.tree))
                      setExpandedDirs(new Set(allDirs))
                      setCtxMenu(null)
                    }}
                  >
                    展开全部文件夹
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setExpandedDirs(new Set())
                      setCtxMenu(null)
                    }}
                  >
                    折叠全部子文件夹
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      onRefreshFolder()
                      setCtxMenu(null)
                    }}
                  >
                    刷新全部目录
                  </button>
                </>
              ) : (
                <>
                  <button
                    type="button"
                    onClick={() => {
                      onOpenFolder()
                      setCtxMenu(null)
                    }}
                  >
                    打开工作区文件夹...
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      onNewFile()
                      setCtxMenu(null)
                    }}
                  >
                    新建空白文档
                  </button>
                </>
              )}
              <div className="mdsr-dropdown-sep" />
              <button
                type="button"
                onClick={() => {
                  setSidebarTab('outline')
                  setCtxMenu(null)
                }}
              >
                切换到大纲视图
              </button>
              <button
                type="button"
                onClick={() => {
                  void patchPrefs({ sidebarVisible: false })
                  setCtxMenu(null)
                }}
              >
                隐藏侧边栏
              </button>
            </>
          )}

          {ctxMenu.kind === 'blank-outline' && (
            <>
              <button
                type="button"
                onClick={() => {
                  onScrollDocument('top')
                  setCtxMenu(null)
                }}
              >
                跳转到文档顶部
              </button>
              <button
                type="button"
                onClick={() => {
                  onScrollDocument('bottom')
                  setCtxMenu(null)
                }}
              >
                跳转到文档底部
              </button>
              <div className="mdsr-dropdown-sep" />
              <button
                type="button"
                onClick={() => {
                  setSidebarTab('files')
                  setCtxMenu(null)
                }}
              >
                切换到文件树视图
              </button>
              <button
                type="button"
                onClick={() => {
                  void patchPrefs({ sidebarVisible: false })
                  setCtxMenu(null)
                }}
              >
                隐藏侧边栏
              </button>
            </>
          )}
        </div>
      )}

      <div className="mdsr-sidebar-resizer" onMouseDown={startResize} />
    </aside>
  )
}
