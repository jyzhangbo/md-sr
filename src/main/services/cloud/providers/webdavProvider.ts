import { net } from 'electron'
import type { CloudRemoteFile, CloudTestResult } from '@shared/types'
import { normalizeRemoteBasePath, parseWebDavPropfindXml } from '../cloudUtils'
import type { CloudSyncProvider, ResolvedCloudProfile } from './types'

function encodePathSegments(relPath: string): string {
  return relPath
    .split('/')
    .filter(Boolean)
    .map((seg) => encodeURIComponent(seg))
    .join('/')
}

export class WebDavProvider implements CloudSyncProvider {
  private readonly serverBaseUrl: string
  private readonly baseSegments: string[]
  private readonly authHeader: string
  private readonly username: string

  constructor(profile: ResolvedCloudProfile) {
    const rawUrl = (profile.webdavUrl || '').trim().replace(/\/+$/, '')
    if (!rawUrl || !/^https?:\/\//i.test(rawUrl)) {
      throw new Error('请填写有效的 WebDAV 服务器地址（以 http:// 或 https:// 开头）')
    }
    this.serverBaseUrl = rawUrl
    const remotePath = normalizeRemoteBasePath(profile.remotePath)
    this.baseSegments = remotePath ? remotePath.split('/').filter(Boolean) : []
    this.username = (profile.username || '').trim()
    const basic = Buffer.from(`${this.username}:${profile.secret || ''}`, 'utf-8').toString('base64')
    this.authHeader = `Basic ${basic}`
  }

  private buildUrl(extraSegments: string[] = [], trailingSlash = false): string {
    const all = [...this.baseSegments, ...extraSegments.filter(Boolean)]
    const encoded = all.map((s) => encodeURIComponent(s)).join('/')
    const base = encoded ? `${this.serverBaseUrl}/${encoded}` : this.serverBaseUrl
    return trailingSlash && !base.endsWith('/') ? `${base}/` : base
  }

  private getCollectionPathname(): string {
    const parsed = new URL(this.buildUrl([], true))
    return parsed.pathname
  }

  private async ensureDir(extraSegments: string[]): Promise<void> {
    const chain = [...this.baseSegments, ...extraSegments.filter(Boolean)]
    let current = this.serverBaseUrl
    for (const seg of chain) {
      current = `${current}/${encodeURIComponent(seg)}`
      const res = await net.fetch(`${current}/`, {
        method: 'MKCOL',
        headers: { Authorization: this.authHeader }
      })
      if (
        res.status === 201 ||
        res.status === 200 ||
        res.status === 204 ||
        res.status === 301 ||
        res.status === 405
      ) {
        continue
      }
      if (res.status === 401 || res.status === 403) {
        throw new Error(`WebDAV 认证或权限失败（HTTP ${res.status}）`)
      }
      // Some servers return 409 if an intermediate parent isn't created yet
      if (res.status !== 409 && !res.ok) {
        throw new Error(`创建远端目录失败（HTTP ${res.status}）`)
      }
    }
  }

  async testConnection(): Promise<CloudTestResult> {
    try {
      const targetUrl = this.buildUrl([], true)
      let res = await net.fetch(targetUrl, {
        method: 'PROPFIND',
        headers: {
          Authorization: this.authHeader,
          Depth: '0',
          'Content-Type': 'application/xml; charset=utf-8'
        }
      })

      if (res.status === 404 && this.baseSegments.length > 0) {
        await this.ensureDir([])
        res = await net.fetch(targetUrl, {
          method: 'PROPFIND',
          headers: {
            Authorization: this.authHeader,
            Depth: '0',
            'Content-Type': 'application/xml; charset=utf-8'
          }
        })
      }

      if (res.status === 401) {
        return { ok: false, message: '账号或应用密码错误（HTTP 401）' }
      }
      if (res.status === 403) {
        return { ok: false, message: '无权访问该 WebDAV 目录（HTTP 403）' }
      }
      if (res.status === 207 || res.ok) {
        return {
          ok: true,
          accountLabel: this.username || 'WebDAV 已连接',
          message: '连接成功'
        }
      }
      return { ok: false, message: `连接失败（HTTP ${res.status}）` }
    } catch (err) {
      return {
        ok: false,
        message: `连接异常：${err instanceof Error ? err.message : String(err)}`
      }
    }
  }

  async listMarkdownFiles(): Promise<CloudRemoteFile[]> {
    const targetUrl = this.buildUrl([], true)
    const res = await net.fetch(targetUrl, {
      method: 'PROPFIND',
      headers: {
        Authorization: this.authHeader,
        Depth: '1',
        'Content-Type': 'application/xml; charset=utf-8'
      }
    })

    if (res.status === 404) {
      return []
    }
    if (res.status === 401 || res.status === 403) {
      throw new Error(`WebDAV 认证失败（HTTP ${res.status}），请检查账号与应用密码`)
    }
    if (res.status !== 207 && !res.ok) {
      throw new Error(`获取云端文件列表失败（HTTP ${res.status}）`)
    }

    const xml = await res.text()
    return parseWebDavPropfindXml(xml, this.getCollectionPathname())
  }

  async getFileBuffer(relativePath: string): Promise<Buffer | null> {
    const clean = relativePath.replace(/\\/g, '/').replace(/^\/+/, '')
    const segments = clean.split('/').filter(Boolean)
    const res = await net.fetch(this.buildUrl(segments, false), {
      method: 'GET',
      headers: { Authorization: this.authHeader }
    })

    if (res.status === 404) return null
    if (!res.ok) {
      throw new Error(`下载文件 ${relativePath} 失败（HTTP ${res.status}）`)
    }
    return Buffer.from(await res.arrayBuffer())
  }

  async putFileBuffer(relativePath: string, data: Buffer): Promise<void> {
    const clean = relativePath.replace(/\\/g, '/').replace(/^\/+/, '')
    const segments = clean.split('/').filter(Boolean)
    if (segments.length === 0) {
      throw new Error('无效的远端文件路径')
    }
    const parentSegments = segments.slice(0, -1)
    await this.ensureDir(parentSegments)

    const isMd = /\.(md|markdown|mdown|mkd|mkdn|txt)$/i.test(clean)
    const url = `${this.serverBaseUrl}/${[...this.baseSegments, ...segments]
      .map((s) => encodeURIComponent(s))
      .join('/')}`

    const res = await net.fetch(url, {
      method: 'PUT',
      headers: {
        Authorization: this.authHeader,
        'Content-Type': isMd ? 'text/markdown; charset=utf-8' : 'application/octet-stream'
      },
      body: new Uint8Array(data)
    })

    if (!res.ok) {
      throw new Error(`上传 ${encodePathSegments(clean)} 失败（HTTP ${res.status}）`)
    }
  }

  async deleteFile(relativePath: string): Promise<void> {
    const clean = relativePath.replace(/\\/g, '/').replace(/^\/+/, '')
    const segments = clean.split('/').filter(Boolean)
    const res = await net.fetch(this.buildUrl(segments, false), {
      method: 'DELETE',
      headers: { Authorization: this.authHeader }
    })

    if (res.status === 200 || res.status === 204 || res.status === 404) {
      return
    }
    throw new Error(`删除云端文件失败（HTTP ${res.status}）`)
  }
}
