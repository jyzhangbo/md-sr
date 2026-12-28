import React, { useEffect, useState } from 'react'
import { FolderOpen, Trash2, X } from 'lucide-react'
import { BUILTIN_THEMES } from '@shared/constants'
import type { HistoryDirInfo, ImageSaveMode } from '@shared/types'
import { useAppStore } from '../stores/appStore'

export const SettingsModal: React.FC = () => {
  const open = useAppStore((s) => s.settingsOpen)
  const setOpen = useAppStore((s) => s.setSettingsOpen)
  const prefs = useAppStore((s) => s.prefs)
  const patchPrefs = useAppStore((s) => s.patchPrefs)
  const customThemes = useAppStore((s) => s.customThemes)
  const showToast = useAppStore((s) => s.showToast)
  const [historyDirInfo, setHistoryDirInfo] = useState<HistoryDirInfo | null>(null)

  useEffect(() => {
    if (!open) return
    let cancelled = false
    void window.mdsr
      .historyGetDir()
      .then((info) => {
        if (!cancelled) setHistoryDirInfo(info)
      })
      .catch(() => {})
    return () => {
      cancelled = true
    }
  }, [open, prefs.historyStoragePath])

  if (!open) return null

  const allThemes = [...BUILTIN_THEMES, ...customThemes]

  const handleUninstall = async () => {
    const res = await window.mdsr.uninstallApp()
    if (!res.ok && res.reason) {
      showToast(res.reason)
    }
  }

  const handleCleanupUnusedImages = async () => {
    const state = useAppStore.getState()
    try {
      const res = await window.mdsr.cleanupUnusedImages(
        state.filePath,
        state.markdown,
        state.prefs.imageSaveMode,
        state.prefs.imageCustomFolder
      )
      if (res.removedCount === 0) {
        showToast('当前图片资源目录很干净，没有未引用的图片')
      } else {
        showToast(`已将 ${res.removedCount} 张未引用图片移至回收站`)
      }
    } catch (err) {
      showToast(`清理失败：${err instanceof Error ? err.message : String(err)}`)
    }
  }

  return (
    <div className="mdsr-modal-backdrop no-print" onClick={() => setOpen(false)}>
      <div className="mdsr-modal" onClick={(e) => e.stopPropagation()}>
        <div className="mdsr-modal-header">
          <h3>偏好设置</h3>
          <button type="button" className="mdsr-icon-close" onClick={() => setOpen(false)}>
            <X size={16} />
          </button>
        </div>

        <div className="mdsr-modal-body">
          <section className="mdsr-pref-section">
            <h4>外观与排版</h4>

            <div className="mdsr-pref-row">
              <div>
                <div className="mdsr-pref-label">当前主题</div>
                <div className="mdsr-pref-desc">内置 5 套经典主题，也支持自定义 CSS 文件</div>
              </div>
              <div className="mdsr-pref-control-group">
                <select
                  value={prefs.theme}
                  onChange={(e) => void patchPrefs({ theme: e.target.value })}
                >
                  {allThemes.map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.name}
                    </option>
                  ))}
                </select>
                <button
                  type="button"
                  className="mdsr-secondary-btn"
                  onClick={() => void window.mdsr.openThemesFolder()}
                  title="打开自定义 CSS 主题文件夹"
                >
                  <FolderOpen size={13} /> 主题目录
                </button>
              </div>
            </div>

            <div className="mdsr-pref-row">
              <div>
                <div className="mdsr-pref-label">正文字号 ({prefs.fontSize}px)</div>
                <div className="mdsr-pref-desc">调整编辑与阅读区域的基础字号</div>
              </div>
              <input
                type="range"
                min={13}
                max={22}
                step={1}
                value={prefs.fontSize}
                onChange={(e) => void patchPrefs({ fontSize: Number(e.target.value) })}
              />
            </div>

            <div className="mdsr-pref-row">
              <div>
                <div className="mdsr-pref-label">
                  正文宽度（{prefs.editorMaxWidth > 0 ? `${prefs.editorMaxWidth}px` : '自适应铺满'}）
                </div>
                <div className="mdsr-pref-desc">默认铺满编辑区减少两侧留白，也可关闭后手动限定最大宽度</div>
              </div>
              <div className="mdsr-pref-control-group">
                <label style={{ display: 'inline-flex', alignItems: 'center', gap: 5, fontSize: 12.5 }}>
                  <input
                    type="checkbox"
                    checked={prefs.editorMaxWidth <= 0}
                    onChange={(e) =>
                      void patchPrefs({ editorMaxWidth: e.target.checked ? 0 : 1200 })
                    }
                  />
                  铺满窗口
                </label>
                {prefs.editorMaxWidth > 0 && (
                  <input
                    type="range"
                    min={800}
                    max={2000}
                    step={40}
                    value={Math.min(2000, Math.max(800, prefs.editorMaxWidth))}
                    onChange={(e) => void patchPrefs({ editorMaxWidth: Number(e.target.value) })}
                  />
                )}
              </div>
            </div>

            <div className="mdsr-pref-row">
              <div>
                <div className="mdsr-pref-label">代码块显示行号</div>
                <div className="mdsr-pref-desc">在所见即所得模式下的代码块左侧显示行号</div>
              </div>
              <input
                type="checkbox"
                checked={prefs.showLineNumbersInCode}
                onChange={(e) => void patchPrefs({ showLineNumbersInCode: e.target.checked })}
              />
            </div>
          </section>

          <section className="mdsr-pref-section">
            <h4>图片存储策略</h4>

            <div className="mdsr-pref-row">
              <div>
                <div className="mdsr-pref-label">粘贴截图 / 拖入图片保存路径</div>
                <div className="mdsr-pref-desc">自动落盘并插入相对 Markdown 路径</div>
              </div>
              <select
                value={prefs.imageSaveMode}
                onChange={(e) =>
                  void patchPrefs({ imageSaveMode: e.target.value as ImageSaveMode })
                }
              >
                <option value="assets">同级 ./assets/ 目录</option>
                <option value="filename-assets">同级 ./$&#123;filename&#125;.assets/ 目录</option>
                <option value="custom">自定义相对路径</option>
              </select>
            </div>

            {prefs.imageSaveMode === 'custom' && (
              <div className="mdsr-pref-row">
                <div>
                  <div className="mdsr-pref-label">自定义路径模板</div>
                  <div className="mdsr-pref-desc">支持 $&#123;filename&#125; 变量，例如 ./images/$&#123;filename&#125;</div>
                </div>
                <input
                  type="text"
                  className="mdsr-text-input"
                  value={prefs.imageCustomFolder}
                  onChange={(e) => void patchPrefs({ imageCustomFolder: e.target.value })}
                />
              </div>
            )}

            <div className="mdsr-pref-row">
              <div>
                <div className="mdsr-pref-label">清理未引用图片</div>
                <div className="mdsr-pref-desc">
                  扫描当前文档对应图片目录，将未被任何文档引用的图片安全移至回收站
                </div>
              </div>
              <button
                type="button"
                className="mdsr-secondary-btn"
                onClick={() => void handleCleanupUnusedImages()}
              >
                <Trash2 size={13} /> 立即清理
              </button>
            </div>
          </section>

          <section className="mdsr-pref-section">
            <h4>自动保存与写作</h4>

            <div className="mdsr-pref-row">
              <div>
                <div className="mdsr-pref-label">智能防抖自动保存</div>
                <div className="mdsr-pref-desc">对已关联磁盘路径的文档在停止输入后自动保存</div>
              </div>
              <input
                type="checkbox"
                checked={prefs.autoSave}
                onChange={(e) => void patchPrefs({ autoSave: e.target.checked })}
              />
            </div>

            {prefs.autoSave && (
              <div className="mdsr-pref-row">
                <div>
                  <div className="mdsr-pref-label">自动保存延迟 ({prefs.autoSaveDelayMs}ms)</div>
                  <div className="mdsr-pref-desc">停止输入后等待多久自动落盘</div>
                </div>
                <select
                  value={prefs.autoSaveDelayMs}
                  onChange={(e) => void patchPrefs({ autoSaveDelayMs: Number(e.target.value) })}
                >
                  <option value={800}>800ms</option>
                  <option value={1500}>1500ms（推荐）</option>
                  <option value={3000}>3000ms</option>
                </select>
              </div>
            )}
          </section>

          <section className="mdsr-pref-section">
            <h4>本地历史版本</h4>

            <div className="mdsr-pref-row">
              <div>
                <div className="mdsr-pref-label">启用本地历史版本</div>
                <div className="mdsr-pref-desc">
                  快照独立存储在应用数据目录，不污染你的笔记文件夹
                </div>
              </div>
              <input
                type="checkbox"
                checked={prefs.historyEnabled}
                onChange={(e) => void patchPrefs({ historyEnabled: e.target.checked })}
              />
            </div>

            {prefs.historyEnabled && (
              <>
                <div className="mdsr-pref-row">
                  <div>
                    <div className="mdsr-pref-label">保留天数</div>
                    <div className="mdsr-pref-desc">超过设定天数的旧版本快照将自动清理</div>
                  </div>
                  <select
                    value={prefs.historyRetentionDays}
                    onChange={(e) => {
                      const days = Number(e.target.value)
                      void patchPrefs({ historyRetentionDays: days }).then(() => {
                        void window.mdsr.historyPruneAll()
                      })
                    }}
                  >
                    <option value={7}>7 天</option>
                    <option value={15}>15 天</option>
                    <option value={30}>30 天（推荐）</option>
                    <option value={90}>90 天</option>
                    <option value={180}>180 天</option>
                    <option value={365}>365 天</option>
                    <option value={0}>不限天数</option>
                  </select>
                </div>

                <div className="mdsr-pref-row">
                  <div>
                    <div className="mdsr-pref-label">单文件最多保留条数</div>
                    <div className="mdsr-pref-desc">每个文档最多保留的快照数量，超出后自动淘汰最早版本</div>
                  </div>
                  <select
                    value={prefs.historyMaxSnapshots}
                    onChange={(e) => {
                      const count = Number(e.target.value)
                      void patchPrefs({ historyMaxSnapshots: count }).then(() => {
                        void window.mdsr.historyPruneAll()
                      })
                    }}
                  >
                    <option value={10}>10 条</option>
                    <option value={20}>20 条</option>
                    <option value={30}>30 条（推荐）</option>
                    <option value={50}>50 条</option>
                    <option value={100}>100 条</option>
                    <option value={200}>200 条</option>
                    <option value={0}>不限条数</option>
                  </select>
                </div>

                <div className="mdsr-pref-row">
                  <div style={{ minWidth: 0, flex: 1 }}>
                    <div className="mdsr-pref-label">
                      历史版本保存路径{historyDirInfo?.isCustom ? '（自定义）' : '（默认）'}
                    </div>
                    <div
                      className="mdsr-pref-desc mdsr-pref-path-text"
                      title={historyDirInfo?.path || prefs.historyStoragePath || ''}
                    >
                      {historyDirInfo?.path || prefs.historyStoragePath || '正在读取...'}
                    </div>
                  </div>
                  <div className="mdsr-pref-control-group">
                    <button
                      type="button"
                      className="mdsr-secondary-btn"
                      onClick={async () => {
                        const chosen = await window.mdsr.historySelectFolder()
                        if (!chosen) return
                        await patchPrefs({ historyStoragePath: chosen })
                        showToast('历史版本保存路径已更新')
                      }}
                    >
                      选择目录...
                    </button>
                    <button
                      type="button"
                      className="mdsr-secondary-btn"
                      onClick={() => void window.mdsr.historyOpenFolder()}
                    >
                      <FolderOpen size={13} /> 打开目录
                    </button>
                    {prefs.historyStoragePath && (
                      <button
                        type="button"
                        className="mdsr-secondary-btn"
                        onClick={async () => {
                          await patchPrefs({ historyStoragePath: '' })
                          showToast('已恢复默认历史版本目录')
                        }}
                      >
                        恢复默认
                      </button>
                    )}
                  </div>
                </div>

                <div className="mdsr-pref-row">
                  <div>
                    <div className="mdsr-pref-label">立即按规则清理过期历史</div>
                    <div className="mdsr-pref-desc">扫描所有文档并清理超出保留天数或条数的旧快照</div>
                  </div>
                  <button
                    type="button"
                    className="mdsr-secondary-btn"
                    onClick={async () => {
                      const res = await window.mdsr.historyPruneAll()
                      showToast(
                        res.removedSnapshots > 0
                          ? `已清理 ${res.removedSnapshots} 条过期快照，当前保留 ${res.remainingSnapshots} 条`
                          : `没有需要清理的过期快照（当前保留 ${res.remainingSnapshots} 条）`
                      )
                    }}
                  >
                    <Trash2 size={13} /> 立即清理
                  </button>
                </div>
              </>
            )}
          </section>

          <section className="mdsr-pref-section">
            <h4>性能与应用管理</h4>

            <div className="mdsr-pref-row">
              <div>
                <div className="mdsr-pref-label">启用 GPU 硬件加速</div>
                <div className="mdsr-pref-desc">
                  关闭可省去独立 GPU 进程（降低 30–50 MB 内存占用）；修改后需重启 MD-SR 生效
                </div>
              </div>
              <input
                type="checkbox"
                checked={prefs.hardwareAcceleration}
                onChange={(e) => {
                  const enabled = e.target.checked
                  void patchPrefs({ hardwareAcceleration: enabled }).then(() => {
                    showToast(
                      enabled
                        ? '已开启硬件加速，重启 MD-SR 后生效'
                        : '已关闭硬件加速（低内存模式），重启 MD-SR 后生效'
                    )
                  })
                }}
              />
            </div>

            <div className="mdsr-pref-row">
              <div>
                <div className="mdsr-pref-label">卸载 MD-SR</div>
                <div className="mdsr-pref-desc">关闭当前应用并启动 Windows 卸载向导</div>
              </div>
              <button
                type="button"
                className="mdsr-danger-btn"
                onClick={() => void handleUninstall()}
              >
                <Trash2 size={13} /> 卸载应用
              </button>
            </div>
          </section>
        </div>
      </div>
    </div>
  )
}
