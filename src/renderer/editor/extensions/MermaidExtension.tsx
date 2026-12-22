import React, { useEffect, useId, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { Node, InputRule, mergeAttributes } from '@tiptap/core'
import { NodeViewWrapper, ReactNodeViewRenderer, type NodeViewProps } from '@tiptap/react'
import { Code2, Maximize2, RotateCcw, X, ZoomIn, ZoomOut } from 'lucide-react'
import { BUILTIN_THEMES } from '@shared/constants'
import { useAppStore } from '../../stores/appStore'

type MermaidModule = typeof import('mermaid').default

let mermaidPromise: Promise<MermaidModule> | null = null
let lastMermaidDark: boolean | null = null

const MIN_INLINE_ZOOM = 0.5
const MAX_INLINE_ZOOM = 4
const ZOOM_STEP = 0.25

/** 按需动态加载 Mermaid，避免打开无流程图文档时占用数十 MB 内存 */
async function loadMermaid(isDark: boolean): Promise<MermaidModule> {
  if (!mermaidPromise) {
    mermaidPromise = import('mermaid').then((m) => m.default)
  }
  const mermaid = await mermaidPromise
  if (lastMermaidDark !== isDark) {
    lastMermaidDark = isDark
    mermaid.initialize({
      startOnLoad: false,
      securityLevel: 'loose',
      theme: isDark ? 'dark' : 'default',
      fontFamily: '"Microsoft YaHei UI", "Segoe UI", sans-serif'
    })
  }
  return mermaid
}

function clampZoom(val: number, min: number, max: number): number {
  return Math.round(Math.min(max, Math.max(min, val)) * 100) / 100
}

/** 从 Mermaid 生成的 SVG 字符串中提取原始宽度（优先 viewBox） */
function extractSvgNaturalWidth(svgMarkup: string): number | null {
  const vbMatch = svgMarkup.match(/viewBox=["'][\s]*[\d.-]+[\s,]+[\d.-]+[\s,]+([\d.]+)[\s,]+([\d.]+)[\s]*["']/i)
  if (vbMatch) {
    const w = parseFloat(vbMatch[1])
    if (Number.isFinite(w) && w > 0) return w
  }
  const wMatch = svgMarkup.match(/<svg[^>]*\bwidth=["']([\d.]+)(?:px)?["']/i)
  if (wMatch) {
    const w = parseFloat(wMatch[1])
    if (Number.isFinite(w) && w > 0) return w
  }
  return null
}

interface MermaidLightboxProps {
  svg: string
  onClose: () => void
}

const MermaidLightbox: React.FC<MermaidLightboxProps> = ({ svg, onClose }) => {
  const naturalWidth = extractSvgNaturalWidth(svg) ?? 960
  const [scale, setScale] = useState(1)
  const [offset, setOffset] = useState({ x: 0, y: 0 })
  const [dragging, setDragging] = useState(false)
  const dragStartRef = useRef({ mouseX: 0, mouseY: 0, offsetX: 0, offsetY: 0 })

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault()
        onClose()
      } else if (e.key === '+' || e.key === '=') {
        setScale((s) => clampZoom(s + ZOOM_STEP, 0.3, 6))
      } else if (e.key === '-') {
        setScale((s) => clampZoom(s - ZOOM_STEP, 0.3, 6))
      } else if (e.key === '0') {
        setScale(1)
        setOffset({ x: 0, y: 0 })
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [onClose])

  const handleWheel = (e: React.WheelEvent<HTMLDivElement>) => {
    e.preventDefault()
    const delta = e.deltaY < 0 ? 0.15 : -0.15
    setScale((s) => clampZoom(s + delta, 0.3, 6))
  }

  const handleMouseDown = (e: React.MouseEvent<HTMLDivElement>) => {
    if (e.button !== 0) return
    e.preventDefault()
    setDragging(true)
    dragStartRef.current = {
      mouseX: e.clientX,
      mouseY: e.clientY,
      offsetX: offset.x,
      offsetY: offset.y
    }
  }

  const handleMouseMove = (e: React.MouseEvent<HTMLDivElement>) => {
    if (!dragging) return
    setOffset({
      x: Math.round(dragStartRef.current.offsetX + (e.clientX - dragStartRef.current.mouseX)),
      y: Math.round(dragStartRef.current.offsetY + (e.clientY - dragStartRef.current.mouseY))
    })
  }

  const stopDragging = () => setDragging(false)

  const resetView = () => {
    setScale(1)
    setOffset({ x: 0, y: 0 })
  }

  // 直接按真实像素宽度渲染 SVG（避免 transform: scale 触发低分辨率位图拉伸导致文字模糊）
  const renderedWidth = Math.max(240, Math.round(naturalWidth * scale))

  return createPortal(
    <div
      className="mdsr-mermaid-lightbox no-print"
      onClick={onClose}
      onMouseMove={handleMouseMove}
      onMouseUp={stopDragging}
      onMouseLeave={stopDragging}
    >
      <div className="mdsr-mermaid-lightbox-toolbar" onClick={(e) => e.stopPropagation()}>
        <button
          type="button"
          title="缩小 (-)"
          onClick={() => setScale((s) => clampZoom(s - ZOOM_STEP, 0.3, 6))}
        >
          <ZoomOut size={15} />
        </button>
        <button type="button" className="zoom-label" title="重置缩放 (0)" onClick={resetView}>
          {Math.round(scale * 100)}%
        </button>
        <button
          type="button"
          title="放大 (+)"
          onClick={() => setScale((s) => clampZoom(s + ZOOM_STEP, 0.3, 6))}
        >
          <ZoomIn size={15} />
        </button>
        <button type="button" title="重置位置与比例" onClick={resetView}>
          <RotateCcw size={14} />
        </button>
        <span className="mdsr-mermaid-lightbox-hint">滚轮缩放 · 左键拖拽平移</span>
        <button type="button" title="关闭 (Esc)" onClick={onClose}>
          <X size={16} />
        </button>
      </div>

      <div
        className={`mdsr-mermaid-lightbox-stage ${dragging ? 'is-dragging' : ''}`}
        onClick={(e) => e.stopPropagation()}
        onWheel={handleWheel}
        onMouseDown={handleMouseDown}
      >
        <div
          className="mdsr-mermaid-lightbox-canvas"
          style={{
            width: `${renderedWidth}px`,
            transform: `translate(${offset.x}px, ${offset.y}px)`
          }}
          dangerouslySetInnerHTML={{ __html: svg }}
        />
      </div>
    </div>,
    document.body
  )
}

const MermaidBlockView: React.FC<NodeViewProps> = ({ node, updateAttributes, selected, editor }) => {
  const code = String(node.attrs.code ?? '')
  const [editing, setEditing] = useState(code.trim() === '')
  const [draft, setDraft] = useState(code)
  const [svg, setSvg] = useState<string>('')
  const [error, setError] = useState<string | null>(null)
  const [zoom, setZoom] = useState<number>(1)
  const [lightboxOpen, setLightboxOpen] = useState(false)
  const textareaRef = useRef<HTMLTextAreaElement>(null)
  const previewRef = useRef<HTMLDivElement>(null)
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
        const mermaid = await loadMermaid(isDarkTheme)
        if (cancelled) return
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

  // 计算页内缩放宽度：
  // 100% 时按自然宽度（不超过容器宽度）完整铺开，避免 flex 下 width="100%" SVG 被压缩为 300px；
  // 放大/缩小时严格按同一基准宽度等比缩放，保证 75% < 100% < 125% 单调一致
  const svgContainerStyle: React.CSSProperties | undefined = (() => {
    if (!svg) return undefined
    const naturalW = extractSvgNaturalWidth(svg)
    if (zoom === 1) {
      return {
        width: '100%',
        maxWidth: naturalW ? `${Math.round(naturalW)}px` : '100%'
      }
    }
    const previewW = previewRef.current ? previewRef.current.clientWidth - 28 : 800
    const baseW = naturalW ? Math.min(naturalW, Math.max(previewW, 320)) : Math.max(previewW, 320)
    return {
      width: `${Math.round(baseW * zoom)}px`
    }
  })()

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

      {svg && (
        <div
          className="mdsr-mermaid-toolbar no-print"
          onClick={(e) => e.stopPropagation()}
        >
          <button
            type="button"
            title="缩小"
            onClick={() => setZoom((z) => clampZoom(z - ZOOM_STEP, MIN_INLINE_ZOOM, MAX_INLINE_ZOOM))}
          >
            <ZoomOut size={13} />
          </button>
          <button
            type="button"
            className="zoom-label"
            title="点击重置为 100%"
            onClick={() => setZoom(1)}
          >
            {Math.round(zoom * 100)}%
          </button>
          <button
            type="button"
            title="放大"
            onClick={() => setZoom((z) => clampZoom(z + ZOOM_STEP, MIN_INLINE_ZOOM, MAX_INLINE_ZOOM))}
          >
            <ZoomIn size={13} />
          </button>
          <button
            type="button"
            title="全屏查看（支持滚轮缩放与拖拽）"
            onClick={() => setLightboxOpen(true)}
          >
            <Maximize2 size={13} />
          </button>
          <button
            type="button"
            title="编辑 Mermaid 代码"
            onClick={() => setEditing((v) => !v)}
          >
            <Code2 size={13} />
          </button>
        </div>
      )}

      <div
        ref={previewRef}
        className={`mdsr-mermaid-preview ${zoom > 1 ? 'is-zoomed' : ''}`}
        onDoubleClick={() => setEditing(true)}
        onClick={() => {
          if (!svg) setEditing(true)
        }}
        title={svg ? '双击编辑 Mermaid 代码，右上角可放大/全屏查看' : '点击输入 Mermaid 图表代码'}
      >
        {error && <div className="mdsr-mermaid-error">Mermaid 语法错误：{error}</div>}
        {svg ? (
          <div
            className={`mdsr-mermaid-svg ${zoom !== 1 ? 'is-scaled' : ''}`}
            style={svgContainerStyle}
            dangerouslySetInnerHTML={{ __html: svg }}
          />
        ) : (
          !error && <div className="mdsr-mermaid-empty">点击输入 Mermaid 图表代码...</div>
        )}
      </div>

      {lightboxOpen && svg && (
        <MermaidLightbox svg={svg} onClose={() => setLightboxOpen(false)} />
      )}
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
