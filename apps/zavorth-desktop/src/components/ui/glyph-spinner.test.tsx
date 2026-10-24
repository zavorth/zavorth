/**
 * Test suite: GlyphSpinner
 * Sovereign Zavorth Desktop Verification Contract
 */
import { render, screen } from '@testing-library/react'
import { Profiler, type ProfilerOnRenderCallback } from 'react'
import spinners from 'unicode-animations'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { PaneVisibleContext } from '@/components/pane-shell/pane-visibility'

import { GlyphSpinner } from './glyph-spinner'

const BRAILLE = spinners.braille

function strip(): HTMLElement {
  const status = screen.getByRole('status', { name: 'Loading' })
  const found = status.querySelector<HTMLElement>('.glyph-spinner__strip')

  if (!found) {
    throw new Error('no frame strip rendered')
  }

  return found
}

describe('GlyphSpinner', () => {
  beforeEach(() => {
    vi.useFakeTimers()
  })

  afterEach(() => {
    vi.clearAllTimers()
    vi.restoreAllMocks()
    vi.useRealTimers()
  })

  it('mounts and displays every frame in source order as the scroll strip', () => {
    render(<GlyphSpinner spinner="braille" />)

    const frames = [...strip().querySelectorAll('.glyph-spinner__frame')].map(node => node.textContent)

    expect(frames).toEqual([...BRAILLE.frames])
    expect(frames[0]).toBe('⠋')
  })

  it('feeds steps() and the duration from the spinner data, so cadence is unchanged', () => {
    render(<GlyphSpinner spinner="braille" />)

    const style = strip().style

    expect(style.getPropertyValue('--glyph-spinner-frames')).toBe(String(BRAILLE.frames.length))
    expect(style.getPropertyValue('--glyph-spinner-duration')).toBe(`${BRAILLE.frames.length * BRAILLE.interval}ms`)
  })

  it('keeps per-variant cadence distinct', () => {
    render(<GlyphSpinner ariaLabel="Working" spinner="breathe" />)

    const node = screen.getByRole('status', { name: 'Working' })
    const found = node.querySelector<HTMLElement>('.glyph-spinner__strip')!
    const breathe = spinners.breathe

    expect(found.querySelectorAll('.glyph-spinner__frame')).toHaveLength(breathe.frames.length)
    expect(found.style.getPropertyValue('--glyph-spinner-duration')).toBe(
      `${breathe.frames.length * breathe.interval}ms`
    )
  })

  it('instantiates no timer and no update-phase React commit', () => {
    let updateCommits = 0

    const onRender: ProfilerOnRenderCallback = (_id, phase) => {
      if (phase !== 'mount') {
        updateCommits += 1
      }
    }

    render(
      <Profiler id="glyph-spinner" onRender={onRender}>
        <GlyphSpinner spinner="braille" />
      </Profiler>
    )

    expect(vi.getTimerCount()).toBe(0)

    vi.advanceTimersByTime(5_000)

    expect(vi.getTimerCount()).toBe(0)
    expect(updateCommits).toBe(0)
  })

  it('pauses while its kept-alive pane is hidden, and resumes when shown', () => {
    const { rerender } = render(
      <PaneVisibleContext.Provider value={false}>
        <GlyphSpinner spinner="braille" />
      </PaneVisibleContext.Provider>
    )

    const viewport = () => screen.getByRole('status', { name: 'Loading' }).querySelector('.glyph-spinner')

    expect(viewport()?.getAttribute('data-paused')).toBe('true')

    rerender(
      <PaneVisibleContext.Provider value>
        <GlyphSpinner spinner="braille" />
      </PaneVisibleContext.Provider>
    )

    expect(viewport()?.hasAttribute('data-paused')).toBe(false)
  })

  it('suppresses the decorative frames from assistive tech', () => {
    render(<GlyphSpinner spinner="braille" />)

    const status = screen.getByRole('status', { name: 'Loading' })

    expect(status.querySelector('.glyph-spinner')?.getAttribute('aria-hidden')).toBe('true')
  })

  it('pauses on request while staying mounted', () => {
    const { rerender } = render(<GlyphSpinner paused spinner="braille" />)
    const viewport = () => screen.getByRole('status', { name: 'Loading' }).querySelector('.glyph-spinner')

    expect(viewport()?.getAttribute('data-paused')).toBe('true')

    rerender(<GlyphSpinner paused={false} spinner="braille" />)

    expect(viewport()?.hasAttribute('data-paused')).toBe(false)
  })
})
