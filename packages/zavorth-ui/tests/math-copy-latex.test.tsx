// @vitest-environment jsdom
import { describe, expect, it, vi, afterEach } from 'vitest';
import React from 'react';
import {
  RichMessageBody,
  formatMathSource,
} from '../src/features/chat';
import { render, click } from './harness';

/**
 * Phase 5 item 4: math blocks copy as LaTeX source, round-tripping the
 * authored delimiters, so the operator can paste the formula anywhere.
 */
describe('copy math as LaTeX', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('formats display and inline sources with their delimiters', () => {
    expect(formatMathSource('  E = mc^2  ', true)).toBe('$$E = mc^2$$');
    expect(formatMathSource('x^2', false)).toBe('$x^2$');
  });

  it('copies the exact LaTeX source when the display copy button is clicked', async () => {
    const writeText = vi.fn(async () => undefined);
    Object.defineProperty(navigator, 'clipboard', {
      value: { writeText },
      configurable: true,
    });

    const view = await render(
      <RichMessageBody content={'Integral:\n\n$$\\int_0^1 x^2\\,dx$$\n\nDone.'} />,
    );

    const copy = view.container.querySelector('[data-testid="math-expression-copy"]') as HTMLButtonElement;
    expect(copy).toBeTruthy();
    await click(copy);

    expect(writeText).toHaveBeenCalledWith('$$\\int_0^1 x^2\\,dx$$');
    expect(copy.textContent).toContain('Copied');

    view.unmount();
  });
});
