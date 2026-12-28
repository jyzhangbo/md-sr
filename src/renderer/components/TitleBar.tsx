import React, { useEffect, useRef, useState } from 'react'
import {
  Check,
  ChevronRight,
  Copy,
  FileDown,
  FilePlus,
  FolderOpen,
  History,
  Menu,
  Minus,
  Palette,
  Save,
  Settings,
  Square,
  X
} from 'lucide-react'
import { BUILTIN_THEMES } from '@shared/constants'
import { useAppStore } from '../stores/appStore'
import type { EditorFormatCommand } from '../editor/editorTypes'

interface TitleBarProps {
  onNewFile: () => void
  onOpenFile: () => void
  onOpenFolder: () => void
  onOpenRecentFile: (filePath: string) => void
  onOpenRecentFolder: (folderPath: string) => void
  onSave: () => void
  onSaveAs: () => void
  onOpenHistory: () => void
  onExecFormat: (cmd: EditorFormatCommand) => void
  onToggleSourceMode: () => void
}

type MenuGroupId = 'file' | 'edit' | 'paragraph' | 'format' | 'view' | 'theme'

export const TitleBar: React.FC<TitleBarProps> = ({
  onNewFile,
  onOpenFile,
  onOpenFolder,
  onOpenRecentFile,
  onOpenRecentFolder,
  onSave,
  onSaveAs,
  onOpenHistory,
  onExecFormat,
  onToggleSourceMode
}) => {
  const fileName = useAppStore((s) => s.fileName)
  const filePath = useAppStore((s) => s.filePath)
  const isDirty = useAppStore((s) => s.isDirty)
  const isMaximized = useAppStore((s) => s.isMaximized)
  const mode = useAppStore((s) => s.mode)
  const prefs = useAppStore((s) => s.prefs)
  const customThemes = useAppStore((s) => s.customThemes)
  const patchPrefs = useAppStore((s) => s.patchPrefs)
  const setFindOpen = useAppStore((s) => s.setFindOpen)
  const setSettingsOpen = useAppStore((s) => s.setSettingsOpen)
  const setPdfDialogOpen = useAppStore((s) => s.setPdfDialogOpen)

  const [menuExpanded, setMenuExpanded] = useState(false)
  const [openMenu, setOpenMenu] = useState<MenuGroupId | null>(null)
  const menuBarRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    const handleOutside = (e: MouseEvent) => {
      if (menuBarRef.current && !menuBarRef.current.contains(e.target as Node)) {
        setOpenMenu(null)
        setMenuExpanded(false)
      }
    }
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setOpenMenu(null)
        setMenuExpanded(false)
      }
    }
    document.addEventListener('mousedown', handleOutside)
    document.addEventListener('keydown', handleKey)
    return () => {
      document.removeEventListener('mousedown', handleOutside)
      document.removeEventListener('keydown', handleKey)
    }
  }, [])

  const closeMenus = () => {
    setOpenMenu(null)
    setMenuExpanded(false)
  }

  const runAndClose = (fn: () => void) => {
    closeMenus()
    fn()
  }

  const allThemes = [...BUILTIN_THEMES, ...customThemes]

  const menus: Array<{ id: MenuGroupId; label: string }> = [
    { id: 'file', label: '文件' },
    { id: 'edit', label: '编辑' },
    { id: 'paragraph', label: '段落' },
    { id: 'format', label: '格式' },
    { id: 'view', label: '视图' },
    { id: 'theme', label: '主题' }
  ]

  return (
    <header className="mdsr-titlebar no-print">
      <div className="mdsr-titlebar-left" ref={menuBarRef}>
        <button
          type="button"
          className={`mdsr-menu-trigger ${menuExpanded || openMenu ? 'active' : ''}`}
          title="展开/收起菜单"
          onClick={() => {
            if (menuExpanded || openMenu) {
              closeMenus()
            } else {
              setMenuExpanded(true)
              setOpenMenu('file')
            }
          }}
        >
          <Menu size={15} />
        </button>

        {menuExpanded && (
          <nav className="mdsr-menubar">
            {menus.map((m) => (
              <div key={m.id} className="mdsr-menu-group">
                <button
                  type="button"
                  className={`mdsr-menu-btn ${openMenu === m.id ? 'active' : ''}`}
                  onClick={() => setOpenMenu(openMenu === m.id ? null : m.id)}
                  onMouseEnter={() => {
                    if (openMenu) setOpenMenu(m.id)
                  }}
                >
                  {m.label}
                </button>

                {openMenu === m.id && (
                  <div className="mdsr-dropdown">
                    {m.id === 'file' && (
                      <>
                        <button type="button" onClick={() => runAndClose(onNewFile)}>
                          <span className="item-left">
                            <FilePlus size={14} /> 新建文档
                          </span>
                          <kbd>Ctrl+N</kbd>
                        </button>
                        <button
                          type="button"
                          onClick={() => runAndClose(() => void window.mdsr.openNewWindow())}
                        >
                          <span className="item-left">新建窗口</span>
                          <kbd>Ctrl+Shift+N</kbd>
                        </button>
                        <div className="mdsr-dropdown-sep" />
                        <button type="button" onClick={() => runAndClose(onOpenFile)}>
                          <span className="item-left">
                            <FolderOpen size={14} /> 打开文件...
                          </span>
                          <kbd>Ctrl+O</kbd>
                        </button>
                        <button type="button" onClick={() => runAndClose(onOpenFolder)}>
                          <span className="item-left">打开文件夹...</span>
                          <kbd>Ctrl+Shift+O</kbd>
                        </button>

                        {prefs.recentFiles.length > 0 && (
                          <div className="mdsr-submenu-wrap">
                            <div className="mdsr-submenu-trigger">
                              <span>最近打开的文件</span>
                              <ChevronRight size={13} />
                            </div>
                            <div className="mdsr-submenu">
                              {prefs.recentFiles.map((rf) => (
                                <button
                                  key={rf}
                                  type="button"
                                  title={rf}
                                  onClick={() => runAndClose(() => onOpenRecentFile(rf))}
                                >
                                  <span className="truncate-path">
                                    {rf.split(/[\\/]/).pop() || rf}
                                  </span>
                                </button>
                              ))}
                            </div>
                          </div>
                        )}

                        {prefs.recentFolders.length > 0 && (
                          <div className="mdsr-submenu-wrap">
                            <div className="mdsr-submenu-trigger">
                              <span>最近打开的文件夹</span>
                              <ChevronRight size={13} />
                            </div>
                            <div className="mdsr-submenu">
                              {prefs.recentFolders.map((rf) => (
                                <button
                                  key={rf}
                                  type="button"
                                  title={rf}
                                  onClick={() => runAndClose(() => onOpenRecentFolder(rf))}
                                >
                                  <span className="truncate-path">
                                    {rf.split(/[\\/]/).pop() || rf}
                                  </span>
                                </button>
                              ))}
                            </div>
                          </div>
                        )}

                        <div className="mdsr-dropdown-sep" />
                        <button type="button" onClick={() => runAndClose(onSave)}>
                          <span className="item-left">
                            <Save size={14} /> 保存
                          </span>
                          <kbd>Ctrl+S</kbd>
                        </button>
                        <button type="button" onClick={() => runAndClose(onSaveAs)}>
                          <span className="item-left">另存为...</span>
                          <kbd>Ctrl+Shift+S</kbd>
                        </button>
                        <button
                          type="button"
                          disabled={!filePath}
                          onClick={() => runAndClose(onOpenHistory)}
                        >
                          <span className="item-left">
                            <History size={14} /> 历史版本...
                          </span>
                          <kbd>Ctrl+Alt+H</kbd>
                        </button>
                        <div className="mdsr-dropdown-sep" />
                        <button
                          type="button"
                          onClick={() => runAndClose(() => setPdfDialogOpen(true))}
                        >
                          <span className="item-left">
                            <FileDown size={14} /> 导出为 PDF...
                          </span>
                          <kbd>Ctrl+Shift+E</kbd>
                        </button>
                        <div className="mdsr-dropdown-sep" />
                        <button
                          type="button"
                          onClick={() => runAndClose(() => setSettingsOpen(true))}
                        >
                          <span className="item-left">
                            <Settings size={14} /> 偏好设置...
                          </span>
                          <kbd>Ctrl+,</kbd>
                        </button>
                      </>
                    )}

                    {m.id === 'edit' && (
                      <>
                        <button type="button" onClick={() => runAndClose(() => onExecFormat('undo'))}>
                          <span>撤销</span>
                          <kbd>Ctrl+Z</kbd>
                        </button>
                        <button type="button" onClick={() => runAndClose(() => onExecFormat('redo'))}>
                          <span>重做</span>
                          <kbd>Ctrl+Y</kbd>
                        </button>
                        <div className="mdsr-dropdown-sep" />
                        <button
                          type="button"
                          onClick={() => runAndClose(() => setFindOpen(true, false))}
                        >
                          <span>查找...</span>
                          <kbd>Ctrl+F</kbd>
                        </button>
                        <button
                          type="button"
                          onClick={() => runAndClose(() => setFindOpen(true, true))}
                        >
                          <span>查找与替换...</span>
                          <kbd>Ctrl+H</kbd>
                        </button>
                      </>
                    )}

                    {m.id === 'paragraph' && (
                      <>
                        {([1, 2, 3, 4, 5, 6] as const).map((lvl) => (
                          <button
                            key={lvl}
                            type="button"
                            onClick={() =>
                              runAndClose(() => onExecFormat(`heading-${lvl}` as EditorFormatCommand))
                            }
                          >
                            <span>{lvl} 级标题</span>
                            <kbd>Ctrl+{lvl}</kbd>
                          </button>
                        ))}
                        <button
                          type="button"
                          onClick={() => runAndClose(() => onExecFormat('paragraph'))}
                        >
                          <span>普通段落</span>
                          <kbd>Ctrl+0</kbd>
                        </button>
                        <div className="mdsr-dropdown-sep" />
                        <button
                          type="button"
                          onClick={() => runAndClose(() => onExecFormat('table'))}
                        >
                          <span>插入表格</span>
                          <kbd>Ctrl+T</kbd>
                        </button>
                        <button
                          type="button"
                          onClick={() => runAndClose(() => onExecFormat('codeBlock'))}
                        >
                          <span>代码块</span>
                          <kbd>Ctrl+Shift+K</kbd>
                        </button>
                        <button
                          type="button"
                          onClick={() => runAndClose(() => onExecFormat('mathBlock'))}
                        >
                          <span>数学公式块 (LaTeX)</span>
                          <kbd>Ctrl+Shift+M</kbd>
                        </button>
                        <button
                          type="button"
                          onClick={() => runAndClose(() => onExecFormat('mermaidBlock'))}
                        >
                          <span>Mermaid 图表</span>
                          <kbd />
                        </button>
                        <div className="mdsr-dropdown-sep" />
                        <button
                          type="button"
                          onClick={() => runAndClose(() => onExecFormat('blockquote'))}
                        >
                          <span>引用块</span>
                          <kbd>Ctrl+Shift+Q</kbd>
                        </button>
                        <button
                          type="button"
                          onClick={() => runAndClose(() => onExecFormat('bulletList'))}
                        >
                          <span>无序列表</span>
                          <kbd />
                        </button>
                        <button
                          type="button"
                          onClick={() => runAndClose(() => onExecFormat('orderedList'))}
                        >
                          <span>有序列表</span>
                          <kbd />
                        </button>
                        <button
                          type="button"
                          onClick={() => runAndClose(() => onExecFormat('taskList'))}
                        >
                          <span>任务列表</span>
                          <kbd />
                        </button>
                        <button
                          type="button"
                          onClick={() => runAndClose(() => onExecFormat('horizontalRule'))}
                        >
                          <span>分割线</span>
                          <kbd />
                        </button>
                      </>
                    )}

                    {m.id === 'format' && (
                      <>
                        <button type="button" onClick={() => runAndClose(() => onExecFormat('bold'))}>
                          <span>加粗</span>
                          <kbd>Ctrl+B</kbd>
                        </button>
                        <button
                          type="button"
                          onClick={() => runAndClose(() => onExecFormat('italic'))}
                        >
                          <span>斜体</span>
                          <kbd>Ctrl+I</kbd>
                        </button>
                        <button
                          type="button"
                          onClick={() => runAndClose(() => onExecFormat('underline'))}
                        >
                          <span>下划线</span>
                          <kbd>Ctrl+U</kbd>
                        </button>
                        <button
                          type="button"
                          onClick={() => runAndClose(() => onExecFormat('strike'))}
                        >
                          <span>删除线</span>
                          <kbd>Alt+Shift+5</kbd>
                        </button>
                        <div className="mdsr-dropdown-sep" />
                        <button type="button" onClick={() => runAndClose(() => onExecFormat('code'))}>
                          <span>行内代码</span>
                          <kbd>Ctrl+Shift+`</kbd>
                        </button>
                        <button
                          type="button"
                          onClick={() => runAndClose(() => onExecFormat('mathInline'))}
                        >
                          <span>行内公式 ($...$)</span>
                          <kbd />
                        </button>
                        <button type="button" onClick={() => runAndClose(() => onExecFormat('link'))}>
                          <span>插入超链接</span>
                          <kbd>Ctrl+K</kbd>
                        </button>
                      </>
                    )}

                    {m.id === 'view' && (
                      <>
                        <button
                          type="button"
                          onClick={() =>
                            runAndClose(() => void patchPrefs({ sidebarVisible: !prefs.sidebarVisible }))
                          }
                        >
                          <span className="item-left">
                            {prefs.sidebarVisible ? <Check size={13} /> : <span className="chk-sp" />}
                            显示侧边栏
                          </span>
                          <kbd>Ctrl+Shift+L</kbd>
                        </button>
                        <button type="button" onClick={() => runAndClose(onToggleSourceMode)}>
                          <span className="item-left">
                            {mode === 'source' ? <Check size={13} /> : <span className="chk-sp" />}
                            源码模式
                          </span>
                          <kbd>Ctrl+/</kbd>
                        </button>
                        <div className="mdsr-dropdown-sep" />
                        <button
                          type="button"
                          onClick={() =>
                            runAndClose(() => void patchPrefs({ focusMode: !prefs.focusMode }))
                          }
                        >
                          <span className="item-left">
                            {prefs.focusMode ? <Check size={13} /> : <span className="chk-sp" />}
                            专注模式
                          </span>
                          <kbd>F8</kbd>
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            runAndClose(() =>
                              void patchPrefs({ typewriterMode: !prefs.typewriterMode })
                            )
                          }
                        >
                          <span className="item-left">
                            {prefs.typewriterMode ? <Check size={13} /> : <span className="chk-sp" />}
                            打字机模式
                          </span>
                          <kbd>F9</kbd>
                        </button>
                      </>
                    )}

                    {m.id === 'theme' && (
                      <>
                        {allThemes.map((t) => (
                          <button
                            key={t.id}
                            type="button"
                            onClick={() => runAndClose(() => void patchPrefs({ theme: t.id }))}
                          >
                            <span className="item-left">
                              {prefs.theme === t.id ? <Check size={13} /> : <span className="chk-sp" />}
                              {t.name}
                            </span>
                          </button>
                        ))}
                        <div className="mdsr-dropdown-sep" />
                        <button
                          type="button"
                          onClick={() => runAndClose(() => void window.mdsr.openThemesFolder())}
                        >
                          <span className="item-left">
                            <Palette size={14} /> 打开自定义主题目录...
                          </span>
                        </button>
                      </>
                    )}
                  </div>
                )}
              </div>
            ))}
          </nav>
        )}
      </div>

      <div
        className="mdsr-titlebar-drag"
        onDoubleClick={() => void window.mdsr.toggleMaximize()}
        title={filePath || fileName}
      >
        <span className="mdsr-doc-title">
          {fileName}
          {isDirty && <span className="mdsr-dirty-dot" title="有未保存更改" />}
        </span>
        {mode === 'source' && <span className="mdsr-mode-badge">源码模式</span>}
      </div>

      <div className="mdsr-window-controls">
        <button
          type="button"
          className="mdsr-win-btn"
          title="最小化"
          onClick={() => void window.mdsr.minimize()}
        >
          <Minus size={14} />
        </button>
        <button
          type="button"
          className="mdsr-win-btn"
          title={isMaximized ? '向下还原' : '最大化'}
          onClick={() => void window.mdsr.toggleMaximize()}
        >
          {isMaximized ? <Copy size={12} /> : <Square size={12} />}
        </button>
        <button
          type="button"
          className="mdsr-win-btn close"
          title="关闭"
          onClick={() => void window.mdsr.close()}
        >
          <X size={15} />
        </button>
      </div>
    </header>
  )
}
