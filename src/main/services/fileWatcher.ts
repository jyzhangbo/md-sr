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

interface WorkspaceWatcherEntry {
  watcher: FSWatcher
  key: string
  timer: ReturnType<typeof setTimeout> | null
}

const workspaceWatchers = new Map<number, WorkspaceWatcherEntry>()

const WORKSPACE_IGNORE_RE = /(^|[\\/])(\.[^\\/]+|node_modules|__pycache__|[^\\/]+\.assets)([\\/]|$)/i

export async function watchWorkspaceFolders(
  windowId: number,
  folders: string[],
  onTreeChanged: () => void
): Promise<void> {
  const normalized = Array.from(
    new Set(folders.map((f) => path.resolve(f)))
  ).sort((a, b) => a.toLowerCase().localeCompare(b.toLowerCase()))
  const nextKey = normalized.map((f) => f.toLowerCase()).join('|')

  const existing = workspaceWatchers.get(windowId)
  if (existing && existing.key === nextKey) return

  await unwatchWorkspaceFolders(windowId)
  if (normalized.length === 0) return

  const watcher = chokidar.watch(normalized, {
    ignoreInitial: true,
    depth: 8,
    ignored: WORKSPACE_IGNORE_RE,
    ignorePermissionErrors: true
  })

  const entry: WorkspaceWatcherEntry = {
    watcher,
    key: nextKey,
    timer: null
  }

  const scheduleNotify = () => {
    if (entry.timer) clearTimeout(entry.timer)
    entry.timer = setTimeout(() => {
      entry.timer = null
      onTreeChanged()
    }, 300)
  }

  watcher.on('add', scheduleNotify)
  watcher.on('unlink', scheduleNotify)
  watcher.on('addDir', scheduleNotify)
  watcher.on('unlinkDir', scheduleNotify)

  workspaceWatchers.set(windowId, entry)
}

export async function unwatchWorkspaceFolders(windowId: number): Promise<void> {
  const existing = workspaceWatchers.get(windowId)
  if (existing) {
    if (existing.timer) clearTimeout(existing.timer)
    workspaceWatchers.delete(windowId)
    await existing.watcher.close()
  }
}
