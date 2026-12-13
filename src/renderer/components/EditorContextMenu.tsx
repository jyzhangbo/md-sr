import React, { useEffect } from 'react'
import { ChevronRight } from 'lucide-react'
import { useAppStore } from '../stores/appStore'
import type { EditorFormatCommand } from '../editor/editorTypes'
import { formatCurrentDate } from '../editor/slashCommands'

interface EditorContextMenuProps {
  menu: { x: number; y: number } | null
  onClose: () => void
  onExecFormat: (cmd: EditorFormatCommand) => void
  onInsertText: (text: string) => void
  onCopyMarkdown: () => void
  onToggleSourceMode: () => void
}

export const EditorContextMenu: React.FC<EditorContextMenuProps> = ({
  menu,
  onClose,
  onExecFormat,
  onInsertText,
  onCopyMarkdown,
  onToggleSourceMode
}) => {
  const mode = useAppStore((s) => s.mode)
  const prefs = useAppStore((s) => s.prefs)
  const patchPrefs = useAppStore((s) => s.patchPrefs)
  const setFindOpen = useAppStore((s) => s.setFindOpen)
  const setPdfDialogOpen = useAppStore((s) => s.setPdfDialogOpen)
  const showToast = useAppStore((s) => s.showToast)

  useEffect(() => {
    if (!menu) return
    const handleClose = () => onClose()
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose()
    }
    window.addEventListener('click', handleClose)
    window.addEventListener('keydown', handleKey)
    window.addEventListener('resize', handleClose)
    return () => {
      window.removeEventListener('click', handleClose)
      window.removeEventListener('keydown', handleKey)
      window.removeEventListener('resize', handleClose)
    }
  }, [menu, onClose])

  if (!menu) return null

  const menuW = 220
  const menuH = mode === 'wysiwyg' ? 370 : 220
  const left = Math.min(Math.max(8, menu.x), Math.max(8, window.innerWidth - menuW - 8))
  const top = Math.min(Math.max(8, menu.y), Math.max(8, window.innerHeight - menuH - 8))
  const flipSubLeft = left + menuW + 195 > window.innerWidth

  const run = (fn: () => void) => {
    onClose()
    fn()
  }

  const handleCut = () => {
    run(() => {
      document.execCommand('cut')
    })
  }

  const handleCopy = () => {
    run(() => {
      document.execCommand('copy')
    })
  }

  const handlePaste = () => {
    run(async () => {
      try {
        const text = await navigator.clipboard.readText()
        if (text) {
          onInsertText(text)
        } else {
          document.execCommand('paste')
        }
      } catch {
        document.execCommand('paste')
        showToast('请使用 Ctrl+V 粘贴剪贴板内容')
      }
    })
  }

  const handleSelectAll = () => {
    run(() => {
      document.execCommand('selectAll')
    })
  }

  return (
    <div
      className={`mdsr-context-menu mdsr-editor-ctx no-print ${flipSubLeft ? 'flip-sub-left' : ''}`}
      style={{ left, top }}
      onClick={(e) => e.stopPropagation()}
      onMouseDown={(e) => e.preventDefault()}
    >
      <button type="button" onClick={handleCut}>
        <span>剪切</span>
        <kbd>Ctrl+X</kbd>
      </button>
      <button type="button" onClick={handleCopy}>
        <span>复制</span>
        <kbd>Ctrl+C</kbd>
      </button>
      <button type="button" onClick={() => run(onCopyMarkdown)}>
        <span>复制全文 Markdown</span>
        <kbd />
      </button>
      <button type="button" onClick={handlePaste}>
        <span>粘贴纯文本</span>
        <kbd>Ctrl+V</kbd>
      </button>
      <button type="button" onClick={handleSelectAll}>
        <span>全选</span>
        <kbd>Ctrl+A</kbd>
      </button>

      {mode === 'wysiwyg' && (
        <>
          <div className="mdsr-dropdown-sep" />

          <div className="mdsr-submenu-wrap">
            <div className="mdsr-submenu-trigger">
              <span>快速插入</span>
              <ChevronRight size={13} />
            </div>
            <div className="mdsr-submenu">
              <button type="button" onClick={() => run(() => onExecFormat('codeBlock'))}>
                <span>代码块</span>
                <kbd>/dmk</kbd>
              </button>
              <button type="button" onClick={() => run(() => onExecFormat('table'))}>
                <span>表格</span>
                <kbd>/bg</kbd>
              </button>
              <button type="button" onClick={() => run(() => onExecFormat('mathBlock'))}>
                <span>数学公式块</span>
                <kbd>/sxgs</kbd>
              </button>
              <button type="button" onClick={() => run(() => onExecFormat('mermaidBlock'))}>
                <span>Mermaid 流程图</span>
                <kbd>/lct</kbd>
              </button>
              <button type="button" onClick={() => run(() => onExecFormat('taskList'))}>
                <span>待办列表</span>
                <kbd>/dblb</kbd>
              </button>
              <button type="button" onClick={() => run(() => onExecFormat('horizontalRule'))}>
                <span>分割线</span>
                <kbd>/fgx</kbd>
              </button>
              <div className="mdsr-dropdown-sep" />
              <button
                type="button"
                onClick={() => run(() => onInsertText(formatCurrentDate(false)))}
              >
                <span>当前日期</span>
                <kbd>/dqrq</kbd>
              </button>
            </div>
          </div>

          <div className="mdsr-submenu-wrap">
            <div className="mdsr-submenu-trigger">
              <span>段落与标题</span>
              <ChevronRight size={13} />
            </div>
            <div className="mdsr-submenu">
              <button type="button" onClick={() => run(() => onExecFormat('heading-1'))}>
                <span>一级标题</span>
                <kbd>Ctrl+1</kbd>
              </button>
              <button type="button" onClick={() => run(() => onExecFormat('heading-2'))}>
                <span>二级标题</span>
                <kbd>Ctrl+2</kbd>
              </button>
              <button type="button" onClick={() => run(() => onExecFormat('heading-3'))}>
                <span>三级标题</span>
                <kbd>Ctrl+3</kbd>
              </button>
              <button type="button" onClick={() => run(() => onExecFormat('paragraph'))}>
                <span>普通段落</span>
                <kbd>Ctrl+0</kbd>
              </button>
              <div className="mdsr-dropdown-sep" />
              <button type="button" onClick={() => run(() => onExecFormat('blockquote'))}>
                <span>引用块</span>
                <kbd>Ctrl+Shift+Q</kbd>
              </button>
              <button type="button" onClick={() => run(() => onExecFormat('bulletList'))}>
                <span>无序列表</span>
                <kbd>/wxlb</kbd>
              </button>
              <button type="button" onClick={() => run(() => onExecFormat('orderedList'))}>
                <span>有序列表</span>
                <kbd>/yxlb</kbd>
              </button>
            </div>
          </div>

          <div className="mdsr-submenu-wrap">
            <div className="mdsr-submenu-trigger">
              <span>文字格式</span>
              <ChevronRight size={13} />
            </div>
            <div className="mdsr-submenu">
              <button type="button" onClick={() => run(() => onExecFormat('bold'))}>
                <span>加粗</span>
                <kbd>Ctrl+B</kbd>
              </button>
              <button type="button" onClick={() => run(() => onExecFormat('italic'))}>
                <span>斜体</span>
                <kbd>Ctrl+I</kbd>
              </button>
              <button type="button" onClick={() => run(() => onExecFormat('underline'))}>
                <span>下划线</span>
                <kbd>Ctrl+U</kbd>
              </button>
              <button type="button" onClick={() => run(() => onExecFormat('strike'))}>
                <span>删除线</span>
                <kbd>/scx</kbd>
              </button>
              <button type="button" onClick={() => run(() => onExecFormat('code'))}>
                <span>行内代码</span>
                <kbd>Ctrl+Shift+`</kbd>
              </button>
              <button type="button" onClick={() => run(() => onExecFormat('mathInline'))}>
                <span>行内公式</span>
                <kbd>/hngs</kbd>
              </button>
              <button type="button" onClick={() => run(() => onExecFormat('link'))}>
                <span>超链接</span>
                <kbd>Ctrl+K</kbd>
              </button>
            </div>
          </div>
        </>
      )}

      <div className="mdsr-dropdown-sep" />

      <button type="button" onClick={() => run(() => setFindOpen(true, false))}>
        <span>文内查找与替换</span>
        <kbd>Ctrl+F</kbd>
      </button>
      <button type="button" onClick={() => run(onToggleSourceMode)}>
        <span>{mode === 'source' ? '切换所见即所得' : '切换源码模式'}</span>
        <kbd>Ctrl+/</kbd>
      </button>
      {mode === 'wysiwyg' && (
        <>
          <button
            type="button"
            onClick={() => run(() => void patchPrefs({ focusMode: !prefs.focusMode }))}
          >
            <span>{prefs.focusMode ? '关闭专注模式' : '开启专注模式'}</span>
            <kbd>F8</kbd>
          </button>
          <button
            type="button"
            onClick={() =>
              run(() => void patchPrefs({ typewriterMode: !prefs.typewriterMode }))
            }
          >
            <span>{prefs.typewriterMode ? '关闭打字机模式' : '开启打字机模式'}</span>
            <kbd>F9</kbd>
          </button>
        </>
      )}
      <button type="button" onClick={() => run(() => setPdfDialogOpen(true))}>
        <span>导出为 PDF...</span>
        <kbd>Ctrl+Shift+E</kbd>
      </button>
    </div>
  )
}
