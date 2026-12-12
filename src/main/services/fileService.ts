import { shell } from 'electron'
import { promises as fs } from 'fs'
import path from 'path'
import type { DocumentPayload, FileTreeNode } from '@shared/types'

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
