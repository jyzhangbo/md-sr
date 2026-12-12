import React, { useState } from 'react'
import Image from '@tiptap/extension-image'
import { NodeViewWrapper, ReactNodeViewRenderer, type NodeViewProps } from '@tiptap/react'
import { useAppStore } from '../../stores/appStore'
import { resolveDisplayImageSrc } from '../../utils/imageUrl'

const ImageNodeView: React.FC<NodeViewProps> = ({ node, selected }) => {
  const docPath = useAppStore((s) => s.filePath)
  const rawSrc = String(node.attrs.src ?? '')
  const alt = String(node.attrs.alt ?? '')
  const title = node.attrs.title ? String(node.attrs.title) : undefined
  const [failed, setFailed] = useState(false)

  const displaySrc = resolveDisplayImageSrc(rawSrc, docPath)

  return (
    <NodeViewWrapper
      as="span"
      className={`mdsr-image-wrapper ${selected ? 'is-selected' : ''}`}
      contentEditable={false}
    >
      {failed ? (
        <span className="mdsr-image-broken" title={rawSrc}>
          图片加载失败：{alt || rawSrc}
        </span>
      ) : (
        <img
          src={displaySrc}
          alt={alt}
          title={title || alt}
          className="mdsr-image-el"
          onError={() => setFailed(true)}
          onLoad={() => setFailed(false)}
          draggable={false}
        />
      )}
    </NodeViewWrapper>
  )
}

export const LocalAwareImage = Image.extend({
  inline: true,
  group: 'inline',
  draggable: true,

  addNodeView() {
    return ReactNodeViewRenderer(ImageNodeView)
  }
})
