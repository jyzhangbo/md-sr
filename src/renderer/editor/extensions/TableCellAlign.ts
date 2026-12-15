import type { Editor } from '@tiptap/core'
import TableCell from '@tiptap/extension-table-cell'
import TableHeader from '@tiptap/extension-table-header'
import { columnResizingPluginKey, TableMap } from '@tiptap/pm/tables'

const textAlignAttribute = {
  textAlign: {
    default: null as 'left' | 'center' | 'right' | null,
    parseHTML: (element: HTMLElement) => element.style.textAlign || null,
    renderHTML: (attributes: Record<string, unknown>) => {
      if (!attributes.textAlign) return {}
      return { style: `text-align: ${String(attributes.textAlign)}` }
    }
  }
}

export const AlignedTableCell = TableCell.extend({
  addAttributes() {
    return {
      ...this.parent?.(),
      ...textAlignAttribute
    }
  }
})

export const AlignedTableHeader = TableHeader.extend({
  addAttributes() {
    return {
      ...this.parent?.(),
      ...textAlignAttribute
    }
  }
})

/**
 * 拖拽表格列宽前，将当前表格尚未设置 colwidth 的列按实际渲染宽度固化。
 * 这样拖动任意一列时其他列不被压缩，表格总宽可自由超过编辑区宽度并触发横向滚动条。
 */
export function lockTableColumnWidthsBeforeResize(
  editor: Editor,
  target: HTMLElement | null,
  minWidth = 60
): void {
  const tableEl = target?.closest('table')
  const firstDomRow = tableEl?.querySelector('tr')
  if (!firstDomRow) return

  const { state, view } = editor
  const pluginState = columnResizingPluginKey.getState(state)
  if (!pluginState || pluginState.activeHandle === -1) return

  const $cell = state.doc.resolve(pluginState.activeHandle)
  const tableNode = $cell.node(-1)
  if (!tableNode || tableNode.type.name !== 'table' || !tableNode.firstChild) return

  // 若首行所有列均已具备明确 colwidth，则无需重复锁定
  const firstDocRow = tableNode.firstChild
  let allLocked = true
  for (let i = 0; i < firstDocRow.childCount; i++) {
    const { colspan, colwidth } = firstDocRow.child(i).attrs as {
      colspan?: number
      colwidth?: number[] | null
    }
    const span = Number(colspan || 1)
    if (!Array.isArray(colwidth) || colwidth.length < span || colwidth.some((w) => !w)) {
      allLocked = false
      break
    }
  }
  if (allLocked) return

  const map = TableMap.get(tableNode)
  const tableStart = $cell.start(-1)
  const colWidths = new Array<number>(map.width).fill(100)

  // 按首行 DOM 单元格实际渲染宽度初始化每列像素宽
  const domCells = Array.from(firstDomRow.children) as HTMLElement[]
  let colIdx = 0
  for (const domCell of domCells) {
    const colspan = Math.max(1, Number(domCell.getAttribute('colspan') || 1))
    const perCol = Math.max(minWidth, Math.round(domCell.getBoundingClientRect().width / colspan))
    for (let k = 0; k < colspan && colIdx < map.width; k++, colIdx++) {
      colWidths[colIdx] = perCol
    }
  }

  const tr = state.tr.setMeta('addToHistory', false)
  const visited = new Set<number>()
  for (let row = 0; row < map.height; row++) {
    for (let col = 0; col < map.width; col++) {
      const cellOffset = map.map[row * map.width + col]
      if (visited.has(cellOffset)) continue
      visited.add(cellOffset)

      const cellNode = tableNode.nodeAt(cellOffset)
      if (!cellNode) continue
      const colspan = Number(cellNode.attrs.colspan || 1)
      const existing = Array.isArray(cellNode.attrs.colwidth)
        ? (cellNode.attrs.colwidth as number[])
        : null

      const nextColwidth: number[] = []
      let changed = false
      for (let k = 0; k < colspan; k++) {
        const w = existing?.[k] || colWidths[col + k] || 100
        nextColwidth.push(w)
        if (!existing || existing[k] !== w) changed = true
      }

      if (changed) {
        tr.setNodeMarkup(tableStart + cellOffset, null, {
          ...cellNode.attrs,
          colwidth: nextColwidth
        })
      }
    }
  }

  if (tr.docChanged) {
    view.dispatch(tr)
  }
}
