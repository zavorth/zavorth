import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createFindInPageController, type FindInPageResult } from '@zavorth/core';
import {
  captureFindScope,
  performScopedFind,
  releaseFindScope,
  resolveFindScope,
} from '../src/core/shell/scopedFind.js';
import { createScopedFindPort } from '../src/core/shell/scopedFindPort.js';

function renderScope(): void {
  document.body.innerHTML = `
    <p id="outside">alpha outside</p>
    <div id="scope" data-find-scope>
      <p>Alpha alpha</p>
      <script>alpha script</script>
      <div role="search">alpha search</div>
      <span>ALPHA <b>alpha</b></span>
    </div>
  `;
}

beforeEach(() => {
  renderScope();
});

afterEach(() => {
  releaseFindScope();
  document.body.innerHTML = '';
});

describe('scoped find', () => {
  it('searches only inside the marked surface and skips chrome', () => {
    const root = captureFindScope();
    expect(root?.id).toBe('scope');

    const result = performScopedFind(root!, 'alpha', { findNext: false, forward: true });
    expect(result).toEqual({ count: 4, activeOrdinal: 1 });
    expect(document.querySelector('#outside mark')).toBeNull();
    expect(root?.querySelectorAll('script mark')).toHaveLength(0);
    expect(root?.querySelectorAll('[role="search"] mark')).toHaveLength(0);
  });

  it('matches case-insensitively and keeps the original casing in the highlight', () => {
    const root = captureFindScope()!;
    performScopedFind(root, 'ALPHA', { findNext: false, forward: true });
    const active = document.querySelector('[data-zv-find-active]');
    expect(active?.textContent).toBe('Alpha');
  });

  it('steps forward and backward with wraparound', () => {
    const root = captureFindScope()!;
    performScopedFind(root, 'alpha', { findNext: false, forward: true });
    expect(performScopedFind(root, 'alpha', { findNext: true, forward: true }).activeOrdinal).toBe(2);
    expect(performScopedFind(root, 'alpha', { findNext: true, forward: false }).activeOrdinal).toBe(1);
    expect(performScopedFind(root, 'alpha', { findNext: true, forward: false }).activeOrdinal).toBe(4);
  });

  it('wraps every match in a text node and keeps searching sibling subtrees', () => {
    document.body.innerHTML =
      '<div data-find-scope><div>needle<span>needle</span>needle</div></div>';
    const root = captureFindScope()!;
    expect(performScopedFind(root, 'needle', { findNext: false, forward: true })).toEqual({
      count: 3,
      activeOrdinal: 1,
    });
  });

  it('falls back to the document body when no surface claims the scope', () => {
    document.body.innerHTML = '<p>alpha</p>';
    expect(resolveFindScope()).toBe(document.body);
    const root = captureFindScope();
    expect(root).toBe(document.body);
    expect(performScopedFind(root!, 'alpha', { findNext: false, forward: true }).count).toBe(1);
  });

  it('restores the original text and drops the scope marker on release', () => {
    const root = captureFindScope()!;
    const original = root.textContent;
    performScopedFind(root, 'alpha', { findNext: false, forward: true });
    releaseFindScope();

    expect(root.querySelectorAll('mark.zv-find-hit')).toHaveLength(0);
    expect(root.textContent).toBe(original);
    expect(root.hasAttribute('data-zv-find-root')).toBe(false);
  });

  it('re-wraps matches when React re-renders the transcript under an open query', async () => {
    const root = captureFindScope()!;
    performScopedFind(root, 'alpha', { findNext: false, forward: true });

    const paragraph = root.querySelector('p')!;
    paragraph.textContent = 'alpha alpha again';
    await new Promise((resolve) => setTimeout(resolve, 0));

    expect(root.querySelectorAll('mark.zv-find-hit')).toHaveLength(4);
    expect(document.querySelectorAll('[data-zv-find-active]')).toHaveLength(1);
  });

  it('stops repairing after release', async () => {
    const root = captureFindScope()!;
    performScopedFind(root, 'alpha', { findNext: false, forward: true });
    releaseFindScope();

    root.querySelector('p')!.textContent = 'alpha later';
    await new Promise((resolve) => setTimeout(resolve, 0));

    expect(root.querySelectorAll('mark.zv-find-hit')).toHaveLength(0);
  });
});

describe('scoped find port', () => {
  it('feeds the shared controller with synchronous scoped results', async () => {
    const results: FindInPageResult[] = [];
    const states: { ordinal: number; count: number }[] = [];
    let controller: ReturnType<typeof createFindInPageController>;
    const port = createScopedFindPort({
      onResult: (result) => {
        results.push(result);
        controller.applyResult(result);
      },
    });
    controller = createFindInPageController(port, {
      onStateChange: (state) => states.push({ ordinal: state.ordinal, count: state.count }),
    });

    await controller.setQuery('alpha');
    expect(states.at(-1)).toEqual({ ordinal: 1, count: 4 });
    expect(results[0]).toMatchObject({
      requestId: 1,
      activeMatchOrdinal: 1,
      matches: 4,
      finalUpdate: true,
    });

    await controller.next();
    expect(states.at(-1)).toEqual({ ordinal: 2, count: 4 });

    await controller.previous();
    expect(states.at(-1)).toEqual({ ordinal: 1, count: 4 });

    await controller.close();
    expect(document.querySelectorAll('mark.zv-find-hit')).toHaveLength(0);
  });
});
