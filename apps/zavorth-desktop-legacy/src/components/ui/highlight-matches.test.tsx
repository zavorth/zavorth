import { render } from '@testing-library/react'
import { describe, expect, it } from 'vitest'

import { HighlightMatches } from './highlight-matches'

const extractMarkContents = (container: HTMLElement) =>
  Array.from(container.querySelectorAll('mark')).map(m => m.textContent)

describe('HighlightMatches Tokenizer and Highlighting', () => {
  it('wraps query occurrences with mark elements while preserving string integrity', () => {
    const { container } = render(<HighlightMatches query="ro" text="Grok 4.5 Retro" />)

    expect(container.textContent).toBe('Grok 4.5 Retro')
    expect(extractMarkContents(container)).toEqual(['ro', 'ro'])
  })

  it('renders raw string when query is empty or not found in label', () => {
    for (const emptyOrMissing of ['', '   ', 'zzz']) {
      const { container } = render(<HighlightMatches query={emptyOrMissing} text="Fable 5" />)

      expect(container.textContent).toBe('Fable 5')
      expect(container.querySelector('mark')).toBeNull()
    }
  })

  it('normalizes query search terms through lowercase and trimming', () => {
    const { container } = render(<HighlightMatches query="  GROK " text="grok-4.5" />)

    expect(extractMarkContents(container)).toEqual(['grok'])
  })

  it('highlights disjoint terms across array query specifications', () => {
    const { container } = render(<HighlightMatches query={['open', 'set']} text="Open Settings" />)

    expect(container.textContent).toBe('Open Settings')
    expect(extractMarkContents(container)).toEqual(['Open', 'Set'])
  })

  it('unifies contiguous and intersecting match spans into consolidated mark', () => {
    const { container } = render(<HighlightMatches query={['gro', 'rok']} text="Grok" />)

    expect(extractMarkContents(container)).toEqual(['Grok'])
  })
})
