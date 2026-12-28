import React, { useCallback, useEffect, useMemo, useState } from 'react'
import {
  Cloud,
  Download,
  FolderOpen,
  Loader2,
  Pencil,
  Plus,
  RefreshCw,
  Search,
  Trash2,
  Upload
} from 'lucide-react'
import type { CloudProfilePublic, CloudRemoteFile } from '@shared/types'
import { useAppStore } from '../stores/appStore'
import { CloudProfileModal } from './CloudProfileModal'

interface CloudSyncPanelProps {
  refreshToken: number
  onUploadCurrentFile: () => void
  onRequestDownloadFile: (profileId: string, remoteFileName: string, targetDir: string) => void
  onProfilesChanged: () => void
}

function formatFileSize(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B'
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`
}

function formatTime(raw?: string): string {
  if (!raw) return ''
  const ms = Date.parse(raw)
  if (!Number.isFinite(ms)) return raw
  const d = new Date(ms)
  const pad = (n: number) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`
}

function folderLabel(p: string): string {
  return p.split(/[\\/]/).filter(Boolean).pop() || p
}

export const CloudSyncPanel: React.FC<CloudSyncPanelProps> = ({
  refreshToken,
  onUploadCurrentFile,
  onRequestDownloadFile,
  onProfilesChanged
}) => {
  const workspaces = useAppStore((s) => s.workspaces)
  const currentFilePath = useAppStore((s) => s.filePath)
  const showToast = useAppStore((s) => s.showToast)

  const [profiles, setProfiles] = useState<CloudProfilePublic[]>([])
  const [activeProfileId, setActiveProfileId] = useState<string | null>(null)
  const [files, setFiles] = useState<CloudRemoteFile[]>([])
  const [loadingList, setLoadingList] = useState(false)
  const [listError, setListError] = useState<string | null>(null)
  const [query, setQuery] = useState('')

  const [profileModalOpen, setProfileModalOpen] = useState(false)
  const [editingProfile, setEditingProfile] = useState<CloudProfilePublic | null>(null)
  const [downloadPickerFile, setDownloadPickerFile] = useState<string | null>(null)

  const activeProfile = useMemo(
    () => profiles.find((p) => p.id === activeProfileId) || null,
    [profiles, activeProfileId]
  )

  const loadProfiles = useCallback(async () => {
    try {
      const state = await window.mdsr.cloudGetProfiles()
      setProfiles(state.profiles)
      setActiveProfileId(state.activeProfileId)
    } catch {
      // ignore
    }
  }, [])

  const loadFiles = useCallback(async (profileId: string | null) => {
    if (!profileId) {
      setFiles([])
      setListError(null)
      return
    }
    setLoadingList(true)
    setListError(null)
    try {
      const list = await window.mdsr.cloudListFiles(profileId)
      setFiles(list)
    } catch (err) {
      setFiles([])
      setListError(err instanceof Error ? err.message : String(err))
    } finally {
      setLoadingList(false)
    }
  }, [])

  useEffect(() => {
    void loadProfiles()
  }, [loadProfiles])

  useEffect(() => {
    if (activeProfileId) {
      void loadFiles(activeProfileId)
    } else {
      setFiles([])
    }
  }, [activeProfileId, refreshToken, loadFiles])

  const filteredFiles = useMemo(() => {
    const q = query.trim().toLowerCase()
    if (!q) return files
    return files.filter((f) => f.name.toLowerCase().includes(q))
  }, [files, query])

  const handleSelectProfile = async (id: string) => {
    setActiveProfileId(id)
    setDownloadPickerFile(null)
    await window.mdsr.cloudSetActiveProfile(id)
    onProfilesChanged()
  }

  const handleDeleteProfile = async () => {
    if (!activeProfile) return
    const ok = window.confirm(`确定要移除云同步账号「${activeProfile.name}」吗？（不会删除云端文件）`)
    if (!ok) return
    const next = await window.mdsr.cloudDeleteProfile(activeProfile.id)
    setProfiles(next.profiles)
    setActiveProfileId(next.activeProfileId)
    setDownloadPickerFile(null)
    onProfilesChanged()
    showToast(`已移除账号配置：${activeProfile.name}`)
  }

  const handlePickOtherFolder = async (remoteName: string) => {
    if (!activeProfileId) return
    const dir = await window.mdsr.openFolderDialog()
    if (!dir) return
    setDownloadPickerFile(null)
    onRequestDownloadFile(activeProfileId, remoteName, dir)
  }

  const handleDeleteRemote = async (remoteName: string) => {
    if (!activeProfileId) return
    const ok = window.confirm(`确定从云端永久删除「${remoteName}」吗？`)
    if (!ok) return
    try {
      await window.mdsr.cloudDeleteFile(activeProfileId, remoteName)
      setFiles((prev) => prev.filter((f) => f.name !== remoteName))
      showToast(`已从云端删除：${remoteName}`)
    } catch (err) {
      showToast(`删除失败：${err instanceof Error ? err.message : String(err)}`)
    }
  }

  return (
    <div className="mdsr-sidebar-body mdsr-cloud-panel">
      {profiles.length === 0 ? (
        <div className="mdsr-sidebar-empty-box mdsr-cloud-empty">
          <Cloud size={32} strokeWidth={1.5} />
          <p>登录你的第三方网盘或代码仓库，即可按单个文件跨电脑上传与下载（MD-SR 不存储你的数据）。</p>
          <span className="mdsr-cloud-support-tags">WebDAV / 坚果云 · GitHub · Gitee</span>
          <button
            type="button"
            className="mdsr-primary-btn"
            onClick={() => {
              setEditingProfile(null)
              setProfileModalOpen(true)
            }}
          >
            <Plus size={14} /> 添加第三方账号
          </button>
        </div>
      ) : (
        <>
          <div className="mdsr-cloud-profile-bar">
            <select
              className="mdsr-cloud-profile-select"
              value={activeProfileId || ''}
              onChange={(e) => void handleSelectProfile(e.target.value)}
              title="切换当前生效的第三方账号"
            >
              {profiles.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </select>
            <div className="mdsr-cloud-bar-actions">
              <button
                type="button"
                title="添加新账号"
                onClick={() => {
                  setEditingProfile(null)
                  setProfileModalOpen(true)
                }}
              >
                <Plus size={13} />
              </button>
              <button
                type="button"
                title="编辑当前账号"
                onClick={() => {
                  setEditingProfile(activeProfile)
                  setProfileModalOpen(true)
                }}
              >
                <Pencil size={12} />
              </button>
              <button
                type="button"
                title="刷新云端文件列表"
                onClick={() => void loadFiles(activeProfileId)}
              >
                <RefreshCw size={12} className={loadingList ? 'mdsr-spin' : ''} />
              </button>
              <button
                type="button"
                title="移除当前账号配置"
                onClick={() => void handleDeleteProfile()}
              >
                <Trash2 size={12} />
              </button>
            </div>
          </div>

          <div className="mdsr-cloud-upload-bar">
            <button
              type="button"
              className="mdsr-primary-btn mdsr-cloud-upload-btn"
              disabled={!activeProfileId || !currentFilePath}
              title={
                !currentFilePath
                  ? '请先保存当前文档后再上传'
                  : '上传当前打开的 Markdown 文档及引用图片'
              }
              onClick={onUploadCurrentFile}
            >
              <Upload size={13} />
              <span>上传当前文档</span>
            </button>
          </div>

          <div className="mdsr-cloud-search-box">
            <Search size={13} className="mdsr-cloud-search-icon" />
            <input
              type="text"
              placeholder="筛选云端文件名..."
              value={query}
              onChange={(e) => setQuery(e.target.value)}
            />
          </div>

          <div className="mdsr-cloud-list">
            {loadingList && files.length === 0 ? (
              <div className="mdsr-sidebar-empty mdsr-cloud-loading">
                <Loader2 size={16} className="mdsr-spin" />
                <span>正在读取云端文件...</span>
              </div>
            ) : listError ? (
              <div className="mdsr-cloud-list-error">
                <div>{listError}</div>
                <button
                  type="button"
                  className="mdsr-secondary-btn"
                  onClick={() => void loadFiles(activeProfileId)}
                >
                  重试
                </button>
              </div>
            ) : filteredFiles.length === 0 ? (
              <div className="mdsr-sidebar-empty">
                {query ? '没有匹配的云端文件' : '云端目录暂无 Markdown 文件，点击上方按钮上传'}
              </div>
            ) : (
              filteredFiles.map((file) => {
                const pickerOpen = downloadPickerFile === file.name
                return (
                  <div key={file.name} className="mdsr-cloud-file-item">
                    <div className="mdsr-cloud-file-row">
                      <div className="mdsr-cloud-file-info" title={file.name}>
                        <div className="mdsr-cloud-file-name">{file.name}</div>
                        <div className="mdsr-cloud-file-meta">
                          <span>{formatFileSize(file.size)}</span>
                          {file.lastModified && <span>{formatTime(file.lastModified)}</span>}
                        </div>
                      </div>
                      <div className="mdsr-cloud-file-actions">
                        <button
                          type="button"
                          className={pickerOpen ? 'active' : ''}
                          title="下载到指定本地目录"
                          onClick={() =>
                            setDownloadPickerFile(pickerOpen ? null : file.name)
                          }
                        >
                          <Download size={13} />
                        </button>
                        <button
                          type="button"
                          className="danger"
                          title="从云端删除"
                          onClick={() => void handleDeleteRemote(file.name)}
                        >
                          <Trash2 size={12} />
                        </button>
                      </div>
                    </div>

                    {pickerOpen && activeProfileId && (
                      <div className="mdsr-cloud-download-picker">
                        <div className="mdsr-cloud-picker-title">选择保存目录：</div>
                        {workspaces.map((ws) => (
                          <button
                            key={ws.path}
                            type="button"
                            title={ws.path}
                            onClick={() => {
                              setDownloadPickerFile(null)
                              onRequestDownloadFile(activeProfileId, file.name, ws.path)
                            }}
                          >
                            <FolderOpen size={12} />
                            <span>{folderLabel(ws.path)}</span>
                          </button>
                        ))}
                        <button
                          type="button"
                          className="other"
                          onClick={() => void handlePickOtherFolder(file.name)}
                        >
                          <FolderOpen size={12} />
                          <span>选择其他本地文件夹...</span>
                        </button>
                      </div>
                    )}
                  </div>
                )
              })
            )}
          </div>
        </>
      )}

      <CloudProfileModal
        open={profileModalOpen}
        editingProfile={editingProfile}
        onClose={() => setProfileModalOpen(false)}
        onSaved={() => {
          void loadProfiles()
          onProfilesChanged()
        }}
      />
    </div>
  )
}
