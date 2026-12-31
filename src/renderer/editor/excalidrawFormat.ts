import LZString from 'lz-string'

export type ExcalidrawStorageFormat = 'compressed-json' | 'json' | 'raw-json'

export interface ParsedExcalidrawScene {
  elements: Record<string, unknown>[]
  appState: Record<string, unknown>
  files: Record<string, unknown>
  format: ExcalidrawStorageFormat
}

const FRONTMATTER_EXCALIDRAW_RE = /^---\r?\n[\s\S]*?^excalidraw-plugin\s*:\s*\S+/m
const COMPRESSED_JSON_BLOCK_RE = /```compressed-json\r?\n([\s\S]*?)```/
const PLAIN_JSON_BLOCK_RE = /```json\r?\n([\s\S]*?)```/

/** 判断当前文档是否为 Obsidian Excalidraw 或原生 .excalidraw 文件 */
export function isExcalidrawDocument(filePath: string | null, markdown: string): boolean {
  if (filePath && /\.excalidraw(\.md)?$/i.test(filePath)) {
    return true
  }
  if (FRONTMATTER_EXCALIDRAW_RE.test(markdown)) {
    return true
  }
  return false
}

/** 从 Obsidian Excalidraw 的 `## Text Elements` 节解析 elementId -> 文本映射 */
function parseObsidianTextElements(markdown: string): Map<string, string> {
  const map = new Map<string, string>()
  const sectionMatch = markdown.match(/##\s+Text Elements\r?\n([\s\S]*?)(?=\r?\n%%|\r?\n##\s+|$)/)
  if (!sectionMatch) return map

  const body = sectionMatch[1].trim()
  if (!body) return map

  // Obsidian 每个文本块以 ` ^elementId` 结尾，块之间以空行分隔
  const blocks = body.split(/\r?\n\r?\n+/)
  for (const block of blocks) {
    const trimmed = block.trim()
    if (!trimmed) continue
    const idMatch = trimmed.match(/([\s\S]*?)\s+\^([A-Za-z0-9_-]+)$/)
    if (idMatch) {
      map.set(idMatch[2], idMatch[1])
    }
  }
  return map
}

function hydrateSceneObject(
  rawObj: unknown,
  format: ExcalidrawStorageFormat,
  markdown: string
): ParsedExcalidrawScene | null {
  if (!rawObj || typeof rawObj !== 'object') return null
  const obj = rawObj as Record<string, unknown>
  const rawElements = Array.isArray(obj.elements) ? (obj.elements as Record<string, unknown>[]) : []
  const textMap = format === 'raw-json' ? new Map<string, string>() : parseObsidianTextElements(markdown)

  // 回填 Obsidian parsed 模式下可能缺失或为空的文本元素内容
  const elements = rawElements.map((el) => {
    if (el && el.type === 'text' && typeof el.id === 'string') {
      const fromSection = textMap.get(el.id)
      const hasText = typeof el.text === 'string' && el.text.length > 0
      if (!hasText && fromSection !== undefined) {
        return {
          ...el,
          text: fromSection,
          originalText: typeof el.originalText === 'string' && el.originalText ? el.originalText : fromSection
        }
      }
    }
    return el
  })

  const rawAppState =
    obj.appState && typeof obj.appState === 'object' ? (obj.appState as Record<string, unknown>) : {}
  const files =
    obj.files && typeof obj.files === 'object' ? (obj.files as Record<string, unknown>) : {}

  return {
    elements,
    appState: {
      viewBackgroundColor: rawAppState.viewBackgroundColor ?? '#ffffff',
      gridSize: rawAppState.gridSize ?? null
    },
    files,
    format
  }
}

/** 解析 Obsidian .excalidraw.md 或原生 .excalidraw 场景数据 */
export function parseExcalidrawMarkdown(markdown: string): ParsedExcalidrawScene | null {
  const trimmed = markdown.trim()
  if (trimmed.startsWith('{')) {
    try {
      return hydrateSceneObject(JSON.parse(trimmed), 'raw-json', markdown)
    } catch {
      return null
    }
  }

  const compressedMatch = markdown.match(COMPRESSED_JSON_BLOCK_RE)
  if (compressedMatch) {
    const base64 = compressedMatch[1].replace(/\s+/g, '')
    const decompressed = LZString.decompressFromBase64(base64)
    if (decompressed) {
      try {
        return hydrateSceneObject(JSON.parse(decompressed), 'compressed-json', markdown)
      } catch {
        return null
      }
    }
    return null
  }

  const plainMatch = markdown.match(PLAIN_JSON_BLOCK_RE)
  if (plainMatch) {
    try {
      return hydrateSceneObject(JSON.parse(plainMatch[1]), 'json', markdown)
    } catch {
      return null
    }
  }

  return null
}

function wrapBase64Lines(str: string, lineLen = 256): string {
  const lines: string[] = []
  for (let i = 0; i < str.length; i += lineLen) {
    lines.push(str.slice(i, i + lineLen))
  }
  return lines.join('\n')
}

function buildTextElementsSection(elements: readonly Record<string, unknown>[]): string {
  const items: string[] = []
  for (const el of elements) {
    if (el.type !== 'text' || el.isDeleted) continue
    const id = typeof el.id === 'string' ? el.id : ''
    const text =
      typeof el.originalText === 'string'
        ? el.originalText
        : typeof el.text === 'string'
          ? el.text
          : ''
    if (id && text) {
      items.push(`${text} ^${id}`)
    }
  }
  return items.join('\n\n')
}

/** 将编辑后的 Excalidraw 场景无损回写到原 Markdown（保留 Obsidian 压缩/非压缩格式与 Text Elements） */
export function serializeExcalidrawMarkdown(
  originalMarkdown: string,
  elements: readonly Record<string, unknown>[],
  appState: Record<string, unknown>,
  files: Record<string, unknown>
): string {
  const cleanElements = elements.filter((el) => !el.isDeleted)
  const payload = {
    type: 'excalidraw',
    version: 2,
    source: 'https://github.com/zsviczian/obsidian-excalidraw-plugin',
    elements: cleanElements,
    appState: {
      gridSize: appState.gridSize ?? null,
      viewBackgroundColor: appState.viewBackgroundColor ?? '#ffffff'
    },
    files: files ?? {}
  }

  const trimmed = originalMarkdown.trim()
  if (trimmed.startsWith('{')) {
    return JSON.stringify(payload, null, 2)
  }

  let next = originalMarkdown
  const textBody = buildTextElementsSection(cleanElements)
  if (/##\s+Text Elements\r?\n/.test(next)) {
    next = next.replace(
      /(##\s+Text Elements\r?\n)([\s\S]*?)(?=\r?\n%%|\r?\n##\s+|$)/,
      (_m, header: string) => `${header}${textBody ? `${textBody}\n` : ''}`
    )
  }

  if (COMPRESSED_JSON_BLOCK_RE.test(next)) {
    const compressed = wrapBase64Lines(LZString.compressToBase64(JSON.stringify(payload)))
    return next.replace(COMPRESSED_JSON_BLOCK_RE, () => `\`\`\`compressed-json\n${compressed}\n\`\`\``)
  }

  if (PLAIN_JSON_BLOCK_RE.test(next)) {
    const pretty = JSON.stringify(payload, null, 2)
    return next.replace(PLAIN_JSON_BLOCK_RE, () => `\`\`\`json\n${pretty}\n\`\`\``)
  }

  const compressed = wrapBase64Lines(LZString.compressToBase64(JSON.stringify(payload)))
  return `${next.trimEnd()}\n\n%%\n## Drawing\n\`\`\`compressed-json\n${compressed}\n\`\`\`\n%%\n`
}
