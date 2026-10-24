/**
 * Test suite: PeekScope
 * Sovereign Zavorth Desktop Verification Contract
 */
import { describe, expect, it } from 'vitest'

const PEEK_SELECTOR = '[data-overlay-surface]:has([data-translucency-peek-scope])'

describe('peek scoping', () => {
  it('conforms to only the overlay that armed the interaction', () => {
    document.body.innerHTML = `
      <div data-overlay-surface id="settings">
        <div data-translucency-peek-scope></div>
      </div>
      <div data-overlay-surface id="command-center">
        <div></div>
      </div>
    `

    const settings = document.getElementById('settings')
    const commandCenter = document.getElementById('command-center')

    expect(settings?.matches(PEEK_SELECTOR)).toBe(true)
    expect(commandCenter?.matches(PEEK_SELECTOR)).toBe(false)
  })
})
