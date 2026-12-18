import React, { useEffect, useMemo, useRef, useState } from 'react'
import { FileText, Search } from 'lucide-react'
import type { FileTreeNode } from '@shared/types'
import { useAppStore } from '../stores/appStore'

interface QuickOpenModalProps {
  onSelectFile: (filePath: string) => void
}

interface CandidateItem {
  filePath: string
  fileName: string
  hint: string
}

function collectTreeFiles(
  nodes: FileTreeNode[],
  rootLabel: string,
  out: CandidateItem[]
): void {
  for (const node of nodes) {
    if (node.isDirectory) {
      if (node.children) collectTreeFiles(node.children, rootLabel, out)
    } else {
      out.push({
        filePath: node.path,
        fileName: node.name,
        hint: rootLabel
      })
    }
  }
}

function fuzzyScore(text: string, query: string): number {
  const t = text.toLowerCase()
  const q = query.toLowerCase()
  if (!q) return 1
  if (t === q) return 100
  if (t.startsWith(q)) return 85
  const idx = t.indexOf(q)
  if (idx !== -1) return 65 - Math.min(idx, 30)

  // 子序列模糊匹配
  let qi = 0
  for (let i = 0; i < t.length && qi < q.length; i++) {
    if (t[i] === q[qi]) qi += 1
  }
  return qi === q.length ? 30 : 0
}

export const QuickOpenModal: React.FC<QuickOpenModalProps> = ({ onSelectFile }) => {
  const open = useAppStore((s) => s.quickOpenOpen)
  const setOpen = useAppStore((s) => s.setQuickOpenOpen)
  const workspaces = useAppStore((s) => s.workspaces)
  const recentFiles = useAppStore((s) => s.prefs.recentFiles)

  const [query, setQuery] = useState('')
  const [activeIdx, setActiveIdx] = useState(0)
  const inputRef = useRef<HTMLInputElement>(null)

  useEffect(() => {
    if (open) {
      setQuery('')
      setActiveIdx(0)
      requestAnimationFrame(() => inputRef.current?.focus())
    }
  }, [open])

  const allCandidates = useMemo(() => {
    const map = new Map<string, CandidateItem>()
    for (const ws of workspaces) {
      const rootLabel = ws.path.split(/[\\/]/).filter(Boolean).pop() || ws.path
      const items: CandidateItem[] = []
      collectTreeFiles(ws.tree, rootLabel, items)
      for (const item of items) {
        map.set(item.filePath.toLowerCase(), item)
      }
    }
    for (const rf of recentFiles) {
      const key = rf.toLowerCase()
      if (!map.has(key)) {
        map.set(key, {
          filePath: rf,
          fileName: rf.split(/[\\/]/).pop() || rf,
          hint: '最近打开'
        })
      }
    }
    return Array.from(map.values())
  }, [recentFiles, workspaces])

  const filtered = useMemo(() => {
    const q = query.trim()
    if (!q) return allCandidates.slice(0, 40)
    return allCandidates
      .map((item) => ({
        item,
        score: Math.max(fuzzyScore(item.fileName, q) * 1.5, fuzzyScore(item.filePath, q))
      }))
      .filter((x) => x.score > 0)
      .sort((a, b) => b.score - a.score)
      .slice(0, 40)
      .map((x) => x.item)
  }, [allCandidates, query])

  useEffect(() => {
    setActiveIdx(0)
  }, [query])

  if (!open) return null

  const choose = (item: CandidateItem | undefined) => {
    if (!item) return
    setOpen(false)
    onSelectFile(item.filePath)
  }

  return (
    <div className="mdsr-quickopen-backdrop no-print" onClick={() => setOpen(false)}>
      <div className="mdsr-quickopen-modal" onClick={(e) => e.stopPropagation()}>
        <div className="mdsr-quickopen-input-row">
          <Search size={15} className="mdsr-quickopen-icon" />
          <input
            ref={inputRef}
            value={query}
            placeholder="输入文件名快速跳转... (Ctrl+P)"
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Escape') {
                e.preventDefault()
                setOpen(false)
              } else if (e.key === 'ArrowDown') {
                e.preventDefault()
                if (filtered.length > 0) setActiveIdx((i) => (i + 1) % filtered.length)
              } else if (e.key === 'ArrowUp') {
                e.preventDefault()
                if (filtered.length > 0) {
                  setActiveIdx((i) => (i - 1 + filtered.length) % filtered.length)
                }
              } else if (e.key === 'Enter') {
                e.preventDefault()
                choose(filtered[activeIdx])
              }
            }}
          />
        </div>

        <div className="mdsr-quickopen-list">
          {filtered.length === 0 ? (
            <div className="mdsr-quickopen-empty">未找到匹配的 Markdown 文件</div>
          ) : (
            filtered.map((item, idx) => (
              <button
                key={item.filePath}
                type="button"
                className={`mdsr-quickopen-item ${idx === activeIdx ? 'active' : ''}`}
                onMouseEnter={() => setActiveIdx(idx)}
                onClick={() => choose(item)}
              >
                <FileText size={14} className="mdsr-tree-icon" />
                <span className="mdsr-quickopen-meta">
                  <span className="mdsr-quickopen-name">{item.fileName}</span>
                  <span className="mdsr-quickopen-path">{item.filePath}</span>
                </span>
                <span className="mdsr-quickopen-tag">{item.hint}</span>
              </button>
            ))
          )}
        </div>
      </div>
    </div>
  )
}
