const PREVIEW_DIRECTIVE_PATTERN = /\[Preview:[^\]]+\]\((?<href>#preview[:/][^)]+)\)/gi

export function stripPreviewTargets(text: string): string {
  return text.replace(PREVIEW_DIRECTIVE_PATTERN, '')
}

export function extractPreviewTargets(text: string): string[] {
  const collection: string[] = []
  const uniqueKeys = new Set<string>()

  for (const match of text.matchAll(PREVIEW_DIRECTIVE_PATTERN)) {
    const extracted = previewTargetFromMarkdownHref(match.groups?.href)

    if (extracted && !uniqueKeys.has(extracted)) {
      uniqueKeys.add(extracted)
      collection.push(extracted)
    }
  }

  return collection
}

export function previewMarkdownHref(target: string): string {
  return `#preview/${encodeURIComponent(target)}`
}

export function previewTargetFromMarkdownHref(href?: string): string | null {
  if (!href?.startsWith('#preview:') && !href?.startsWith('#preview/')) {
    return null
  }

  try {
    return decodeURIComponent(href.slice('#preview'.length + 1))
  } catch {
    return null
  }
}

export function previewName(target: string): string {
  try {
    const parsed = new URL(target)

    if (parsed.protocol === 'file:') {
      return decodeURIComponent(parsed.pathname).split(/[\\/]/).filter(Boolean).pop() || target
    }

    const trailingSegment = parsed.pathname.split('/').filter(Boolean).pop()
    return trailingSegment || parsed.host
  } catch {
    return target.split(/[\\/]/).filter(Boolean).pop() || target
  }
}

export function previewDisplayLabel(target: string): string {
  const escaped = previewName(target).replace(/[[\]\\]/g, '\\$&')
  return `Preview: ${escaped}`
}
