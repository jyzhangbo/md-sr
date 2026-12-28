import { net } from 'electron'
import type { CloudRemoteFile, CloudRepoInfo, CloudTestResult } from '@shared/types'
import { isMarkdownFileName, normalizeRemoteBasePath } from '../cloudUtils'
import type { CloudSyncProvider, ResolvedCloudProfile } from './types'

const GITEE_API = 'https://gitee.com/api/v5'

function encodeSegments(relPath: string): string {
  return relPath
    .split('/')
    .filter(Boolean)
    .map((seg) => encodeURIComponent(seg))
    .join('/')
}

export async function verifyGiteeToken(
  token: string
): Promise<{ ok: boolean; login?: string; message?: string }> {
  if (!token.trim()) {
    return { ok: false, message: '请输入 Gitee 私人令牌' }
  }
  try {
    const res = await net.fetch(
      `${GITEE_API}/user?access_token=${encodeURIComponent(token.trim())}`,
      { method: 'GET' }
    )
    if (res.status === 401) {
      return { ok: false, message: 'Gitee 私人令牌无效或已过期（HTTP 401）' }
    }
    if (!res.ok) {
      return { ok: false, message: `Gitee 验证失败（HTTP ${res.status}）` }
    }
    const data = (await res.json()) as { login?: string; name?: string }
    return { ok: true, login: data.login || data.name }
  } catch (err) {
    return { ok: false, message: `网络异常：${err instanceof Error ? err.message : String(err)}` }
  }
}

export async function listGiteeRepos(
  token: string
): Promise<{ ok: boolean; accountLabel?: string; repos: CloudRepoInfo[]; message?: string }> {
  const verified = await verifyGiteeToken(token)
  if (!verified.ok) {
    return { ok: false, repos: [], message: verified.message }
  }
  try {
    const res = await net.fetch(
      `${GITEE_API}/user/repos?access_token=${encodeURIComponent(token.trim())}&sort=updated&per_page=100`,
      { method: 'GET' }
    )
    if (!res.ok) {
      return {
        ok: false,
        accountLabel: verified.login,
        repos: [],
        message: `获取 Gitee 仓库列表失败（HTTP ${res.status}）`
      }
    }
    const list = (await res.json()) as Array<{
      name: string
      path: string
      full_name: string
      private: boolean
      default_branch?: string
      namespace: { path: string }
    }>
    const repos: CloudRepoInfo[] = list.map((r) => ({
      owner: r.namespace.path,
      name: r.path || r.name,
      fullName: r.full_name,
      isPrivate: Boolean(r.private),
      defaultBranch: r.default_branch || 'master'
    }))
    return { ok: true, accountLabel: verified.login, repos }
  } catch (err) {
    return {
      ok: false,
      accountLabel: verified.login,
      repos: [],
      message: `网络异常：${err instanceof Error ? err.message : String(err)}`
    }
  }
}

export async function createGiteePrivateRepo(
  token: string,
  repoName: string
): Promise<{ ok: boolean; repo?: CloudRepoInfo; message?: string }> {
  const cleanName = repoName.trim()
  if (!cleanName) {
    return { ok: false, message: '请输入仓库名称' }
  }
  try {
    const res = await net.fetch(`${GITEE_API}/user/repos`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        access_token: token.trim(),
        name: cleanName,
        private: true,
        auto_init: true,
        description: 'MD-SR Markdown cloud sync repository'
      })
    })
    if (!res.ok) {
      const errBody = await res.text()
      return { ok: false, message: `创建 Gitee 私有仓库失败（HTTP ${res.status}）：${errBody.slice(0, 120)}` }
    }
    const r = (await res.json()) as {
      name: string
      path: string
      full_name: string
      private: boolean
      default_branch?: string
      namespace: { path: string }
    }
    return {
      ok: true,
      repo: {
        owner: r.namespace.path,
        name: r.path || r.name,
        fullName: r.full_name,
        isPrivate: Boolean(r.private),
        defaultBranch: r.default_branch || 'master'
      }
    }
  } catch (err) {
    return { ok: false, message: `网络异常：${err instanceof Error ? err.message : String(err)}` }
  }
}

export class GiteeProvider implements CloudSyncProvider {
  private readonly token: string
  private readonly owner: string
  private readonly repo: string
  private readonly branch: string
  private readonly basePath: string

  constructor(profile: ResolvedCloudProfile) {
    this.token = (profile.secret || '').trim()
    this.owner = (profile.owner || '').trim()
    this.repo = (profile.repo || '').trim()
    this.branch = (profile.branch || 'master').trim() || 'master'
    this.basePath = normalizeRemoteBasePath(profile.remotePath)

    if (!this.token) {
      throw new Error('缺少 Gitee 私人令牌')
    }
    if (!this.owner || !this.repo) {
      throw new Error('请选择或填写 Gitee 仓库（owner/repo）')
    }
  }

  private fullRepoPath(relPath: string): string {
    const cleanRel = relPath.replace(/\\/g, '/').replace(/^\/+/, '')
    return [this.basePath, cleanRel].filter(Boolean).join('/')
  }

  private contentsUrl(repoPath: string, withQuery = false): string {
    const encoded = encodeSegments(repoPath)
    const pathPart = encoded ? `/contents/${encoded}` : '/contents'
    const base = `${GITEE_API}/repos/${encodeURIComponent(this.owner)}/${encodeURIComponent(this.repo)}${pathPart}`
    if (!withQuery) return base
    return `${base}?access_token=${encodeURIComponent(this.token)}&ref=${encodeURIComponent(this.branch)}`
  }

  private async getExistingSha(repoPath: string): Promise<string | undefined> {
    const res = await net.fetch(this.contentsUrl(repoPath, true), { method: 'GET' })
    if (res.status === 404) return undefined
    if (!res.ok) return undefined
    const json = (await res.json()) as { sha?: string; type?: string } | unknown[]
    if (Array.isArray(json)) return undefined
    return json.type === 'file' ? json.sha : undefined
  }

  async testConnection(): Promise<CloudTestResult> {
    const verified = await verifyGiteeToken(this.token)
    if (!verified.ok) return { ok: false, message: verified.message }

    try {
      const res = await net.fetch(
        `${GITEE_API}/repos/${encodeURIComponent(this.owner)}/${encodeURIComponent(this.repo)}?access_token=${encodeURIComponent(this.token)}`,
        { method: 'GET' }
      )
      if (res.status === 404) {
        return {
          ok: false,
          accountLabel: verified.login,
          message: `仓库 ${this.owner}/${this.repo} 不存在或无权限访问`
        }
      }
      if (!res.ok) {
        return { ok: false, accountLabel: verified.login, message: `访问仓库失败（HTTP ${res.status}）` }
      }
      return {
        ok: true,
        accountLabel: verified.login,
        message: `已连接 ${this.owner}/${this.repo}（${this.branch}）`
      }
    } catch (err) {
      return { ok: false, message: `网络异常：${err instanceof Error ? err.message : String(err)}` }
    }
  }

  async listMarkdownFiles(): Promise<CloudRemoteFile[]> {
    const res = await net.fetch(this.contentsUrl(this.basePath, true), { method: 'GET' })
    if (res.status === 404) return []
    if (!res.ok) {
      throw new Error(`获取 Gitee 文件列表失败（HTTP ${res.status}）`)
    }
    const json = (await res.json()) as unknown
    if (!Array.isArray(json)) return []

    return (
      json as Array<{
        name: string
        path: string
        type: string
        size: number
        sha: string
      }>
    )
      .filter((item) => item.type === 'file' && isMarkdownFileName(item.name))
      .map((item) => ({
        name: item.name,
        remotePath: item.name,
        size: item.size || 0,
        sha: item.sha
      }))
      .sort((a, b) => a.name.localeCompare(b.name, 'zh-CN', { numeric: true, sensitivity: 'base' }))
  }

  async getFileBuffer(relativePath: string): Promise<Buffer | null> {
    const repoPath = this.fullRepoPath(relativePath)
    const res = await net.fetch(this.contentsUrl(repoPath, true), { method: 'GET' })
    if (res.status === 404) return null
    if (!res.ok) {
      throw new Error(`从 Gitee 读取 ${relativePath} 失败（HTTP ${res.status}）`)
    }
    const json = (await res.json()) as
      | { content?: string; encoding?: string; download_url?: string }
      | unknown[]
    if (Array.isArray(json)) return null
    if (json.content && json.encoding === 'base64') {
      return Buffer.from(json.content.replace(/\n/g, ''), 'base64')
    }
    if (json.download_url) {
      const rawRes = await net.fetch(json.download_url, { method: 'GET' })
      if (!rawRes.ok) {
        throw new Error(`下载 Gitee 文件 ${relativePath} 失败（HTTP ${rawRes.status}）`)
      }
      return Buffer.from(await rawRes.arrayBuffer())
    }
    return null
  }

  async putFileBuffer(relativePath: string, data: Buffer, message?: string): Promise<void> {
    const repoPath = this.fullRepoPath(relativePath)
    const sha = await this.getExistingSha(repoPath)
    // Gitee v5 API uses PUT to update existing files and POST to create new files
    const method = sha ? 'PUT' : 'POST'
    const res = await net.fetch(this.contentsUrl(repoPath, false), {
      method,
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        access_token: this.token,
        content: data.toString('base64'),
        message: message || `sync: ${relativePath}`,
        branch: this.branch,
        ...(sha ? { sha } : {})
      })
    })
    if (!res.ok) {
      const text = await res.text()
      throw new Error(`上传至 Gitee 失败（HTTP ${res.status}）：${text.slice(0, 120)}`)
    }
  }

  async deleteFile(relativePath: string): Promise<void> {
    const repoPath = this.fullRepoPath(relativePath)
    const sha = await this.getExistingSha(repoPath)
    if (!sha) return
    const url =
      `${this.contentsUrl(repoPath, false)}` +
      `?access_token=${encodeURIComponent(this.token)}` +
      `&sha=${encodeURIComponent(sha)}` +
      `&message=${encodeURIComponent(`delete: ${relativePath}`)}` +
      `&branch=${encodeURIComponent(this.branch)}`
    const res = await net.fetch(url, { method: 'DELETE' })
    if (!res.ok && res.status !== 404) {
      throw new Error(`删除 Gitee 文件失败（HTTP ${res.status}）`)
    }
  }
}
