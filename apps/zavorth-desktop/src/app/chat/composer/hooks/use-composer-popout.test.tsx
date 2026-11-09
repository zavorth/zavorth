import { cleanup, render, screen } from '@testing-library/react'
import { useRef } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { $composerPopout, $composerPopoutGesturesEnabled } from '@/store/composer-popout'
import { useComposerPopout } from './use-composer-popout'

vi.mock('@/components/pane-shell/pane-visibility', () => ({
  usePaneGroup: () => 'test-workspace-zone',
  usePaneVisible: () => true
}))

vi.mock('@/hooks/use-resize-observer', () => ({ useResizeObserver: () => undefined }))
vi.mock('@/store/windows', async importOriginal => ({
  ...(await importOriginal<Record<string, unknown>>()),
  isSecondaryWindow: () => false
}))

function PopoutAffordanceHarness() {
  const formContainerRef = useRef<HTMLFormElement>(null)
  const { popoutAllowed } = useComposerPopout({ composerRef: formContainerRef })

  return (
    <form ref={formContainerRef}>
      {popoutAllowed && <div data-slot="composer-drag-region" data-testid="drag-region" />}
    </form>
  )
}

describe('useComposerPopout Hook', () => {
  beforeEach(() => {
    $composerPopout.set({ poppedOut: false, position: { bottom: 24, right: 24 } })
    $composerPopoutGesturesEnabled.set(true)
  })

  afterEach(() => {
    cleanup()
    $composerPopout.set({ poppedOut: false, position: { bottom: 24, right: 24 } })
    $composerPopoutGesturesEnabled.set(true)
  })

  it('hides the floating pop-out drag affordance when user gestures are disabled in settings', () => {
    $composerPopoutGesturesEnabled.set(false)

    render(<PopoutAffordanceHarness />)

    expect(screen.queryByTestId('drag-region')).toBeNull()
  })
})
