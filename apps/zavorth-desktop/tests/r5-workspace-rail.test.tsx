// @vitest-environment jsdom
import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { I18nProvider } from '@zavorth/ui';

vi.mock('@xterm/xterm', () => ({
  Terminal: class MockTerminal {
    cols = 80;
    rows = 24;
    options: Record<string, unknown> = {};
    loadAddon(): void {}
    open(): void {}
    write(): void {}
    writeln(): void {}
    clear(): void {}
    selectAll(): void {}
    getSelection(): string { return ''; }
    clearSelection(): void {}
    dispose(): void {}
    onData(): { dispose: () => void } { return { dispose: () => {} }; }
  },
}));

vi.mock('@xterm/addon-fit', () => ({
  FitAddon: class MockFitAddon {
    fit(): void {}
  },
}));

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
if (typeof globalThis.ResizeObserver === 'undefined') {
  globalThis.ResizeObserver = class MockResizeObserver {
    observe(): void {}
    unobserve(): void {}
    disconnect(): void {}
  };
}

import {
  fileTreeStore,
  openFilesStore,
  activeFileStore,
  workspaceDiffStore,
  fileTreeErrorStore,
  fileOpenErrorStore,
  fileSaveErrorStore,
  workspaceDiffErrorStore,
  workspaceDiffUnavailableStore,
  openFileInEditor,
  saveFileInEditor,
} from '../src/core/workspace/WorkspaceFilesBus';
import { ChangesPane } from '../src/presentation/zones/workspace/ChangesPane';
import { FilesPane } from '../src/presentation/zones/workspace/FilesPane';
import { TerminalPane } from '../src/presentation/zones/workspace/TerminalPane';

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

describe('R5: Honest Workspace Rail Empty States & Zero Fabricated Data', () => {
  beforeEach(() => {
    fileTreeStore.set([]);
    openFilesStore.set([]);
    activeFileStore.set(null);
    workspaceDiffStore.set(null);
    fileTreeErrorStore.set(null);
    fileOpenErrorStore.set(null);
    fileSaveErrorStore.set(null);
    workspaceDiffErrorStore.set(null);
    workspaceDiffUnavailableStore.set(false);
  });

  afterEach(() => {
    document.body.innerHTML = '';
  });

  it('WorkspaceFilesBus stores start unpopulated with zero fabricated data', () => {
    expect(fileTreeStore.get()).toEqual([]);
    expect(openFilesStore.get()).toEqual([]);
    expect(activeFileStore.get()).toBeNull();
    expect(workspaceDiffStore.get()).toBeNull();
  });

  it('ChangesPane never shows Working tree clean when diff is null or unavailable, and shows error + retry on failure', () => {
    const view = renderNode(
      <I18nProvider locale="en">
        <ChangesPane />
      </I18nProvider>,
    );

    // Outside Electron, loadWorkspaceDiff marks unavailable -> must NOT say Working tree clean
    expect(view.container.querySelector('[data-testid="changes-unavailable"]')).not.toBeNull();
    expect(view.container.textContent).not.toContain('Working tree clean');

    // Simulate real diff failure
    act(() => {
      workspaceDiffUnavailableStore.set(false);
      workspaceDiffErrorStore.set('git diff exited with code 128');
    });
    expect(view.container.querySelector('[data-testid="changes-error"]')?.textContent).toContain(
      'git diff exited with code 128',
    );
    expect(view.container.querySelector('[data-testid="changes-retry-btn"]')).not.toBeNull();
    expect(view.container.textContent).not.toContain('Working tree clean');

    // Legitimate empty diff shows Working tree clean
    act(() => {
      workspaceDiffErrorStore.set(null);
      workspaceDiffStore.set({ branch: 'main', totalAdditions: 0, totalDeletions: 0, files: [] });
    });
    expect(view.container.querySelector('[data-testid="changes-clean"]')).not.toBeNull();
    expect(view.container.textContent).toContain('Working tree clean');
    expect(view.container.textContent).not.toContain('README.md');
    view.unmount();
  });

  it('openFileInEditor and saveFileInEditor fail honestly without fabricating placeholder content', async () => {
    await openFileInEditor({ path: '/missing/secret.bin', relativePath: 'secret.bin' });
    expect(openFilesStore.get()).toEqual([]);
    expect(activeFileStore.get()).toBeNull();
    expect(fileOpenErrorStore.get()).toContain('secret.bin');

    const saved = await saveFileInEditor('/missing/secret.bin', 'data');
    expect(saved).toBe(false);
    expect(fileSaveErrorStore.get()).toContain('secret.bin');

    const view = renderNode(
      <I18nProvider locale="en">
        <FilesPane />
      </I18nProvider>,
    );
    act(() => {
      fileTreeErrorStore.set('Permission denied reading directory');
    });
    expect(view.container.querySelector('[data-testid="files-tree-error"]')?.textContent).toContain(
      'Permission denied reading directory',
    );
    expect(view.container.querySelector('[data-testid="files-tree-retry"]')).not.toBeNull();
    expect(view.container.querySelector('[data-testid="files-open-error"]')?.textContent).toContain(
      'secret.bin',
    );
    view.unmount();
  });

  it('FilesPane renders honest empty state via t() when no files are open', () => {
    const view = renderNode(
      <I18nProvider locale="en">
        <FilesPane />
      </I18nProvider>,
    );

    // Explorer tree empty state
    expect(view.container.textContent).toContain('Nothing here yet');
    // Editor empty state
    expect(view.container.textContent).toContain('No file open');
    expect(view.container.textContent).toContain('Select a file from the explorer on the left to inspect');
    expect(view.container.textContent).not.toContain('devpreview-companion.js');
    expect(view.container.textContent).not.toContain('Hello App');
    view.unmount();
  });

  it('TerminalPane renders honest unavailable empty state via t() when PTY session is absent', () => {
    const view = renderNode(
      <I18nProvider locale="en">
        <TerminalPane />
      </I18nProvider>,
    );

    expect(view.container.textContent).toContain('Terminal');
    expect(view.container.textContent).toContain('Unavailable');
    expect(view.container.textContent).not.toContain('PS > ');
    expect(view.container.textContent).not.toContain('Preview Mode');
    view.unmount();
  });
});
