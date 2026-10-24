import { sanitizeComposerInput } from '@/lib/composer-input-sanitize'
import { DATA_IMAGE_URL_RE } from '@/lib/embedded-images'
import { isEditableTarget } from '@/lib/keybinds/combo'
import { composerFocusBlockedBySurface } from '@/lib/keybinds/composer-focus-keys'

import { requestComposerAttachImages, requestComposerFocus, requestComposerInsert } from './focus'
import { pathifyRefs } from './path-refs'
import { extractClipboardImageBlobs } from './text-utils'
import { linkifyUrls } from './url-refs'

export function routeClipboardToComposer(clipboard: DataTransfer): boolean {
  const extractedBlobs = extractClipboardImageBlobs(clipboard)
  const sanitizedText = sanitizeComposerInput(clipboard.getData('text').trim())

  if (extractedBlobs.length > 0) {
    requestComposerAttachImages(extractedBlobs)
  }

  if (sanitizedText && !DATA_IMAGE_URL_RE.test(sanitizedText)) {
    requestComposerInsert(pathifyRefs(linkifyUrls(sanitizedText)), { mode: 'inline' })
    return true
  }

  if (extractedBlobs.length > 0) {
    requestComposerFocus('active')
    return true
  }

  return false
}

export function handleWindowPaste(event: ClipboardEvent) {
  if (
    event.defaultPrevented ||
    !event.clipboardData ||
    isEditableTarget(event.target) ||
    composerFocusBlockedBySurface()
  ) {
    return
  }

  if (routeClipboardToComposer(event.clipboardData)) {
    event.preventDefault()
  }
}
