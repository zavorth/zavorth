export const PREVIEW_EXTERNAL_CHANNEL = 'preview-open-external'

const ALLOWED_WEB_PROTOCOLS = new Set<string>(['http:', 'https:'])

export function admitPreviewExternalUrl(candidateUrl: string): boolean {
  const sanitizedString = String(candidateUrl ?? '').trim()

  if (!sanitizedString) {
    return false
  }

  try {
    const parsedUri = new URL(sanitizedString)
    return ALLOWED_WEB_PROTOCOLS.has(parsedUri.protocol)
  } catch {
    return false
  }
}
