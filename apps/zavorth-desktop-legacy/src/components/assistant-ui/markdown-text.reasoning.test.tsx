import { act, cleanup, render } from '@testing-library/react'
import { afterEach, expect, it } from 'vitest'

import { MarkdownTextContent } from './markdown-text'

const sanitizeSpacing = (text: string) => text.replace(/\s+/g, ' ').trim()

afterEach(cleanup)

const THINKING_STREAM_SAMPLE =
  '<thinking>evaluate architectural boundaries and model dispatch</thinking>Final consolidated response with accentuation.'

it('suppresses internal thinking blocks and guarantees streaming output monotonicity', async () => {
  const { container, rerender } = render(<MarkdownTextContent isRunning text="" />)
  let accumulatedText = ''

  for (let sliceEnd = 3; sliceEnd <= THINKING_STREAM_SAMPLE.length + 2; sliceEnd += 3) {
    const chunk = THINKING_STREAM_SAMPLE.slice(0, sliceEnd)

    await act(async () => {
      rerender(<MarkdownTextContent isRunning text={chunk} />)
      await Promise.resolve()
    })

    const displayedContent = container.textContent ?? ''
    expect(displayedContent).not.toContain('evaluate architectural')
    expect(displayedContent).not.toMatch(/<\/?thinking/)

    expect(sanitizeSpacing(displayedContent).startsWith(accumulatedText)).toBe(true)
    accumulatedText = sanitizeSpacing(displayedContent)
  }

  expect(container.textContent).toBe('Final consolidated response with accentuation.')
})
