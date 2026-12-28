import { GiteeProvider } from './giteeProvider'
import { GitHubProvider } from './githubProvider'
import type { CloudSyncProvider, ResolvedCloudProfile } from './types'
import { WebDavProvider } from './webdavProvider'

export function createCloudProvider(profile: ResolvedCloudProfile): CloudSyncProvider {
  switch (profile.provider) {
    case 'webdav':
      return new WebDavProvider(profile)
    case 'github':
      return new GitHubProvider(profile)
    case 'gitee':
      return new GiteeProvider(profile)
    default:
      throw new Error(`不支持的云同步后端：${String(profile.provider)}`)
  }
}
