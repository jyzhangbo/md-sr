import React, { useEffect, useState } from 'react'
import type { Editor } from '@tiptap/react'
import {
  Bold,
  Code,
  Highlighter,
  Italic,
  Link2,
  RemoveFormatting,
  Strikethrough,
  Underline
} from 'lucide-react'
import type { EditorFormatCommand } from './editorTypes'

interface TextBubbleMenuProps {
  editor: Editor | null
  onExecCommand: (cmd: EditorFormatCommand) => void
}

interface MenuPosition {
  left: number
  top: number
  flipDown: boolean
}

export const TextBubbleMenu: React.FC<TextBubbleMenuProps> = ({ editor, onExecCommand }) => {
  const [pos, setPos] = useState<MenuPosition | null>(null)
  const [, setTick] = useState(0)

  useEffect(() => {
    if (!editor) return

    const update = () => {
      const { state, view } = editor
      const { selection } = state
      if (
        !editor.isFocused ||
        selection.empty ||
        editor.isActive('codeBlock') ||
        selection.from === selection.to
      ) {
        setPos(null)
        return
      }

      // 仅对包含可读文本的选区弹出浮动格式栏（排除选中单个原子节点如图片/图表）
      const selectedText = state.doc.textBetween(selection.from, selection.to, ' ').trim()
      if (!selectedText) {
        setPos(null)
        return
      }

      try {
        const start = view.coordsAtPos(selection.from)
        const end = view.coordsAtPos(selection.to)
        const centerX = (start.left + end.right) / 2
        const menuW = 290
        const left = Math.min(Math.max(12 + menuW / 2, centerX), window.innerWidth - 12 - menuW / 2)
        const topY = Math.min(start.top, end.top)
        const bottomY = Math.max(start.bottom, end.bottom)
        const flipDown = topY < 86
        setPos({
          left,
          top: flipDown ? bottomY + 8 : topY - 8,
          flipDown
        })
        setTick((t) => t + 1)
      } catch {
        setPos(null)
      }
    }

    const handleBlur = () => setPos(null)

    editor.on('selectionUpdate', update)
    editor.on('transaction', update)
    editor.on('blur', handleBlur)
    return () => {
      editor.off('selectionUpdate', update)
      editor.off('transaction', update)
      editor.off('blur', handleBlur)
    }
  }, [editor])

  if (!editor || !pos) return null

  const preventFocusLoss = (e: React.MouseEvent) => e.preventDefault()

  return (
    <div
      className={`mdsr-bubble-menu no-print ${pos.flipDown ? 'flip-down' : ''}`}
      style={{ left: `${pos.left}px`, top: `${pos.top}px` }}
      onMouseDown={preventFocusLoss}
    >
      <button
        type="button"
        className={editor.isActive('bold') ? 'active' : ''}
        title="加粗 (Ctrl+B)"
        onClick={() => onExecCommand('bold')}
      >
        <Bold size={14} />
      </button>
      <button
        type="button"
        className={editor.isActive('italic') ? 'active' : ''}
        title="斜体 (Ctrl+I)"
        onClick={() => onExecCommand('italic')}
      >
        <Italic size={14} />
      </button>
      <button
        type="button"
        className={editor.isActive('underline') ? 'active' : ''}
        title="下划线 (Ctrl+U)"
        onClick={() => onExecCommand('underline')}
      >
        <Underline size={14} />
      </button>
      <button
        type="button"
        className={editor.isActive('strike') ? 'active' : ''}
        title="删除线"
        onClick={() => onExecCommand('strike')}
      >
        <Strikethrough size={14} />
      </button>
      <button
        type="button"
        className={editor.isActive('highlight') ? 'active' : ''}
        title="高亮标记 (==文本==)"
        onClick={() => onExecCommand('highlight')}
      >
        <Highlighter size={14} />
      </button>
      <button
        type="button"
        className={editor.isActive('code') ? 'active' : ''}
        title="行内代码 (Ctrl+`)"
        onClick={() => onExecCommand('code')}
      >
        <Code size={14} />
      </button>
      <span className="mdsr-toolbar-sep" />
      <button
        type="button"
        className={editor.isActive('link') ? 'active' : ''}
        title="插入 / 编辑链接 (Ctrl+K)"
        onClick={() => onExecCommand('link')}
      >
        <Link2 size={14} />
      </button>
      <button
        type="button"
        title="清除行内格式"
        onClick={() => editor.chain().focus().unsetAllMarks().run()}
      >
        <RemoveFormatting size={14} />
      </button>
    </div>
  )
}
