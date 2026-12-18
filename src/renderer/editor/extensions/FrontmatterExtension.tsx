import React, { useEffect, useState } from 'react'
import { Node, mergeAttributes } from '@tiptap/core'
import { NodeViewWrapper, ReactNodeViewRenderer, type NodeViewProps } from '@tiptap/react'
import { ChevronDown, ChevronRight, FileCode2 } from 'lucide-react'

function parseSimpleYamlEntries(raw: string): Array<{ key: string; value: string }> {
  const entries: Array<{ key: string; value: string }> = []
  for (const line of raw.split(/\r?\n/)) {
    const match = line.match(/^\s*([A-Za-z0-9_\-\u4e00-\u9fa5]+)\s*:\s*(.*)$/)
    if (match) {
      entries.push({ key: match[1], value: match[2].trim() })
    }
  }
  return entries
}

const FrontmatterBlockView: React.FC<NodeViewProps> = ({ node, updateAttributes }) => {
  const raw = String(node.attrs.raw ?? '')
  const [expanded, setExpanded] = useState(false)
  const [draft, setDraft] = useState(raw)

  useEffect(() => {
    setDraft(raw)
  }, [raw])

  const entries = parseSimpleYamlEntries(raw)

  return (
    <NodeViewWrapper className="mdsr-frontmatter" contentEditable={false}>
      <div
        className="mdsr-frontmatter-header"
        onClick={() => setExpanded((v) => !v)}
        title="点击展开或编辑 YAML Frontmatter 元数据"
      >
        <span className="mdsr-frontmatter-title">
          {expanded ? <ChevronDown size={13} /> : <ChevronRight size={13} />}
          <FileCode2 size={13} />
          <span>文档属性（YAML Frontmatter）</span>
        </span>
        {!expanded && entries.length > 0 && (
          <div className="mdsr-frontmatter-pills">
            {entries.slice(0, 4).map((item) => (
              <span key={item.key} className="mdsr-frontmatter-pill">
                <strong>{item.key}</strong>
                {item.value ? `: ${item.value}` : ''}
              </span>
            ))}
            {entries.length > 4 && (
              <span className="mdsr-frontmatter-pill">+{entries.length - 4}</span>
            )}
          </div>
        )}
      </div>

      {expanded && (
        <div className="mdsr-frontmatter-editor" onClick={(e) => e.stopPropagation()}>
          <textarea
            className="mdsr-frontmatter-textarea"
            value={draft}
            rows={Math.min(12, Math.max(3, draft.split('\n').length + 1))}
            onChange={(e) => {
              setDraft(e.target.value)
              updateAttributes({ raw: e.target.value })
            }}
            onKeyDown={(e) => {
              if (e.key === 'Escape') {
                e.preventDefault()
                setExpanded(false)
              }
            }}
          />
        </div>
      )}
    </NodeViewWrapper>
  )
}

export const FrontmatterBlock = Node.create({
  name: 'frontmatterBlock',
  group: 'block',
  atom: true,

  addAttributes() {
    return {
      raw: {
        default: ''
      }
    }
  },

  parseHTML() {
    return [{ tag: 'div[data-frontmatter]' }]
  },

  renderHTML({ HTMLAttributes }) {
    return ['div', mergeAttributes(HTMLAttributes, { 'data-frontmatter': '' })]
  },

  addNodeView() {
    return ReactNodeViewRenderer(FrontmatterBlockView)
  }
})
