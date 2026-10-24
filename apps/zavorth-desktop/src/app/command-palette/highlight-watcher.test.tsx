/**
 * Test suite: HighlightWatcher
 * Sovereign Zavorth Desktop Verification Contract
 */
import { render } from '@testing-library/react'
import { Command } from 'cmdk'
import { describe, expect, it, vi } from 'vitest'

import { stubMenuDomApis, stubResizeObserver } from '@/test/jsdom'

import { HighlightWatcher } from './highlight-watcher'

stubResizeObserver()
stubMenuDomApis()

const palette = (onValue: (value: string) => void, onRootValueChange?: (value: string) => void) => (
  <Command onValueChange={onRootValueChange}>
    <HighlightWatcher onValue={onValue} />
    <Command.List>
      <Command.Item value="alpha">Alpha</Command.Item>
      <Command.Item value="beta">Beta</Command.Item>
    </Command.List>
  </Command>
)

describe('HighlightWatcher', () => {
  it('reports the highlight from the cmdk store in uncontrolled mode', () => {
    const onValue = vi.fn()

    render(palette(onValue))

    expect(onValue).toHaveBeenCalledWith('alpha')
  })

  it('covers the gap: the root onValueChange stays silent in uncontrolled mode', () => {
    const onValue = vi.fn()
    const onRootValueChange = vi.fn()

    render(palette(onValue, onRootValueChange))

    expect(onValue).toHaveBeenCalledWith('alpha')
    expect(onRootValueChange).not.toHaveBeenCalled()
  })
})
