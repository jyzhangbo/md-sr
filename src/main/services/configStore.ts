import { app } from 'electron'
import { promises as fs, readFileSync } from 'fs'
import path from 'path'
import { DEFAULT_PREFERENCES } from '@shared/constants'
import type { AppPreferences } from '@shared/types'

let cachedPreferences: AppPreferences | null = null

function getPrefsPath(): string {
  return path.join(app.getPath('userData'), 'preferences.json')
}

/** 启动早期（app.whenReady 之前）同步读取硬件加速开关 */
export function loadHardwareAccelerationSync(): boolean {
  try {
    const raw = readFileSync(getPrefsPath(), 'utf-8')
    const parsed = JSON.parse(raw) as Partial<AppPreferences>
    if (typeof parsed.hardwareAcceleration === 'boolean') {
      return parsed.hardwareAcceleration
    }
  } catch {
    // 首次启动或配置不存在时使用默认值
  }
  return DEFAULT_PREFERENCES.hardwareAcceleration
}

export async function loadPreferences(): Promise<AppPreferences> {
  if (cachedPreferences) return cachedPreferences
  try {
    const raw = await fs.readFile(getPrefsPath(), 'utf-8')
    const parsed = JSON.parse(raw) as Partial<AppPreferences>
    // 平滑迁移旧版默认固定宽度 860px → 0（自适应铺满，减少大屏两侧空白）
    const migratedWidth = parsed.editorMaxWidth === 860 ? 0 : parsed.editorMaxWidth
    cachedPreferences = {
      ...DEFAULT_PREFERENCES,
      ...parsed,
      editorMaxWidth:
        typeof migratedWidth === 'number' ? migratedWidth : DEFAULT_PREFERENCES.editorMaxWidth,
      recentFiles: Array.isArray(parsed.recentFiles) ? parsed.recentFiles : [],
      recentFolders: Array.isArray(parsed.recentFolders) ? parsed.recentFolders : [],
      workspaceFolders: Array.isArray(parsed.workspaceFolders) ? parsed.workspaceFolders : [],
      lastOpenTabs: Array.isArray(parsed.lastOpenTabs) ? parsed.lastOpenTabs : []
    }
  } catch {
    cachedPreferences = { ...DEFAULT_PREFERENCES }
  }
  return cachedPreferences
}

export async function updatePreferences(patch: Partial<AppPreferences>): Promise<AppPreferences> {
  const current = await loadPreferences()
  const next: AppPreferences = {
    ...current,
    ...patch
  }
  cachedPreferences = next
  const prefsPath = getPrefsPath()
  await fs.mkdir(path.dirname(prefsPath), { recursive: true })
  await fs.writeFile(prefsPath, JSON.stringify(next, null, 2), 'utf-8')
  return next
}

export async function recordRecentFile(filePath: string): Promise<AppPreferences> {
  const current = await loadPreferences()
  const normalized = path.normalize(filePath)
  const filtered = current.recentFiles.filter(
    (item) => item.toLowerCase() !== normalized.toLowerCase()
  )
  return updatePreferences({
    recentFiles: [normalized, ...filtered].slice(0, 12)
  })
}

export async function recordRecentFolder(folderPath: string): Promise<AppPreferences> {
  const current = await loadPreferences()
  const normalized = path.normalize(folderPath)
  const filtered = current.recentFolders.filter(
    (item) => item.toLowerCase() !== normalized.toLowerCase()
  )
  return updatePreferences({
    recentFolders: [normalized, ...filtered].slice(0, 10)
  })
}
