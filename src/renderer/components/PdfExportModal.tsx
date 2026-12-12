import React, { useState } from 'react'
import { FileDown, X } from 'lucide-react'
import { useAppStore } from '../stores/appStore'

interface PdfExportModalProps {
  onConfirmExport: (opts: {
    pageSize: 'A4' | 'Letter'
    marginMm: number
    keepDarkBackground: boolean
  }) => Promise<void>
}

export const PdfExportModal: React.FC<PdfExportModalProps> = ({ onConfirmExport }) => {
  const open = useAppStore((s) => s.pdfDialogOpen)
  const setOpen = useAppStore((s) => s.setPdfDialogOpen)
  const [pageSize, setPageSize] = useState<'A4' | 'Letter'>('A4')
  const [marginMm, setMarginMm] = useState<number>(16)
  const [keepDarkBackground, setKeepDarkBackground] = useState<boolean>(false)
  const [exporting, setExporting] = useState(false)

  if (!open) return null

  const handleExport = async () => {
    setExporting(true)
    try {
      await onConfirmExport({ pageSize, marginMm, keepDarkBackground })
      setOpen(false)
    } finally {
      setExporting(false)
    }
  }

  return (
    <div className="mdsr-modal-backdrop no-print" onClick={() => !exporting && setOpen(false)}>
      <div className="mdsr-modal small" onClick={(e) => e.stopPropagation()}>
        <div className="mdsr-modal-header">
          <h3>导出为 PDF</h3>
          <button
            type="button"
            className="mdsr-icon-close"
            disabled={exporting}
            onClick={() => setOpen(false)}
          >
            <X size={16} />
          </button>
        </div>

        <div className="mdsr-modal-body">
          <div className="mdsr-pref-row">
            <div>
              <div className="mdsr-pref-label">纸张尺寸</div>
            </div>
            <select
              value={pageSize}
              onChange={(e) => setPageSize(e.target.value as 'A4' | 'Letter')}
            >
              <option value="A4">A4（210 × 297 mm）</option>
              <option value="Letter">Letter（216 × 279 mm）</option>
            </select>
          </div>

          <div className="mdsr-pref-row">
            <div>
              <div className="mdsr-pref-label">页边距</div>
            </div>
            <select value={marginMm} onChange={(e) => setMarginMm(Number(e.target.value))}>
              <option value={10}>窄（10 mm）</option>
              <option value={16}>标准（16 mm，推荐）</option>
              <option value={24}>宽（24 mm）</option>
              <option value={0}>无边距（0 mm）</option>
            </select>
          </div>

          <div className="mdsr-pref-row">
            <div>
              <div className="mdsr-pref-label">暗色主题保留深色背景</div>
              <div className="mdsr-pref-desc">关闭时，暗黑主题导出 PDF 会自动切换为适合打印的浅色白底</div>
            </div>
            <input
              type="checkbox"
              checked={keepDarkBackground}
              onChange={(e) => setKeepDarkBackground(e.target.checked)}
            />
          </div>
        </div>

        <div className="mdsr-modal-footer">
          <button
            type="button"
            className="mdsr-secondary-btn"
            disabled={exporting}
            onClick={() => setOpen(false)}
          >
            取消
          </button>
          <button
            type="button"
            className="mdsr-primary-btn"
            disabled={exporting}
            onClick={() => void handleExport()}
          >
            <FileDown size={14} />
            {exporting ? '正在生成 PDF...' : '选择位置并导出'}
          </button>
        </div>
      </div>
    </div>
  )
}
