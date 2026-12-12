import { app } from 'electron'
import { promises as fs } from 'fs'
import path from 'path'
import type { ImageSaveMode, SaveImageResult } from '@shared/types'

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
