import React, { useEffect, useRef } from 'react'
import {
  Bold,
  Calendar,
  CheckSquare,
  Clock,
  Code2,
  GitBranch,
  Heading1,
  Heading2,
  Heading3,
  Heading4,
  Highlighter,
  Info,
  Italic,
  Link2,
  List,
  ListOrdered,
  ListTree,
  Minus,
  Pilcrow,
  Quote,
  Sigma,
  Strikethrough,
  Table2
} from 'lucide-react'
import type { SlashCommandItem, SlashIconName } from './slashCommands'

interface SlashCommandMenuProps {
  open: boolean
  query: string
  items: SlashCommandItem[]
  selectedIndex: number
  position: { left: number; top: number; flipUp: boolean }
  onHoverIndex: (idx: number) => void
  onSelect: (item: SlashCommandItem) => void
}

function renderSlashIcon(name: SlashIconName): React.ReactNode {
  const props = { size: 15, strokeWidth: 1.8 }
  switch (name) {
    case 'code':
      return <Code2 {...props} />
    case 'h1':
      return <Heading1 {...props} />
    case 'h2':
      return <Heading2 {...props} />
    case 'h3':
      return <Heading3 {...props} />
    case 'h4':
      return <Heading4 {...props} />
    case 'table':
      return <Table2 {...props} />
    case 'sigma':
    case 'sigmaInline':
      return <Sigma {...props} />
    case 'diagram':
      return <GitBranch {...props} />
    case 'todo':
      return <CheckSquare {...props} />
    case 'bullet':
      return <List {...props} />
    case 'ordered':
      return <ListOrdered {...props} />
    case 'quote':
      return <Quote {...props} />
    case 'callout':
      return <Info {...props} />
    case 'toc':
      return <ListTree {...props} />
    case 'highlight':
      return <Highlighter {...props} />
    case 'hr':
      return <Minus {...props} />
    case 'paragraph':
      return <Pilcrow {...props} />
    case 'bold':
      return <Bold {...props} />
    case 'italic':
      return <Italic {...props} />
    case 'strike':
      return <Strikethrough {...props} />
    case 'link':
      return <Link2 {...props} />
    case 'calendar':
      return <Calendar {...props} />
    case 'clock':
      return <Clock {...props} />
  }
}

export const SlashCommandMenu: React.FC<SlashCommandMenuProps> = ({
  open,
  query,
  items,
  selectedIndex,
  position,
  onHoverIndex,
  onSelect
}) => {
  const listRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (!open || !listRef.current) return
    const activeEl = listRef.current.querySelector('.mdsr-slash-item.active') as HTMLElement | null
    activeEl?.scrollIntoView({ block: 'nearest' })
  }, [open, selectedIndex])

  if (!open) return null

  return (
    <div
      className={`mdsr-slash-menu no-print ${position.flipUp ? 'flip-up' : ''}`}
      style={{
        left: `${position.left}px`,
        top: `${position.top}px`
      }}
      onMouseDown={(e) => {
        // Prevent editor blur when clicking slash command items
        e.preventDefault()
      }}
    >
      <div className="mdsr-slash-header">
        <span className="mdsr-slash-query">/{query}</span>
        <span className="mdsr-slash-tip">拼音首字母筛选 · Enter 插入</span>
      </div>

      <div className="mdsr-slash-list" ref={listRef}>
        {items.length === 0 ? (
          <div className="mdsr-slash-empty">没有匹配「/{query}」的快捷功能</div>
        ) : (
          items.map((item, idx) => (
            <button
              key={item.id}
              type="button"
              className={`mdsr-slash-item ${idx === selectedIndex ? 'active' : ''}`}
              onMouseEnter={() => onHoverIndex(idx)}
              onClick={() => onSelect(item)}
            >
              <span className="mdsr-slash-icon">{renderSlashIcon(item.icon)}</span>
              <span className="mdsr-slash-meta">
                <span className="mdsr-slash-title-row">
                  <span className="mdsr-slash-label">{item.label}</span>
                  <kbd className="mdsr-slash-initials">/{item.initials}</kbd>
                </span>
                <span className="mdsr-slash-desc">{item.description}</span>
              </span>
            </button>
          ))
        )}
      </div>
    </div>
  )
}
