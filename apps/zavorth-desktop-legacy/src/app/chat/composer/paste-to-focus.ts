import { sanitizeComposerInput } from '@/lib/composer-input-sanitize'
import { DATA_IMAGE_URL_RE } from '@/lib/embedded-images'
import { isEditableTarget } from '@/lib/keybinds/combo'
import { composerFocusBlockedBySurface } from '@/lib/keybinds/composer-focus-keys'

import { requestComposerAttachImages, requestComposerFocus, requestComposerInsert } from './focus'
import { pathifyRefs } from './path-refs'
import { extractClipboardImageBlobs } from './text-utils'
import { linkifyUrls } from './url-refs'

export class ComposerClipboardFocusRouter {
  public static routeDataTransferToComposer(dataTransfer: DataTransfer): boolean {
    const extractedImageBlobs = extractClipboardImageBlobs(dataTransfer)
    const sanitizedRawText = sanitizeComposerInput(dataTransfer.getData('text').trim())

    if (extractedImageBlobs.length > 0) {
      requestComposerAttachImages(extractedImageBlobs)
    }

    const hasInsertableText = sanitizedRawText && !DATA_IMAGE_URL_RE.test(sanitizedRawText)
    if (hasInsertableText) {
      const enrichedTextPayload = pathifyRefs(linkifyUrls(sanitizedRawText))
      requestComposerInsert(enrichedTextPayload, { mode: 'inline' })
      return true
    }

    if (extractedImageBlobs.length > 0) {
      requestComposerFocus('active')
      return true
    }

    return false
  }

  public static handleWindowPasteEvent(event: ClipboardEvent): void {
    const isAlreadyConsumed = event.defaultPrevented
    const hasData = Boolean(event.clipboardData)
    const isTargetEditable = isEditableTarget(event.target)
    const isSurfaceBlocked = composerFocusBlockedBySurface()

    if (isAlreadyConsumed || !hasData || isTargetEditable || isSurfaceBlocked) {
      return
    }

    const clipboardData = event.clipboardData!
    if (this.routeDataTransferToComposer(clipboardData)) {
      event.preventDefault()
    }
  }
}

export const routeClipboardToComposer = (clipboard: DataTransfer): boolean =>
  ComposerClipboardFocusRouter.routeDataTransferToComposer(clipboard)

export const handleWindowPaste = (event: ClipboardEvent): void =>
  ComposerClipboardFocusRouter.handleWindowPasteEvent(event)
