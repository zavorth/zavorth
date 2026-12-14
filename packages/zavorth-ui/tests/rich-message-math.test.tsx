// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import React from 'react';
import { RichMessageBody } from '../src/features/chat';
import { render } from './harness';

/**
 * Phase 5 desktop proof: the product promises native LaTeX rendering in the
 * conversation stream, so the real RichMessageBody must turn every supported
 * delimiter into KaTeX output (never leak the raw delimiters) and must keep
 * currency-looking text as text.
 */
describe('RichMessageBody LaTeX math rendering', () => {
  it('renders inline $...$ math through KaTeX', async () => {
    const view = await render(<RichMessageBody content={'Energy is $E = mc^2$ exactly.'} />);

    const inline = view.container.querySelector('[data-testid="math-expression-inline"]');
    expect(inline).toBeTruthy();
    expect(inline?.querySelector('.katex')).toBeTruthy();
    expect(view.container.textContent).not.toContain('$E = mc^2$');
    expect(view.container.textContent).toContain('Energy is');

    view.unmount();
  });

  it('renders inline \\(...\\) and $$...$$ math inline', async () => {
    const view = await render(
      <RichMessageBody content={'Pythagoras: \\(a^2 + b^2 = c^2\\) and $$x^2$$.'} />,
    );

    const inline = view.container.querySelectorAll('[data-testid="math-expression-inline"]');
    expect(inline.length).toBe(2);
    expect(inline[0]?.querySelector('.katex')).toBeTruthy();
    expect(inline[1]?.querySelector('.katex')).toBeTruthy();

    view.unmount();
  });

  it('renders a display $$ block on its own line as a KaTeX display', async () => {
    const view = await render(
      <RichMessageBody content={'The integral:\n\n$$\\int_0^1 x^2\\,dx = \\frac{1}{3}$$\n\nDone.'} />,
    );

    const block = view.container.querySelector('[data-testid="math-expression-block"]');
    expect(block).toBeTruthy();
    expect(block?.querySelector('.katex-display')).toBeTruthy();
    expect(view.container.textContent).not.toContain('$$');
    expect(view.container.textContent).toContain('Done.');

    view.unmount();
  });

  it('renders multi-line $$ blocks and \\[...\\] blocks as displays', async () => {
    const view = await render(
      <RichMessageBody
        content={['$$', 'a^2 + b^2 = c^2', '$$', '', '\\[', '\\sum_{i=1}^{n} i = \\frac{n(n+1)}{2}', '\\]'].join('\n')}
      />,
    );

    const blocks = view.container.querySelectorAll('[data-testid="math-expression-block"]');
    expect(blocks.length).toBe(2);
    expect(blocks[0]?.querySelector('.katex-display')).toBeTruthy();
    expect(blocks[1]?.querySelector('.katex-display')).toBeTruthy();

    view.unmount();
  });

  it('renders \\begin{aligned} environments as a display', async () => {
    // Display environments open a new markdown block, so they follow a blank
    // line exactly as models emit them; mid-paragraph text stays a paragraph.
    const view = await render(
      <RichMessageBody
        content={['Before', '', '\\begin{aligned}', 'x &= y + z \\\\', 'w &= x^2', '\\end{aligned}', '', 'After'].join('\n')}
      />,
    );

    const block = view.container.querySelector('[data-testid="math-expression-block"]');
    expect(block).toBeTruthy();
    expect(view.container.textContent).toContain('Before');
    expect(view.container.textContent).toContain('After');

    view.unmount();
  });

  it('keeps currency amounts as plain text instead of math', async () => {
    const view = await render(<RichMessageBody content={'It costs $100 and then $250 more.'} />);

    expect(view.container.querySelector('[data-testid="math-expression-inline"]')).toBeFalsy();
    expect(view.container.textContent).toContain('$100');
    expect(view.container.textContent).toContain('$250');

    view.unmount();
  });

  it('falls back to readable text for invalid LaTeX without crashing the stream', async () => {
    const view = await render(<RichMessageBody content={'Broken: $\\frac{1}{$ end.'} />);

    // KaTeX renders the invalid fragment in error color rather than throwing;
    // the essential guarantee is that the message still renders and nothing
    // throws out of the component.
    expect(view.container.textContent).toContain('Broken:');
    expect(view.container.textContent).toContain('end.');

    view.unmount();
  });
});
