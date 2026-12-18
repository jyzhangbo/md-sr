import React, { useEffect, useRef, useState } from 'react'
import { FileText, Search, X } from 'lucide-react'
import type { WorkspaceSearchFileResult } from '@shared/types'
import { useAppStore } from '../stores/appStore'

interface WorkspaceSearchPanelProps {
  onOpenMatch: (filePath: string, query: string, caseSensitive: boolean) => void
}

export const WorkspaceSearchPanel: React.FC<WorkspaceSearchPanelProps> = ({ onOpenMatch }) => {
  const workspaces = useAppStore((s) => s.workspaces)
  const sidebarTab = useAppStore((s) => s.prefs.sidebarTab)

  const [query, setQuery] = useState('')
  const [caseSensitive, setCaseSensitive] = useState(false)
  const [loading, setLoading] = useState(false)
  const [results, setResults] = useState<WorkspaceSearchFileResult[]>([])
  const inputRef = useRef<HTMLInputElement>(null)
  const reqIdRef = useRef(0)

  useEffect(() => {
    if (sidebarTab === 'search') {
      requestAnimationFrame(() => inputRef.current?.focus())
    }
  }, [sidebarTab])

  useEffect(() => {
    const trimmed = query.trim()
    if (!trimmed || workspaces.length === 0) {
      setResults([])
      setLoading(false)
      return
    }

    const currentReq = ++reqIdRef.current
    setLoading(true)
    const timer = setTimeout(async () => {
      try {
        const folders = workspaces.map((w) => w.path)
        const found = await window.mdsr.searchWorkspaces(folders, trimmed, caseSensitive)
        if (reqIdRef.current === currentReq) {
          setResults(found)
        }
      } catch {
        if (reqIdRef.current === currentReq) {
          setResults([])
        }
      } finally {
        if (reqIdRef.current === currentReq) {
          setLoading(false)
        }
      }
    }, 240)

    return () => clearTimeout(timer)
  }, [caseSensitive, query, workspaces])

  const totalMatches = results.reduce((sum, f) => sum + f.matches.length, 0)

  return (
    <div className="mdsr-sidebar-body mdsr-ws-search-panel">
      <div className="mdsr-ws-search-box">
        <Search size={13} className="mdsr-ws-search-icon" />
        <input
          ref={inputRef}
          value={query}
          placeholder="全文搜索工作区... (Ctrl+Shift+F)"
          onChange={(e) => setQuery(e.target.value)}
        />
        {query && (
          <button
            type="button"
            className="mdsr-ws-search-btn"
            title="清空"
            onClick={() => setQuery('')}
          >
            <X size={12} />
          </button>
        )}
        <button
          type="button"
          className={`mdsr-ws-search-btn ${caseSensitive ? 'active' : ''}`}
          title="区分大小写"
          onClick={() => setCaseSensitive((v) => !v)}
        >
          Aa
        </button>
      </div>

      {workspaces.length === 0 ? (
        <div className="mdsr-sidebar-empty">请先在「文件」栏添加工作区文件夹</div>
      ) : query.trim() ? (
        <>
          <div className="mdsr-ws-search-summary">
            {loading
              ? '正在搜索...'
              : `找到 ${totalMatches} 处匹配（${results.length} 个文件）`}
          </div>
          <div className="mdsr-tree-scroll">
            {!loading && results.length === 0 ? (
              <div className="mdsr-sidebar-empty">未找到匹配内容</div>
            ) : (
              results.map((file) => (
                <div key={file.filePath} className="mdsr-ws-search-group">
                  <div
                    className="mdsr-ws-search-file"
                    title={file.filePath}
                    onClick={() => onOpenMatch(file.filePath, query.trim(), caseSensitive)}
                  >
                    <FileText size={13} className="mdsr-tree-icon" />
                    <span className="mdsr-ws-search-filename">{file.fileName}</span>
                    <span className="mdsr-ws-search-badge">{file.matches.length}</span>
                  </div>
                  {file.matches.map((m, idx) => (
                    <button
                      key={`${file.filePath}-${m.line}-${idx}`}
                      type="button"
                      className="mdsr-ws-search-hit"
                      onClick={() => onOpenMatch(file.filePath, query.trim(), caseSensitive)}
                    >
                      <span className="mdsr-ws-search-line">{m.line}</span>
                      <span className="mdsr-ws-search-snippet">
                        {m.text.slice(0, m.matchStart)}
                        <mark>{m.text.slice(m.matchStart, m.matchEnd)}</mark>
                        {m.text.slice(m.matchEnd)}
                      </span>
                    </button>
                  ))}
                </div>
              ))
            )}
          </div>
        </>
      ) : (
        <div className="mdsr-sidebar-empty">输入关键词跨目录搜索所有 Markdown 文档</div>
      )}
    </div>
  )
}
