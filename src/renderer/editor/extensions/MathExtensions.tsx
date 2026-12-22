import React, { useEffect, useMemo, useRef, useState } from 'react'
import { Node, InputRule, mergeAttributes } from '@tiptap/core'
import { NodeViewWrapper, ReactNodeViewRenderer, type NodeViewProps } from '@tiptap/react'

type KatexModule = typeof import('katex').default

let cachedKatex: KatexModule | null = null
let katexPromise: Promise<KatexModule> | null = null

/** 按需动态加载 KaTeX 与样式表，无公式文档零加载 */
function loadKatex(): Promise<KatexModule> {
  if (cachedKatex) return Promise.resolve(cachedKatex)
  if (!katexPromise) {
    katexPromise = Promise.all([import('katex'), import('katex/dist/katex.min.css')]).then(
      ([mod]) => {
        cachedKatex = mod.default
        return mod.default
      }
    )
  }
  return katexPromise
}

function useKatexReady(): boolean {
  const [ready, setReady] = useState(Boolean(cachedKatex))
  useEffect(() => {
    if (cachedKatex) return
    let alive = true
    void loadKatex().then(() => {
      if (alive) setReady(true)
    })
    return () => {
      alive = false
    }
  }, [])
  return ready
}

function escapeHtml(raw: string): string {
  return raw.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
}

function renderKatexSafe(latex: string, displayMode: boolean): { html: string; error?: string } {
  const trimmed = latex.trim()
  if (!trimmed) {
    return {
      html: `<span class="mdsr-math-placeholder">${displayMode ? '点击输入 LaTeX 块级公式...' : '公式'}</span>`
    }
  }
  if (!cachedKatex) {
    return { html: `<span class="mdsr-math-placeholder">${escapeHtml(trimmed)}</span>` }
  }
  try {
    const html = cachedKatex.renderToString(trimmed, {
      displayMode,
      throwOnError: false,
      strict: 'ignore',
      trust: false
    })
    return { html }
  } catch (err) {
    return {
      html: `<span class="mdsr-math-error">${String(err)}</span>`,
      error: String(err)
    }
  }
}

const MathInlineView: React.FC<NodeViewProps> = ({ node, updateAttributes, selected, editor }) => {
  const latex = String(node.attrs.latex ?? '')
  const [editing, setEditing] = useState(latex === '')
  const [draft, setDraft] = useState(latex)
  const inputRef = useRef<HTMLInputElement>(null)

  useEffect(() => {
    setDraft(latex)
  }, [latex])

  useEffect(() => {
    if (editing) {
      requestAnimationFrame(() => inputRef.current?.focus())
    }
  }, [editing])

  const katexReady = useKatexReady()
  const rendered = useMemo(
    () => renderKatexSafe(editing ? draft : latex, false),
    [editing, draft, latex, katexReady]
  )

  const commit = () => {
    updateAttributes({ latex: draft })
    setEditing(false)
    editor.commands.focus()
  }

  return (
    <NodeViewWrapper
      as="span"
      className={`mdsr-math-inline ${selected ? 'is-selected' : ''} ${editing ? 'is-editing' : ''}`}
      contentEditable={false}
    >
      <span
        className="mdsr-math-inline-render"
        onClick={(e) => {
          e.stopPropagation()
          setEditing(true)
        }}
        title="点击编辑行内公式"
        dangerouslySetInnerHTML={{ __html: rendered.html }}
      />
      {editing && (
        <span className="mdsr-math-inline-popover" onClick={(e) => e.stopPropagation()}>
          <span className="mdsr-math-delim">$</span>
          <input
            ref={inputRef}
            className="mdsr-math-inline-input"
            value={draft}
            placeholder="E = mc^2"
            onChange={(e) => {
              setDraft(e.target.value)
              updateAttributes({ latex: e.target.value })
            }}
            onBlur={commit}
            onKeyDown={(e) => {
              if (e.key === 'Enter' || e.key === 'Escape') {
                e.preventDefault()
                commit()
              }
            }}
          />
          <span className="mdsr-math-delim">$</span>
        </span>
      )}
    </NodeViewWrapper>
  )
}

const MathBlockView: React.FC<NodeViewProps> = ({ node, updateAttributes, selected, editor }) => {
  const latex = String(node.attrs.latex ?? '')
  const [editing, setEditing] = useState(latex.trim() === '')
  const [draft, setDraft] = useState(latex)
  const textareaRef = useRef<HTMLTextAreaElement>(null)

  useEffect(() => {
    setDraft(latex)
  }, [latex])

  useEffect(() => {
    if (editing) {
      requestAnimationFrame(() => {
        const el = textareaRef.current
        if (el) {
          el.focus()
          el.style.height = 'auto'
          el.style.height = `${Math.max(56, el.scrollHeight)}px`
        }
      })
    }
  }, [editing])

  const katexReady = useKatexReady()
  const rendered = useMemo(
    () => renderKatexSafe(editing ? draft : latex, true),
    [editing, draft, latex, katexReady]
  )

  const finishEdit = () => {
    updateAttributes({ latex: draft })
    setEditing(false)
    editor.commands.focus()
  }

  return (
    <NodeViewWrapper
      className={`mdsr-math-block ${selected ? 'is-selected' : ''} ${editing ? 'is-editing' : ''}`}
      contentEditable={false}
    >
      {editing && (
        <div className="mdsr-math-block-editor" onClick={(e) => e.stopPropagation()}>
          <div className="mdsr-block-editor-header">
            <span>$$ LaTeX 数学公式</span>
            <button type="button" className="mdsr-mini-btn" onClick={finishEdit}>
              完成 (Esc)
            </button>
          </div>
          <textarea
            ref={textareaRef}
            className="mdsr-math-textarea"
            value={draft}
            placeholder="例如：\int_{-\infty}^{\infty} e^{-x^2}\,dx = \sqrt{\pi}"
            onChange={(e) => {
              setDraft(e.target.value)
              updateAttributes({ latex: e.target.value })
              e.target.style.height = 'auto'
              e.target.style.height = `${Math.max(56, e.target.scrollHeight)}px`
            }}
            onBlur={finishEdit}
            onKeyDown={(e) => {
              if (e.key === 'Escape' || (e.key === 'Enter' && (e.ctrlKey || e.metaKey))) {
                e.preventDefault()
                finishEdit()
              }
            }}
          />
        </div>
      )}

      <div
        className="mdsr-math-block-preview"
        onClick={() => setEditing(true)}
        title="点击编辑数学公式"
        dangerouslySetInnerHTML={{ __html: rendered.html }}
      />
    </NodeViewWrapper>
  )
}

export const MathInline = Node.create({
  name: 'mathInline',
  group: 'inline',
  inline: true,
  atom: true,

  addAttributes() {
    return {
      latex: {
        default: ''
      }
    }
  },

  parseHTML() {
    return [{ tag: 'span[data-math-inline]' }]
  },

  renderHTML({ HTMLAttributes }) {
    return ['span', mergeAttributes(HTMLAttributes, { 'data-math-inline': '' })]
  },

  addNodeView() {
    return ReactNodeViewRenderer(MathInlineView)
  },

  addInputRules() {
    return [
      new InputRule({
        find: /(?<!\$)\$([^$\n]+?)\$$/,
        handler: ({ state, range, match }) => {
          const latex = match[1]
          if (!latex || !latex.trim()) return null
          const node = this.type.create({ latex: latex.trim() })
          state.tr.replaceWith(range.from, range.to, node)
        }
      })
    ]
  }
})

export const MathBlock = Node.create({
  name: 'mathBlock',
  group: 'block',
  atom: true,

  addAttributes() {
    return {
      latex: {
        default: ''
      }
    }
  },

  parseHTML() {
    return [{ tag: 'div[data-math-block]' }]
  },

  renderHTML({ HTMLAttributes }) {
    return ['div', mergeAttributes(HTMLAttributes, { 'data-math-block': '' })]
  },

  addNodeView() {
    return ReactNodeViewRenderer(MathBlockView)
  },

  addInputRules() {
    return [
      new InputRule({
        find: /^\$\$\s$/,
        handler: ({ state, range }) => {
          const node = this.type.create({ latex: '' })
          state.tr.replaceWith(range.from - 1, range.to, node)
        }
      })
    ]
  }
})
