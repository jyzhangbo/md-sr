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

function convertInlineNodes(nodes: MdastNode[], activeMarks: TipTapMark[] = []): JSONContent[] {
  const result: JSONContent[] = []

  for (let i = 0; i < nodes.length; i++) {
    const node = nodes[i]
    switch (node.type) {
      case 'text': {
        if (node.value) {
          result.push({
            type: 'text',
            text: node.value,
            ...(activeMarks.length > 0 ? { marks: activeMarks } : {})
          })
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
      case 'break': {
        result.push({ type: 'hardBreak' })
        break
      }
      case 'html': {
        const val = (node.value ?? '').trim()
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
        } else if (node.value) {
          result.push({
            type: 'text',
            text: node.value,
            ...(activeMarks.length > 0 ? { marks: activeMarks } : {})
          })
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
        const inline = convertInlineNodes(node.children ?? [])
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
        const inner = convertBlockNodes(node.children ?? [])
        result.push({
          type: 'blockquote',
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
        if (node.value) {
          result.push({
            type: 'paragraph',
            content: [{ type: 'text', text: node.value }]
          })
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

  const mdast = parser.parse(normalized) as unknown as MdastNode
  const content = convertBlockNodes(mdast.children ?? [])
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
    link: 6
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
        result.push({
          type: 'image',
          url: String(node.attrs?.src ?? ''),
          alt: String(node.attrs?.alt ?? ''),
          title: node.attrs?.title ? String(node.attrs.title) : null
        })
        break
      }
      case 'mathInline': {
        result.push({
          type: 'inlineMath',
          value: String(node.attrs?.latex ?? '')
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
  const mdast: MdastNode = {
    type: 'root',
    children: tiptapBlocksToMdast(doc.content ?? [])
  }
  const output = stringifier.stringify(mdast as never)
  return String(output).replace(/\r\n/g, '\n')
}
