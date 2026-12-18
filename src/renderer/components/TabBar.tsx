import React, { useRef } from 'react'
import { FileText, Plus, X } from 'lucide-react'
import { useAppStore } from '../stores/appStore'

interface TabBarProps {
  onSelectTab: (tabId: string) => void
  onCloseTab: (tabId: string) => void
  onNewTab: () => void
}

export const TabBar: React.FC<TabBarProps> = ({ onSelectTab, onCloseTab, onNewTab }) => {
  const tabs = useAppStore((s) => s.tabs)
  const activeTabId = useAppStore((s) => s.activeTabId)
  const listRef = useRef<HTMLDivElement>(null)

  const handleWheel = (e: React.WheelEvent<HTMLDivElement>) => {
    const el = listRef.current
    if (!el || el.scrollWidth <= el.clientWidth) return
    if (Math.abs(e.deltaY) > Math.abs(e.deltaX)) {
      el.scrollLeft += e.deltaY
    }
  }

  return (
    <div className="mdsr-tabbar no-print">
      <div className="mdsr-tabbar-list" ref={listRef} onWheel={handleWheel}>
        {tabs.map((tab) => {
          const isActive = tab.id === activeTabId
          return (
            <div
              key={tab.id}
              className={`mdsr-tab ${isActive ? 'active' : ''}`}
              title={tab.filePath || tab.fileName}
              onClick={() => onSelectTab(tab.id)}
              onMouseDown={(e) => {
                // 鼠标中键快速关闭标签
                if (e.button === 1) {
                  e.preventDefault()
                  onCloseTab(tab.id)
                }
              }}
            >
              <FileText size={12} className="mdsr-tab-icon" />
              <span className="mdsr-tab-title">{tab.fileName}</span>
              {tab.isDirty && <span className="mdsr-tab-dirty" title="未保存更改" />}
              <button
                type="button"
                className="mdsr-tab-close"
                title="关闭标签 (Ctrl+W)"
                onClick={(e) => {
                  e.stopPropagation()
                  onCloseTab(tab.id)
                }}
              >
                <X size={12} />
              </button>
            </div>
          )
        })}
      </div>

      <button
        type="button"
        className="mdsr-tab-add"
        title="新建空白标签 (Ctrl+N)"
        onClick={onNewTab}
      >
        <Plus size={14} />
      </button>
    </div>
  )
}
