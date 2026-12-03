// @vitest-environment jsdom
import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { I18nProvider } from '@zavorth/ui';
import type { ToolCallExecution } from '../src/core/session/types';
import { InlineDiffCard } from '../src/presentation/zones/workspace/InlineDiffCard';

vi.mock('../src/core/studio/StudioGateway', () => ({
  openInStudio: vi.fn(),
  requestFileRollback: vi.fn(),
}));

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

function renderNode(ui: React.ReactElement): { container: HTMLElement; unmount: () => void } {
  const container = document.createElement('div');
  document.body.appendChild(container);
  const root = createRoot(container);
  act(() => root.render(ui));
  return {
    container,
    unmount: () => {
      act(() => root.unmount());
      container.remove();
    },
  };
}

function editToolCall(
  id: string,
  filePath: string,
  oldString: string,
  newString: string,
): ToolCallExecution {
  return {
    id,
    toolName: 'edit_file',
    args: { filePath, oldString, newString },
    status: 'success',
  };
}

describe('InlineDiffCard grouping', () => {
  afterEach(() => {
    document.body.innerHTML = '';
  });

  it('collapses multiple file changes behind a summary with aggregate totals', () => {
    const view = renderNode(
      <I18nProvider locale="en">
        <InlineDiffCard
          toolCalls={[
            editToolCall('edit-a', 'src/a.ts', 'old-a', 'new-a'),
            editToolCall('edit-b', 'src/b.ts', 'old-b', 'new-b'),
          ]}
        />
      </I18nProvider>,
    );
    const renderedText = () => view.container.textContent ?? '';
    const toggle = view.container.querySelector<HTMLButtonElement>(
      '[data-testid="inline-diff-group-toggle"]',
    );

    expect(toggle).not.toBeNull();
    expect(toggle?.getAttribute('aria-expanded')).toBe('false');
    expect(renderedText()).toContain('2 changed files');
    expect(renderedText()).toContain('+2');
    expect(renderedText()).toContain('-2');
    expect(view.container.querySelectorAll('[data-testid="inline-diff-row"]')).toHaveLength(0);

    act(() => toggle?.click());

    expect(toggle?.getAttribute('aria-expanded')).toBe('true');
    expect(view.container.querySelectorAll('[data-testid="inline-diff-row"]')).toHaveLength(2);
    expect(renderedText()).toContain('a.ts');
    expect(renderedText()).toContain('b.ts');

    view.unmount();
  });

  it('renders a single file change directly without the group toggle', () => {
    const view = renderNode(
      <I18nProvider locale="en">
        <InlineDiffCard toolCalls={[editToolCall('edit-a', 'src/a.ts', 'old-a', 'new-a')]} />
      </I18nProvider>,
    );

    expect(view.container.querySelector('[data-testid="inline-diff-group-toggle"]')).toBeNull();
    expect(view.container.querySelectorAll('[data-testid="inline-diff-row"]')).toHaveLength(1);
    expect(view.container.textContent ?? '').toContain('a.ts');

    view.unmount();
  });
});
