export function resolveDisplayImageSrc(rawSrc: string, docPath: string | null): string {
  if (!rawSrc) return ''
  const trimmed = rawSrc.trim()
  if (
    /^https?:\/\//i.test(trimmed) ||
    /^data:/i.test(trimmed) ||
    /^blob:/i.test(trimmed) ||
    /^mdsr-file:\/\//i.test(trimmed)
  ) {
    return trimmed
  }
  const params = new URLSearchParams()
  params.set('path', trimmed)
  if (docPath) {
    params.set('doc', docPath)
  }
  return `mdsr-file://local?${params.toString()}`
}
