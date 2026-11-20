// @vitest-environment jsdom
import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { I18nProvider } from '@zavorth/ui';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

import {
  fileTreeStore,
  openFilesStore,
  activeFileStore,
  workspaceDiffStore,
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

  it('ChangesPane renders honest empty state via t() when diff is null or empty', () => {
    const view = renderNode(
      <I18nProvider locale="en">
        <ChangesPane />
      </I18nProvider>,
    );

    expect(view.container.textContent).toContain('Working tree clean');
    expect(view.container.textContent).toContain('Zero uncommitted changes detected');
    expect(view.container.textContent).not.toContain('README.md');
    expect(view.container.textContent).not.toContain('styles.css');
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
