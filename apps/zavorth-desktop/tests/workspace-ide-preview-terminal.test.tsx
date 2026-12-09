// @vitest-environment jsdom
import React, { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { I18nProvider } from '@zavorth/ui';
import {
  IdeSplitDiffViewer,
  type DiffReviewComment,
} from '../src/presentation/zones/ide/IdeSplitDiffViewer';
import {
  appendTerminalScrollback,
  clearTerminalScrollback,
  flushTerminalScrollback,
  readTerminalScrollback,
} from '../src/core/workspace/terminalScrollbackStore';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

describe('Workspace IDE Diff Review & Terminal Scrollback Persistence', () => {
  let container: HTMLDivElement | null = null;
  let root: Root | null = null;

  afterEach(() => {
    if (root) {
      act(() => {
        root?.unmount();
      });
      root = null;
    }
    container?.remove();
    container = null;
    clearTerminalScrollback('tab-scrollback-test');
  });

  it('collects multiple line review annotations and submits the batch once', async () => {
    const submittedBatches: Array<readonly DiffReviewComment[]> = [];
    container = document.createElement('div');
    document.body.appendChild(container);
    root = createRoot(container);

    await act(async () => {
      root!.render(
        <I18nProvider locale="en">
          <IdeSplitDiffViewer
            filePath="src/example.ts"
            originalContent={'const a = 1;\nconst b = 2;\n'}
            modifiedContent={'const a = 10;\nconst b = 20;\n'}
            onSubmitReviewBatch={(comments) => {
              submittedBatches.push(comments);
            }}
          />
        </I18nProvider>,
      );
    });

    const line1Btn = container.querySelector(
      '[data-testid="ide-diff-comment-line-1"]',
    ) as HTMLButtonElement;
    expect(line1Btn).not.toBeNull();

    await act(async () => {
      line1Btn.click();
    });
    const input1 = container.querySelector(
      '[data-testid="ide-diff-comment-input"]',
    ) as HTMLInputElement;
    await act(async () => {
      const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!;
      setter.call(input1, 'Keep descriptive constant');
      input1.dispatchEvent(new Event('input', { bubbles: true }));
    });
    const addBtn1 = container.querySelector(
      '[data-testid="ide-diff-comment-add-btn"]',
    ) as HTMLButtonElement;
    await act(async () => {
      addBtn1.click();
    });

    const line2Btn = container.querySelector(
      '[data-testid="ide-diff-comment-line-2"]',
    ) as HTMLButtonElement;
    await act(async () => {
      line2Btn.click();
    });
    const input2 = container.querySelector(
      '[data-testid="ide-diff-comment-input"]',
    ) as HTMLInputElement;
    await act(async () => {
      const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!;
      setter.call(input2, 'Validate range');
      input2.dispatchEvent(new Event('input', { bubbles: true }));
    });
    const addBtn2 = container.querySelector(
      '[data-testid="ide-diff-comment-add-btn"]',
    ) as HTMLButtonElement;
    await act(async () => {
      addBtn2.click();
    });

    const sendBatchBtn = container.querySelector(
      '[data-testid="ide-diff-send-review-btn"]',
    ) as HTMLButtonElement;
    expect(sendBatchBtn).not.toBeNull();
    expect(sendBatchBtn.textContent).toContain('Send review (2)');

    await act(async () => {
      sendBatchBtn.click();
    });

    expect(submittedBatches).toHaveLength(1);
    expect(submittedBatches[0]).toHaveLength(2);
    expect(submittedBatches[0]?.[0]?.comment).toBe('Keep descriptive constant');
    expect(submittedBatches[0]?.[1]?.comment).toBe('Validate range');
  });

  it('persists, flushes, restores, and clears terminal scrollback buffer', () => {
    appendTerminalScrollback('tab-scrollback-test', 'echo hello\r\n');
    appendTerminalScrollback('tab-scrollback-test', 'hello\r\n');
    flushTerminalScrollback('tab-scrollback-test');

    const restored = readTerminalScrollback('tab-scrollback-test');
    expect(restored).toContain('echo hello');
    expect(restored).toContain('hello');

    clearTerminalScrollback('tab-scrollback-test');
    expect(readTerminalScrollback('tab-scrollback-test')).toBe('');
  });
});
