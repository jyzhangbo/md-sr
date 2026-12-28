import React from 'react'
import { AlertTriangle, X } from 'lucide-react'

export interface CloudConflictInfo {
  direction: 'upload' | 'download'
  fileName: string
  suggestedRename: string
}

interface CloudConflictModalProps {
  conflict: CloudConflictInfo | null
  busy?: boolean
  onOverwrite: () => void
  onRename: () => void
  onCancel: () => void
}

export const CloudConflictModal: React.FC<CloudConflictModalProps> = ({
  conflict,
  busy = false,
  onOverwrite,
  onRename,
  onCancel
}) => {
  if (!conflict) return null

  const isUpload = conflict.direction === 'upload'

  return (
    <div className="mdsr-modal-backdrop no-print" onClick={() => !busy && onCancel()}>
      <div className="mdsr-modal small" onClick={(e) => e.stopPropagation()}>
        <div className="mdsr-modal-header">
          <h3 className="mdsr-conflict-title">
            <AlertTriangle size={17} className="mdsr-conflict-icon" />
            {isUpload ? '云端已存在同名文件' : '目标目录已存在同名文件'}
          </h3>
          <button
            type="button"
            className="mdsr-icon-close"
            disabled={busy}
            onClick={onCancel}
          >
            <X size={16} />
          </button>
        </div>

        <div className="mdsr-modal-body">
          <p className="mdsr-conflict-desc">
            {isUpload ? '云端' : '所选本地目录'}已存在名为{' '}
            <strong>{conflict.fileName}</strong> 的文档。请选择处理方式：
          </p>
        </div>

        <div className="mdsr-modal-footer mdsr-conflict-footer">
          <button
            type="button"
            className="mdsr-secondary-btn"
            disabled={busy}
            onClick={onCancel}
          >
            取消
          </button>
          <button
            type="button"
            className="mdsr-secondary-btn"
            disabled={busy}
            onClick={onRename}
          >
            自动重命名为「{conflict.suggestedRename}」
          </button>
          <button
            type="button"
            className="mdsr-primary-btn"
            disabled={busy}
            onClick={onOverwrite}
          >
            {isUpload ? '覆盖云端' : '覆盖本地'}
          </button>
        </div>
      </div>
    </div>
  )
}
