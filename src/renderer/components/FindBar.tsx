import React, { useEffect, useRef, useState } from 'react'
import { ChevronDown, ChevronUp, Replace, X } from 'lucide-react'
import { useAppStore } from '../stores/appStore'

interface FindBarProps {
  onSearchChange: (query: string, caseSensitive: boolean, useRegex: boolean) => { count: number; active: number }
  onStep: (delta: 1 | -1) => { count: number; active: number }
  onReplaceOne: (replacement: string) => { count: number; active: number }
  onReplaceAll: (query: string, replacement: string, caseSensitive: boolean, useRegex: boolean) => number
  onClear: () => void
}

export const FindBar: React.FC<FindBarProps> = ({
  onSearchChange,
  onStep,
  onReplaceOne,
  onReplaceAll,
  onClear
}) => {
  const findOpen = useAppStore((s) => s.findOpen)
  const showReplace = useAppStore((s) => s.findReplaceVisible)
  const setFindOpen = useAppStore((s) => s.setFindOpen)
  const showToast = useAppStore((s) => s.showToast)

  const [query, setQuery] = useState('')
  const [replacement, setReplacement] = useState('')
  const [caseSensitive, setCaseSensitive] = useState(false)
  const [useRegex, setUseRegex] = useState(false)
  const [matchInfo, setMatchInfo] = useState({ count: 0, active: 0 })
  const inputRef = useRef<HTMLInputElement>(null)

  useEffect(() => {
    if (findOpen) {
      requestAnimationFrame(() => {
        inputRef.current?.focus()
        inputRef.current?.select()
      })
    } else {
      onClear()
      setMatchInfo({ count: 0, active: 0 })
    }
  }, [findOpen, onClear])

  useEffect(() => {
    if (!findOpen) return
    const info = onSearchChange(query, caseSensitive, useRegex)
    setMatchInfo(info)
  }, [query, caseSensitive, useRegex, findOpen, onSearchChange])

  if (!findOpen) return null

  return (
    <div className="mdsr-findbar no-print">
      <div className="mdsr-find-row">
        <button
          type="button"
          className={`mdsr-find-icon-btn ${showReplace ? 'active' : ''}`}
          title="展开/收起替换"
          onClick={() => setFindOpen(true, !showReplace)}
        >
          <Replace size={13} />
        </button>

        <input
          ref={inputRef}
          className="mdsr-find-input"
          placeholder="查找内容..."
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              e.preventDefault()
              setMatchInfo(onStep(e.shiftKey ? -1 : 1))
            } else if (e.key === 'Escape') {
              setFindOpen(false)
            }
          }}
        />

        <span className="mdsr-find-count">
          {query ? `${matchInfo.active} / ${matchInfo.count}` : ''}
        </span>

        <button
          type="button"
          className={`mdsr-find-toggle ${caseSensitive ? 'active' : ''}`}
          title="区分大小写"
          onClick={() => setCaseSensitive((v) => !v)}
        >
          Aa
        </button>
        <button
          type="button"
          className={`mdsr-find-toggle ${useRegex ? 'active' : ''}`}
          title="使用正则表达式"
          onClick={() => setUseRegex((v) => !v)}
        >
          .*
        </button>

        <button
          type="button"
          className="mdsr-find-icon-btn"
          title="上一个 (Shift+Enter)"
          onClick={() => setMatchInfo(onStep(-1))}
        >
          <ChevronUp size={14} />
        </button>
        <button
          type="button"
          className="mdsr-find-icon-btn"
          title="下一个 (Enter)"
          onClick={() => setMatchInfo(onStep(1))}
        >
          <ChevronDown size={14} />
        </button>
        <button
          type="button"
          className="mdsr-find-icon-btn"
          title="关闭 (Esc)"
          onClick={() => setFindOpen(false)}
        >
          <X size={14} />
        </button>
      </div>

      {showReplace && (
        <div className="mdsr-find-row">
          <span className="mdsr-find-spacer" />
          <input
            className="mdsr-find-input"
            placeholder="替换为..."
            value={replacement}
            onChange={(e) => setReplacement(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault()
                setMatchInfo(onReplaceOne(replacement))
              } else if (e.key === 'Escape') {
                setFindOpen(false)
              }
            }}
          />
          <button
            type="button"
            className="mdsr-find-action"
            onClick={() => setMatchInfo(onReplaceOne(replacement))}
          >
            替换
          </button>
          <button
            type="button"
            className="mdsr-find-action"
            onClick={() => {
              const count = onReplaceAll(query, replacement, caseSensitive, useRegex)
              setMatchInfo({ count: 0, active: 0 })
              showToast(`已替换 ${count} 处匹配`)
            }}
          >
            全部替换
          </button>
        </div>
      )}
    </div>
  )
}
