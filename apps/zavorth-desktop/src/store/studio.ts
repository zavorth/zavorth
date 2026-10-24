import { atom } from 'nanostores'
import { persistentAtom, Codecs } from '@/lib/persisted'
import { PANE_TOGGLE_REVEAL_EVENT } from '@/components/pane-shell'
import { revealTreePane } from '@/components/pane-shell/tree/store'
import { openPreview } from './preview'

export const STUDIO_PANE_ID = 'studio'

const STUDIO_OPEN_KEY = 'zavorth.studio.open'
const STUDIO_VIEWPORT_KEY = 'zavorth.studio.viewport'
const STUDIO_DESIGN_MODE_KEY = 'zavorth.studio.design_mode'

export type StudioViewportDevice = 'iphone-17-pro' | 'ipad-air' | 'desktop'
export type StudioDesignMode = 'draft' | 'review' | 'publish'
export type StudioTab = 'preview' | 'variants' | 'inspector' | 'review'
export type StudioView = 'home' | 'canvas'

export const $studioOpen = persistentAtom(STUDIO_OPEN_KEY, false, Codecs.bool)

export const $studioViewport = persistentAtom<StudioViewportDevice>(
  STUDIO_VIEWPORT_KEY,
  'iphone-17-pro',
  {
    decode: raw => (raw === 'ipad-air' || raw === 'desktop' ? raw : 'iphone-17-pro'),
    encode: value => value
  }
)

export const $studioDesignMode = persistentAtom<StudioDesignMode>(
  STUDIO_DESIGN_MODE_KEY,
  'draft',
  {
    decode: raw => (raw === 'review' || raw === 'publish' ? raw : 'draft'),
    encode: value => value
  }
)

export const $studioActiveTab = atom<StudioTab>('preview')
// View choice is presentation state, scoped to this renderer window.
export const $studioView = atom<StudioView>('home')
export const $studioActiveSessionId = atom<string | null>(null)
export const $studioLoadedDocument = atom<{ itemId: string; spaceId: string; revisionId: string; html: string } | null>(null)
export const $studioScale = atom<number>(100)

export function openStudio(sessionId?: string | null): void {
  if (sessionId) {
    $studioActiveSessionId.set(sessionId)
  }
  $studioOpen.set(true)
  $studioView.set('home')
  openPreview({
    kind: 'studio',
    label: 'Zavorth Studio',
    source: 'studio',
    url: 'studio:main'
  })
  revealTreePane('preview')
}

export function closeStudio(): void {
  $studioOpen.set(false)
}

export function toggleStudio(sessionId?: string | null): void {
  if (sessionId) {
    $studioActiveSessionId.set(sessionId)
  }
  const nextOpen = !$studioOpen.get()
  $studioOpen.set(nextOpen)

  if (nextOpen) {
    openStudio(sessionId)
  }

  if (typeof window !== 'undefined') {
    window.dispatchEvent(
      new CustomEvent(PANE_TOGGLE_REVEAL_EVENT, { detail: { id: STUDIO_PANE_ID } })
    )
  }
}
