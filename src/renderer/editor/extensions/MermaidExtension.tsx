import React, { useEffect, useId, useRef, useState } from 'react'
import { Node, InputRule, mergeAttributes } from '@tiptap/core'
import { NodeViewWrapper, ReactNodeViewRenderer, type NodeViewProps } from '@tiptap/react'
import mermaid from 'mermaid'
import { BUILTIN_THEMES } from '@shared/constants'
import { useAppStore } from '../../stores/appStore'

let lastMermaidDark: boolean | null = null

function ensureMermaidTheme(isDark: boolean): void {
  if (lastMermaidDark === isDark) return
  lastMermaidDark = isDark
  mermaid.initialize({
    startOnLoad: false,
    securityLevel: 'loose',
    theme: isDark ? 'dark' : 'default',
    fontFamily: '"Microsoft YaHei UI", "Segoe UI", sans-serif'
  })
}

const MermaidBlockView: React.FC<NodeViewProps> = ({ node, updateAttributes, selected, editor }) => {
  const code = String(node.attrs.code ?? '')
  const [editing, setEditing] = useState(code.trim() === '')
  const [draft, setDraft] = useState(code)
  const [svg, setSvg] = useState<string>('')
  const [error, setError] = useState<string | null>(null)
  const textareaRef = useRef<HTMLTextAreaElement>(null)
  const reactId = useId().replace(/[^a-zA-Z0-9]/g, '')

  const themeId = useAppStore((s) => s.prefs.theme)
  const customThemes = useAppStore((s) => s.customThemes)
  const printLightOverride = useAppStore((s) => s.printLightOverride)

  const isDarkTheme = (() => {
    if (printLightOverride) return false
    const builtin = BUILTIN_THEMES.find((t) => t.id === themeId)
    if (builtin) return builtin.isDark
    const custom = customThemes.find((t) => t.id === themeId)
    return custom?.isDark ?? false
  })()

  useEffect(() => {
    setDraft(code)
  }, [code])

  useEffect(() => {
    if (editing) {
      requestAnimationFrame(() => {
        const el = textareaRef.current
        if (el) {
          el.focus()
          el.style.height = 'auto'
          el.style.height = `${Math.max(88, el.scrollHeight)}px`
        }
      })
    }
  }, [editing])

  useEffect(() => {
    const source = (editing ? draft : code).trim()
    if (!source) {
      setSvg('')
      setError(null)
      return
    }

    let cancelled = false
    const timer = setTimeout(async () => {
      try {
        ensureMermaidTheme(isDarkTheme)
        const renderId = `mdsr-mmd-${reactId}-${Date.now()}`
        const result = await mermaid.render(renderId, source)
        if (!cancelled) {
          setSvg(result.svg)
          setError(null)
        }
      } catch (err) {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : String(err))
        }
      }
    }, editing ? 220 : 10)

    return () => {
      cancelled = true
      clearTimeout(timer)
    }
  }, [code, draft, editing, isDarkTheme, reactId])

  const finishEdit = () => {
    updateAttributes({ code: draft })
    setEditing(false)
    editor.commands.focus()
  }

  return (
    <NodeViewWrapper
      className={`mdsr-mermaid-block ${selected ? 'is-selected' : ''} ${editing ? 'is-editing' : ''}`}
      contentEditable={false}
    >
      {editing && (
        <div className="mdsr-mermaid-editor" onClick={(e) => e.stopPropagation()}>
          <div className="mdsr-block-editor-header">
            <span>```mermaid 图表代码</span>
            <button type="button" className="mdsr-mini-btn" onClick={finishEdit}>
              完成 (Esc)
            </button>
          </div>
          <textarea
            ref={textareaRef}
            className="mdsr-mermaid-textarea"
            value={draft}
            placeholder={'flowchart LR\n  A[开始] --> B[结束]'}
            onChange={(e) => {
              setDraft(e.target.value)
              updateAttributes({ code: e.target.value })
              e.target.style.height = 'auto'
              e.target.style.height = `${Math.max(88, e.target.scrollHeight)}px`
            }}
            onBlur={finishEdit}
            onKeyDown={(e) => {
              if (e.key === 'Escape' || (e.key === 'Enter' && (e.ctrlKey || e.metaKey))) {
                e.preventDefault()
                finishEdit()
              } else if (e.key === 'Tab') {
                e.preventDefault()
                const target = e.currentTarget
                const start = target.selectionStart
                const end = target.selectionEnd
                const next = draft.slice(0, start) + '  ' + draft.slice(end)
                setDraft(next)
                updateAttributes({ code: next })
                requestAnimationFrame(() => {
                  target.selectionStart = target.selectionEnd = start + 2
                })
              }
            }}
          />
        </div>
      )}

      <div
        className="mdsr-mermaid-preview"
        onClick={() => setEditing(true)}
        title="点击编辑 Mermaid 图表"
      >
        {error && <div className="mdsr-mermaid-error">Mermaid 语法错误：{error}</div>}
        {svg ? (
          <div className="mdsr-mermaid-svg" dangerouslySetInnerHTML={{ __html: svg }} />
        ) : (
          !error && <div className="mdsr-mermaid-empty">点击输入 Mermaid 图表代码...</div>
        )}
      </div>
    </NodeViewWrapper>
  )
}

export const MermaidBlock = Node.create({
  name: 'mermaidBlock',
  group: 'block',
  atom: true,

  addAttributes() {
    return {
      code: {
        default: ''
      }
    }
  },

  parseHTML() {
    return [{ tag: 'div[data-mermaid-block]' }]
  },

  renderHTML({ HTMLAttributes }) {
    return ['div', mergeAttributes(HTMLAttributes, { 'data-mermaid-block': '' })]
  },

  addNodeView() {
    return ReactNodeViewRenderer(MermaidBlockView)
  },

  addInputRules() {
    return [
      new InputRule({
        find: /^```mermaid\s$/,
        handler: ({ state, range }) => {
          const node = this.type.create({ code: 'flowchart LR\n  A[开始] --> B[结束]' })
          state.tr.replaceWith(range.from - 1, range.to, node)
        }
      })
    ]
  }
})
