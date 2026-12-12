import type { Node as PMNode } from '@tiptap/pm/model'
import type { Transaction } from '@tiptap/pm/state'
import type { OutlineItem } from '@shared/types'

/**
 * Extract top-level headings and their full section ranges [pos, endPos).
 * A section starts at the heading node and extends until the next heading
 * of equal or higher rank (level <= current.level), or end of document.
 */
export function extractOutlineSections(doc: PMNode): OutlineItem[] {
  const headings: Array<{ level: number; text: string; pos: number; index: number }> = []

  let childIndex = 0
  doc.forEach((node, offset) => {
    if (node.type.name === 'heading') {
      headings.push({
        level: Number(node.attrs.level ?? 1),
        text: node.textContent.trim() || '（无标题）',
        pos: offset,
        index: childIndex
      })
    }
    childIndex += 1
  })

  const docEnd = doc.content.size

  return headings.map((h, i) => {
    let endPos = docEnd
    for (let j = i + 1; j < headings.length; j++) {
      if (headings[j].level <= h.level) {
        endPos = headings[j].pos
        break
      }
    }
    return {
      id: `heading-${i}-${h.pos}`,
      level: h.level,
      text: h.text,
      pos: h.pos,
      endPos,
      index: i
    }
  })
}

export type DropPosition = 'before' | 'after'

/**
 * Move an entire heading section [source.pos, source.endPos) before or after
 * a target section in a single undoable ProseMirror Transaction.
 *
 * Returns true if the transaction was modified, false if move is a no-op or invalid
 * (e.g., dragging a parent section into its own descendant).
 */
export function moveOutlineSection(
  tr: Transaction,
  source: OutlineItem,
  target: OutlineItem,
  position: DropPosition
): boolean {
  if (source.pos === target.pos) return false

  // Prevent moving a parent heading into one of its own child headings
  if (target.pos >= source.pos && target.pos < source.endPos) {
    return false
  }

  const insertPos = position === 'before' ? target.pos : target.endPos

  // No-op if already at destination
  if (insertPos === source.pos || insertPos === source.endPos) {
    return false
  }

  const slice = tr.doc.slice(source.pos, source.endPos)

  if (insertPos < source.pos) {
    // Delete source first (higher pos), then insert at earlier pos
    tr.delete(source.pos, source.endPos)
    tr.insert(insertPos, slice.content)
  } else {
    // Insert at higher pos first, then delete original (lower pos)
    tr.insert(insertPos, slice.content)
    tr.delete(source.pos, source.endPos)
  }

  return true
}
