import type { JSONContent } from '@tiptap/core'
import { unified } from 'unified'
import remarkParse from 'remark-parse'
import remarkGfm from 'remark-gfm'
import remarkMath from 'remark-math'
import remarkStringify from 'remark-stringify'

type MdastNode = {
  type: string
  children?: MdastNode[]
  value?: string
  depth?: number
  ordered?: boolean
  start?: number | null
  checked?: boolean | null
  lang?: string | null
  meta?: string | null
  url?: string
  title?: string | null
  alt?: string | null
  align?: Array<'left' | 'right' | 'center' | null> | null
  spread?: boolean
  identifier?: string
  label?: string
}

const parser = unified().use(remarkParse).use(remarkGfm).use(remarkMath)

const stringifier = unified()
  .use(remarkGfm)
  .use(remarkMath)
  .use(remarkStringify, {
    bullet: '-',
    emphasis: '*',
    strong: '*',
    fence: '`',
    fences: true,
    listItemIndent: 'one',
    rule: '-',
    tightDefinitions: true
  })

type TipTapMark = { type: string; attrs?: Record<string, unknown> }

const CALLOUT_HEADER_RE = /^\[!(NOTE|TIP|IMPORTANT|WARNING|CAUTION)\](?:[ \t]+([^\n]*))?(?:\n([\s\S]*))?$/i

function parseHtmlImgTag(raw: string): JSONContent | null {
  if (!/^<img\b[^>]*\/?>$/i.test(raw)) return null
  const getAttr = (name: string): string | null => {
    const m = raw.match(new RegExp(`\\b${name}\\s*=\\s*(?:"([^"]*)"|'([^']*)'|([^\\s"'>]+))`, 'i'))
    return m ? (m[1] ?? m[2] ?? m[3] ?? '') : null
  }
  const src = getAttr('src')
  if (!src) return null
  return {
    type: 'image',
    attrs: {
      src,
      alt: getAttr('alt') ?? '',
      title: getAttr('title'),
      width: getAttr('width')
    }
  }
}

function splitHighlightedText(text: string, activeMarks: TipTapMark[]): JSONContent[] {
  const result: JSONContent[] = []
  const re = /==([^=\n]+?)==/g
  let lastIndex = 0
  let match: RegExpExecArray | null

  while ((match = re.exec(text)) !== null) {
    if (match.index > lastIndex) {
      result.push({
        type: 'text',
        text: text.slice(lastIndex, match.index),
        ...(activeMarks.length > 0 ? { marks: activeMarks } : {})
      })
    }
    result.push({
      type: 'text',
      text: match[1],
      marks: [...activeMarks, { type: 'highlight' }]
    })
    lastIndex = match.index + match[0].length
  }

  if (lastIndex < text.length) {
    result.push({
      type: 'text',
      text: text.slice(lastIndex),
      ...(activeMarks.length > 0 ? { marks: activeMarks } : {})
    })
  }
  return result
}

interface ParsedInlineStyleOpenTag {
  tag: 'span' | 'font' | 'mark'
  style: string | null
  color: string | null
}

function parseHtmlAttr(tagText: string, attrName: string): string | null {
  const re = new RegExp(`\\b${attrName}\\s*=\\s*(?:"([^"]*)"|'([^']*)'|([^\\s>]+))`, 'i')
  const match = tagText.match(re)
  if (!match) return null
  return (match[1] ?? match[2] ?? match[3] ?? '').trim() || null
}

/** 解析 <span style="..."> / <font color="..."> / <mark style="..."> 开标签 */
function parseInlineStyleOpenTag(html: string): ParsedInlineStyleOpenTag | null {
  const m = html.match(/^<(span|font|mark)\b([^>]*)>$/i)
  if (!m) return null
  const tag = m[1].toLowerCase() as 'span' | 'font' | 'mark'
  const attrs = m[2] ?? ''
  // 排除自闭合标签
  if (/\/\s*$/.test(attrs)) return null
  const style = parseHtmlAttr(attrs, 'style')
  const color = tag === 'font' ? parseHtmlAttr(attrs, 'color') : null
  if (!style && !color) return null
  return { tag, style, color }
}

/** 匹配对应嵌套层级的闭合标签索引 */
function findMatchingClosingHtmlIndex(
  nodes: MdastNode[],
  startIdx: number,
  tag: 'span' | 'font' | 'mark'
): number {
  const openRe = new RegExp(`^<${tag}\\b[^>]*>$`, 'i')
  const closeRe = new RegExp(`^<\\/${tag}\\s*>$`, 'i')
  let depth = 1
  for (let j = startIdx + 1; j < nodes.length; j++) {
    if (nodes[j].type !== 'html') continue
    const v = (nodes[j].value ?? '').trim()
    if (closeRe.test(v)) {
      depth -= 1
      if (depth === 0) return j
    } else if (openRe.test(v) && !/\/\s*>$/.test(v)) {
      depth += 1
    }
  }
  return -1
}

/** 解析独占一行的完整内联样式标签（如整行仅有一个 <span style="...">...</span>） */
function parseStandaloneInlineStyleHtml(html: string): JSONContent | null {
  const m = html.match(/^<(span|font|mark)\b([^>]*)>([\s\S]*?)<\/\1\s*>$/i)
  if (!m) return null
  const openInfo = parseInlineStyleOpenTag(`<${m[1]}${m[2]}>`)
  if (!openInfo) return null
  const innerText = m[3] ?? ''
  if (!innerText) return null
  return {
    type: 'text',
    text: innerText,
    marks: [
      {
        type: 'inlineStyle',
        attrs: {
          tag: openInfo.tag,
          style: openInfo.style,
          color: openInfo.color
        }
      }
    ]
  }
}

function convertInlineNodes(nodes: MdastNode[], activeMarks: TipTapMark[] = []): JSONContent[] {
  const result: JSONContent[] = []

  for (let i = 0; i < nodes.length; i++) {
    const node = nodes[i]
    switch (node.type) {
      case 'text': {
        if (node.value) {
          result.push(...splitHighlightedText(node.value, activeMarks))
        }
        break
      }
      case 'strong': {
        const nextMarks = [...activeMarks, { type: 'bold' }]
        result.push(...convertInlineNodes(node.children ?? [], nextMarks))
        break
      }
      case 'emphasis': {
        const nextMarks = [...activeMarks, { type: 'italic' }]
        result.push(...convertInlineNodes(node.children ?? [], nextMarks))
        break
      }
      case 'delete': {
        const nextMarks = [...activeMarks, { type: 'strike' }]
        result.push(...convertInlineNodes(node.children ?? [], nextMarks))
        break
      }
      case 'inlineCode': {
        if (node.value !== undefined) {
          const nextMarks = [...activeMarks, { type: 'code' }]
          result.push({
            type: 'text',
            text: node.value,
            marks: nextMarks
          })
        }
        break
      }
      case 'link': {
        const nextMarks = [
          ...activeMarks,
          {
            type: 'link',
            attrs: {
              href: node.url ?? '',
              title: node.title ?? null
            }
          }
        ]
        result.push(...convertInlineNodes(node.children ?? [], nextMarks))
        break
      }
      case 'image': {
        result.push({
          type: 'image',
          attrs: {
            src: node.url ?? '',
            alt: node.alt ?? '',
            title: node.title ?? null
          }
        })
        break
      }
      case 'inlineMath': {
        result.push({
          type: 'mathInline',
          attrs: {
            latex: node.value ?? ''
          }
        })
        break
      }
      case 'footnoteReference': {
        result.push({
          type: 'footnoteRef',
          attrs: {
            identifier: node.identifier ?? node.label ?? '1'
          }
        })
        break
      }
      case 'break': {
        result.push({ type: 'hardBreak' })
        break
      }
      case 'html': {
        const val = (node.value ?? '').trim()
        const imgNode = parseHtmlImgTag(val)
        if (imgNode) {
          result.push(imgNode)
          break
        }
        if (/^<br\s*\/?>$/i.test(val)) {
          result.push({ type: 'hardBreak' })
        } else if (/^<u>$/i.test(val)) {
          // Pair with closing </u> if present in same inline list
          const closeIdx = nodes.findIndex(
            (n, idx) => idx > i && n.type === 'html' && /^<\/u>$/i.test((n.value ?? '').trim())
          )
          if (closeIdx !== -1) {
            const inner = nodes.slice(i + 1, closeIdx)
            result.push(
              ...convertInlineNodes(inner, [...activeMarks, { type: 'underline' }])
            )
            i = closeIdx
            break
          }
          result.push({
            type: 'text',
            text: node.value ?? '',
            ...(activeMarks.length > 0 ? { marks: activeMarks } : {})
          })
        } else {
          const styleOpen = parseInlineStyleOpenTag(val)
          if (styleOpen) {
            const closeIdx = findMatchingClosingHtmlIndex(nodes, i, styleOpen.tag)
            if (closeIdx !== -1) {
              const inner = nodes.slice(i + 1, closeIdx)
              result.push(
                ...convertInlineNodes(inner, [
                  ...activeMarks,
                  {
                    type: 'inlineStyle',
                    attrs: {
                      tag: styleOpen.tag,
                      style: styleOpen.style,
                      color: styleOpen.color
                    }
                  }
                ])
              )
              i = closeIdx
              break
            }
          }
          if (node.value) {
            result.push({
              type: 'text',
              text: node.value,
              ...(activeMarks.length > 0 ? { marks: activeMarks } : {})
            })
          }
        }
        break
      }
      default: {
        if (node.children) {
          result.push(...convertInlineNodes(node.children, activeMarks))
        } else if (node.value) {
          result.push({
            type: 'text',
            text: node.value,
            ...(activeMarks.length > 0 ? { marks: activeMarks } : {})
          })
        }
      }
    }
  }

  return result
}

function convertBlockNodes(nodes: MdastNode[]): JSONContent[] {
  const result: JSONContent[] = []

  for (const node of nodes) {
    switch (node.type) {
      case 'paragraph': {
        const rawChildren = node.children ?? []
        if (
          rawChildren.length === 1 &&
          rawChildren[0].type === 'text' &&
          (rawChildren[0].value ?? '').trim().toLowerCase() === '[toc]'
        ) {
          result.push({ type: 'tocBlock' })
          break
        }
        const inline = convertInlineNodes(rawChildren)
        result.push(
          inline.length > 0
            ? { type: 'paragraph', content: inline }
            : { type: 'paragraph' }
        )
        break
      }
      case 'heading': {
        const level = Math.min(6, Math.max(1, node.depth ?? 1))
        const inline = convertInlineNodes(node.children ?? [])
        result.push({
          type: 'heading',
          attrs: { level },
          ...(inline.length > 0 ? { content: inline } : {})
        })
        break
      }
      case 'blockquote': {
        const rawChildren = node.children ?? []
        const firstChild = rawChildren[0]
        if (firstChild?.type === 'paragraph' && firstChild.children && firstChild.children.length > 0) {
          const firstInline = firstChild.children[0]
          if (firstInline.type === 'text' && firstInline.value) {
            const match = firstInline.value.match(CALLOUT_HEADER_RE)
            if (match) {
              const calloutType = match[1].toLowerCase()
              const title = (match[2] ?? '').trim()
              const restText = match[3] ?? ''
              const restFirstInlines: MdastNode[] = []
              if (restText) {
                restFirstInlines.push({ type: 'text', value: restText })
              }
              const tailInlines = firstChild.children.slice(1)
              // 若紧跟在 [!NOTE] 后的节点是显式换行 break，则剥离该换行
              const cleanedTail =
                !restText && tailInlines[0]?.type === 'break'
                  ? tailInlines.slice(1)
                  : tailInlines
              restFirstInlines.push(...cleanedTail)

              const calloutChildren: MdastNode[] = []
              if (restFirstInlines.length > 0) {
                calloutChildren.push({ type: 'paragraph', children: restFirstInlines })
              }
              calloutChildren.push(...rawChildren.slice(1))

              const inner = convertBlockNodes(calloutChildren)
              result.push({
                type: 'calloutBlock',
                attrs: { calloutType, title },
                content: inner.length > 0 ? inner : [{ type: 'paragraph' }]
              })
              break
            }
          }
        }
        const inner = convertBlockNodes(rawChildren)
        result.push({
          type: 'blockquote',
          content: inner.length > 0 ? inner : [{ type: 'paragraph' }]
        })
        break
      }
      case 'footnoteDefinition': {
        const inner = convertBlockNodes(node.children ?? [])
        result.push({
          type: 'footnoteDef',
          attrs: {
            identifier: node.identifier ?? node.label ?? '1'
          },
          content: inner.length > 0 ? inner : [{ type: 'paragraph' }]
        })
        break
      }
      case 'list': {
        const items = node.children ?? []
        const isTaskList =
          !node.ordered && items.some((item) => typeof item.checked === 'boolean')

        if (isTaskList) {
          result.push({
            type: 'taskList',
            content: items.map((item) => {
              const children = convertBlockNodes(item.children ?? [])
              return {
                type: 'taskItem',
                attrs: { checked: Boolean(item.checked) },
                content: children.length > 0 ? children : [{ type: 'paragraph' }]
              }
            })
          })
        } else if (node.ordered) {
          result.push({
            type: 'orderedList',
            attrs: { start: node.start ?? 1 },
            content: items.map((item) => {
              const children = convertBlockNodes(item.children ?? [])
              return {
                type: 'listItem',
                content: children.length > 0 ? children : [{ type: 'paragraph' }]
              }
            })
          })
        } else {
          result.push({
            type: 'bulletList',
            content: items.map((item) => {
              const children = convertBlockNodes(item.children ?? [])
              return {
                type: 'listItem',
                content: children.length > 0 ? children : [{ type: 'paragraph' }]
              }
            })
          })
        }
        break
      }
      case 'code': {
        const lang = (node.lang ?? '').trim().toLowerCase()
        if (lang === 'mermaid') {
          result.push({
            type: 'mermaidBlock',
            attrs: {
              code: node.value ?? ''
            }
          })
        } else {
          result.push({
            type: 'codeBlock',
            attrs: {
              language: node.lang ?? ''
            },
            ...(node.value
              ? { content: [{ type: 'text', text: node.value }] }
              : {})
          })
        }
        break
      }
      case 'math': {
        result.push({
          type: 'mathBlock',
          attrs: {
            latex: node.value ?? ''
          }
        })
        break
      }
      case 'thematicBreak': {
        result.push({ type: 'horizontalRule' })
        break
      }
      case 'table': {
        const alignments = node.align ?? []
        const rows = node.children ?? []
        const tableRows: JSONContent[] = rows.map((row, rowIndex) => {
          const cells = row.children ?? []
          const cellType = rowIndex === 0 ? 'tableHeader' : 'tableCell'
          return {
            type: 'tableRow',
            content: cells.map((cell, colIndex) => {
              const align = alignments[colIndex] ?? null
              const inline = convertInlineNodes(cell.children ?? [])
              return {
                type: cellType,
                attrs: {
                  colspan: 1,
                  rowspan: 1,
                  ...(align ? { textAlign: align } : {})
                },
                content: [
                  inline.length > 0
                    ? { type: 'paragraph', content: inline }
                    : { type: 'paragraph' }
                ]
              }
            })
          }
        })
        if (tableRows.length > 0) {
          result.push({
            type: 'table',
            content: tableRows
          })
        }
        break
      }
      case 'html': {
        const val = (node.value ?? '').trim()
        const imgNode = parseHtmlImgTag(val)
        if (imgNode) {
          result.push({ type: 'paragraph', content: [imgNode] })
        } else {
          const styledText = parseStandaloneInlineStyleHtml(val)
          if (styledText) {
            result.push({ type: 'paragraph', content: [styledText] })
          } else if (node.value) {
            result.push({
              type: 'paragraph',
              content: [{ type: 'text', text: node.value }]
            })
          }
        }
        break
      }
      default: {
        if (node.children) {
          result.push(...convertBlockNodes(node.children))
        } else if (node.value) {
          result.push({
            type: 'paragraph',
            content: [{ type: 'text', text: node.value }]
          })
        }
      }
    }
  }

  return result
}

export function markdownToDoc(markdown: string): JSONContent {
  const normalized = markdown.replace(/\r\n/g, '\n')
  if (!normalized.trim()) {
    return {
      type: 'doc',
      content: [{ type: 'paragraph' }]
    }
  }

  const content: JSONContent[] = []
  let body = normalized

  // 提取文档开头的 YAML Frontmatter（需包含 key: value 行，避免误判普通分割线）
  const fmMatch = body.match(/^---\n([\s\S]*?)\n---(?:\n+|$)/)
  if (fmMatch && /^\s*[A-Za-z0-9_\-\u4e00-\u9fa5]+\s*:/m.test(fmMatch[1])) {
    content.push({
      type: 'frontmatterBlock',
      attrs: { raw: fmMatch[1] }
    })
    body = body.slice(fmMatch[0].length)
  }

  if (body.trim()) {
    const mdast = parser.parse(body) as unknown as MdastNode
    content.push(...convertBlockNodes(mdast.children ?? []))
  }

  return {
    type: 'doc',
    content: content.length > 0 ? content : [{ type: 'paragraph' }]
  }
}

// ============================================================
// TipTap JSON -> MDAST -> Markdown
// ============================================================

function wrapWithMarks(node: MdastNode, marks: TipTapMark[]): MdastNode[] {
  let current: MdastNode[] = [node]

  // Order marks so code is innermost, link is outermost
  const priority: Record<string, number> = {
    code: 1,
    bold: 2,
    italic: 3,
    strike: 4,
    underline: 5,
    highlight: 6,
    inlineStyle: 7,
    link: 8
  }
  const sorted = [...marks].sort(
    (a, b) => (priority[a.type] ?? 10) - (priority[b.type] ?? 10)
  )

  for (const mark of sorted) {
    switch (mark.type) {
      case 'code': {
        if (current.length === 1 && current[0].type === 'text') {
          current = [{ type: 'inlineCode', value: current[0].value ?? '' }]
        }
        break
      }
      case 'bold': {
        current = [{ type: 'strong', children: current }]
        break
      }
      case 'italic': {
        current = [{ type: 'emphasis', children: current }]
        break
      }
      case 'strike': {
        current = [{ type: 'delete', children: current }]
        break
      }
      case 'underline': {
        current = [
          { type: 'html', value: '<u>' },
          ...current,
          { type: 'html', value: '</u>' }
        ]
        break
      }
      case 'highlight': {
        current = [
          { type: 'html', value: '==' },
          ...current,
          { type: 'html', value: '==' }
        ]
        break
      }
      case 'inlineStyle': {
        const tag =
          mark.attrs?.tag === 'font' || mark.attrs?.tag === 'mark' ? mark.attrs.tag : 'span'
        const attrParts: string[] = []
        if (tag === 'font' && mark.attrs?.color) {
          attrParts.push(`color="${String(mark.attrs.color)}"`)
        }
        if (mark.attrs?.style) {
          attrParts.push(`style="${String(mark.attrs.style)}"`)
        }
        const openTag = attrParts.length > 0 ? `<${tag} ${attrParts.join(' ')}>` : `<${tag}>`
        current = [
          { type: 'html', value: openTag },
          ...current,
          { type: 'html', value: `</${tag}>` }
        ]
        break
      }
      case 'link': {
        current = [
          {
            type: 'link',
            url: String(mark.attrs?.href ?? ''),
            title: mark.attrs?.title ? String(mark.attrs.title) : null,
            children: current
          }
        ]
        break
      }
    }
  }

  return current
}

function tiptapInlineToMdast(nodes: JSONContent[] = []): MdastNode[] {
  const result: MdastNode[] = []

  for (const node of nodes) {
    switch (node.type) {
      case 'text': {
        const textNode: MdastNode = { type: 'text', value: node.text ?? '' }
        const marks = (node.marks ?? []) as TipTapMark[]
        result.push(...wrapWithMarks(textNode, marks))
        break
      }
      case 'hardBreak': {
        result.push({ type: 'break' })
        break
      }
      case 'image': {
        const src = String(node.attrs?.src ?? '')
        const alt = String(node.attrs?.alt ?? '')
        const title = node.attrs?.title ? String(node.attrs.title) : null
        const width = node.attrs?.width ? String(node.attrs.width) : null
        if (width) {
          const esc = (s: string) => s.replace(/"/g, '&quot;')
          const attrs = [
            `src="${esc(src)}"`,
            alt ? `alt="${esc(alt)}"` : '',
            title ? `title="${esc(title)}"` : '',
            `width="${esc(width)}"`
          ]
            .filter(Boolean)
            .join(' ')
          result.push({ type: 'html', value: `<img ${attrs} />` })
        } else {
          result.push({
            type: 'image',
            url: src,
            alt,
            title
          })
        }
        break
      }
      case 'mathInline': {
        result.push({
          type: 'inlineMath',
          value: String(node.attrs?.latex ?? '')
        })
        break
      }
      case 'footnoteRef': {
        const id = String(node.attrs?.identifier ?? '1')
        result.push({
          type: 'footnoteReference',
          identifier: id,
          label: id
        })
        break
      }
      default: {
        if (node.content) {
          result.push(...tiptapInlineToMdast(node.content))
        }
      }
    }
  }

  return result
}

function tiptapBlocksToMdast(nodes: JSONContent[] = []): MdastNode[] {
  const result: MdastNode[] = []

  for (const node of nodes) {
    switch (node.type) {
      case 'paragraph': {
        const children = tiptapInlineToMdast(node.content)
        if (children.length > 0) {
          result.push({ type: 'paragraph', children })
        }
        break
      }
      case 'heading': {
        result.push({
          type: 'heading',
          depth: Number(node.attrs?.level ?? 1),
          children: tiptapInlineToMdast(node.content)
        })
        break
      }
      case 'blockquote': {
        const children = tiptapBlocksToMdast(node.content)
        result.push({
          type: 'blockquote',
          children: children.length > 0 ? children : [{ type: 'paragraph', children: [] }]
        })
        break
      }
      case 'calloutBlock': {
        const calloutType = String(node.attrs?.calloutType ?? 'note').toUpperCase()
        const title = String(node.attrs?.title ?? '').trim()
        const headerToken = `[!${calloutType}]${title ? ` ${title}` : ''}`
        const bodyBlocks = tiptapBlocksToMdast(node.content)
        if (bodyBlocks.length > 0 && bodyBlocks[0].type === 'paragraph') {
          bodyBlocks[0] = {
            ...bodyBlocks[0],
            children: [
              { type: 'html', value: headerToken },
              { type: 'text', value: '\n' },
              ...(bodyBlocks[0].children ?? [])
            ]
          }
        } else {
          bodyBlocks.unshift({
            type: 'paragraph',
            children: [{ type: 'html', value: headerToken }]
          })
        }
        result.push({
          type: 'blockquote',
          children: bodyBlocks
        })
        break
      }
      case 'footnoteDef': {
        const id = String(node.attrs?.identifier ?? '1')
        const children = tiptapBlocksToMdast(node.content)
        result.push({
          type: 'footnoteDefinition',
          identifier: id,
          label: id,
          children: children.length > 0 ? children : [{ type: 'paragraph', children: [] }]
        })
        break
      }
      case 'tocBlock': {
        result.push({
          type: 'paragraph',
          children: [{ type: 'html', value: '[TOC]' }]
        })
        break
      }
      case 'frontmatterBlock': {
        // 由 docToMarkdown 在文档最顶部单独输出
        break
      }
      case 'bulletList': {
        result.push({
          type: 'list',
          ordered: false,
          spread: false,
          children: (node.content ?? []).map((item) => ({
            type: 'listItem',
            spread: false,
            children: tiptapBlocksToMdast(item.content)
          }))
        })
        break
      }
      case 'orderedList': {
        result.push({
          type: 'list',
          ordered: true,
          start: Number(node.attrs?.start ?? 1),
          spread: false,
          children: (node.content ?? []).map((item) => ({
            type: 'listItem',
            spread: false,
            children: tiptapBlocksToMdast(item.content)
          }))
        })
        break
      }
      case 'taskList': {
        result.push({
          type: 'list',
          ordered: false,
          spread: false,
          children: (node.content ?? []).map((item) => ({
            type: 'listItem',
            checked: Boolean(item.attrs?.checked),
            spread: false,
            children: tiptapBlocksToMdast(item.content)
          }))
        })
        break
      }
      case 'codeBlock': {
        const codeText = (node.content ?? [])
          .map((c) => c.text ?? '')
          .join('')
        const lang = String(node.attrs?.language ?? '').trim()
        result.push({
          type: 'code',
          lang: lang || null,
          value: codeText
        })
        break
      }
      case 'mermaidBlock': {
        result.push({
          type: 'code',
          lang: 'mermaid',
          value: String(node.attrs?.code ?? '')
        })
        break
      }
      case 'mathBlock': {
        result.push({
          type: 'math',
          value: String(node.attrs?.latex ?? '')
        })
        break
      }
      case 'horizontalRule': {
        result.push({ type: 'thematicBreak' })
        break
      }
      case 'table': {
        const rows = node.content ?? []
        const firstRowCells = rows[0]?.content ?? []
        const align: Array<'left' | 'center' | 'right' | null> = firstRowCells.map((cell) => {
          const a = cell.attrs?.textAlign
          if (a === 'left' || a === 'center' || a === 'right') return a
          return null
        })

        result.push({
          type: 'table',
          align,
          children: rows.map((row) => ({
            type: 'tableRow',
            children: (row.content ?? []).map((cell) => {
              // Flatten cell block paragraphs into inline nodes separated by breaks
              const cellBlocks = cell.content ?? []
              const inlineChildren: MdastNode[] = []
              cellBlocks.forEach((blk, idx) => {
                if (idx > 0) inlineChildren.push({ type: 'break' })
                inlineChildren.push(...tiptapInlineToMdast(blk.content))
              })
              return {
                type: 'tableCell',
                children: inlineChildren
              }
            })
          }))
        })
        break
      }
      default: {
        if (node.content) {
          result.push(...tiptapBlocksToMdast(node.content))
        }
      }
    }
  }

  return result
}

export function docToMarkdown(doc: JSONContent): string {
  const blocks = doc.content ?? []
  const fmNode = blocks.find((b) => b.type === 'frontmatterBlock')
  const restBlocks = blocks.filter((b) => b.type !== 'frontmatterBlock')

  const mdast: MdastNode = {
    type: 'root',
    children: tiptapBlocksToMdast(restBlocks)
  }
  const body = String(stringifier.stringify(mdast as never)).replace(/\r\n/g, '\n')
  if (fmNode) {
    const raw = String(fmNode.attrs?.raw ?? '').replace(/\r\n/g, '\n').trim()
    return `---\n${raw}\n---\n\n${body}`
  }
  return body
}
