import { createHash } from 'crypto'
import path from 'path'
import type { HistorySnapshotMeta, HistorySnapshotReason } from '@shared/types'

export const AUTO_SAVE_SNAPSHOT_MIN_INTERVAL_MS = 2 * 60 * 1000
const MS_PER_DAY = 24 * 60 * 60 * 1000

export function computeHistoryBucketKey(filePath: string): string {
  const normalized = path.resolve(filePath).toLowerCase()
  return createHash('sha256').update(normalized, 'utf-8').digest('hex').slice(0, 24)
}

export function resolveHistoryRootDir(
  customPath: string | undefined,
  defaultDir: string
): string {
  const trimmed = (customPath || '').trim()
  if (!trimmed) return defaultDir
  return path.resolve(trimmed)
}

export function computeContentSha256(content: string): string {
  return createHash('sha256').update(content, 'utf-8').digest('hex')
}

export function shouldRecordSnapshot(
  existing: HistorySnapshotMeta[],
  contentSha256: string,
  reason: HistorySnapshotReason,
  nowMs: number
): boolean {
  if (existing.length === 0) return true

  const sorted = [...existing].sort((a, b) => b.createdAt - a.createdAt)
  const newest = sorted[0]

  // Skip exact duplicate of the latest snapshot
  if (newest.sha256 === contentSha256) {
    return false
  }

  // Throttle automatic save snapshots to avoid noisy bursts
  if (reason === 'auto-save' && nowMs - newest.createdAt < AUTO_SAVE_SNAPSHOT_MIN_INTERVAL_MS) {
    return false
  }

  return true
}

export function selectSnapshotsToKeep(
  snapshots: HistorySnapshotMeta[],
  retentionDays: number,
  maxSnapshots: number,
  nowMs: number
): { keep: HistorySnapshotMeta[]; remove: HistorySnapshotMeta[] } {
  const sorted = [...snapshots].sort((a, b) => b.createdAt - a.createdAt)
  const maxAgeMs = retentionDays > 0 ? retentionDays * MS_PER_DAY : 0

  const keep: HistorySnapshotMeta[] = []
  const remove: HistorySnapshotMeta[] = []

  for (const snap of sorted) {
    const withinAge = maxAgeMs === 0 || nowMs - snap.createdAt <= maxAgeMs
    const withinCount = maxSnapshots <= 0 || keep.length < maxSnapshots

    if (withinAge && withinCount) {
      keep.push(snap)
    } else {
      remove.push(snap)
    }
  }

  return { keep, remove }
}
