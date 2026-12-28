import { promises as fs } from 'fs'
import path from 'path'
import type {
  CloudConflictStrategy,
  CloudDownloadResult,
  CloudProfileInput,
  CloudRemoteFile,
  CloudTestResult,
  CloudUploadResult
} from '@shared/types'
import { markSelfWrite } from '../fileWatcher'
import { recordHistorySnapshot } from '../history/historyService'
import { getResolvedCloudProfile, resolveProfileSecret } from './cloudStore'
import {
  MAX_CLOUD_FILE_BYTES,
  extractRelativeImageRefs,
  resolveWindowsUniqueName
} from './cloudUtils'
import { createCloudProvider } from './providers'

export async function testCloudProfileInput(input: CloudProfileInput): Promise<CloudTestResult> {
  try {
    const secret = await resolveProfileSecret(input.secret || '', input.id)
    const provider = createCloudProvider({
      id: input.id || 'temp',
      name: input.name || '临时测试',
      provider: input.provider,
      webdavUrl: input.webdavUrl,
      username: input.username,
      owner: input.owner,
      repo: input.repo,
      branch: input.branch,
      remotePath: input.remotePath,
      hasSecret: Boolean(secret),
      accountLabel: input.accountLabel,
      createdAt: 0,
      updatedAt: 0,
      secret
    })
    return provider.testConnection()
  } catch (err) {
    return {
      ok: false,
      message: err instanceof Error ? err.message : String(err)
    }
  }
}

export async function listCloudFiles(profileId: string): Promise<CloudRemoteFile[]> {
  const profile = await getResolvedCloudProfile(profileId)
  const provider = createCloudProvider(profile)
  return provider.listMarkdownFiles()
}

export async function uploadSingleFile(
  profileId: string,
  localFilePath: string,
  strategy: CloudConflictStrategy = 'ask'
): Promise<CloudUploadResult> {
  const stat = await fs.stat(localFilePath)
  if (!stat.isFile()) {
    throw new Error('仅支持上传单个文件')
  }
  if (stat.size > MAX_CLOUD_FILE_BYTES) {
    throw new Error('文件超过 20MB 同步上限，请精简后重试')
  }

  const profile = await getResolvedCloudProfile(profileId)
  const provider = createCloudProvider(profile)

  const markdown = await fs.readFile(localFilePath, 'utf-8')
  const fileName = path.basename(localFilePath)
  const remoteFiles = await provider.listMarkdownFiles()
  const existingNames = remoteFiles.map((f) => f.name)
  const hasCollision = existingNames.some((n) => n.toLowerCase() === fileName.toLowerCase())

  let targetName = fileName
  if (hasCollision) {
    const suggestedRename = resolveWindowsUniqueName(fileName, existingNames)
    if (strategy === 'ask') {
      return {
        status: 'conflict',
        remoteName: fileName,
        suggestedRename
      }
    }
    if (strategy === 'rename') {
      targetName = suggestedRename
    }
  }

  // Upload referenced relative local images alongside the single Markdown file
  const baseDir = path.dirname(localFilePath)
  const imageRefs = extractRelativeImageRefs(markdown)
  let uploadedAssetsCount = 0
  const skippedAssets: string[] = []

  for (const relImg of imageRefs) {
    const absImg = path.resolve(baseDir, relImg)
    try {
      const imgStat = await fs.stat(absImg)
      if (!imgStat.isFile() || imgStat.size > MAX_CLOUD_FILE_BYTES) {
        skippedAssets.push(relImg)
        continue
      }
      const imgBuf = await fs.readFile(absImg)
      await provider.putFileBuffer(relImg, imgBuf, `sync asset: ${relImg}`)
      uploadedAssetsCount += 1
    } catch {
      skippedAssets.push(relImg)
    }
  }

  await provider.putFileBuffer(
    targetName,
    Buffer.from(markdown, 'utf-8'),
    `sync: ${targetName}`
  )

  return {
    status: 'uploaded',
    remoteName: targetName,
    uploadedAssetsCount,
    skippedAssets
  }
}

export async function downloadSingleFile(
  profileId: string,
  remoteFileName: string,
  targetDir: string,
  strategy: CloudConflictStrategy = 'ask'
): Promise<CloudDownloadResult> {
  await fs.mkdir(targetDir, { recursive: true })
  const entries = await fs.readdir(targetDir, { withFileTypes: true })
  const existingLocalNames = entries.map((e) => e.name)
  const hasCollision = existingLocalNames.some(
    (n) => n.toLowerCase() === remoteFileName.toLowerCase()
  )

  let finalLocalName = remoteFileName
  if (hasCollision) {
    const suggestedRename = resolveWindowsUniqueName(remoteFileName, existingLocalNames)
    if (strategy === 'ask') {
      return {
        status: 'conflict',
        suggestedRename
      }
    }
    if (strategy === 'rename') {
      finalLocalName = suggestedRename
    }
  }

  const profile = await getResolvedCloudProfile(profileId)
  const provider = createCloudProvider(profile)

  const mdBuffer = await provider.getFileBuffer(remoteFileName)
  if (!mdBuffer) {
    throw new Error(`云端未找到文件：${remoteFileName}`)
  }

  const localPath = path.join(targetDir, finalLocalName)
  // Back up existing local file content to version history before overwriting from cloud
  if (hasCollision && strategy === 'overwrite') {
    try {
      const existingContent = await fs.readFile(localPath, 'utf-8')
      await recordHistorySnapshot(localPath, existingContent, 'before-cloud-overwrite')
    } catch {
      // Never block cloud download if history snapshot fails
    }
  }
  markSelfWrite(localPath)
  await fs.writeFile(localPath, mdBuffer)

  // Download referenced relative images alongside the single Markdown file
  const markdown = mdBuffer.toString('utf-8')
  const imageRefs = extractRelativeImageRefs(markdown)
  let downloadedAssetsCount = 0
  const skippedAssets: string[] = []

  for (const relImg of imageRefs) {
    try {
      const imgBuf = await provider.getFileBuffer(relImg)
      if (!imgBuf) {
        skippedAssets.push(relImg)
        continue
      }
      const absDest = path.resolve(targetDir, relImg)
      // Safety guard: ensure destination stays within targetDir
      const normRoot = path.resolve(targetDir).toLowerCase()
      if (!absDest.toLowerCase().startsWith(normRoot + path.sep)) {
        skippedAssets.push(relImg)
        continue
      }
      await fs.mkdir(path.dirname(absDest), { recursive: true })
      markSelfWrite(absDest)
      await fs.writeFile(absDest, imgBuf)
      downloadedAssetsCount += 1
    } catch {
      skippedAssets.push(relImg)
    }
  }

  return {
    status: 'downloaded',
    localPath,
    downloadedAssetsCount,
    skippedAssets
  }
}

export async function deleteCloudFile(
  profileId: string,
  remoteFileName: string
): Promise<{ ok: boolean }> {
  const profile = await getResolvedCloudProfile(profileId)
  const provider = createCloudProvider(profile)
  await provider.deleteFile(remoteFileName)
  return { ok: true }
}
