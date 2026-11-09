import { cleanup, render, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { stubResizeObserver } from '@/test/jsdom'

import { CardStack } from './card-stack'

function TestCardStackWrapper({ items }: { items: string[] }) {
  return (
    <CardStack getKey={entry => entry} items={items} surfaceClassName="border">
      {(entry, state) => <button disabled={!state.active || state.busy}>{entry}</button>}
    </CardStack>
  )
}

beforeEach(() => {
  stubResizeObserver()
  vi.spyOn(HTMLElement.prototype, 'offsetHeight', 'get').mockReturnValue(96)
})

afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

describe('CardStack Height Footprint Transitions', () => {
  it('smoothly collapses container minimum height as terminal card departs', () => {
    const { container, rerender } = render(<TestCardStackWrapper items={['card-alpha']} />)
    const hostContainer = container.querySelector<HTMLElement>('[data-slot="card-stack"]')!
    expect(parseFloat(hostContainer.style.minHeight)).toBeGreaterThan(0)

    rerender(<TestCardStackWrapper items={[]} />)

    expect(hostContainer.querySelector('[data-stack-key]')).not.toBeNull()
    expect(hostContainer.querySelector('[data-stack-key]')?.hasAttribute('inert')).toBe(true)
    expect(hostContainer.style.minHeight).toBe('0px')
    expect(hostContainer.style.transition).toContain('min-height')
  })

  it('restores geometry measurement for incoming cards when previous card concludes exit', async () => {
    const { container, getByRole, rerender } = render(<TestCardStackWrapper items={['card-alpha']} />)
    const hostContainer = container.querySelector<HTMLElement>('[data-slot="card-stack"]')!
    const baselineOccupiedHeight = hostContainer.style.minHeight

    rerender(<TestCardStackWrapper items={[]} />)
    rerender(<TestCardStackWrapper items={['card-beta']} />)

    await waitFor(() => expect(container.querySelector('[data-stack-key="card-alpha"]')).toBeNull())

    expect(container.querySelector('[data-slot="card-stack"]')).toBe(hostContainer)
    expect((getByRole('button', { name: 'card-beta' }) as HTMLButtonElement).disabled).toBe(false)
    expect(hostContainer.style.minHeight).toBe(baselineOccupiedHeight)
    expect(hostContainer.style.transition).toBe('')
  })
})
