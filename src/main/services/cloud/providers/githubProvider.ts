import { net } from 'electron'
import type { CloudRemoteFile, CloudRepoInfo, CloudTestResult } from '@shared/types'
import { isMarkdownFileName, normalizeRemoteBasePath } from '../cloudUtils'
import type { CloudSyncProvider, ResolvedCloudProfile } from './types'

const GITHUB_API = 'https://api.github.com'

function ghHeaders(token: string, hasJsonBody = false): Record<string, string> {
  return {
    Authorization: `Bearer ${token}`,
    Accept: 'application/vnd.github+json',
    'User-Agent': 'MD-SR-Client',
    'X-GitHub-Api-Version': '2022-11-28',
    ...(hasJsonBody ? { 'Content-Type': 'application/json' } : {})
  }
}

function encodeSegments(relPath: string): string {
  return relPath
    .split('/')
    .filter(Boolean)
    .map((seg) => encodeURIComponent(seg))
    .join('/')
}

export async function verifyGitHubToken(
  token: string
): Promise<{ ok: boolean; login?: string; message?: string }> {
  if (!token.trim()) {
    return { ok: false, message: '请输入 GitHub Personal Access Token' }
  }
  try {
    const res = await net.fetch(`${GITHUB_API}/user`, {
      method: 'GET',
      headers: ghHeaders(token.trim())
    })
    if (res.status === 401) {
      return { ok: false, message: 'GitHub Token 无效或已过期（HTTP 401）' }
    }
    if (!res.ok) {
      return { ok: false, message: `GitHub 验证失败（HTTP ${res.status}）` }
    }
    const data = (await res.json()) as { login?: string }
    return { ok: true, login: data.login }
  } catch (err) {
    return { ok: false, message: `网络异常：${err instanceof Error ? err.message : String(err)}` }
  }
}

export async function listGitHubRepos(
  token: string
): Promise<{ ok: boolean; accountLabel?: string; repos: CloudRepoInfo[]; message?: string }> {
  const verified = await verifyGitHubToken(token)
  if (!verified.ok) {
    return { ok: false, repos: [], message: verified.message }
  }
  try {
    const res = await net.fetch(
      `${GITHUB_API}/user/repos?per_page=100&sort=updated&affiliation=owner,collaborator`,
      { method: 'GET', headers: ghHeaders(token.trim()) }
    )
    if (!res.ok) {
      return {
        ok: false,
        accountLabel: verified.login,
        repos: [],
        message: `获取仓库列表失败（HTTP ${res.status}）`
      }
    }
    const list = (await res.json()) as Array<{
      name: string
      full_name: string
      private: boolean
      default_branch?: string
      owner: { login: string }
    }>
    const repos: CloudRepoInfo[] = list.map((r) => ({
      owner: r.owner.login,
      name: r.name,
      fullName: r.full_name,
      isPrivate: Boolean(r.private),
      defaultBranch: r.default_branch || 'main'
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

export async function createGitHubPrivateRepo(
  token: string,
  repoName: string
): Promise<{ ok: boolean; repo?: CloudRepoInfo; message?: string }> {
  const cleanName = repoName.trim()
  if (!cleanName) {
    return { ok: false, message: '请输入仓库名称' }
  }
  try {
    const res = await net.fetch(`${GITHUB_API}/user/repos`, {
      method: 'POST',
      headers: ghHeaders(token.trim(), true),
      body: JSON.stringify({
        name: cleanName,
        private: true,
        auto_init: true,
        description: 'MD-SR Markdown cloud sync repository'
      })
    })
    if (!res.ok) {
      const errBody = await res.text()
      return { ok: false, message: `创建私有仓库失败（HTTP ${res.status}）：${errBody.slice(0, 120)}` }
    }
    const r = (await res.json()) as {
      name: string
      full_name: string
      private: boolean
      default_branch?: string
      owner: { login: string }
    }
    return {
      ok: true,
      repo: {
        owner: r.owner.login,
        name: r.name,
        fullName: r.full_name,
        isPrivate: Boolean(r.private),
        defaultBranch: r.default_branch || 'main'
      }
    }
  } catch (err) {
    return { ok: false, message: `网络异常：${err instanceof Error ? err.message : String(err)}` }
  }
}

export class GitHubProvider implements CloudSyncProvider {
  private readonly token: string
  private readonly owner: string
  private readonly repo: string
  private readonly branch: string
  private readonly basePath: string

  constructor(profile: ResolvedCloudProfile) {
    this.token = (profile.secret || '').trim()
    this.owner = (profile.owner || '').trim()
    this.repo = (profile.repo || '').trim()
    this.branch = (profile.branch || 'main').trim() || 'main'
    this.basePath = normalizeRemoteBasePath(profile.remotePath)

    if (!this.token) {
      throw new Error('缺少 GitHub Personal Access Token')
    }
    if (!this.owner || !this.repo) {
      throw new Error('请选择或填写 GitHub 仓库（owner/repo）')
    }
  }

  private fullRepoPath(relPath: string): string {
    const cleanRel = relPath.replace(/\\/g, '/').replace(/^\/+/, '')
    return [this.basePath, cleanRel].filter(Boolean).join('/')
  }

  private contentsUrl(repoPath: string, withRef = true): string {
    const encoded = encodeSegments(repoPath)
    const pathPart = encoded ? `/contents/${encoded}` : '/contents'
    const refPart = withRef ? `?ref=${encodeURIComponent(this.branch)}` : ''
    return `${GITHUB_API}/repos/${encodeURIComponent(this.owner)}/${encodeURIComponent(this.repo)}${pathPart}${refPart}`
  }

  private async getExistingSha(repoPath: string): Promise<string | undefined> {
    const res = await net.fetch(this.contentsUrl(repoPath, true), {
      method: 'GET',
      headers: ghHeaders(this.token)
    })
    if (res.status === 404) return undefined
    if (!res.ok) return undefined
    const json = (await res.json()) as { sha?: string; type?: string }
    return json.type === 'file' ? json.sha : undefined
  }

  async testConnection(): Promise<CloudTestResult> {
    const verified = await verifyGitHubToken(this.token)
    if (!verified.ok) return { ok: false, message: verified.message }

    try {
      const res = await net.fetch(
        `${GITHUB_API}/repos/${encodeURIComponent(this.owner)}/${encodeURIComponent(this.repo)}`,
        { method: 'GET', headers: ghHeaders(this.token) }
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
    const res = await net.fetch(this.contentsUrl(this.basePath, true), {
      method: 'GET',
      headers: ghHeaders(this.token)
    })
    if (res.status === 404) return []
    if (!res.ok) {
      throw new Error(`获取 GitHub 文件列表失败（HTTP ${res.status}）`)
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
    const res = await net.fetch(this.contentsUrl(repoPath, true), {
      method: 'GET',
      headers: ghHeaders(this.token)
    })
    if (res.status === 404) return null
    if (!res.ok) {
      throw new Error(`从 GitHub 读取 ${relativePath} 失败（HTTP ${res.status}）`)
    }
    const json = (await res.json()) as {
      content?: string
      encoding?: string
      download_url?: string
    }
    if (json.content && json.encoding === 'base64') {
      return Buffer.from(json.content.replace(/\n/g, ''), 'base64')
    }
    if (json.download_url) {
      const rawRes = await net.fetch(json.download_url, {
        method: 'GET',
        headers: { Authorization: `Bearer ${this.token}`, 'User-Agent': 'MD-SR-Client' }
      })
      if (!rawRes.ok) {
        throw new Error(`下载 GitHub 大文件 ${relativePath} 失败（HTTP ${rawRes.status}）`)
      }
      return Buffer.from(await rawRes.arrayBuffer())
    }
    return null
  }

  async putFileBuffer(relativePath: string, data: Buffer, message?: string): Promise<void> {
    const repoPath = this.fullRepoPath(relativePath)
    const sha = await this.getExistingSha(repoPath)
    const res = await net.fetch(this.contentsUrl(repoPath, false), {
      method: 'PUT',
      headers: ghHeaders(this.token, true),
      body: JSON.stringify({
        message: message || `sync: ${relativePath}`,
        content: data.toString('base64'),
        branch: this.branch,
        ...(sha ? { sha } : {})
      })
    })
    if (!res.ok) {
      const text = await res.text()
      throw new Error(`上传至 GitHub 失败（HTTP ${res.status}）：${text.slice(0, 120)}`)
    }
  }

  async deleteFile(relativePath: string): Promise<void> {
    const repoPath = this.fullRepoPath(relativePath)
    const sha = await this.getExistingSha(repoPath)
    if (!sha) return
    const res = await net.fetch(this.contentsUrl(repoPath, false), {
      method: 'DELETE',
      headers: ghHeaders(this.token, true),
      body: JSON.stringify({
        message: `delete: ${relativePath}`,
        sha,
        branch: this.branch
      })
    })
    if (!res.ok && res.status !== 404) {
      throw new Error(`删除 GitHub 文件失败（HTTP ${res.status}）`)
    }
  }
}
