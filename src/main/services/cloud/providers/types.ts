import type { CloudProfilePublic, CloudRemoteFile, CloudTestResult } from '@shared/types'

export interface ResolvedCloudProfile extends CloudProfilePublic {
  secret: string
}

export interface CloudSyncProvider {
  testConnection(): Promise<CloudTestResult>
  listMarkdownFiles(): Promise<CloudRemoteFile[]>
  getFileBuffer(relativePath: string): Promise<Buffer | null>
  putFileBuffer(relativePath: string, data: Buffer, message?: string): Promise<void>
  deleteFile(relativePath: string): Promise<void>
}
