export const LARGE_PASTE_ATTACHMENT_THRESHOLD = 3_000

export function shouldConvertPasteToAttachment(
  text: string,
  threshold: number = LARGE_PASTE_ATTACHMENT_THRESHOLD
): boolean {
  return typeof text === 'string' && threshold > 0 && text.length > threshold
}

export function pasteSizeLabel(text: string): string {
  const byteCount = new TextEncoder().encode(text).length

  if (byteCount < 1024) {
    return `${byteCount} B`
  }

  if (byteCount < 1024 * 1024) {
    return `${(byteCount / 1024).toFixed(1)} KB`
  }

  return `${(byteCount / (1024 * 1024)).toFixed(1)} MB`
}
