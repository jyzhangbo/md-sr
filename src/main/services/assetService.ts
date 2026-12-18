import { app, shell } from 'electron'
import { promises as fs } from 'fs'
import path from 'path'
import type { CleanupImagesResult, ImageSaveMode, SaveImageResult } from '@shared/types'

const IMAGE_EXTENSIONS = new Set(['.png', '.jpg', '.jpeg', '.gif', '.webp', '.svg', '.bmp', '.avif'])

function timestampName(ext: string): string {
  const now = new Date()
  const pad = (n: number) => String(n).padStart(2, '0')
  const stamp = [
    now.getFullYear(),
    pad(now.getMonth() + 1),
    pad(now.getDate()),
    pad(now.getHours()),
    pad(now.getMinutes()),
    pad(now.getSeconds()),
    String(now.getMilliseconds()).padStart(3, '0')
  ].join('')
  const cleanExt = ext.startsWith('.') ? ext : `.${ext}`
  return `image-${stamp}${cleanExt}`
}

function resolveTargetFolder(
  docPath: string | null,
  mode: ImageSaveMode,
  customFolder: string
): { targetDir: string; baseDir: string | null } {
  if (!docPath) {
    const draftDir = path.join(app.getPath('userData'), 'draft-assets')
    return { targetDir: draftDir, baseDir: null }
  }

  const baseDir = path.dirname(docPath)
  const docBaseName = path.basename(docPath, path.extname(docPath))

  if (mode === 'filename-assets') {
    return {
      targetDir: path.join(baseDir, `${docBaseName}.assets`),
      baseDir
    }
  }

  if (mode === 'custom') {
    const expanded = (customFolder || './assets').replace(/\$\{filename\}/gi, docBaseName)
    const targetDir = path.isAbsolute(expanded) ? expanded : path.resolve(baseDir, expanded)
    return { targetDir, baseDir }
  }

  return {
    targetDir: path.join(baseDir, 'assets'),
    baseDir
  }
}

async function ensureUniquePath(targetDir: string, preferredName: string): Promise<string> {
  const ext = path.extname(preferredName) || '.png'
  const base = path.basename(preferredName, ext)
  let candidate = path.join(targetDir, `${base}${ext}`)
  let counter = 1

  while (true) {
    try {
      await fs.access(candidate)
      candidate = path.join(targetDir, `${base}-${counter}${ext}`)
      counter += 1
    } catch {
      return candidate
    }
  }
}

function buildMarkdownPath(absolutePath: string, baseDir: string | null): string {
  if (!baseDir) {
    return absolutePath.replace(/\\/g, '/')
  }
  const rel = path.relative(baseDir, absolutePath).replace(/\\/g, '/')
  return rel.startsWith('.') ? rel : `./${rel}`
}

export async function saveImageFromBase64(
  docPath: string | null,
  fileName: string,
  base64Data: string,
  mode: ImageSaveMode,
  customFolder: string
): Promise<SaveImageResult> {
  const { targetDir, baseDir } = resolveTargetFolder(docPath, mode, customFolder)
  await fs.mkdir(targetDir, { recursive: true })

  const ext = path.extname(fileName) || '.png'
  const safeName = fileName && !fileName.startsWith('image.') ? fileName : timestampName(ext)
  const finalPath = await ensureUniquePath(targetDir, safeName)

  const cleaned = base64Data.replace(/^data:image\/[a-zA-Z0-9.+-]+;base64,/, '')
  const buffer = Buffer.from(cleaned, 'base64')
  await fs.writeFile(finalPath, buffer)

  return {
    absolutePath: finalPath,
    relativePath: buildMarkdownPath(finalPath, baseDir)
  }
}

export async function copyImageToAssets(
  docPath: string | null,
  sourcePath: string,
  mode: ImageSaveMode,
  customFolder: string
): Promise<SaveImageResult> {
  const { targetDir, baseDir } = resolveTargetFolder(docPath, mode, customFolder)
  await fs.mkdir(targetDir, { recursive: true })

  const baseName = path.basename(sourcePath)
  const finalPath = await ensureUniquePath(targetDir, baseName)
  await fs.copyFile(sourcePath, finalPath)

  return {
    absolutePath: finalPath,
    relativePath: buildMarkdownPath(finalPath, baseDir)
  }
}

/** 提取 Markdown 与内嵌 HTML 中引用的本地图片路径（归一化小写绝对路径） */
function extractReferencedImagePaths(markdown: string, baseDir: string | null): Set<string> {
  const refs = new Set<string>()
  const addRef = (raw: string) => {
    const cleaned = raw.trim().replace(/^<|>$/g, '').split(/\s+/)[0]
    if (!cleaned || /^(https?:|data:|blob:)/i.test(cleaned)) return
    let decoded = cleaned
    try {
      decoded = decodeURIComponent(cleaned)
    } catch {
      // keep raw
    }
    const resolved = path.isAbsolute(decoded)
      ? path.resolve(decoded)
      : baseDir
        ? path.resolve(baseDir, decoded)
        : path.resolve(decoded)
    refs.add(resolved.toLowerCase())
  }

  // Markdown 图片 ![alt](path "title")
  const mdImgRe = /!\[[^\]]*\]\(([^)]+)\)/g
  let m: RegExpExecArray | null
  while ((m = mdImgRe.exec(markdown)) !== null) {
    addRef(m[1])
  }

  // HTML <img src="...">
  const htmlImgRe = /<img\b[^>]*\bsrc=["']([^"']+)["'][^>]*>/gi
  while ((m = htmlImgRe.exec(markdown)) !== null) {
    addRef(m[1])
  }

  return refs
}

export async function cleanupUnusedImages(
  docPath: string | null,
  markdown: string,
  mode: ImageSaveMode,
  customFolder: string
): Promise<CleanupImagesResult> {
  const { targetDir, baseDir } = resolveTargetFolder(docPath, mode, customFolder)
  const removedFiles: string[] = []

  let entries
  try {
    entries = await fs.readdir(targetDir, { withFileTypes: true })
  } catch {
    return { removedCount: 0, removedFiles: [], targetDir }
  }

  const referenced = extractReferencedImagePaths(markdown, baseDir)
  // 若使用共享 ./assets/ 目录，额外扫描同目录下其他 .md 文档引用，避免误删同目录其他文档的图片
  if (baseDir && mode === 'assets') {
    try {
      const siblings = await fs.readdir(baseDir, { withFileTypes: true })
      for (const s of siblings) {
        if (!s.isFile() || !/\.(md|markdown|mdown|mkd|mkdn|txt)$/i.test(s.name)) continue
        const siblingPath = path.join(baseDir, s.name)
        if (docPath && path.resolve(siblingPath).toLowerCase() === path.resolve(docPath).toLowerCase()) {
          continue
        }
        try {
          const text = await fs.readFile(siblingPath, 'utf-8')
          for (const ref of extractReferencedImagePaths(text, baseDir)) {
            referenced.add(ref)
          }
        } catch {
          // ignore
        }
      }
    } catch {
      // ignore
    }
  }

  for (const entry of entries) {
    if (!entry.isFile()) continue
    const ext = path.extname(entry.name).toLowerCase()
    if (!IMAGE_EXTENSIONS.has(ext)) continue
    const fullPath = path.resolve(targetDir, entry.name)
    if (referenced.has(fullPath.toLowerCase())) continue

    try {
      await shell.trashItem(fullPath)
      removedFiles.push(entry.name)
    } catch {
      // ignore failed trash
    }
  }

  return {
    removedCount: removedFiles.length,
    removedFiles,
    targetDir
  }
}
