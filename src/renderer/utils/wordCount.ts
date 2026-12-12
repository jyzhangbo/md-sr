export interface DocumentStats {
  words: number
  chars: number
  charsNoSpace: number
  lines: number
  readingMinutes: number
}

export function computeDocumentStats(markdown: string): DocumentStats {
  const trimmed = markdown.trim()
  if (!trimmed) {
    return { words: 0, chars: 0, charsNoSpace: 0, lines: 0, readingMinutes: 0 }
  }

  // Strip code fences markers and markdown punctuation lightly for accurate word count
  const plain = trimmed
    .replace(/```[\s\S]*?```/g, (m) => m.replace(/```[^\n]*/g, ''))
    .replace(/!\[[^\]]*\]\([^)]*\)/g, '')
    .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
    .replace(/[#>*_`~|-]+/g, ' ')

  const cjkChars = plain.match(/[\u4e00-\u9fff\u3400-\u4dbf\uf900-\ufaff]/g) ?? []
  const latinWords =
    plain
      .replace(/[\u4e00-\u9fff\u3400-\u4dbf\uf900-\ufaff]/g, ' ')
      .match(/[a-zA-Z0-9_'-]+/g) ?? []

  const words = cjkChars.length + latinWords.length
  const chars = markdown.length
  const charsNoSpace = markdown.replace(/\s/g, '').length
  const lines = markdown.split(/\r?\n/).length
  const readingMinutes = Math.max(1, Math.ceil(words / 300))

  return { words, chars, charsNoSpace, lines, readingMinutes }
}
