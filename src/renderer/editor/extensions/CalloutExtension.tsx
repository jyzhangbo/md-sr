import React from 'react'
import { Node, mergeAttributes } from '@tiptap/core'
import {
  NodeViewContent,
  NodeViewWrapper,
  ReactNodeViewRenderer,
  type NodeViewProps
} from '@tiptap/react'
import { AlertCircle, AlertTriangle, Flame, Info, Lightbulb, type LucideIcon } from 'lucide-react'

export type CalloutType = 'note' | 'tip' | 'important' | 'warning' | 'caution'

const CALLOUT_META: Record<
  CalloutType,
  { label: string; Icon: LucideIcon }
> = {
  note: { label: '说明 NOTE', Icon: Info },
  tip: { label: '提示 TIP', Icon: Lightbulb },
  important: { label: '重要 IMPORTANT', Icon: AlertCircle },
  warning: { label: '警告 WARNING', Icon: AlertTriangle },
  caution: { label: '注意 CAUTION', Icon: Flame }
}

const CALLOUT_ORDER: CalloutType[] = ['note', 'tip', 'important', 'warning', 'caution']

function normalizeCalloutType(raw: unknown): CalloutType {
  const v = String(raw ?? 'note').toLowerCase()
  return CALLOUT_ORDER.includes(v as CalloutType) ? (v as CalloutType) : 'note'
}

const CalloutBlockView: React.FC<NodeViewProps> = ({ node, updateAttributes }) => {
  const calloutType = normalizeCalloutType(node.attrs.calloutType)
  const customTitle = String(node.attrs.title ?? '').trim()
  const { label, Icon } = CALLOUT_META[calloutType]

  const cycleType = () => {
    const idx = CALLOUT_ORDER.indexOf(calloutType)
    const next = CALLOUT_ORDER[(idx + 1) % CALLOUT_ORDER.length]
    updateAttributes({ calloutType: next })
  }

  return (
    <NodeViewWrapper className={`mdsr-callout mdsr-callout-${calloutType}`}>
      <div className="mdsr-callout-header" contentEditable={false}>
        <button
          type="button"
          className="mdsr-callout-badge"
          onClick={cycleType}
          title="点击切换提示框类型"
        >
          <Icon size={14} />
          <span>{customTitle || label}</span>
        </button>
      </div>
      <NodeViewContent className="mdsr-callout-body" />
    </NodeViewWrapper>
  )
}

export const CalloutBlock = Node.create({
  name: 'calloutBlock',
  group: 'block',
  content: 'block+',
  defining: true,

  addAttributes() {
    return {
      calloutType: {
        default: 'note'
      },
      title: {
        default: ''
      }
    }
  },

  parseHTML() {
    return [{ tag: 'div[data-callout]' }]
  },

  renderHTML({ HTMLAttributes }) {
    return ['div', mergeAttributes(HTMLAttributes, { 'data-callout': '' }), 0]
  },

  addNodeView() {
    return ReactNodeViewRenderer(CalloutBlockView)
  }
})
