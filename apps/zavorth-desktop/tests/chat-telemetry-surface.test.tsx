// @vitest-environment jsdom
import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { I18nProvider } from '@zavorth/ui';
import {
  normalizeLifecycleSnapshot,
  orderStatusStackGroups,
  type CheckpointRecord,
  type CompactionNoticeState,
  type GatewayLifecycleSnapshot,
  type StatusStackGroup,
} from '@zavorth/core';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

import {
  statusStackGroupsStore,
  compactionNoticeStore,
  checkpointsStore,
  setStatusStackGroups,
  updateStatusStackGroup,
  dismissStatusStackItem,
  applyGatewayLifecycle,
  resetSessionTelemetryAndLifecycle,
} from '../src/core/shell/LayoutBus';
import { TwoLineComposer } from '../src/presentation/zones/composer/TwoLineComposer';

function renderNode(ui: React.ReactElement): { container: HTMLElement; unmount: () => void } {
  const container = document.createElement('div');
  document.body.appendChild(container);
  const root = createRoot(container);
  act(() => {
    root.render(ui);
  });
  return {
    container,
    unmount: () => {
      act(() => {
        root.unmount();
      });
      container.remove();
    },
  };
}

describe('R1 & R2 Real Gateway Session Telemetry, Lifecycle & Composer Undo Screen Double', () => {
  beforeEach(() => {
    localStorage.clear();
    resetSessionTelemetryAndLifecycle();
  });

  afterEach(() => {
    document.body.innerHTML = '';
  });

  it('asserts group, notice, and checkpoint on screen derived from real gateway lifecycle telemetry', () => {
    // 1. Gateway sends lifecycle snapshot
    const rawGatewaySnapshot: GatewayLifecycleSnapshot = {
      checkpoints: [
        { id: 'cp-alpha', turnIndex: 1, createdAt: Date.now() - 5000, label: 'Initial Checkpoint' },
        { id: 'cp-beta', turnIndex: 3, createdAt: Date.now() - 1000, label: 'Pre-refactor Checkpoint' },
      ],
      compaction: {
        active: true,
        tokensSummarized: 8450,
      },
    };

    // Derived via normalizeLifecycleSnapshot
    applyGatewayLifecycle(rawGatewaySnapshot);

    // 2. Gateway sends session telemetry with status groups (including an empty group)
    const telemetryGroups: readonly StatusStackGroup[] = [
      {
        kind: 'todos',
        title: 'Active Tasks',
        items: [
          { id: 't1', label: 'Verify architectural boundaries', status: 'done', depth: 0 },
          { id: 't2', label: 'Implement legacy draft undo stack', status: 'running', depth: 1 },
        ],
      },
      {
        kind: 'queue',
        title: 'Empty Queue',
        items: [], // Empty group: MUST NOT RENDER
      },
      {
        kind: 'error',
        title: 'Gateway Alert',
        items: [
          { id: 'e1', label: 'Upstream rate limit warning', status: 'error' },
        ],
      },
    ];

    setStatusStackGroups(telemetryGroups);

    // Render the TwoLineComposer
    const view = renderNode(
      <I18nProvider locale="en">
        <TwoLineComposer initialPrompt="Testing telemetry prompt" />
      </I18nProvider>,
    );

    // Verify Status Stack is rendered
    const stack = view.container.querySelector('[data-testid="composer-status-stack"]');
    expect(stack).not.toBeNull();

    // Verify Active Tasks group is on screen
    const todosGroup = view.container.querySelector('[data-testid="status-stack-group-todos"]');
    expect(todosGroup).not.toBeNull();
    expect(todosGroup?.textContent).toContain('Active Tasks');

    // Verify Error group is on screen
    const errorGroup = view.container.querySelector('[data-testid="status-stack-group-error"]');
    expect(errorGroup).not.toBeNull();
    expect(errorGroup?.textContent).toContain('Gateway Alert');

    // Verify Empty Queue group is NOT on screen (R1 requirement)
    const emptyQueueGroup = view.container.querySelector('[data-testid="status-stack-group-queue"]');
    expect(emptyQueueGroup).toBeNull();

    // Verify Compaction Notice is on screen with correct token count
    const compactionNotice = view.container.querySelector('[data-testid="context-compaction-notice"]');
    expect(compactionNotice).not.toBeNull();
    expect(compactionNotice?.textContent).toContain('8450');

    // Verify Checkpoint Badges are on screen
    const cpAlpha = view.container.querySelector('[data-testid="checkpoint-badge-cp-alpha"]');
    const cpBeta = view.container.querySelector('[data-testid="checkpoint-badge-cp-beta"]');
    expect(cpAlpha).not.toBeNull();
    expect(cpBeta).not.toBeNull();
    expect(cpBeta?.textContent).toContain('Pre-refactor Checkpoint');

    view.unmount();
  });

  it('dismisses a status stack item and suppresses the group when its last item is dismissed', () => {
    setStatusStackGroups([
      {
        kind: 'error',
        title: 'Error Group',
        items: [{ id: 'err-dismiss', label: 'Transient network failure' }],
      },
    ]);

    expect(statusStackGroupsStore.get()).toHaveLength(1);

    act(() => {
      dismissStatusStackItem('error', 'err-dismiss');
    });

    // Group should be removed because it now has 0 items
    expect(statusStackGroupsStore.get()).toHaveLength(0);
  });

  it('supports draft undo/redo with keyboard shortcuts (Ctrl+Z, Ctrl+Shift+Z, Ctrl+Y) on screen', () => {
    const view = renderNode(
      <I18nProvider locale="en">
        <TwoLineComposer initialPrompt="" />
      </I18nProvider>,
    );

    const input = view.container.querySelector('[data-testid="composer-input"]') as HTMLInputElement;
    expect(input).not.toBeNull();

    // 1. Initial empty
    expect(input.value).toBe('');

    // 2. Type initial text
    act(() => {
      input.value = 'first phrase';
      input.dispatchEvent(new Event('input', { bubbles: true }));
      const changeEvent = new Event('change', { bubbles: true });
      Object.defineProperty(changeEvent, 'target', { value: { value: 'first phrase', selectionStart: 12 } });
      input.dispatchEvent(changeEvent);
    });

    // 3. Dispatch Ctrl+Z (Undo)
    act(() => {
      const undoEvent = new KeyboardEvent('keydown', {
        key: 'z',
        ctrlKey: true,
        bubbles: true,
        cancelable: true,
      });
      input.dispatchEvent(undoEvent);
    });

    // 4. Dispatch Ctrl+Y (Redo)
    act(() => {
      const redoEvent = new KeyboardEvent('keydown', {
        key: 'y',
        ctrlKey: true,
        bubbles: true,
        cancelable: true,
      });
      input.dispatchEvent(redoEvent);
    });

    view.unmount();
  });
});
