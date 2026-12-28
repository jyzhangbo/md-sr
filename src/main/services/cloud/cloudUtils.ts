import path from 'path'
import type { CloudRemoteFile } from '@shared/types'

export const MAX_CLOUD_FILE_BYTES = 20 * 1024 * 1024

const MARKDOWN_EXT_RE = /\.(md|markdown|mdown|mkd|mkdn|txt)$/i
const IMAGE_EXT_RE = /\.(png|jpg|jpeg|gif|webp|svg|bmp|avif)$/i

export function isMarkdownFileName(name: string): boolean {
  return MARKDOWN_EXT_RE.test(name)
}

/**
 * Windows-style unique filename resolution (case-insensitive):
 * `note.md` -> `note (1).md` -> `note (2).md`.
 */
export function resolveWindowsUniqueName(
  fileName: string,
  existingNames: Iterable<string>
): string {
  const existingLower = new Set(Array.from(existingNames, (n) => n.toLowerCase()))
  if (!existingLower.has(fileName.toLowerCase())) {
    return fileName
  }

  const ext = path.extname(fileName)
  const base = ext ? fileName.slice(0, fileName.length - ext.length) : fileName

  for (let i = 1; i <= 999; i++) {
    const candidate = `${base} (${i})${ext}`
    if (!existingLower.has(candidate.toLowerCase())) {
      return candidate
    }
  }
  return `${base} (${Date.now()})${ext}`
}

/**
 * Extract safe, deduplicated POSIX relative image references from Markdown & HTML `<img>`.
 * Skips remote/data/blob URLs, absolute paths, and parent-traversal (`../`) escapes.
 */
export function extractRelativeImageRefs(markdown: string): string[] {
  const seen = new Set<string>()
  const result: string[] = []

  const addRef = (raw: string) => {
    const cleaned = raw.trim().replace(/^<|>$/g, '').split(/\s+/)[0]
    if (!cleaned) return
    if (/^(https?:|data:|blob:|mdsr-file:|file:)/i.test(cleaned)) return

    let decoded = cleaned
    try {
      decoded = decodeURIComponent(cleaned)
    } catch {
      // keep raw
    }

    if (
      decoded.startsWith('/') ||
      decoded.startsWith('\\') ||
      /^[a-zA-Z]:/.test(decoded) ||
      path.isAbsolute(decoded)
    ) {
      return
    }

    const posixPath = path.posix.normalize(decoded.replace(/\\/g, '/'))
    if (
      !posixPath ||
      posixPath === '.' ||
      posixPath === '..' ||
      posixPath.startsWith('../') ||
      posixPath.startsWith('/')
    ) {
      return
    }

    const stripped = posixPath.replace(/^\.\//, '')
    if (!IMAGE_EXT_RE.test(stripped)) return

    const key = stripped.toLowerCase()
    if (seen.has(key)) return
    seen.add(key)
    result.push(stripped)
  }

  const mdImgRe = /!\[[^\]]*\]\(([^)]+)\)/g
  let m: RegExpExecArray | null
  while ((m = mdImgRe.exec(markdown)) !== null) {
    addRef(m[1])
  }

  const htmlImgRe = /<img\b[^>]*\bsrc=["']([^"']+)["'][^>]*>/gi
  while ((m = htmlImgRe.exec(markdown)) !== null) {
    addRef(m[1])
  }

  return result
}

export function normalizeRemoteBasePath(raw: string): string {
  return (raw || '')
    .trim()
    .replace(/\\/g, '/')
    .replace(/^\/+|\/+$/g, '')
}

function safeDecodeHrefPath(rawHref: string): string {
  let pathname = rawHref.trim()
  if (/^https?:\/\//i.test(pathname)) {
    try {
      pathname = new URL(pathname).pathname
    } catch {
      // fallback to raw
    }
  }
  try {
    return decodeURIComponent(pathname)
  } catch {
    return pathname
  }
}

/**
 * Namespace-agnostic WebDAV PROPFIND (Depth: 1) XML parser.
 * Returns only direct-child Markdown files inside `collectionHrefPath`.
 */
export function parseWebDavPropfindXml(
  xml: string,
  collectionHrefPath: string
): CloudRemoteFile[] {
  const normCollection =
    '/' + normalizeRemoteBasePath(safeDecodeHrefPath(collectionHrefPath))
  const normCollectionPrefix = normCollection === '/' ? '/' : `${normCollection}/`

  const files: CloudRemoteFile[] = []
  const responseRe = /<(?:[a-zA-Z0-9_-]+:)?response\b[^>]*>([\s\S]*?)<\/(?:[a-zA-Z0-9_-]+:)?response>/gi
  let match: RegExpExecArray | null

  while ((match = responseRe.exec(xml)) !== null) {
    const block = match[1]

    const hrefMatch = block.match(
      /<(?:[a-zA-Z0-9_-]+:)?href\b[^>]*>([\s\S]*?)<\/(?:[a-zA-Z0-9_-]+:)?href>/i
    )
    if (!hrefMatch) continue

    const decodedHref = safeDecodeHrefPath(hrefMatch[1])
      .replace(/\\/g, '/')
      .replace(/\/+$/, '')
    const normalizedHref = decodedHref.startsWith('/') ? decodedHref : `/${decodedHref}`

    // Skip the collection directory itself
    if (normalizedHref.toLowerCase() === normCollection.toLowerCase()) continue

    // Skip collections (directories)
    if (/<(?:[a-zA-Z0-9_-]+:)?collection\b/i.test(block)) continue

    // Only keep direct children of the target collection
    if (!normalizedHref.toLowerCase().startsWith(normCollectionPrefix.toLowerCase())) {
      continue
    }
    const remainder = normalizedHref.slice(normCollectionPrefix.length)
    if (!remainder || remainder.includes('/')) continue

    const name = remainder
    if (!isMarkdownFileName(name)) continue

    const sizeMatch = block.match(
      /<(?:[a-zA-Z0-9_-]+:)?getcontentlength\b[^>]*>\s*(\d+)\s*<\/(?:[a-zA-Z0-9_-]+:)?getcontentlength>/i
    )
    const modMatch = block.match(
      /<(?:[a-zA-Z0-9_-]+:)?getlastmodified\b[^>]*>([\s\S]*?)<\/(?:[a-zA-Z0-9_-]+:)?getlastmodified>/i
    )
    const etagMatch = block.match(
      /<(?:[a-zA-Z0-9_-]+:)?getetag\b[^>]*>([\s\S]*?)<\/(?:[a-zA-Z0-9_-]+:)?getetag>/i
    )

    files.push({
      name,
      remotePath: name,
      size: sizeMatch ? Number(sizeMatch[1]) : 0,
      lastModified: modMatch ? modMatch[1].trim() : undefined,
      sha: etagMatch ? etagMatch[1].trim().replace(/^"|"$/g, '') : undefined
    })
  }

  files.sort((a, b) => {
    const ta = a.lastModified ? Date.parse(a.lastModified) : 0
    const tb = b.lastModified ? Date.parse(b.lastModified) : 0
    if (Number.isFinite(ta) && Number.isFinite(tb) && ta !== tb) {
      return tb - ta
    }
    return a.name.localeCompare(b.name, 'zh-CN', { numeric: true, sensitivity: 'base' })
  })

  return files
}
