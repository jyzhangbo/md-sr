import { describe, expect, it } from 'vitest'
import LZString from 'lz-string'
import {
  isExcalidrawDocument,
  parseExcalidrawMarkdown,
  serializeExcalidrawMarkdown
} from '../src/renderer/editor/excalidrawFormat'

describe('excalidrawFormat', () => {
  it('detects Obsidian excalidraw documents by filename or frontmatter', () => {
    expect(isExcalidrawDocument('D:\\docs\\2026-07-01-流量图.excalidraw.md', '# plain')).toBe(true)
    expect(
      isExcalidrawDocument(
        'D:\\docs\\diagram.md',
        '---\nexcalidraw-plugin: parsed\ntags: [excalidraw]\n---\n'
      )
    ).toBe(true)
    expect(isExcalidrawDocument('D:\\docs\\normal.md', '---\ntitle: 普通文档\n---\n正文')).toBe(false)
  })

  it('parses compressed-json Obsidian excalidraw markdown and hydrates text elements', () => {
    const scene = {
      type: 'excalidraw',
      version: 2,
      elements: [
        { id: 'rect1', type: 'rectangle', x: 10, y: 20, width: 120, height: 60 },
        { id: 'V5fOuFfC', type: 'text', x: 20, y: 30, text: '', originalText: '' }
      ],
      appState: { viewBackgroundColor: '#faf8f5', gridSize: 20 },
      files: {}
    }
    const compressed = LZString.compressToBase64(JSON.stringify(scene))
    const wrapped = `${compressed.slice(0, 40)}\n${compressed.slice(40)}`
    const md = [
      '---',
      'excalidraw-plugin: parsed',
      'tags: [excalidraw]',
      '---',
      '',
      '# Excalidraw Data',
      '## Text Elements',
      '用户请求 ^V5fOuFfC',
      '',
      '%%',
      '## Drawing',
      '```compressed-json',
      wrapped,
      '```',
      '%%'
    ].join('\n')

    const parsed = parseExcalidrawMarkdown(md)
    expect(parsed).not.toBeNull()
    expect(parsed?.format).toBe('compressed-json')
    expect(parsed?.elements).toHaveLength(2)
    expect(parsed?.elements[1]?.text).toBe('用户请求')
    expect(parsed?.appState.viewBackgroundColor).toBe('#faf8f5')

    const updatedElements = [
      parsed!.elements[0],
      { ...parsed!.elements[1], text: '新用户请求', originalText: '新用户请求' }
    ]
    const saved = serializeExcalidrawMarkdown(md, updatedElements, parsed!.appState, parsed!.files)
    expect(saved).toContain('```compressed-json')
    expect(saved).toContain('新用户请求 ^V5fOuFfC')

    const reparsed = parseExcalidrawMarkdown(saved)
    expect(reparsed?.elements[1]?.text).toBe('新用户请求')
  })

  it('parses plain json drawing block', () => {
    const md = [
      '---',
      'excalidraw-plugin: raw',
      '---',
      '## Drawing',
      '```json',
      JSON.stringify({
        type: 'excalidraw',
        version: 2,
        elements: [{ id: 'a1', type: 'arrow', x: 0, y: 0 }],
        appState: { viewBackgroundColor: '#ffffff' }
      }),
      '```'
    ].join('\n')

    const parsed = parseExcalidrawMarkdown(md)
    expect(parsed?.format).toBe('json')
    expect(parsed?.elements[0]?.id).toBe('a1')
  })
})
