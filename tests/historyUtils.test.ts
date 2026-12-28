import path from 'path'
import { describe, expect, it } from 'vitest'
import type { HistorySnapshotMeta } from '@shared/types'
import { computeLineDiff } from '../src/shared/lineDiff'
import {
  AUTO_SAVE_SNAPSHOT_MIN_INTERVAL_MS,
  computeContentSha256,
  resolveHistoryRootDir,
  selectSnapshotsToKeep,
  shouldRecordSnapshot
} from '../src/main/services/history/historyUtils'

function makeSnap(id: string, createdAt: number, content: string): HistorySnapshotMeta {
  return {
    id,
    filePath: 'C:\\notes\\demo.md',
    fileName: 'demo.md',
    createdAt,
    sizeBytes: content.length,
    charCount: content.length,
    lineCount: content.split('\n').length,
    sha256: computeContentSha256(content),
    reason: 'manual-save'
  }
}

describe('historyUtils', () => {
  it('deduplicates identical content and throttles auto-save snapshots', () => {
    const t0 = 1_000_000_000
    const s1 = makeSnap('s1', t0, 'hello')

    // Identical content skipped regardless of reason
    expect(shouldRecordSnapshot([s1], computeContentSha256('hello'), 'manual-save', t0 + 999_999)).toBe(false)

    // Auto-save within 2 min skipped even when content changed
    expect(
      shouldRecordSnapshot(
        [s1],
        computeContentSha256('hello world'),
        'auto-save',
        t0 + AUTO_SAVE_SNAPSHOT_MIN_INTERVAL_MS - 1
      )
    ).toBe(false)

    // Auto-save after 2 min allowed
    expect(
      shouldRecordSnapshot(
        [s1],
        computeContentSha256('hello world'),
        'auto-save',
        t0 + AUTO_SAVE_SNAPSHOT_MIN_INTERVAL_MS
      )
    ).toBe(true)

    // Manual save & safety snapshots always allowed immediately if content differs
    expect(
      shouldRecordSnapshot([s1], computeContentSha256('hello world'), 'manual-save', t0 + 5_000)
    ).toBe(true)
    expect(
      shouldRecordSnapshot(
        [s1],
        computeContentSha256('hello world'),
        'before-cloud-overwrite',
        t0 + 1_000
      )
    ).toBe(true)
  })

  it('prunes by retentionDays and maxSnapshots while supporting 0 as unlimited', () => {
    const day = 86_400_000
    const now = 100 * day
    const snaps = [
      makeSnap('s1', now - 1 * day, 'v1'),
      makeSnap('s2', now - 5 * day, 'v2'),
      makeSnap('s3', now - 10 * day, 'v3'),
      makeSnap('s4', now - 40 * day, 'v4')
    ]

    // Keep within 30 days and at most 2 snapshots
    const res1 = selectSnapshotsToKeep(snaps, 30, 2, now)
    expect(res1.keep.map((s) => s.id)).toEqual(['s1', 's2'])
    expect(res1.remove.map((s) => s.id)).toEqual(['s3', 's4'])

    // Unlimited days (0), max 3 snapshots
    const res2 = selectSnapshotsToKeep(snaps, 0, 3, now)
    expect(res2.keep.map((s) => s.id)).toEqual(['s1', 's2', 's3'])
    expect(res2.remove.map((s) => s.id)).toEqual(['s4'])

    // Unlimited both
    const res3 = selectSnapshotsToKeep(snaps, 0, 0, now)
    expect(res3.keep).toHaveLength(4)
    expect(res3.remove).toHaveLength(0)
  })

  it('resolves custom history storage directory and falls back to default when empty', () => {
    const defaultDir = path.join('C:', 'Users', 'demo', 'AppData', 'Roaming', 'md-sr', 'history')
    expect(resolveHistoryRootDir('', defaultDir)).toBe(defaultDir)
    expect(resolveHistoryRootDir('   ', defaultDir)).toBe(defaultDir)
    expect(resolveHistoryRootDir(undefined, defaultDir)).toBe(defaultDir)
    expect(resolveHistoryRootDir('D:\\backups\\md-history', defaultDir)).toBe(
      path.resolve('D:\\backups\\md-history')
    )
  })
})

describe('computeLineDiff', () => {
  it('computes accurate same, removed, and added lines with line numbers', () => {
    const oldText = ['line 1', 'line 2', 'line 3'].join('\n')
    const newText = ['line 1', 'line 2 modified', 'line 3', 'line 4'].join('\n')
    const diff = computeLineDiff(oldText, newText)

    expect(diff).toEqual([
      { type: 'same', text: 'line 1', oldLineNum: 1, newLineNum: 1 },
      { type: 'removed', text: 'line 2', oldLineNum: 2 },
      { type: 'added', text: 'line 2 modified', newLineNum: 2 },
      { type: 'same', text: 'line 3', oldLineNum: 3, newLineNum: 3 },
      { type: 'added', text: 'line 4', newLineNum: 4 }
    ])
  })

  it('handles identical texts cleanly', () => {
    const diff = computeLineDiff('a\nb', 'a\nb')
    expect(diff.every((d) => d.type === 'same')).toBe(true)
    expect(diff).toHaveLength(2)
  })
})
