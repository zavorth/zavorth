/**
 * Test suite: LoadMoreRow
 * Sovereign Zavorth Desktop Verification Contract
 */
import { cleanup, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'

import { SidebarLoadMoreRow } from './load-more-row'

afterEach(cleanup)

vi.mock('@/i18n', () => ({
  useI18n: () => ({
    t: {
      sidebar: {
        loadCount: (n: number) => `Load ${n} more`,
        loadMore: 'Load more',
        loading: 'Loading…'
      }
    }
  })
}))

describe('SidebarLoadMoreRow', () => {
  it('wraps the button in a Tip with the loading label as the trigger', () => {
    render(<SidebarLoadMoreRow loading onClick={vi.fn()} step={0} />)

    const button = screen.getByRole('button', { name: 'Loading…' })
    expect(button.closest('[data-slot="tooltip-trigger"]')).toBeTruthy()
  })

  it('wraps the button in a Tip with the count label when a step is given', () => {
    render(<SidebarLoadMoreRow onClick={vi.fn()} step={5} />)

    const button = screen.getByRole('button', { name: 'Load 5 more' })
    expect(button.closest('[data-slot="tooltip-trigger"]')).toBeTruthy()
  })

  it('wraps the button in a Tip with the generic label when step is 0', () => {
    render(<SidebarLoadMoreRow onClick={vi.fn()} step={0} />)

    const button = screen.getByRole('button', { name: 'Load more' })
    expect(button.closest('[data-slot="tooltip-trigger"]')).toBeTruthy()
  })

  it('still fires onClick (Tip does not intercept the trigger interaction)', () => {
    const onClick = vi.fn()
    render(<SidebarLoadMoreRow onClick={onClick} step={0} />)

    screen.getByRole('button', { name: 'Load more' }).click()
    expect(onClick).toHaveBeenCalledOnce()
  })
})
