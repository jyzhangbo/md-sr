import { Mark, mergeAttributes } from '@tiptap/core'

export type InlineStyleTag = 'span' | 'font' | 'mark'

/** 过滤潜在危险的 CSS 表达式，保留常规颜色、背景、边框、内边距、圆角、字重等展示样式 */
export function sanitizeInlineCss(raw: string | null | undefined): string {
  if (!raw) return ''
  return raw
    .replace(/expression\s*\([^)]*\)/gi, '')
    .replace(/url\s*\([^)]*\)/gi, '')
    .replace(/javascript\s*:/gi, '')
    .replace(/@import/gi, '')
    .trim()
}

export const InlineStyleMark = Mark.create({
  name: 'inlineStyle',

  addAttributes() {
    return {
      tag: {
        default: 'span' as InlineStyleTag,
        parseHTML: (el) => {
          const explicit = el.getAttribute('data-mdsr-tag')
          if (explicit === 'font' || explicit === 'mark' || explicit === 'span') return explicit
          const lower = el.tagName.toLowerCase()
          if (lower === 'font' || lower === 'mark') return lower
          return 'span'
        }
      },
      style: {
        default: null as string | null,
        parseHTML: (el) => el.getAttribute('data-mdsr-style') || el.getAttribute('style') || null
      },
      color: {
        default: null as string | null,
        parseHTML: (el) => el.getAttribute('data-mdsr-color') || el.getAttribute('color') || null
      }
    }
  },

  parseHTML() {
    return [
      { tag: 'span[style]' },
      { tag: 'span[data-mdsr-tag]' },
      { tag: 'font[color]' },
      { tag: 'font[style]' },
      { tag: 'mark[style]' }
    ]
  },

  renderHTML({ HTMLAttributes }) {
    const tag = (HTMLAttributes.tag as InlineStyleTag) || 'span'
    const rawStyle = typeof HTMLAttributes.style === 'string' ? HTMLAttributes.style : ''
    const rawColor = typeof HTMLAttributes.color === 'string' ? HTMLAttributes.color.trim() : ''

    const safeStyle = sanitizeInlineCss(rawStyle)
    const parts: string[] = []
    if (rawColor && !/(^|;)\s*color\s*:/i.test(safeStyle)) {
      parts.push(`color:${rawColor}`)
    }
    if (safeStyle) {
      parts.push(safeStyle)
    }
    const mergedStyle = parts.join(';')

    const attrs: Record<string, string> = {
      class: 'mdsr-inline-styled',
      'data-mdsr-tag': tag
    }
    if (mergedStyle) attrs.style = mergedStyle
    if (rawStyle) attrs['data-mdsr-style'] = rawStyle
    if (rawColor) attrs['data-mdsr-color'] = rawColor

    return ['span', mergeAttributes(attrs), 0]
  }
})
