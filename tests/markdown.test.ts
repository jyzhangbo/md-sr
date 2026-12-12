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
})

describe('computeDocumentStats', () => {
  it('counts mixed Chinese characters and English words accurately', () => {
    const stats = computeDocumentStats('# 标题\n\n你好 world Markdown 测试 123')
    expect(stats.words).toBe(2 + 2 + 1 + 1 + 2 + 1) // 标题(2) + 你好(2) + world(1) + Markdown(1) + 测试(2) + 123(1) = 9
    expect(stats.lines).toBe(3)
    expect(stats.readingMinutes).toBe(1)
  })
})
