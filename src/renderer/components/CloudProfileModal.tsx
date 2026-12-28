import React, { useEffect, useState } from 'react'
import { ExternalLink, Loader2, Plus, X } from 'lucide-react'
import type {
  CloudProfileInput,
  CloudProfilePublic,
  CloudProviderType,
  CloudRepoInfo
} from '@shared/types'

interface CloudProfileModalProps {
  open: boolean
  editingProfile: CloudProfilePublic | null
  onClose: () => void
  onSaved: (profileId?: string) => void
}

const TOKEN_LINKS: Record<'github' | 'gitee', { url: string; hint: string }> = {
  github: {
    url: 'https://github.com/settings/tokens/new?scopes=repo&description=MD-SR-Sync',
    hint: '勾选 repo 权限即可读写私有同步仓库'
  },
  gitee: {
    url: 'https://gitee.com/profile/personal_access_tokens/new',
    hint: '勾选 projects 权限即可读写私有同步仓库'
  }
}

export const CloudProfileModal: React.FC<CloudProfileModalProps> = ({
  open,
  editingProfile,
  onClose,
  onSaved
}) => {
  const [provider, setProvider] = useState<CloudProviderType>('webdav')
  const [name, setName] = useState('')
  const [webdavUrl, setWebdavUrl] = useState('https://dav.jianguoyun.com/dav/')
  const [username, setUsername] = useState('')
  const [secret, setSecret] = useState('')
  const [owner, setOwner] = useState('')
  const [repo, setRepo] = useState('')
  const [branch, setBranch] = useState('main')
  const [remotePath, setRemotePath] = useState('md-sr')
  const [accountLabel, setAccountLabel] = useState('')

  const [repos, setRepos] = useState<CloudRepoInfo[]>([])
  const [loadingRepos, setLoadingRepos] = useState(false)
  const [showCreateRepo, setShowCreateRepo] = useState(false)
  const [newRepoName, setNewRepoName] = useState('md-sr-notes')
  const [creatingRepo, setCreatingRepo] = useState(false)

  const [testing, setTesting] = useState(false)
  const [saving, setSaving] = useState(false)
  const [feedback, setFeedback] = useState<{ ok: boolean; text: string } | null>(null)

  useEffect(() => {
    if (!open) return
    setFeedback(null)
    setRepos([])
    setShowCreateRepo(false)
    setSecret('')

    if (editingProfile) {
      setProvider(editingProfile.provider)
      setName(editingProfile.name)
      setWebdavUrl(editingProfile.webdavUrl || 'https://dav.jianguoyun.com/dav/')
      setUsername(editingProfile.username || '')
      setOwner(editingProfile.owner || '')
      setRepo(editingProfile.repo || '')
      setBranch(
        editingProfile.branch || (editingProfile.provider === 'gitee' ? 'master' : 'main')
      )
      setRemotePath(editingProfile.remotePath || '')
      setAccountLabel(editingProfile.accountLabel || '')
    } else {
      setProvider('webdav')
      setName('坚果云 WebDAV')
      setWebdavUrl('https://dav.jianguoyun.com/dav/')
      setUsername('')
      setOwner('')
      setRepo('')
      setBranch('main')
      setRemotePath('md-sr')
      setAccountLabel('')
    }
  }, [open, editingProfile])

  if (!open) return null

  const switchProvider = (next: CloudProviderType) => {
    setProvider(next)
    setFeedback(null)
    setRepos([])
    setShowCreateRepo(false)
    if (!editingProfile) {
      if (next === 'webdav') {
        setName('坚果云 WebDAV')
      } else if (next === 'github') {
        setName('GitHub 私有仓库')
        setBranch('main')
      } else {
        setName('Gitee 私有仓库')
        setBranch('master')
      }
    }
  }

  const buildInput = (): CloudProfileInput => ({
    ...(editingProfile ? { id: editingProfile.id } : {}),
    name: name.trim() || (provider === 'webdav' ? 'WebDAV 账号' : `${provider} 账号`),
    provider,
    webdavUrl: provider === 'webdav' ? webdavUrl.trim() : undefined,
    username: provider === 'webdav' ? username.trim() : undefined,
    owner: provider !== 'webdav' ? owner.trim() : undefined,
    repo: provider !== 'webdav' ? repo.trim() : undefined,
    branch: provider !== 'webdav' ? branch.trim() || (provider === 'gitee' ? 'master' : 'main') : undefined,
    remotePath: remotePath.trim(),
    accountLabel: accountLabel.trim() || undefined,
    secret: secret.trim() || undefined
  })

  const handleLoadRepos = async () => {
    if (provider === 'webdav') return
    setLoadingRepos(true)
    setFeedback(null)
    try {
      const res = await window.mdsr.cloudListGitRepos(provider, secret, editingProfile?.id)
      if (!res.ok) {
        setFeedback({ ok: false, text: res.message || '加载仓库列表失败' })
        return
      }
      setRepos(res.repos)
      if (res.accountLabel) setAccountLabel(res.accountLabel)
      if (!repo && res.repos.length > 0) {
        const preferred = res.repos.find((r) => /md-sr|note|markdown/i.test(r.name)) || res.repos[0]
        setOwner(preferred.owner)
        setRepo(preferred.name)
        setBranch(preferred.defaultBranch)
      }
      setFeedback({ ok: true, text: `验证成功（${res.accountLabel || ''}），共加载 ${res.repos.length} 个仓库` })
    } catch (err) {
      setFeedback({ ok: false, text: err instanceof Error ? err.message : String(err) })
    } finally {
      setLoadingRepos(false)
    }
  }

  const handleCreateRepo = async () => {
    if (provider === 'webdav') return
    setCreatingRepo(true)
    setFeedback(null)
    try {
      const res = await window.mdsr.cloudCreateGitRepo(
        provider,
        secret,
        newRepoName,
        editingProfile?.id
      )
      if (!res.ok || !res.repo) {
        setFeedback({ ok: false, text: res.message || '创建私有仓库失败' })
        return
      }
      setRepos((prev) => [res.repo!, ...prev])
      setOwner(res.repo.owner)
      setRepo(res.repo.name)
      setBranch(res.repo.defaultBranch)
      setShowCreateRepo(false)
      setFeedback({ ok: true, text: `已创建私有仓库：${res.repo.fullName}` })
    } catch (err) {
      setFeedback({ ok: false, text: err instanceof Error ? err.message : String(err) })
    } finally {
      setCreatingRepo(false)
    }
  }

  const handleTest = async () => {
    setTesting(true)
    setFeedback(null)
    try {
      const res = await window.mdsr.cloudTestProfile(buildInput())
      if (res.ok && res.accountLabel) {
        setAccountLabel(res.accountLabel)
      }
      setFeedback({
        ok: res.ok,
        text: res.message || (res.ok ? '连接成功' : '连接失败')
      })
    } catch (err) {
      setFeedback({ ok: false, text: err instanceof Error ? err.message : String(err) })
    } finally {
      setTesting(false)
    }
  }

  const handleSave = async () => {
    const input = buildInput()
    if (!editingProfile && !input.secret) {
      setFeedback({
        ok: false,
        text: provider === 'webdav' ? '请输入应用密码' : '请输入访问令牌（Token）'
      })
      return
    }
    if (provider === 'webdav' && (!input.webdavUrl || !input.username)) {
      setFeedback({ ok: false, text: '请填写完整的 WebDAV 地址与账号' })
      return
    }
    if (provider !== 'webdav' && (!input.owner || !input.repo)) {
      setFeedback({ ok: false, text: '请先加载并选择一个仓库，或手动填写仓库名' })
      return
    }

    setSaving(true)
    setFeedback(null)
    try {
      const state = await window.mdsr.cloudSaveProfile(input)
      const savedId = editingProfile?.id || state.profiles[state.profiles.length - 1]?.id
      if (savedId) {
        await window.mdsr.cloudSetActiveProfile(savedId)
      }
      onSaved(savedId)
      onClose()
    } catch (err) {
      setFeedback({ ok: false, text: err instanceof Error ? err.message : String(err) })
    } finally {
      setSaving(false)
    }
  }

  return (
    <div className="mdsr-modal-backdrop no-print" onClick={onClose}>
      <div className="mdsr-modal mdsr-cloud-modal" onClick={(e) => e.stopPropagation()}>
        <div className="mdsr-modal-header">
          <h3>{editingProfile ? '编辑云同步账号' : '添加第三方云同步账号'}</h3>
          <button type="button" className="mdsr-icon-close" onClick={onClose}>
            <X size={16} />
          </button>
        </div>

        <div className="mdsr-modal-body">
          <div className="mdsr-cloud-provider-tabs">
            {(
              [
                { id: 'webdav', label: 'WebDAV（坚果云 / NAS）' },
                { id: 'github', label: 'GitHub 私有仓库' },
                { id: 'gitee', label: 'Gitee 私有仓库' }
              ] as Array<{ id: CloudProviderType; label: string }>
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                className={provider === tab.id ? 'active' : ''}
                onClick={() => switchProvider(tab.id)}
              >
                {tab.label}
              </button>
            ))}
          </div>

          <div className="mdsr-cloud-form">
            <label className="mdsr-cloud-field">
              <span>配置名称</span>
              <input
                type="text"
                className="mdsr-text-input"
                value={name}
                placeholder="例如：我的坚果云 / 个人 GitHub"
                onChange={(e) => setName(e.target.value)}
              />
            </label>

            {provider === 'webdav' ? (
              <>
                <div className="mdsr-cloud-field">
                  <div className="mdsr-cloud-label-row">
                    <span>服务器地址</span>
                    <button
                      type="button"
                      className="mdsr-link-btn"
                      onClick={() => setWebdavUrl('https://dav.jianguoyun.com/dav/')}
                    >
                      填入坚果云地址
                    </button>
                  </div>
                  <input
                    type="text"
                    className="mdsr-text-input"
                    value={webdavUrl}
                    placeholder="https://dav.jianguoyun.com/dav/"
                    onChange={(e) => setWebdavUrl(e.target.value)}
                  />
                </div>

                <label className="mdsr-cloud-field">
                  <span>账号 / 邮箱</span>
                  <input
                    type="text"
                    className="mdsr-text-input"
                    value={username}
                    placeholder="user@example.com"
                    onChange={(e) => setUsername(e.target.value)}
                  />
                </label>

                <label className="mdsr-cloud-field">
                  <span>
                    应用密码（Windows DPAPI 加密保存）
                    {editingProfile?.hasSecret ? ' · 留空则保持原密码' : ''}
                  </span>
                  <input
                    type="password"
                    className="mdsr-text-input"
                    value={secret}
                    placeholder={editingProfile?.hasSecret ? '••••••••（留空不修改）' : '输入 WebDAV 应用密码'}
                    onChange={(e) => setSecret(e.target.value)}
                  />
                </label>
              </>
            ) : (
              <>
                <div className="mdsr-cloud-field">
                  <div className="mdsr-cloud-label-row">
                    <span>
                      Personal Access Token
                      {editingProfile?.hasSecret ? ' · 留空则保持原令牌' : ''}
                    </span>
                    <button
                      type="button"
                      className="mdsr-link-btn"
                      onClick={() => void window.mdsr.openExternalUrl(TOKEN_LINKS[provider].url)}
                    >
                      <ExternalLink size={12} /> 前往生成 Token
                    </button>
                  </div>
                  <div className="mdsr-cloud-inline-row">
                    <input
                      type="password"
                      className="mdsr-text-input"
                      value={secret}
                      placeholder={
                        editingProfile?.hasSecret ? '••••••••（留空不修改）' : TOKEN_LINKS[provider].hint
                      }
                      onChange={(e) => setSecret(e.target.value)}
                    />
                    <button
                      type="button"
                      className="mdsr-secondary-btn"
                      disabled={loadingRepos}
                      onClick={() => void handleLoadRepos()}
                    >
                      {loadingRepos && <Loader2 size={13} className="mdsr-spin" />}
                      加载仓库
                    </button>
                  </div>
                </div>

                {repos.length > 0 && (
                  <div className="mdsr-cloud-field">
                    <div className="mdsr-cloud-label-row">
                      <span>选择仓库</span>
                      <button
                        type="button"
                        className="mdsr-link-btn"
                        onClick={() => setShowCreateRepo((v) => !v)}
                      >
                        <Plus size={12} /> 一键新建私有仓库
                      </button>
                    </div>
                    <select
                      className="mdsr-text-input"
                      value={owner && repo ? `${owner}/${repo}` : ''}
                      onChange={(e) => {
                        const chosen = repos.find((r) => r.fullName === e.target.value)
                        if (chosen) {
                          setOwner(chosen.owner)
                          setRepo(chosen.name)
                          setBranch(chosen.defaultBranch)
                        }
                      }}
                    >
                      <option value="">-- 请选择仓库 --</option>
                      {repos.map((r) => (
                        <option key={r.fullName} value={r.fullName}>
                          {r.fullName} {r.isPrivate ? '（私有）' : '（公开）'}
                        </option>
                      ))}
                    </select>
                  </div>
                )}

                {showCreateRepo && (
                  <div className="mdsr-cloud-create-repo">
                    <input
                      type="text"
                      className="mdsr-text-input"
                      value={newRepoName}
                      placeholder="输入新私有仓库名称"
                      onChange={(e) => setNewRepoName(e.target.value)}
                    />
                    <button
                      type="button"
                      className="mdsr-primary-btn"
                      disabled={creatingRepo}
                      onClick={() => void handleCreateRepo()}
                    >
                      {creatingRepo ? '创建中...' : '创建并选中'}
                    </button>
                  </div>
                )}

                <div className="mdsr-cloud-grid-2">
                  <label className="mdsr-cloud-field">
                    <span>仓库拥有者（Owner）</span>
                    <input
                      type="text"
                      className="mdsr-text-input"
                      value={owner}
                      placeholder="username"
                      onChange={(e) => setOwner(e.target.value)}
                    />
                  </label>
                  <label className="mdsr-cloud-field">
                    <span>仓库名（Repo）</span>
                    <input
                      type="text"
                      className="mdsr-text-input"
                      value={repo}
                      placeholder="md-sr-notes"
                      onChange={(e) => setRepo(e.target.value)}
                    />
                  </label>
                </div>

                <label className="mdsr-cloud-field">
                  <span>分支（Branch）</span>
                  <input
                    type="text"
                    className="mdsr-text-input"
                    value={branch}
                    placeholder={provider === 'gitee' ? 'master' : 'main'}
                    onChange={(e) => setBranch(e.target.value)}
                  />
                </label>
              </>
            )}

            <label className="mdsr-cloud-field">
              <span>远端保存子目录（可选，留空为根目录）</span>
              <input
                type="text"
                className="mdsr-text-input"
                value={remotePath}
                placeholder="md-sr"
                onChange={(e) => setRemotePath(e.target.value)}
              />
            </label>

            <div className="mdsr-cloud-security-note">
              所有文件仅直接上传/下载到你自己的第三方账号，MD-SR 不经过任何自建服务器；凭证仅通过 Windows DPAPI 本地加密保存。
            </div>

            {feedback && (
              <div className={`mdsr-cloud-feedback ${feedback.ok ? 'ok' : 'err'}`}>
                {feedback.text}
              </div>
            )}
          </div>
        </div>

        <div className="mdsr-modal-footer">
          <button
            type="button"
            className="mdsr-secondary-btn"
            disabled={testing || saving}
            onClick={() => void handleTest()}
          >
            {testing && <Loader2 size={13} className="mdsr-spin" />}
            测试连接
          </button>
          <button type="button" className="mdsr-secondary-btn" onClick={onClose}>
            取消
          </button>
          <button
            type="button"
            className="mdsr-primary-btn"
            disabled={saving}
            onClick={() => void handleSave()}
          >
            {saving ? '保存中...' : '保存配置'}
          </button>
        </div>
      </div>
    </div>
  )
}
