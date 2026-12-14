// @vitest-environment jsdom
import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import { describe, expect, it, vi } from 'vitest';
import { I18nProvider } from '@zavorth/ui';
import {
  $desktopWidgets,
  getDesktopWidgetOutcome,
} from '../src/core/prism/widgetsStore';
import { MarkdownRenderer } from '../src/presentation/zones/workspace/MarkdownRenderer';

const { sendConversationMessageMock } = vi.hoisted(() => ({
  sendConversationMessageMock: vi.fn(),
}));

vi.mock('../src/core/conversation/DesktopConversationService', () => ({
  sendConversationMessage: sendConversationMessageMock,
}));

vi.mock('../src/core/personalization/useAssistantAvatar', () => ({
  useAssistantAvatar: () => ({
    value: null,
    name: 'Zavorth',
    status: 'ready',
    error: null,
    imageUrl: null,
    resolveImage: () => null,
    setAvatar: async () => true,
    reset: async () => true,
  }),
}));

/**
 * Embeds are text-native, widgets are tool-driven — this proves the outcome
 * channel connects them: submitting a sheet through the desktop renderer
 * persists a structured outcome in the shared widget store.
 */
describe('embed outcome persistence (desktop store)', () => {
  it('records a sheet submission into the widget store and still sends the intent', () => {
    $desktopWidgets.set({});
    const onWidgetIntent = vi.fn();
    const payload = JSON.stringify({
      title: 'Budget',
      columns: ['Item', 'Cost'],
      rows: [['Server', '100']],
      editableColumns: [1],
      sumColumns: [1],
    });
    const container = document.createElement('div');
    document.body.appendChild(container);
    const root = createRoot(container);
    try {
      act(() => {
        root.render(
          <I18nProvider locale="en">
            <MarkdownRenderer
              content={'```zv-sheet\n' + payload + '\n```'}
              onWidgetIntent={onWidgetIntent}
            />
          </I18nProvider>,
        );
      });

      const input = container.querySelector('[data-testid="rich-embed-sheet"] tbody input') as HTMLInputElement;
      expect(input).toBeTruthy();
      const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value')?.set;
      act(() => {
        setter?.call(input, '160');
        input.dispatchEvent(new Event('input', { bubbles: true }));
      });

      const send = container.querySelector('[data-testid="sheet-send-values"]') as HTMLButtonElement;
      expect(send).toBeTruthy();
      act(() => {
        send.click();
      });

      expect(onWidgetIntent).toHaveBeenCalledTimes(1);
      const prompt = String(onWidgetIntent.mock.calls[0]?.[0] ?? '');
      expect(prompt).toContain('160');

      const widgets = Object.values($desktopWidgets.get());
      const withOutcome = widgets
        .map((widget) => ({ widget, outcome: getDesktopWidgetOutcome(widget.id) }))
        .find((entry) => entry.outcome?.kind === 'sheet');
      expect(withOutcome).toBeTruthy();
      expect(withOutcome?.outcome?.data.rows).toEqual([['Server', '160']]);
    } finally {
      act(() => root.unmount());
      container.remove();
    }
  });
});
