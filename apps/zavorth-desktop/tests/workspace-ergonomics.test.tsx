import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import React, { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { describe, it, expect, afterEach } from 'vitest';
import { I18nProvider } from '@zavorth/ui';
import {
  readWorktreeSharedPaths,
  linkWorktreeSharedPaths,
} from '../electron/services/GitWorktreeService';
import { IdeSplitDiffViewer, type DiffReviewComment } from '../src/presentation/zones/ide/IdeSplitDiffViewer';
import { formatPinSummary } from '../src/core/workspace/previewOverlayStore';
import {
  appendTerminalScrollback,
  clearTerminalScrollback,
  flushTerminalScrollback,
  readTerminalScrollback,
  resetTerminalScrollbackMemoryForTests,
} from '../src/core/workspace/terminalScrollbackStore';

function setNativeInputValue(input: HTMLInputElement, value: string): void {
  const descriptor = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value');
  descriptor?.set?.call(input, value);
  input.dispatchEvent(new Event('input', { bubbles: true }));
}

describe('Wave 2 — Workspace Ergonomics & Native IDE', () => {
  const tempDirs: string[] = [];
  let activeRoot: Root | null = null;
  let activeContainer: HTMLDivElement | null = null;

  afterEach(async () => {
    if (activeRoot) {
      await act(async () => {
        activeRoot?.unmount();
      });
      activeRoot = null;
    }
    if (activeContainer) {
      activeContainer.remove();
      activeContainer = null;
    }
    while (tempDirs.length > 0) {
      const dir = tempDirs.pop();
      if (dir && fs.existsSync(dir)) {
        fs.rmSync(dir, { recursive: true, force: true });
      }
    }
  });

  it('parses zavorth.yaml worktree.sharedPaths and safely links directories into target worktrees', () => {
    const workspaceRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'zavorth-wt-src-'));
    const worktreeRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'zavorth-wt-dst-'));
    tempDirs.push(workspaceRoot, worktreeRoot);

    fs.mkdirSync(path.join(workspaceRoot, 'node_modules', 'demo-pkg'), { recursive: true });
    fs.writeFileSync(path.join(workspaceRoot, 'node_modules', 'demo-pkg', 'index.js'), 'module.exports = 42;');
    fs.writeFileSync(
      path.join(workspaceRoot, 'zavorth.yaml'),
      [
        'worktree:',
        '  sharedPaths:',
        '    - node_modules',
        '    - ../escape-attempt',
        '    - missing_dir',
        '',
      ].join('\n'),
      'utf8',
    );

    const parsed = readWorktreeSharedPaths(workspaceRoot);
    expect(parsed).toEqual(['node_modules', '../escape-attempt', 'missing_dir']);

    const linked = linkWorktreeSharedPaths(workspaceRoot, worktreeRoot);
    expect(linked).toEqual(['node_modules']);
    expect(fs.existsSync(path.join(worktreeRoot, 'node_modules', 'demo-pkg', 'index.js'))).toBe(true);

    const linkedAgain = linkWorktreeSharedPaths(workspaceRoot, worktreeRoot);
    expect(linkedAgain).toEqual([]);
  });

  it('collects multiple inline diff review comments and dispatches them as a single batch', async () => {
    (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
    const submittedBatches: Array<readonly DiffReviewComment[]> = [];
    activeContainer = document.createElement('div');
    document.body.appendChild(activeContainer);
    activeRoot = createRoot(activeContainer);

    await act(async () => {
      activeRoot?.render(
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

    const btnLine1 = activeContainer.querySelector<HTMLButtonElement>('[data-testid="ide-diff-comment-line-1"]');
    expect(btnLine1).not.toBeNull();
    await act(async () => {
      btnLine1?.click();
    });

    const input1 = activeContainer.querySelector<HTMLInputElement>('[data-testid="ide-diff-comment-input"]');
    const addBtn1 = activeContainer.querySelector<HTMLButtonElement>('[data-testid="ide-diff-comment-add-btn"]');
    expect(input1).not.toBeNull();
    expect(addBtn1).not.toBeNull();
    await act(async () => {
      if (input1) setNativeInputValue(input1, 'Rename a to retryCount');
    });
    await act(async () => {
      addBtn1?.click();
    });

    const btnLine2 = activeContainer.querySelector<HTMLButtonElement>('[data-testid="ide-diff-comment-line-2"]');
    expect(btnLine2).not.toBeNull();
    await act(async () => {
      btnLine2?.click();
    });

    const input2 = activeContainer.querySelector<HTMLInputElement>('[data-testid="ide-diff-comment-input"]');
    const addBtn2 = activeContainer.querySelector<HTMLButtonElement>('[data-testid="ide-diff-comment-add-btn"]');
    await act(async () => {
      if (input2) setNativeInputValue(input2, 'Extract magic number 20');
    });
    await act(async () => {
      addBtn2?.click();
    });

    const items = activeContainer.querySelectorAll('[data-testid="ide-diff-review-comment-item"]');
    expect(items.length).toBe(2);

    const sendBtn = activeContainer.querySelector<HTMLButtonElement>('[data-testid="ide-diff-send-review-btn"]');
    expect(sendBtn?.textContent).toContain('Send review (2)');
    await act(async () => {
      sendBtn?.click();
    });

    expect(submittedBatches).toHaveLength(1);
    expect(submittedBatches[0]).toHaveLength(2);
    expect(submittedBatches[0]?.[0]?.lineNumber).toBe(1);
    expect(submittedBatches[0]?.[0]?.comment).toBe('Rename a to retryCount');
    expect(submittedBatches[0]?.[1]?.lineNumber).toBe(2);
    expect(submittedBatches[0]?.[1]?.comment).toBe('Extract magic number 20');
  });

  it('includes Design Mode computedStyles and elementBounds in formatPinSummary', () => {
    const summary = formatPinSummary({
      id: 'annotate-1',
      number: 1,
      note: 'Increase button padding',
      pageUrl: 'http://localhost:3000/dashboard',
      identity: {
        tagName: 'button',
        selector: 'button#save-btn.primary',
        elementText: 'Save Changes',
        elementBounds: { x: 10, y: 20, width: 120, height: 36 },
        computedStyles: {
          display: 'inline-flex',
          padding: '8px 16px',
          fontSize: '14px',
        },
      },
    });

    expect(summary).toContain('<button>');
    expect(summary).toContain('Box: 120x36');
    expect(summary).toContain('CSS: display:inline-flex; padding:8px 16px; fontSize:14px');
    expect(summary).toContain('Note: Increase button padding');
  });

  it('persists, trims, and clears terminal scrollback via capped storage buffer', () => {
    const backing = new Map<string, string>();
    const mockStorage = {
      getItem: (key: string) => backing.get(key) ?? null,
      setItem: (key: string, value: string) => {
        backing.set(key, value);
      },
      removeItem: (key: string) => {
        backing.delete(key);
      },
    };

    appendTerminalScrollback('term-1', 'line-1\nline-2\n', mockStorage, 24);
    expect(readTerminalScrollback('term-1', mockStorage)).toBe('line-1\nline-2\n');
    // Debounced write has not hit storage synchronously yet
    expect(backing.size).toBe(0);

    flushTerminalScrollback('term-1', mockStorage, 24);
    expect(backing.get('zavorth.terminal.scrollback.v1.term-1')).toBe('line-1\nline-2\n');

    appendTerminalScrollback('term-1', 'line-3\nline-4\nline-5\n', mockStorage, 24, 0);
    const trimmed = readTerminalScrollback('term-1', mockStorage);
    expect(trimmed.length).toBeLessThanOrEqual(24);
    expect(trimmed).toContain('line-5');

    clearTerminalScrollback('term-1', mockStorage);
    resetTerminalScrollbackMemoryForTests();
    expect(readTerminalScrollback('term-1', mockStorage)).toBe('');
  });
});
