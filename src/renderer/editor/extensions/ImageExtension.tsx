import React, { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import Image from '@tiptap/extension-image'
import { NodeViewWrapper, ReactNodeViewRenderer, type NodeViewProps } from '@tiptap/react'
import { Maximize2, RotateCcw, X, ZoomIn, ZoomOut } from 'lucide-react'
import { useAppStore } from '../../stores/appStore'
import { resolveDisplayImageSrc } from '../../utils/imageUrl'

function clampScale(val: number): number {
  return Math.round(Math.min(5, Math.max(0.25, val)) * 100) / 100
}

const ImageLightbox: React.FC<{ src: string; alt: string; onClose: () => void }> = ({
  src,
  alt,
  onClose
}) => {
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
        setScale((s) => clampScale(s + 0.25))
      } else if (e.key === '-') {
        setScale((s) => clampScale(s - 0.25))
      } else if (e.key === '0') {
        setScale(1)
        setOffset({ x: 0, y: 0 })
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [onClose])

  const resetView = () => {
    setScale(1)
    setOffset({ x: 0, y: 0 })
  }

  return createPortal(
    <div
      className="mdsr-mermaid-lightbox no-print"
      onClick={onClose}
      onMouseMove={(e) => {
        if (!dragging) return
        setOffset({
          x: Math.round(dragStartRef.current.offsetX + (e.clientX - dragStartRef.current.mouseX)),
          y: Math.round(dragStartRef.current.offsetY + (e.clientY - dragStartRef.current.mouseY))
        })
      }}
      onMouseUp={() => setDragging(false)}
      onMouseLeave={() => setDragging(false)}
    >
      <div className="mdsr-mermaid-lightbox-toolbar" onClick={(e) => e.stopPropagation()}>
        <button type="button" title="缩小 (-)" onClick={() => setScale((s) => clampScale(s - 0.25))}>
          <ZoomOut size={15} />
        </button>
        <button type="button" className="zoom-label" title="重置缩放 (0)" onClick={resetView}>
          {Math.round(scale * 100)}%
        </button>
        <button type="button" title="放大 (+)" onClick={() => setScale((s) => clampScale(s + 0.25))}>
          <ZoomIn size={15} />
        </button>
        <button type="button" title="重置视图" onClick={resetView}>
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
        onWheel={(e) => {
          e.preventDefault()
          setScale((s) => clampScale(s + (e.deltaY < 0 ? 0.15 : -0.15)))
        }}
        onMouseDown={(e) => {
          if (e.button !== 0) return
          e.preventDefault()
          setDragging(true)
          dragStartRef.current = {
            mouseX: e.clientX,
            mouseY: e.clientY,
            offsetX: offset.x,
            offsetY: offset.y
          }
        }}
      >
        <img
          src={src}
          alt={alt}
          className="mdsr-image-lightbox-img"
          style={{
            transform: `translate(${offset.x}px, ${offset.y}px) scale(${scale})`
          }}
          draggable={false}
        />
      </div>
    </div>,
    document.body
  )
}

const ImageNodeView: React.FC<NodeViewProps> = ({ node, selected, updateAttributes }) => {
  const docPath = useAppStore((s) => s.filePath)
  const rawSrc = String(node.attrs.src ?? '')
  const alt = String(node.attrs.alt ?? '')
  const title = node.attrs.title ? String(node.attrs.title) : undefined
  const widthAttr = node.attrs.width ? String(node.attrs.width) : null

  const [failed, setFailed] = useState(false)
  const [lightboxOpen, setLightboxOpen] = useState(false)
  const [dragWidthPx, setDragWidthPx] = useState<number | null>(null)
  const imgRef = useRef<HTMLImageElement>(null)

  const displaySrc = resolveDisplayImageSrc(rawSrc, docPath)

  useEffect(() => {
    setFailed(false)
  }, [displaySrc])

  const startResize = (e: React.MouseEvent) => {
    e.preventDefault()
    e.stopPropagation()
    const imgEl = imgRef.current
    if (!imgEl) return
    const startX = e.clientX
    const startW = imgEl.getBoundingClientRect().width
    let latestW = Math.round(startW)

    const onMove = (ev: MouseEvent) => {
      latestW = Math.max(80, Math.round(startW + (ev.clientX - startX)))
      setDragWidthPx(latestW)
    }
    const onUp = () => {
      document.removeEventListener('mousemove', onMove)
      document.removeEventListener('mouseup', onUp)
      setDragWidthPx(null)
      updateAttributes({ width: `${latestW}px` })
    }
    document.addEventListener('mousemove', onMove)
    document.addEventListener('mouseup', onUp)
  }

  const appliedWidth = dragWidthPx !== null ? `${dragWidthPx}px` : widthAttr || undefined

  return (
    <NodeViewWrapper
      as="span"
      className={`mdsr-image-wrapper ${selected ? 'is-selected' : ''}`}
      style={appliedWidth ? { width: appliedWidth } : undefined}
      contentEditable={false}
    >
      {failed ? (
        <span className="mdsr-image-broken" title={rawSrc}>
          图片加载失败：{alt || rawSrc}
        </span>
      ) : (
        <>
          <img
            ref={imgRef}
            src={displaySrc}
            alt={alt}
            title={title || alt || '双击全屏查看大图'}
            className="mdsr-image-el"
            style={appliedWidth ? { width: '100%' } : undefined}
            onError={() => setFailed(true)}
            onLoad={() => setFailed(false)}
            onDoubleClick={() => setLightboxOpen(true)}
            draggable={false}
          />

          <span className="mdsr-image-toolbar no-print" onClick={(e) => e.stopPropagation()}>
            <button
              type="button"
              className={widthAttr === '50%' ? 'active' : ''}
              title="缩放到 50%"
              onClick={() => updateAttributes({ width: '50%' })}
            >
              50%
            </button>
            <button
              type="button"
              className={widthAttr === '75%' ? 'active' : ''}
              title="缩放到 75%"
              onClick={() => updateAttributes({ width: '75%' })}
            >
              75%
            </button>
            <button
              type="button"
              className={!widthAttr ? 'active' : ''}
              title="恢复默认原始宽度"
              onClick={() => updateAttributes({ width: null })}
            >
              原宽
            </button>
            <button
              type="button"
              title="全屏放大查看"
              onClick={() => setLightboxOpen(true)}
            >
              <Maximize2 size={12} />
            </button>
          </span>

          <span
            className="mdsr-image-resizer no-print"
            title="拖拽调整图片宽度"
            onMouseDown={startResize}
          />
        </>
      )}

      {lightboxOpen && !failed && (
        <ImageLightbox src={displaySrc} alt={alt} onClose={() => setLightboxOpen(false)} />
      )}
    </NodeViewWrapper>
  )
}

export const LocalAwareImage = Image.extend({
  inline: true,
  group: 'inline',
  draggable: true,

  addAttributes() {
    return {
      ...this.parent?.(),
      width: {
        default: null,
        parseHTML: (el) => el.getAttribute('width') || el.style.width || null,
        renderHTML: (attrs) => (attrs.width ? { width: String(attrs.width) } : {})
      }
    }
  },

  addNodeView() {
    return ReactNodeViewRenderer(ImageNodeView)
  }
})
