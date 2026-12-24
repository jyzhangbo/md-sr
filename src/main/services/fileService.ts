import { clipboard, shell } from 'electron'
import { execFile } from 'child_process'
import { promises as fs } from 'fs'
import path from 'path'
import type {
  DocumentPayload,
  FileTreeNode,
  PasteFilesResult,
  WorkspaceSearchFileResult,
  WorkspaceSearchMatch
} from '@shared/types'

const MARKDOWN_EXTENSIONS = new Set(['.md', '.markdown', '.mdown', '.mkd', '.mkdn', '.txt'])
const IGNORED_DIRS = new Set(['.git', 'node_modules', '.vscode', '.idea', '__pycache__'])

export function isMarkdownFile(filePath: string): boolean {
  const ext = path.extname(filePath).toLowerCase()
  return MARKDOWN_EXTENSIONS.has(ext)
}

export async function readDocument(filePath: string): Promise<DocumentPayload> {
  const content = await fs.readFile(filePath, 'utf-8')
  return {
    filePath,
    name: path.basename(filePath),
    content
  }
}

export async function writeDocument(filePath: string, content: string): Promise<void> {
  await fs.mkdir(path.dirname(filePath), { recursive: true })
  await fs.writeFile(filePath, content, 'utf-8')
}

export async function readDirectoryTree(dirPath: string, depth = 0): Promise<FileTreeNode[]> {
  if (depth > 8) return []
  const entries = await fs.readdir(dirPath, { withFileTypes: true })
  const nodes: FileTreeNode[] = []

  for (const entry of entries) {
    if (entry.name.startsWith('.')) continue
    const fullPath = path.join(dirPath, entry.name)

    if (entry.isDirectory()) {
      if (IGNORED_DIRS.has(entry.name) || entry.name.endsWith('.assets')) continue
      let children: FileTreeNode[] = []
      try {
        children = await readDirectoryTree(fullPath, depth + 1)
      } catch {
        children = []
      }
      nodes.push({
        name: entry.name,
        path: fullPath,
        isDirectory: true,
        children
      })
    } else if (entry.isFile() && isMarkdownFile(entry.name)) {
      nodes.push({
        name: entry.name,
        path: fullPath,
        isDirectory: false
      })
    }
  }

  nodes.sort((a, b) => {
    if (a.isDirectory !== b.isDirectory) return a.isDirectory ? -1 : 1
    return a.name.localeCompare(b.name, 'zh-CN', { numeric: true, sensitivity: 'base' })
  })

  return nodes
}

export async function createMarkdownFile(parentDir: string, fileName: string): Promise<string> {
  const trimmed = fileName.trim()
  const finalName = path.extname(trimmed) ? trimmed : `${trimmed}.md`
  const targetPath = path.join(parentDir, finalName)
  await fs.writeFile(targetPath, '', { flag: 'wx', encoding: 'utf-8' })
  return targetPath
}

export async function createSubFolder(parentDir: string, folderName: string): Promise<string> {
  const targetPath = path.join(parentDir, folderName.trim())
  await fs.mkdir(targetPath, { recursive: false })
  return targetPath
}

export async function renameFileOrFolder(oldPath: string, newName: string): Promise<string> {
  const newPath = path.join(path.dirname(oldPath), newName.trim())
  await fs.rename(oldPath, newPath)
  return newPath
}

export async function trashFileOrFolder(targetPath: string): Promise<void> {
  await shell.trashItem(targetPath)
}

function getFileNameWFromClipboard(): string | null {
  if (process.platform !== 'win32') return null
  try {
    const buf = clipboard.readBuffer('FileNameW')
    if (!buf || buf.length === 0) return null
    const decoded = buf.toString('ucs2').replace(/\0+$/, '').trim()
    return decoded || null
  } catch {
    return null
  }
}

function getWindowsFileDropList(): Promise<string[]> {
  return new Promise((resolve) => {
    execFile(
      'powershell.exe',
      [
        '-NoProfile',
        '-NonInteractive',
        '-STA',
        '-Command',
        '[Console]::OutputEncoding = [System.Text.Encoding]::UTF8; Get-Clipboard -Format FileDropList | ForEach-Object { $_.FullName }'
      ],
      { timeout: 2500, windowsHide: true },
      (err, stdout) => {
        if (err || !stdout) {
          resolve([])
          return
        }
        const list = stdout
          .split(/\r?\n/)
          .map((line) => line.trim())
          .filter(Boolean)
        resolve(list)
      }
    )
  })
}

export async function readClipboardFilePaths(): Promise<string[]> {
  if (process.platform === 'win32') {
    // 优先读取标准 CF_HDROP（FileDropList），兼容 IntelliJ IDEA / VS Code / 资源管理器等所有应用
    const dropList = await getWindowsFileDropList()
    if (dropList.length > 0) return dropList
    // 兜底读取 FileNameW
    const first = getFileNameWFromClipboard()
    return first ? [first] : []
  }
  return []
}

async function pathExists(targetPath: string): Promise<boolean> {
  try {
    await fs.access(targetPath)
    return true
  } catch {
    return false
  }
}

async function resolveUniqueDestPath(targetDir: string, sourceName: string, isDir: boolean): Promise<string> {
  const direct = path.join(targetDir, sourceName)
  if (!(await pathExists(direct))) return direct

  const ext = isDir ? '' : path.extname(sourceName)
  const base = isDir ? sourceName : sourceName.slice(0, sourceName.length - ext.length)

  for (let i = 1; i <= 999; i++) {
    const suffix = i === 1 ? ' - 副本' : ` - 副本 (${i})`
    const candidate = path.join(targetDir, `${base}${suffix}${ext}`)
    if (!(await pathExists(candidate))) return candidate
  }
  return path.join(targetDir, `${base}-${Date.now()}${ext}`)
}

function isSameOrSubPath(targetDir: string, sourceDir: string): boolean {
  const normTarget = path.resolve(targetDir).toLowerCase()
  const normSource = path.resolve(sourceDir).toLowerCase()
  return normTarget === normSource || normTarget.startsWith(`${normSource}${path.sep}`)
}

export async function pastePathsIntoDirectory(
  sourcePaths: string[],
  targetDir: string
): Promise<PasteFilesResult> {
  const pastedPaths: string[] = []
  let skippedCount = 0
  let nonMarkdownCount = 0

  for (const rawSource of sourcePaths) {
    const sourcePath = path.resolve(rawSource)
    try {
      const stat = await fs.stat(sourcePath)
      const isDir = stat.isDirectory()
      if (isDir && isSameOrSubPath(targetDir, sourcePath)) {
        skippedCount += 1
        continue
      }

      const destPath = await resolveUniqueDestPath(targetDir, path.basename(sourcePath), isDir)
      await fs.cp(sourcePath, destPath, {
        recursive: isDir,
        force: false,
        errorOnExist: true
      })
      pastedPaths.push(destPath)
      if (!isDir && !isMarkdownFile(destPath)) {
        nonMarkdownCount += 1
      }
    } catch {
      skippedCount += 1
    }
  }

  return { pastedPaths, skippedCount, nonMarkdownCount }
}

const MAX_SEARCH_FILE_BYTES = 2 * 1024 * 1024
const MAX_TOTAL_SEARCH_MATCHES = 300

async function collectMarkdownFiles(dirPath: string, depth = 0, out: string[] = []): Promise<string[]> {
  if (depth > 8) return out
  let entries
  try {
    entries = await fs.readdir(dirPath, { withFileTypes: true })
  } catch {
    return out
  }

  for (const entry of entries) {
    if (entry.name.startsWith('.')) continue
    const fullPath = path.join(dirPath, entry.name)
    if (entry.isDirectory()) {
      if (IGNORED_DIRS.has(entry.name) || entry.name.endsWith('.assets')) continue
      await collectMarkdownFiles(fullPath, depth + 1, out)
    } else if (entry.isFile() && isMarkdownFile(entry.name)) {
      out.push(fullPath)
    }
  }
  return out
}

export async function searchInWorkspaces(
  folders: string[],
  rawQuery: string,
  caseSensitive = false
): Promise<WorkspaceSearchFileResult[]> {
  const query = rawQuery.trim()
  if (!query || folders.length === 0) return []

  const needle = caseSensitive ? query : query.toLowerCase()
  const uniqueFiles = new Set<string>()
  for (const folder of folders) {
    const files = await collectMarkdownFiles(folder)
    for (const f of files) uniqueFiles.add(path.resolve(f))
  }

  const results: WorkspaceSearchFileResult[] = []
  let totalMatches = 0

  for (const filePath of uniqueFiles) {
    if (totalMatches >= MAX_TOTAL_SEARCH_MATCHES) break
    try {
      const stat = await fs.stat(filePath)
      if (stat.size > MAX_SEARCH_FILE_BYTES) continue

      const content = await fs.readFile(filePath, 'utf-8')
      const lines = content.split(/\r?\n/)
      const matches: WorkspaceSearchMatch[] = []

      for (let i = 0; i < lines.length; i++) {
        if (totalMatches >= MAX_TOTAL_SEARCH_MATCHES) break
        const rawLine = lines[i]
        const hay = caseSensitive ? rawLine : rawLine.toLowerCase()
        const idx = hay.indexOf(needle)
        if (idx === -1) continue

        // 截取匹配点附近摘要，避免超长单行拖慢渲染
        const previewStart = Math.max(0, idx - 32)
        const previewEnd = Math.min(rawLine.length, idx + needle.length + 68)
        const snippet =
          (previewStart > 0 ? '…' : '') +
          rawLine.slice(previewStart, previewEnd) +
          (previewEnd < rawLine.length ? '…' : '')
        const offsetDelta = (previewStart > 0 ? 1 : 0) - previewStart

        matches.push({
          line: i + 1,
          text: snippet,
          matchStart: idx + offsetDelta,
          matchEnd: idx + needle.length + offsetDelta
        })
        totalMatches += 1
      }

      if (matches.length > 0) {
        results.push({
          filePath,
          fileName: path.basename(filePath),
          matches
        })
      }
    } catch {
      // 跳过无权限或已被移除的文件
    }
  }

  return results
}
