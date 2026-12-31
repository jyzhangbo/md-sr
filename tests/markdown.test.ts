import { describe, expect, it } from 'vitest'
import { docToMarkdown, markdownToDoc } from '../src/renderer/editor/markdown/converter'
import { computeDocumentStats } from '../src/renderer/utils/wordCount'

describe('Markdown <-> TipTap JSON round-trip converter', () => {
  it('preserves headings, emphasis, links, inline code and lists', () => {
    const input = [
      '# 一级标题',
      '',
      '这是一段包含 **加粗**、*斜体*、~~删除线~~、`inline` 和 [链接](https://example.com) 的正文。',
      '',
      '- 项目 A',
      '- 项目 B',
      '  - 子项目 B1',
      '',
      '1. 第一步',
      '2. 第二步'
    ].join('\n')

    const doc = markdownToDoc(input)
    const output = docToMarkdown(doc)

    expect(output).toContain('# 一级标题')
    expect(output).toContain('**加粗**')
    expect(output).toContain('*斜体*')
    expect(output).toContain('~~删除线~~')
    expect(output).toContain('`inline`')
    expect(output).toContain('[链接](https://example.com)')
    expect(output).toContain('- 项目 A')
    expect(output).toContain('- 子项目 B1')
    expect(output).toContain('1. 第一步')
    expect(output).toContain('2. 第二步')
  })

  it('preserves GFM task lists', () => {
    const input = ['- [x] 已完成事项', '- [ ] 待办事项'].join('\n')
    const doc = markdownToDoc(input)
    const taskList = doc.content?.[0]
    expect(taskList?.type).toBe('taskList')
    expect(taskList?.content?.[0]?.attrs?.checked).toBe(true)
    expect(taskList?.content?.[1]?.attrs?.checked).toBe(false)

    const output = docToMarkdown(doc)
    expect(output).toContain('- [x] 已完成事项')
    expect(output).toContain('- [ ] 待办事项')
  })

  it('preserves GFM table structure and column alignments', () => {
    const input = [
      '| 左对齐 | 居中 | 右对齐 |',
      '| :--- | :---: | ---: |',
      '| A | B | C |'
    ].join('\n')

    const doc = markdownToDoc(input)
    const table = doc.content?.[0]
    expect(table?.type).toBe('table')
    const headerRow = table?.content?.[0]
    expect(headerRow?.content?.[0]?.attrs?.textAlign).toBe('left')
    expect(headerRow?.content?.[1]?.attrs?.textAlign).toBe('center')
    expect(headerRow?.content?.[2]?.attrs?.textAlign).toBe('right')

    const output = docToMarkdown(doc)
    expect(output).toContain('左对齐')
    expect(output).toMatch(/:-+/)
    expect(output).toMatch(/:-+:/)
    expect(output).toMatch(/-+:/)

    // Second-pass round-trip preserves alignments identically
    const reparsed = markdownToDoc(output)
    const reparsedHeaders = reparsed.content?.[0]?.content?.[0]?.content
    expect(reparsedHeaders?.[0]?.attrs?.textAlign).toBe('left')
    expect(reparsedHeaders?.[1]?.attrs?.textAlign).toBe('center')
    expect(reparsedHeaders?.[2]?.attrs?.textAlign).toBe('right')
  })

  it('distinguishes mermaid diagrams from regular code blocks', () => {
    const input = [
      '```typescript',
      'const x: number = 42',
      '```',
      '',
      '```mermaid',
      'flowchart LR',
      '  A --> B',
      '```'
    ].join('\n')

    const doc = markdownToDoc(input)
    expect(doc.content?.[0]?.type).toBe('codeBlock')
    expect(doc.content?.[0]?.attrs?.language).toBe('typescript')
    expect(doc.content?.[1]?.type).toBe('mermaidBlock')
    expect(doc.content?.[1]?.attrs?.code).toContain('A --> B')

    const output = docToMarkdown(doc)
    expect(output).toContain('```typescript\nconst x: number = 42\n```')
    expect(output).toContain('```mermaid\nflowchart LR\n  A --> B\n```')
  })

  it('preserves inline and block LaTeX math', () => {
    const input = [
      '质能方程 $E = mc^2$ 很优雅。',
      '',
      '$$',
      '\\sum_{i=1}^n i = \\frac{n(n+1)}{2}',
      '$$'
    ].join('\n')

    const doc = markdownToDoc(input)
    const para = doc.content?.[0]
    expect(para?.content?.some((n) => n.type === 'mathInline' && n.attrs?.latex === 'E = mc^2')).toBe(
      true
    )
    expect(doc.content?.[1]?.type).toBe('mathBlock')

    const output = docToMarkdown(doc)
    expect(output).toContain('$E = mc^2$')
    expect(output).toContain('$$')
    expect(output).toContain('\\frac{n(n+1)}{2}')
  })

  it('preserves relative image paths without mutation', () => {
    const input = '![架构图](./assets/arch-2026.png)'
    const doc = markdownToDoc(input)
    const imgNode = doc.content?.[0]?.content?.[0]
    expect(imgNode?.type).toBe('image')
    expect(imgNode?.attrs?.src).toBe('./assets/arch-2026.png')
    expect(imgNode?.attrs?.alt).toBe('架构图')

    const output = docToMarkdown(doc)
    expect(output.trim()).toBe('![架构图](./assets/arch-2026.png)')
  })

  it('preserves YAML frontmatter, callouts, highlights, footnotes, TOC and sized images', () => {
    const input = [
      '---',
      'title: 测试文档',
      'author: MD-SR',
      '---',
      '',
      '[TOC]',
      '',
      '这里有 ==重点高亮== 以及脚注引用[^1]。',
      '',
      '> [!WARNING] 注意事项',
      '> 请先备份数据再执行脚本。',
      '',
      '<img src="./assets/demo.png" alt="示例" width="50%" />',
      '',
      '[^1]: 这是脚注说明内容。'
    ].join('\n')

    const doc = markdownToDoc(input)
    expect(doc.content?.[0]?.type).toBe('frontmatterBlock')
    expect(doc.content?.[0]?.attrs?.raw).toContain('title: 测试文档')
    expect(doc.content?.[1]?.type).toBe('tocBlock')

    const para = doc.content?.[2]
    expect(
      para?.content?.some(
        (n) => n.text === '重点高亮' && n.marks?.some((m) => m.type === 'highlight')
      )
    ).toBe(true)
    expect(
      para?.content?.some((n) => n.type === 'footnoteRef' && n.attrs?.identifier === '1')
    ).toBe(true)

    const callout = doc.content?.[3]
    expect(callout?.type).toBe('calloutBlock')
    expect(callout?.attrs?.calloutType).toBe('warning')
    expect(callout?.attrs?.title).toBe('注意事项')

    const imgPara = doc.content?.[4]
    expect(imgPara?.content?.[0]?.type).toBe('image')
    expect(imgPara?.content?.[0]?.attrs?.width).toBe('50%')

    const fnDef = doc.content?.[5]
    expect(fnDef?.type).toBe('footnoteDef')
    expect(fnDef?.attrs?.identifier).toBe('1')

    const output = docToMarkdown(doc)
    expect(output).toContain('---\ntitle: 测试文档\nauthor: MD-SR\n---')
    expect(output).toContain('[TOC]')
    expect(output).toContain('==重点高亮==')
    expect(output).toContain('[^1]')
    expect(output).toContain('[!WARNING] 注意事项')
    expect(output).toContain('width="50%"')
    expect(output).toContain('[^1]: 这是脚注说明内容。')
  })

  it('preserves inline HTML styled span badges and font color tags', () => {
    const badgeStyle =
      'background:#fee2e2;color:#b91c1c;border:1px solid #fca5a5;padding:1px 6px;border-radius:4px;font-weight:600;white-space:nowrap;'
    const input = [
      `- <span style="${badgeStyle}">立即删除</span>：双端无需免鉴权`,
      '',
      '普通文字中的 <font color="#1d4ed8">蓝色高亮</font> 示例。'
    ].join('\n')

    const doc = markdownToDoc(input)
    const listItemPara = doc.content?.[0]?.content?.[0]?.content?.[0]
    const badgeNode = listItemPara?.content?.[0]
    expect(badgeNode?.type).toBe('text')
    expect(badgeNode?.text).toBe('立即删除')
    expect(badgeNode?.marks?.[0]).toEqual({
      type: 'inlineStyle',
      attrs: {
        tag: 'span',
        style: badgeStyle,
        color: null
      }
    })

    const fontPara = doc.content?.[1]
    const fontNode = fontPara?.content?.find((n) => n.text === '蓝色高亮')
    expect(fontNode?.marks?.[0]).toEqual({
      type: 'inlineStyle',
      attrs: {
        tag: 'font',
        style: null,
        color: '#1d4ed8'
      }
    })

    const output = docToMarkdown(doc)
    expect(output).toContain(`<span style="${badgeStyle}">立即删除</span>`)
    expect(output).toContain('<font color="#1d4ed8">蓝色高亮</font>')
  })
})

describe('computeDocumentStats', () => {
  it('counts mixed Chinese characters and English words accurately', () => {
    const stats = computeDocumentStats('# 标题\n\n你好 world Markdown 测试 123')
    expect(stats.words).toBe(2 + 2 + 1 + 1 + 2 + 1) // 标题(2) + 你好(2) + world(1) + Markdown(1) + 测试(2) + 123(1) = 9
    expect(stats.lines).toBe(3)
    expect(stats.readingMinutes).toBe(1)
  })
})
