export const PREVIEW_EXTERNAL_CHANNEL = 'preview-open-external'

export function admitPreviewExternalUrl(rawUrl: string): boolean {
  const normalized = String(rawUrl ?? '').trim()
  if (!normalized) {
    return false
  }

  try {
    const { protocol } = new URL(normalized)
    return protocol === 'https:' || protocol === 'http:'
  } catch {
    return false
  }
}
