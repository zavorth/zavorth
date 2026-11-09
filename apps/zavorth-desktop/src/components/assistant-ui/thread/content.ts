const STATIC_EMPTY_ATTACHMENT_LIST: string[] = []

export const PROCESS_NOTIFICATION_RE = /^\[IMPORTANT: Background process [\s\S]*\]$/

export class MessageContentParsingService {
  public static extractPartText(rawPart: unknown): string {
    if (typeof rawPart === 'string') {
      return rawPart
    }

    if (!rawPart || typeof rawPart !== 'object') {
      return ''
    }

    const partRecord = rawPart as { text?: unknown; type?: unknown }
    const isTextCompatibleType = !partRecord.type || partRecord.type === 'text'

    if (isTextCompatibleType && typeof partRecord.text === 'string') {
      return partRecord.text
    }

    return ''
  }

  public static extractNormalizedContentText(content: unknown): string {
    if (typeof content === 'string') {
      return content.trim()
    }

    if (Array.isArray(content)) {
      return content.map(this.extractPartText).join('').trim()
    }

    return ''
  }

  public static hasRenderableText(content: unknown): boolean {
    if (typeof content === 'string') {
      return content.trim().length > 0
    }

    if (!Array.isArray(content)) {
      return false
    }

    for (const part of content) {
      if (this.extractPartText(part).trim().length > 0) {
        return true
      }
    }

    return false
  }

  public static sanitizeAttachmentReferences(rawAttachments: unknown): string[] {
    if (!Array.isArray(rawAttachments)) {
      return STATIC_EMPTY_ATTACHMENT_LIST
    }

    const isValidStringList = rawAttachments.every(item => typeof item === 'string')
    return isValidStringList ? (rawAttachments as string[]) : STATIC_EMPTY_ATTACHMENT_LIST
  }

  public static selectProminentPreviewTarget(previewTargets: string[]): string[] {
    if (previewTargets.length <= 1) {
      return previewTargets
    }

    const localAddress = previewTargets.find(address =>
      /^https?:\/\/(?:localhost|127\.0\.0\.1|0\.0\.0\.0|\[::1\])/i.test(address)
    )

    const fallbackLastTarget = previewTargets[previewTargets.length - 1]
    const chosenTarget = localAddress || fallbackLastTarget
    return chosenTarget ? [chosenTarget] : []
  }
}

export const partText = (part: unknown): string =>
  MessageContentParsingService.extractPartText(part)

export const messageContentText = (content: unknown): string =>
  MessageContentParsingService.extractNormalizedContentText(content)

export const contentHasVisibleText = (content: unknown): boolean =>
  MessageContentParsingService.hasRenderableText(content)

export const messageAttachmentRefs = (value: unknown): string[] =>
  MessageContentParsingService.sanitizeAttachmentReferences(value)

export const pickPrimaryPreviewTarget = (targets: string[]): string[] =>
  MessageContentParsingService.selectProminentPreviewTarget(targets)
