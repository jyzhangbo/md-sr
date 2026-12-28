import React, { useCallback, useEffect, useMemo, useState } from 'react'
import {
  Camera,
  Copy,
  GitCompare,
  History,
  Loader2,
  RotateCcw,
  Trash2,
  X
} from 'lucide-react'
import { computeLineDiff } from '@shared/lineDiff'
import type {
  HistorySnapshotDetail,
  HistorySnapshotMeta,
  HistorySnapshotReason
} from '@shared/types'
import { useAppStore } from '../stores/appStore'

interface HistoryModalProps {
  filePath: string | null
  getCurrentLiveContent: (targetPath: string) => Promise<string>
  onClose: () => void
  onRestored: (filePath: string) => Promise<void>
}

const REASON_LABELS: Record<HistorySnapshotReason, string> = {
  'manual-save': '手动保存',
  'auto-save': '自动保存',
  'before-restore': '恢复前备份',
  'before-cloud-overwrite': '云端覆盖前',
  'manual-snapshot': '手动快照'
}

function formatDateTime(ts: number): string {
  const d = new Date(ts)
  const pad = (n: number) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`
}

function formatSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`
}

export const HistoryModal: React.FC<HistoryModalProps> = ({
  filePath,
  getCurrentLiveContent,
  onClose,
  onRestored
}) => {
  const showToast = useAppStore((s) => s.showToast)
  const prefs = useAppStore((s) => s.prefs)

  const [snapshots, setSnapshots] = useState<HistorySnapshotMeta[]>([])
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [selectedDetail, setSelectedDetail] = useState<HistorySnapshotDetail | null>(null)
  const [currentContent, setCurrentContent] = useState<string>('')
  const [viewMode, setViewMode] = useState<'diff' | 'preview'>('diff')
  const [loadingList, setLoadingList] = useState(false)
  const [loadingDetail, setLoadingDetail] = useState(false)
  const [busy, setBusy] = useState(false)

  const refreshData = useCallback(
    async (targetPath: string, preferId?: string | null) => {
      setLoadingList(true)
      try {
        const [list, cur] = await Promise.all([
          window.mdsr.historyList(targetPath),
          getCurrentLiveContent(targetPath)
        ])
        setSnapshots(list)
        setCurrentContent(cur)

        const nextId =
          preferId && list.some((s) => s.id === preferId)
            ? preferId
            : list[0]?.id ?? null
        setSelectedId(nextId)
        if (!nextId) {
          setSelectedDetail(null)
        }
      } catch (err) {
        showToast(`读取历史版本失败：${err instanceof Error ? err.message : String(err)}`)
      } finally {
        setLoadingList(false)
      }
    },
    [getCurrentLiveContent, showToast]
  )

  useEffect(() => {
    if (!filePath) return
    void refreshData(filePath)
  }, [filePath, refreshData])

  useEffect(() => {
    if (!filePath || !selectedId) {
      setSelectedDetail(null)
      return
    }
    let cancelled = false
    setLoadingDetail(true)
    void window.mdsr
      .historyGet(filePath, selectedId)
      .then((detail) => {
        if (!cancelled) setSelectedDetail(detail)
      })
      .finally(() => {
        if (!cancelled) setLoadingDetail(false)
      })
    return () => {
      cancelled = true
    }
  }, [filePath, selectedId])

  useEffect(() => {
    if (!filePath) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !busy) onClose()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [filePath, busy, onClose])

  const diffLines = useMemo(() => {
    if (!selectedDetail) return []
    // Show diff from current content -> selected snapshot so green (+) means restored lines
    return computeLineDiff(currentContent, selectedDetail.content)
  }, [currentContent, selectedDetail])

  const diffStats = useMemo(() => {
    let added = 0
    let removed = 0
    for (const line of diffLines) {
      if (line.type === 'added') added += 1
      else if (line.type === 'removed') removed += 1
    }
    return { added, removed }
  }, [diffLines])

  if (!filePath) return null

  const fileName = filePath.split(/[\\/]/).pop() || filePath
  const retentionLabel =
    prefs.historyRetentionDays > 0 ? `保留 ${prefs.historyRetentionDays} 天` : '不限天数'
  const maxLabel =
    prefs.historyMaxSnapshots > 0 ? `最多 ${prefs.historyMaxSnapshots} 条` : '不限条数'

  const handleManualSnapshot = async () => {
    setBusy(true)
    try {
      const live = await getCurrentLiveContent(filePath)
      const created = await window.mdsr.historyCreate(filePath, live, 'manual-snapshot')
      if (!created) {
        showToast(
          prefs.historyEnabled
            ? '当前内容与最新快照完全一致，无需重复创建'
            : '请先在偏好设置中启用本地历史版本'
        )
        return
      }
      await refreshData(filePath, created.id)
      showToast('已创建当前版本快照')
    } catch (err) {
      showToast(`创建快照失败：${err instanceof Error ? err.message : String(err)}`)
    } finally {
      setBusy(false)
    }
  }

  const handleRestore = async () => {
    if (!selectedDetail) return
    const ok = window.confirm(
      `确定将「${fileName}」恢复到 ${formatDateTime(selectedDetail.createdAt)} 的版本吗？\n\n恢复前会自动为当前内容留一份备份快照。`
    )
    if (!ok) return

    setBusy(true)
    try {
      const live = await getCurrentLiveContent(filePath)
      await window.mdsr.historyCreate(filePath, live, 'before-restore')
      await window.mdsr.saveFile(filePath, selectedDetail.content, 'manual-save')
      await onRestored(filePath)
      onClose()
    } catch (err) {
      showToast(`恢复失败：${err instanceof Error ? err.message : String(err)}`)
    } finally {
      setBusy(false)
    }
  }

  const handleSaveAsCopy = async () => {
    if (!selectedDetail) return
    const dotIdx = fileName.lastIndexOf('.')
    const base = dotIdx > 0 ? fileName.slice(0, dotIdx) : fileName
    const ext = dotIdx > 0 ? fileName.slice(dotIdx) : '.md'
    const d = new Date(selectedDetail.createdAt)
    const pad = (n: number) => String(n).padStart(2, '0')
    const stamp = `${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}-${pad(d.getHours())}${pad(d.getMinutes())}`
    const saved = await window.mdsr.saveFileAsDialog(
      `${base} (历史-${stamp})${ext}`,
      selectedDetail.content
    )
    if (saved) {
      showToast(`已另存为副本：${saved.name}`)
    }
  }

  const handleDeleteSnapshot = async (id: string) => {
    await window.mdsr.historyDelete(filePath, id)
    await refreshData(filePath, selectedId === id ? null : selectedId)
    showToast('已删除该历史快照')
  }

  const handleClearAll = async () => {
    if (snapshots.length === 0) return
    const ok = window.confirm(`确定清空「${fileName}」的全部 ${snapshots.length} 条本地历史版本吗？`)
    if (!ok) return
    await window.mdsr.historyClearFile(filePath)
    setSnapshots([])
    setSelectedId(null)
    setSelectedDetail(null)
    showToast('已清空该文件的本地历史版本')
  }

  return (
    <div className="mdsr-modal-backdrop no-print" onClick={() => !busy && onClose()}>
      <div className="mdsr-modal mdsr-history-modal" onClick={(e) => e.stopPropagation()}>
        <div className="mdsr-modal-header">
          <div className="mdsr-history-header-title">
            <History size={17} />
            <h3>历史版本 · {fileName}</h3>
            <span className="mdsr-history-policy">
              {prefs.historyEnabled ? `${retentionLabel} / ${maxLabel}` : '历史记录已暂停'}
            </span>
          </div>
          <div className="mdsr-history-header-actions">
            <button
              type="button"
              className="mdsr-secondary-btn"
              disabled={busy}
              onClick={() => void handleManualSnapshot()}
            >
              <Camera size={13} /> 立即创建快照
            </button>
            <button
              type="button"
              className="mdsr-secondary-btn"
              disabled={busy || snapshots.length === 0}
              onClick={() => void handleClearAll()}
            >
              <Trash2 size={13} /> 清空
            </button>
            <button
              type="button"
              className="mdsr-icon-close"
              disabled={busy}
              onClick={onClose}
            >
              <X size={16} />
            </button>
          </div>
        </div>

        <div className="mdsr-history-body">
          <aside className="mdsr-history-sidebar">
            {loadingList ? (
              <div className="mdsr-sidebar-empty mdsr-cloud-loading">
                <Loader2 size={15} className="mdsr-spin" />
                <span>加载中...</span>
              </div>
            ) : snapshots.length === 0 ? (
              <div className="mdsr-sidebar-empty">
                暂无历史快照。每次手动保存、定时自动保存或点击右上角「立即创建快照」时会自动记录。
              </div>
            ) : (
              snapshots.map((snap) => (
                <div
                  key={snap.id}
                  className={`mdsr-history-item ${snap.id === selectedId ? 'active' : ''}`}
                  onClick={() => setSelectedId(snap.id)}
                >
                  <div className="mdsr-history-item-top">
                    <span className="mdsr-history-time">{formatDateTime(snap.createdAt)}</span>
                    <button
                      type="button"
                      className="mdsr-history-del-btn"
                      title="删除该快照"
                      onClick={(e) => {
                        e.stopPropagation()
                        void handleDeleteSnapshot(snap.id)
                      }}
                    >
                      <Trash2 size={12} />
                    </button>
                  </div>
                  <div className="mdsr-history-item-meta">
                    <span className={`mdsr-history-reason reason-${snap.reason}`}>
                      {REASON_LABELS[snap.reason]}
                    </span>
                    <span>
                      {snap.lineCount} 行 · {formatSize(snap.sizeBytes)}
                    </span>
                  </div>
                </div>
              ))
            )}
          </aside>

          <section className="mdsr-history-preview">
            {selectedDetail ? (
              <>
                <div className="mdsr-history-preview-bar">
                  <div className="mdsr-history-mode-switch">
                    <button
                      type="button"
                      className={viewMode === 'diff' ? 'active' : ''}
                      onClick={() => setViewMode('diff')}
                    >
                      <GitCompare size={13} /> 差异对比
                    </button>
                    <button
                      type="button"
                      className={viewMode === 'preview' ? 'active' : ''}
                      onClick={() => setViewMode('preview')}
                    >
                      完整内容
                    </button>
                  </div>

                  {viewMode === 'diff' && (
                    <div className="mdsr-diff-stats">
                      <span className="added">+{diffStats.added}</span>
                      <span className="removed">-{diffStats.removed}</span>
                      <span className="hint">（绿=恢复后新增 / 红=恢复后移除）</span>
                    </div>
                  )}
                </div>

                <div className="mdsr-history-content-scroll">
                  {loadingDetail ? (
                    <div className="mdsr-sidebar-empty mdsr-cloud-loading">
                      <Loader2 size={15} className="mdsr-spin" />
                      <span>正在读取快照内容...</span>
                    </div>
                  ) : viewMode === 'diff' ? (
                    diffStats.added === 0 && diffStats.removed === 0 ? (
                      <div className="mdsr-sidebar-empty">该历史版本与当前内容完全一致</div>
                    ) : (
                      <div className="mdsr-diff-table">
                        {diffLines.map((line, i) => (
                          <div key={i} className={`mdsr-diff-line ${line.type}`}>
                            <span className="ln old">{line.oldLineNum ?? ''}</span>
                            <span className="ln new">{line.newLineNum ?? ''}</span>
                            <span className="sig">
                              {line.type === 'added' ? '+' : line.type === 'removed' ? '-' : ' '}
                            </span>
                            <span className="txt">{line.text || ' '}</span>
                          </div>
                        ))}
                      </div>
                    )
                  ) : (
                    <pre className="mdsr-history-raw">{selectedDetail.content}</pre>
                  )}
                </div>
              </>
            ) : (
              <div className="mdsr-sidebar-empty">从左侧选择一个历史版本查看内容与差异</div>
            )}
          </section>
        </div>

        <div className="mdsr-modal-footer">
          <button
            type="button"
            className="mdsr-secondary-btn"
            disabled={busy || !selectedDetail}
            onClick={() => void handleSaveAsCopy()}
          >
            <Copy size={13} /> 另存为副本...
          </button>
          <button type="button" className="mdsr-secondary-btn" disabled={busy} onClick={onClose}>
            关闭
          </button>
          <button
            type="button"
            className="mdsr-primary-btn"
            disabled={busy || !selectedDetail}
            onClick={() => void handleRestore()}
          >
            <RotateCcw size={13} /> 恢复到此版本
          </button>
        </div>
      </div>
    </div>
  )
}
