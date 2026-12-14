// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest';
import React, { act } from 'react';
import { RichMessageBody } from '../src/features/chat';
import { I18nProvider } from '../src/i18n';
import { render } from './harness';

/**
 * Phase 5 item 1 (real-functioning): a settled message body must not
 * re-render when its parent re-renders with equal props. `renderWidget` is
 * invoked during render, so its call count is a faithful render counter.
 */
describe('RichMessageBody memoization', () => {
  it('does not re-render when props are rebuilt with equal values', async () => {
    const renderWidget = vi.fn((id: string) => <div>{`widget:${id}`}</div>);
    const makeProps = () => ({
      content: 'Hello $x^2$ world',
      widgetIds: ['w1'],
      renderWidget,
    });

    const view = await render(<RichMessageBody {...makeProps()} />);
    const afterMount = renderWidget.mock.calls.length;
    expect(afterMount).toBeGreaterThan(0);
    expect(view.container.querySelector('[data-testid="math-expression-inline"]')).toBeTruthy();

    // Parent re-render with fresh-but-equal props (new arrays/objects).
    act(() => {
      view.root.render(
        <I18nProvider locale="en">
          <RichMessageBody {...makeProps()} />
        </I18nProvider>,
      );
    });

    expect(renderWidget.mock.calls.length).toBe(afterMount);
    expect(view.container.textContent).toContain('Hello');
    view.unmount();
  });

  it('re-renders when the content actually changes', async () => {
    const renderWidget = vi.fn((id: string) => <div>{`widget:${id}`}</div>);
    const view = await render(<RichMessageBody content={'First $x^2$'} widgetIds={['w1']} renderWidget={renderWidget} />);
    const afterMount = renderWidget.mock.calls.length;

    act(() => {
      view.root.render(
        <I18nProvider locale="en">
          <RichMessageBody content={'Second $y^3$'} widgetIds={['w1']} renderWidget={renderWidget} />
        </I18nProvider>,
      );
    });

    expect(renderWidget.mock.calls.length).toBeGreaterThan(afterMount);
    view.unmount();
  });
});
