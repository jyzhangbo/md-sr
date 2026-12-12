import { type BrowserWindow, dialog } from 'electron'
import { promises as fs } from 'fs'
import type { PdfExportOptions } from '@shared/types'

export async function exportWindowToPdf(
  win: BrowserWindow,
  options: PdfExportOptions
): Promise<{ saved: boolean; filePath?: string }> {
  const defaultPath = options.defaultFileName
    ? options.defaultFileName.replace(/\.(md|markdown|mdown|mkd|txt)$/i, '') + '.pdf'
    : 'document.pdf'

  const { canceled, filePath } = await dialog.showSaveDialog(win, {
    title: '导出为 PDF',
    defaultPath,
    filters: [{ name: 'PDF 文档', extensions: ['pdf'] }]
  })

  if (canceled || !filePath) {
    return { saved: false }
  }

  const marginInches = Math.max(0, options.marginMm) / 25.4
  const pdfBuffer = await win.webContents.printToPDF({
    pageSize: options.pageSize,
    printBackground: true,
    preferCSSPageSize: false,
    margins: {
      top: marginInches,
      bottom: marginInches,
      left: marginInches,
      right: marginInches
    }
  })

  await fs.writeFile(filePath, pdfBuffer)
  return { saved: true, filePath }
}
