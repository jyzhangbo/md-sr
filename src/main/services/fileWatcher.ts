import chokidar, { type FSWatcher } from 'chokidar'
import path from 'path'

interface WindowWatcherEntry {
  watcher: FSWatcher
  filePath: string
}

const watchers = new Map<number, WindowWatcherEntry>()
const recentSelfWrites = new Map<string, number>()

export function markSelfWrite(filePath: string): void {
  const key = path.normalize(filePath).toLowerCase()
  recentSelfWrites.set(key, Date.now())
}

function wasRecentSelfWrite(filePath: string): boolean {
  const key = path.normalize(filePath).toLowerCase()
  const ts = recentSelfWrites.get(key)
  if (!ts) return false
  return Date.now() - ts < 1500
}

export async function watchWindowFile(
  windowId: number,
  filePath: string,
  onExternalChange: (changedPath: string) => void
): Promise<void> {
  await unwatchWindowFile(windowId)
  const watcher = chokidar.watch(filePath, {
    ignoreInitial: true,
    awaitWriteFinish: {
      stabilityThreshold: 200,
      pollInterval: 50
    }
  })

  watcher.on('change', (changedPath) => {
    if (wasRecentSelfWrite(changedPath)) return
    onExternalChange(changedPath)
  })

  watchers.set(windowId, { watcher, filePath })
}

export async function unwatchWindowFile(windowId: number): Promise<void> {
  const existing = watchers.get(windowId)
  if (existing) {
    watchers.delete(windowId)
    await existing.watcher.close()
  }
}
