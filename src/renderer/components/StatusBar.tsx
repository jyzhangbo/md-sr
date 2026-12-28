import React, { useState } from 'react'
import { AlignCenterVertical, Cloud, Code2, Eye, PanelLeft } from 'lucide-react'
import { useAppStore } from '../stores/appStore'

interface StatusBarProps {
  onToggleSourceMode: () => void
}

export const StatusBar: React.FC<StatusBarProps> = ({ onToggleSourceMode }) => {
  const prefs = useAppStore((s) => s.prefs)
  const patchPrefs = useAppStore((s) => s.patchPrefs)
  const mode = useAppStore((s) => s.mode)
  const stats = useAppStore((s) => s.stats)
  const isDirty = useAppStore((s) => s.isDirty)
  const filePath = useAppStore((s) => s.filePath)
  const [showStatsPopover, setShowStatsPopover] = useState(false)

  return (
    <footer className="mdsr-statusbar no-print">
      <div className="mdsr-status-left">
        <button
          type="button"
          className={`mdsr-status-btn ${prefs.sidebarVisible ? 'active' : ''}`}
          title="显示 / 隐藏侧边栏 (Ctrl+Shift+L)"
          onClick={() => void patchPrefs({ sidebarVisible: !prefs.sidebarVisible })}
        >
          <PanelLeft size={14} />
        </button>

        <button
          type="button"
          className={`mdsr-status-btn ${mode === 'source' ? 'active' : ''}`}
          title="切换源码模式 / 所见即所得 (Ctrl+/)"
          onClick={onToggleSourceMode}
        >
          <Code2 size={14} />
          <span>{mode === 'source' ? '源码' : '所见即所得'}</span>
        </button>
      </div>

      <div className="mdsr-status-right">
        <span className="mdsr-save-indicator">
          {!filePath ? '未保存新文档' : isDirty ? '编辑中...' : '已保存'}
        </span>

        <button
          type="button"
          className={`mdsr-status-btn ${prefs.sidebarVisible && prefs.sidebarTab === 'cloud' ? 'active' : ''}`}
          title="打开云同步面板"
          onClick={() => void patchPrefs({ sidebarVisible: true, sidebarTab: 'cloud' })}
        >
          <Cloud size={13} />
          <span>云同步</span>
        </button>

        <button
          type="button"
          className={`mdsr-status-btn ${prefs.focusMode ? 'active' : ''}`}
          title="专注模式 (F8)"
          onClick={() => void patchPrefs({ focusMode: !prefs.focusMode })}
        >
          <Eye size={13} />
          <span>专注</span>
        </button>

        <button
          type="button"
          className={`mdsr-status-btn ${prefs.typewriterMode ? 'active' : ''}`}
          title="打字机模式 (F9)"
          onClick={() => void patchPrefs({ typewriterMode: !prefs.typewriterMode })}
        >
          <AlignCenterVertical size={13} />
          <span>打字机</span>
        </button>

        <div className="mdsr-stats-wrap">
          <button
            type="button"
            className="mdsr-status-btn"
            onClick={() => setShowStatsPopover((v) => !v)}
            title="点击查看详细字数统计"
          >
            {stats.words} 字
          </button>

          {showStatsPopover && (
            <div className="mdsr-stats-popover" onMouseLeave={() => setShowStatsPopover(false)}>
              <div className="mdsr-stat-row">
                <span>词 / 字数</span>
                <strong>{stats.words}</strong>
              </div>
              <div className="mdsr-stat-row">
                <span>字符数（含空白）</span>
                <strong>{stats.chars}</strong>
              </div>
              <div className="mdsr-stat-row">
                <span>字符数（不含空白）</span>
                <strong>{stats.charsNoSpace}</strong>
              </div>
              <div className="mdsr-stat-row">
                <span>行数</span>
                <strong>{stats.lines}</strong>
              </div>
              <div className="mdsr-stat-row">
                <span>预计阅读</span>
                <strong>约 {stats.readingMinutes} 分钟</strong>
              </div>
            </div>
          )}
        </div>
      </div>
    </footer>
  )
}
