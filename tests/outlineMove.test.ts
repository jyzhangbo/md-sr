import { describe, expect, it } from 'vitest'
import { Schema } from '@tiptap/pm/model'
import { EditorState } from '@tiptap/pm/state'
import { extractOutlineSections, moveOutlineSection } from '../src/renderer/editor/outlineMove'

const testSchema = new Schema({
  nodes: {
    doc: { content: 'block+' },
    paragraph: { group: 'block', content: 'text*' },
    heading: {
      group: 'block',
      content: 'text*',
      attrs: { level: { default: 1 } }
    },
    text: { inline: true }
  }
})

function buildDoc(items: Array<{ type: 'h'; level: number; text: string } | { type: 'p'; text: string }>) {
  const nodes = items.map((item) =>
    item.type === 'h'
      ? testSchema.nodes.heading.create({ level: item.level }, testSchema.text(item.text))
      : testSchema.nodes.paragraph.create(null, testSchema.text(item.text))
  )
  return testSchema.nodes.doc.create(null, nodes)
}

function dumpTexts(state: EditorState): string[] {
  const out: string[] = []
  state.doc.forEach((n) => {
    out.push(n.type.name === 'heading' ? `H${n.attrs.level}:${n.textContent}` : `P:${n.textContent}`)
  })
  return out
}

describe('Outline section extraction & drag-drop move', () => {
  it('moves an entire section including subheadings downward cleanly', () => {
    const doc = buildDoc([
      { type: 'h', level: 2, text: 'Sec A' },
      { type: 'p', text: 'Body A' },
      { type: 'h', level: 3, text: 'Sub A1' },
      { type: 'p', text: 'Body A1' },
      { type: 'h', level: 2, text: 'Sec B' },
      { type: 'p', text: 'Body B' }
    ])

    let state = EditorState.create({ doc })
    const sections = extractOutlineSections(state.doc)
    expect(sections.map((s) => s.text)).toEqual(['Sec A', 'Sub A1', 'Sec B'])

    const tr = state.tr
    const moved = moveOutlineSection(tr, sections[0], sections[2], 'after')
    expect(moved).toBe(true)

    state = state.apply(tr)
    expect(dumpTexts(state)).toEqual([
      'H2:Sec B',
      'P:Body B',
      'H2:Sec A',
      'P:Body A',
      'H3:Sub A1',
      'P:Body A1'
    ])
  })

  it('moves a later section upward before an earlier section', () => {
    const doc = buildDoc([
      { type: 'h', level: 2, text: 'Sec A' },
      { type: 'p', text: 'Body A' },
      { type: 'h', level: 2, text: 'Sec B' },
      { type: 'p', text: 'Body B' }
    ])

    let state = EditorState.create({ doc })
    const sections = extractOutlineSections(state.doc)
    const tr = state.tr
    const moved = moveOutlineSection(tr, sections[1], sections[0], 'before')
    expect(moved).toBe(true)

    state = state.apply(tr)
    expect(dumpTexts(state)).toEqual(['H2:Sec B', 'P:Body B', 'H2:Sec A', 'P:Body A'])
  })

  it('rejects dropping a parent section into its own child heading', () => {
    const doc = buildDoc([
      { type: 'h', level: 2, text: 'Parent' },
      { type: 'h', level: 3, text: 'Child' },
      { type: 'p', text: 'Child text' }
    ])

    const state = EditorState.create({ doc })
    const sections = extractOutlineSections(state.doc)
    const tr = state.tr
    const moved = moveOutlineSection(tr, sections[0], sections[1], 'after')
    expect(moved).toBe(false)
  })
})
