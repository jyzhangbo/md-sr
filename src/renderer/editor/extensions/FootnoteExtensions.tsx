import React from 'react'
import { Node, mergeAttributes } from '@tiptap/core'
import {
  NodeViewContent,
  NodeViewWrapper,
  ReactNodeViewRenderer,
  type NodeViewProps
} from '@tiptap/react'

const FootnoteRefView: React.FC<NodeViewProps> = ({ node }) => {
  const id = String(node.attrs.identifier ?? '1')

  const jumpToDefinition = (e: React.MouseEvent) => {
    e.preventDefault()
    e.stopPropagation()
    const target = document.querySelector(`[data-footnote-def="${CSS.escape(id)}"]`)
    if (target) {
      target.scrollIntoView({ behavior: 'smooth', block: 'center' })
    }
  }

  return (
    <NodeViewWrapper as="span" className="mdsr-footnote-ref-wrap" contentEditable={false}>
      <sup
        className="mdsr-footnote-ref"
        onClick={jumpToDefinition}
        title={`跳转到脚注 [${id}]`}
      >
        [{id}]
      </sup>
    </NodeViewWrapper>
  )
}

export const FootnoteRef = Node.create({
  name: 'footnoteRef',
  group: 'inline',
  inline: true,
  atom: true,

  addAttributes() {
    return {
      identifier: {
        default: '1'
      }
    }
  },

  parseHTML() {
    return [{ tag: 'sup[data-footnote-ref]' }]
  },

  renderHTML({ HTMLAttributes }) {
    return ['sup', mergeAttributes(HTMLAttributes, { 'data-footnote-ref': '' })]
  },

  addNodeView() {
    return ReactNodeViewRenderer(FootnoteRefView)
  }
})

const FootnoteDefView: React.FC<NodeViewProps> = ({ node }) => {
  const id = String(node.attrs.identifier ?? '1')

  return (
    <NodeViewWrapper className="mdsr-footnote-def" data-footnote-def={id}>
      <span className="mdsr-footnote-def-id" contentEditable={false}>
        [^{id}]:
      </span>
      <NodeViewContent className="mdsr-footnote-def-body" />
    </NodeViewWrapper>
  )
}

export const FootnoteDef = Node.create({
  name: 'footnoteDef',
  group: 'block',
  content: 'block+',
  defining: true,

  addAttributes() {
    return {
      identifier: {
        default: '1'
      }
    }
  },

  parseHTML() {
    return [{ tag: 'div[data-footnote-def]' }]
  },

  renderHTML({ HTMLAttributes }) {
    return ['div', mergeAttributes(HTMLAttributes, { 'data-footnote-def': '' }), 0]
  },

  addNodeView() {
    return ReactNodeViewRenderer(FootnoteDefView)
  }
})
