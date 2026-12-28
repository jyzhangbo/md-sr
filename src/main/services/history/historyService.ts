import { app, shell } from 'electron'
import { randomUUID } from 'crypto'
import { promises as fs } from 'fs'
import path from 'path'
import type {
  HistoryCleanupResult,
  HistoryDirInfo,
  HistorySnapshotDetail,
  HistorySnapshotMeta,
  HistorySnapshotReason
} from '@shared/types'
import { loadPreferences } from '../configStore'
import {
  computeContentSha256,
  computeHistoryBucketKey,
  resolveHistoryRootDir,
  selectSnapshotsToKeep,
  shouldRecordSnapshot
} from './historyUtils'

interface BucketIndex {
  filePath: string
  snapshots: HistorySnapshotMeta[]
}

function getDefaultHistoryRootDir(): string {
  return path.join(app.getPath('userData'), 'history')
}

function getEffectiveHistoryRootDir(customPath?: string): string {
  return resolveHistoryRootDir(customPath, getDefaultHistoryRootDir())
}

function getBucketDir(rootDir: string, filePath: string): string {
  return path.join(rootDir, computeHistoryBucketKey(filePath))
}

export async function getHistoryDirInfo(): Promise<HistoryDirInfo> {
  const prefs = await loadPreferences()
  const defaultPath = getDefaultHistoryRootDir()
  const effectivePath = getEffectiveHistoryRootDir(prefs.historyStoragePath)
  return {
    path: effectivePath,
    defaultPath,
    isCustom: Boolean((prefs.historyStoragePath || '').trim())
  }
}

export async function openHistoryFolder(): Promise<void> {
  const info = await getHistoryDirInfo()
  await fs.mkdir(info.path, { recursive: true })
  await shell.openPath(info.path)
}

function isSafeSnapshotId(id: string): boolean {
  return /^[a-zA-Z0-9_-]+$/.test(id)
}

async function readBucketIndex(bucketDir: string): Promise<BucketIndex | null> {
  try {
    const raw = await fs.readFile(path.join(bucketDir, 'index.json'), 'utf-8')
    const parsed = JSON.parse(raw) as Partial<BucketIndex>
    return {
      filePath: typeof parsed.filePath === 'string' ? parsed.filePath : '',
      snapshots: Array.isArray(parsed.snapshots) ? parsed.snapshots : []
    }
  } catch {
    return null
  }
}

async function writeBucketIndex(bucketDir: string, index: BucketIndex): Promise<void> {
  await fs.mkdir(bucketDir, { recursive: true })
  await fs.writeFile(path.join(bucketDir, 'index.json'), JSON.stringify(index, null, 2), 'utf-8')
}

async function unlinkSnapshotFiles(bucketDir: string, items: HistorySnapshotMeta[]): Promise<void> {
  for (const item of items) {
    if (!isSafeSnapshotId(item.id)) continue
    try {
      await fs.unlink(path.join(bucketDir, `${item.id}.md`))
    } catch {
      // Ignore missing snapshot files
    }
  }
}

export async function recordHistorySnapshot(
  filePath: string,
  content: string,
  reason: HistorySnapshotReason
): Promise<HistorySnapshotMeta | null> {
  const prefs = await loadPreferences()
  if (!prefs.historyEnabled) return null

  const resolvedPath = path.resolve(filePath)
  const rootDir = getEffectiveHistoryRootDir(prefs.historyStoragePath)
  const bucketDir = getBucketDir(rootDir, resolvedPath)
  const existingIndex = (await readBucketIndex(bucketDir)) ?? {
    filePath: resolvedPath,
    snapshots: []
  }

  const now = Date.now()
  const sha256 = computeContentSha256(content)

  if (!shouldRecordSnapshot(existingIndex.snapshots, sha256, reason, now)) {
    return null
  }

  const id = `${now}-${randomUUID().slice(0, 8)}`
  const meta: HistorySnapshotMeta = {
    id,
    filePath: resolvedPath,
    fileName: path.basename(resolvedPath),
    createdAt: now,
    sizeBytes: Buffer.byteLength(content, 'utf-8'),
    charCount: content.length,
    lineCount: content.length === 0 ? 0 : content.split(/\r?\n/).length,
    sha256,
    reason
  }

  await fs.mkdir(bucketDir, { recursive: true })
  await fs.writeFile(path.join(bucketDir, `${id}.md`), content, 'utf-8')

  const { keep, remove } = selectSnapshotsToKeep(
    [meta, ...existingIndex.snapshots],
    prefs.historyRetentionDays,
    prefs.historyMaxSnapshots,
    now
  )

  if (remove.length > 0) {
    await unlinkSnapshotFiles(bucketDir, remove)
  }

  await writeBucketIndex(bucketDir, {
    filePath: resolvedPath,
    snapshots: keep
  })

  return meta
}

export async function listHistorySnapshots(filePath: string): Promise<HistorySnapshotMeta[]> {
  const prefs = await loadPreferences()
  const rootDir = getEffectiveHistoryRootDir(prefs.historyStoragePath)
  const bucketDir = getBucketDir(rootDir, filePath)
  const index = await readBucketIndex(bucketDir)
  if (!index || index.snapshots.length === 0) return []

  const { keep, remove } = selectSnapshotsToKeep(
    index.snapshots,
    prefs.historyRetentionDays,
    prefs.historyMaxSnapshots,
    Date.now()
  )

  if (remove.length > 0) {
    await unlinkSnapshotFiles(bucketDir, remove)
    if (keep.length === 0) {
      await fs.rm(bucketDir, { recursive: true, force: true })
    } else {
      await writeBucketIndex(bucketDir, {
        filePath: index.filePath || path.resolve(filePath),
        snapshots: keep
      })
    }
  }

  return keep
}

export async function getHistorySnapshot(
  filePath: string,
  snapshotId: string
): Promise<HistorySnapshotDetail | null> {
  if (!isSafeSnapshotId(snapshotId)) return null
  const prefs = await loadPreferences()
  const rootDir = getEffectiveHistoryRootDir(prefs.historyStoragePath)
  const bucketDir = getBucketDir(rootDir, filePath)
  const index = await readBucketIndex(bucketDir)
  if (!index) return null

  const meta = index.snapshots.find((s) => s.id === snapshotId)
  if (!meta) return null

  try {
    const content = await fs.readFile(path.join(bucketDir, `${snapshotId}.md`), 'utf-8')
    return { ...meta, content }
  } catch {
    return null
  }
}

export async function deleteHistorySnapshot(
  filePath: string,
  snapshotId: string
): Promise<{ ok: boolean }> {
  if (!isSafeSnapshotId(snapshotId)) return { ok: false }
  const prefs = await loadPreferences()
  const rootDir = getEffectiveHistoryRootDir(prefs.historyStoragePath)
  const bucketDir = getBucketDir(rootDir, filePath)
  const index = await readBucketIndex(bucketDir)
  if (!index) return { ok: true }

  const remaining = index.snapshots.filter((s) => s.id !== snapshotId)
  try {
    await fs.unlink(path.join(bucketDir, `${snapshotId}.md`))
  } catch {
    // ignore missing file
  }

  if (remaining.length === 0) {
    await fs.rm(bucketDir, { recursive: true, force: true })
  } else {
    await writeBucketIndex(bucketDir, {
      filePath: index.filePath,
      snapshots: remaining
    })
  }
  return { ok: true }
}

export async function clearFileHistory(filePath: string): Promise<{ removedCount: number }> {
  const prefs = await loadPreferences()
  const rootDir = getEffectiveHistoryRootDir(prefs.historyStoragePath)
  const bucketDir = getBucketDir(rootDir, filePath)
  const index = await readBucketIndex(bucketDir)
  const removedCount = index?.snapshots.length ?? 0
  await fs.rm(bucketDir, { recursive: true, force: true })
  return { removedCount }
}

export async function pruneAllHistory(): Promise<HistoryCleanupResult> {
  const prefs = await loadPreferences()
  const rootDir = getEffectiveHistoryRootDir(prefs.historyStoragePath)
  let entries
  try {
    entries = await fs.readdir(rootDir, { withFileTypes: true })
  } catch {
    return { removedSnapshots: 0, remainingSnapshots: 0 }
  }

  const now = Date.now()
  let removedSnapshots = 0
  let remainingSnapshots = 0

  for (const entry of entries) {
    if (!entry.isDirectory()) continue
    const bucketDir = path.join(rootDir, entry.name)
    const index = await readBucketIndex(bucketDir)
    if (!index || index.snapshots.length === 0) {
      await fs.rm(bucketDir, { recursive: true, force: true })
      continue
    }

    const { keep, remove } = selectSnapshotsToKeep(
      index.snapshots,
      prefs.historyRetentionDays,
      prefs.historyMaxSnapshots,
      now
    )

    if (remove.length > 0) {
      await unlinkSnapshotFiles(bucketDir, remove)
      removedSnapshots += remove.length
    }

    if (keep.length === 0) {
      await fs.rm(bucketDir, { recursive: true, force: true })
    } else {
      remainingSnapshots += keep.length
      if (remove.length > 0) {
        await writeBucketIndex(bucketDir, {
          filePath: index.filePath,
          snapshots: keep
        })
      }
    }
  }

  return { removedSnapshots, remainingSnapshots }
}
