import React from 'react'
import { Node, mergeAttributes } from '@tiptap/core'
import { NodeViewWrapper, ReactNodeViewRenderer, type NodeViewProps } from '@tiptap/react'
import { ListTree } from 'lucide-react'
import { useAppStore } from '../../stores/appStore'

const TocBlockView: React.FC<NodeViewProps> = ({ editor }) => {
  const outline = useAppStore((s) => s.outline)

  const handleJump = (pos: number) => {
    const clamped = Math.min(Math.max(1, pos + 1), editor.state.doc.content.size)
    editor.chain().focus().setTextSelection(clamped).run()
    requestAnimationFrame(() => {
      try {
        const coords = editor.view.coordsAtPos(clamped)
        const scroller = editor.view.dom.closest('.mdsr-editor-scroll') as HTMLElement | null
        if (scroller) {
          const rect = scroller.getBoundingClientRect()
          const targetTop = scroller.scrollTop + (coords.top - rect.top) - 72
          scroller.scrollTo({ top: Math.max(0, targetTop), behavior: 'smooth' })
        }
      } catch {
        // ignore
      }
    })
  }

  return (
    <NodeViewWrapper className="mdsr-toc-block" contentEditable={false}>
      <div className="mdsr-toc-header">
        <ListTree size={14} />
        <span>目录（TOC）</span>
      </div>
      {outline.length === 0 ? (
        <div className="mdsr-toc-empty">当前文档暂无标题</div>
      ) : (
        <ul className="mdsr-toc-list">
          {outline.map((item) => (
            <li
              key={item.id}
              className={`mdsr-toc-item level-${item.level}`}
              style={{ paddingLeft: `${(item.level - 1) * 16}px` }}
            >
              <button type="button" onClick={() => handleJump(item.pos)}>
                {item.text}
              </button>
            </li>
          ))}
        </ul>
      )}
    </NodeViewWrapper>
  )
}

export const TocBlock = Node.create({
  name: 'tocBlock',
  group: 'block',
  atom: true,

  parseHTML() {
    return [{ tag: 'div[data-toc-block]' }]
  },

  renderHTML({ HTMLAttributes }) {
    return ['div', mergeAttributes(HTMLAttributes, { 'data-toc-block': '' })]
  },

  addNodeView() {
    return ReactNodeViewRenderer(TocBlockView)
  }
})
