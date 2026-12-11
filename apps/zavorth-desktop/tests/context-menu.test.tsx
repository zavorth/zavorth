// @vitest-environment jsdom
import React, { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { I18nProvider } from '@zavorth/ui';
import { AppContextMenu } from '@/presentation/shell/AppContextMenu';
import {
  $contextMenu,
  augmentSpellcheck,
  closeContextMenu,
  openDomContextMenu,
} from '@/core/context-menu/store';
import { resolveDomTarget } from '@/core/context-menu/target';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const roots: Root[] = [];
const clipboardWriteText = vi.fn(async () => undefined);
const clipboardReadText = vi.fn(async () => 'pasted-text');

function renderMenu(): HTMLElement {
  const container = document.createElement('div');
  document.body.appendChild(container);
  const root = createRoot(container);
  roots.push(root);
  act(() => {
    root.render(
      <I18nProvider locale="en">
        <AppContextMenu />
      </I18nProvider>,
    );
  });
  return container;
}

function menuButtonByLabel(container: HTMLElement, label: string): HTMLButtonElement | undefined {
  const els = [...container.querySelectorAll('button')];
  return els.find((b) => (b.textContent ?? '').includes(label)) as HTMLButtonElement | undefined;
}

function click(el: HTMLElement): void {
  act(() => {
    el.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }));
  });
}

beforeEach(() => {
  vi.clearAllMocks();
  closeContextMenu();
  Object.assign(navigator, {
    clipboard: { writeText: clipboardWriteText, readText: clipboardReadText },
  });
});

afterEach(() => {
  for (const root of roots.splice(0)) {
    act(() => root.unmount());
  }
  document.body.innerHTML = '';
  closeContextMenu();
});

describe('resolveDomTarget (legacy parity)', () => {
  it('resolves link, image and editable ownership from one click', () => {
    const doc = document.createElement('div');
    doc.innerHTML = '<a href="https://example.com/page"><img src="https://example.com/a.png" alt="" /></a>';
    document.body.appendChild(doc);
    const img = doc.querySelector('img')!;

    const target = resolveDomTarget(img);
    expect(target.linkUrl).toBe('https://example.com/page');
    expect(target.onImage).toBe(true);
    expect(target.imageUrl).toContain('a.png');
  });

  it('resolves text inputs as editables and ignores disabled ones', () => {
    const input = document.createElement('input');
    input.value = 'hello';
    document.body.appendChild(input);
    expect(resolveDomTarget(input).editable).toBe(input);

    const disabled = document.createElement('input');
    disabled.disabled = true;
    document.body.appendChild(disabled);
    expect(resolveDomTarget(disabled).editable).toBeNull();
  });
});

describe('context menu store', () => {
  it('opens, augments spellcheck only for editables, and closes', () => {
    const input = document.createElement('input');
    document.body.appendChild(input);
    openDomContextMenu(10, 20, resolveDomTarget(input));

    expect($contextMenu.get()?.kind).toBe('dom');
    augmentSpellcheck({ misspelledWord: 'teh', suggestions: ['the'] });
    const open = $contextMenu.get();
    expect(open?.kind).toBe('dom');
    if (open?.kind === 'dom') {
      expect(open.spellcheck?.misspelledWord).toBe('teh');
    }

    closeContextMenu();
    expect($contextMenu.get()).toBeNull();
    // Late spellcheck facts for a closed menu are ignored.
    augmentSpellcheck({ misspelledWord: 'teh', suggestions: ['the'] });
    expect($contextMenu.get()).toBeNull();
  });
});

describe('AppContextMenu (legacy parity)', () => {
  it('renders edit verbs for an editable target and copies the selection', async () => {
    const input = document.createElement('input');
    input.value = 'hello world';
    document.body.appendChild(input);
    input.setSelectionRange(0, 5);
    input.focus();

    const container = renderMenu();
    act(() => {
      openDomContextMenu(10, 20, resolveDomTarget(input));
    });

    expect(menuButtonByLabel(container, 'Cut')).toBeDefined();
    expect(menuButtonByLabel(container, 'Paste')).toBeDefined();
    expect(menuButtonByLabel(container, 'Select all')).toBeDefined();

    click(menuButtonByLabel(container, 'Copy')!);
    // Edit verbs close the menu first, then act on the next frame.
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 60));
    });
    expect(clipboardWriteText).toHaveBeenCalledWith('hello');
  });

  it('falls back to shell verbs for an empty target', async () => {
    const container = renderMenu();
    act(() => {
      openDomContextMenu(10, 20, resolveDomTarget(document.body));
    });

    expect(menuButtonByLabel(container, 'New Chat')).toBeDefined();
    expect(menuButtonByLabel(container, 'Command palette')).toBeDefined();
    expect(menuButtonByLabel(container, 'Open settings')).toBeDefined();
  });

  it('renders nothing while closed', () => {
    const container = renderMenu();
    expect(container.querySelector('[role="menu"]')).toBeNull();
  });
});
