import { afterEach, describe, expect, it } from 'vitest';
import {
  DRAG_GHOST_OFFSET_X_PX,
  DRAG_GHOST_OFFSET_Y_PX,
  createComposerDragGhost,
  describeComposerDragGhost,
  type ComposerDragPayload,
} from '../src/core/composer/dragGhost.js';

function payload(
  types: readonly string[],
  data: Readonly<Record<string, string>> = {},
  items: readonly { readonly kind: string }[] = [],
): ComposerDragPayload {
  return { types, items, getData: (format) => data[format] ?? '' };
}

afterEach(() => {
  document.body.innerHTML = '';
});

describe('drag payload descriptor', () => {
  it('reads a file drag as an attachment count', () => {
    expect(
      describeComposerDragGhost(payload(['Files'], {}, [{ kind: 'file' }, { kind: 'file' }])),
    ).toEqual({ kind: 'files', fileCount: 2 });
    expect(describeComposerDragGhost(payload(['Files']))).toEqual({ kind: 'files', fileCount: 0 });
  });

  it('prefers files over text so a mixed payload reads as an attachment', () => {
    expect(
      describeComposerDragGhost(
        payload(['Files', 'text/plain'], { 'text/plain': 'dragged text' }, [{ kind: 'file' }]),
      ),
    ).toEqual({ kind: 'files', fileCount: 1 });
  });

  it('names a web address by its host, ignoring the first uri-list entry detail', () => {
    expect(
      describeComposerDragGhost(
        payload(['text/uri-list'], { 'text/uri-list': 'https://zavorth.dev/docs#intro' }),
      ),
    ).toEqual({ kind: 'url', host: 'zavorth.dev' });
    expect(
      describeComposerDragGhost(
        payload(['text/uri-list'], { 'text/uri-list': 'not a url' }),
      ),
    ).toBeNull();
  });

  it('collapses whitespace and bounds a text snippet', () => {
    expect(
      describeComposerDragGhost(
        payload(['text/plain'], { 'text/plain': '  fix\n\n the   header  ' }),
      ),
    ).toEqual({ kind: 'text', snippet: 'fix the header' });

    const long = describeComposerDragGhost(
      payload(['text/plain'], { 'text/plain': 'a'.repeat(120) }),
    );
    expect(long?.kind).toBe('text');
    if (long?.kind !== 'text') throw new Error('expected a text descriptor');
    expect(long.snippet).toHaveLength(48);
    expect(long.snippet.endsWith('…')).toBe(true);
  });

  it('rejects empty text and payload types the composer cannot take', () => {
    expect(describeComposerDragGhost(payload(['text/plain'], { 'text/plain': '   ' }))).toBeNull();
    expect(describeComposerDragGhost(payload(['application/x-custom']))).toBeNull();
  });
});

describe('drag ghost chip', () => {
  it('attaches one chip with the label and never steals pointer events', () => {
    createComposerDragGhost('Attach Files');
    const chip = document.querySelector<HTMLElement>('[data-testid="composer-drag-ghost"]');
    expect(chip).not.toBeNull();
    expect(chip?.textContent).toBe('Attach Files');
    expect(chip?.className).toContain('pointer-events-none');
    expect(chip?.getAttribute('aria-hidden')).toBe('true');
  });

  it('follows the cursor with the fixed offset', () => {
    const ghost = createComposerDragGhost('zavorth.dev');
    ghost.moveTo(100, 40);
    const chip = document.querySelector<HTMLElement>('[data-testid="composer-drag-ghost"]');
    expect(chip?.style.transform).toBe(
      `translate3d(${100 + DRAG_GHOST_OFFSET_X_PX}px, ${40 + DRAG_GHOST_OFFSET_Y_PX}px, 0)`,
    );
  });

  it('removes the chip on destroy and tolerates a second destroy', () => {
    const ghost = createComposerDragGhost('Attach Files');
    ghost.destroy();
    expect(document.querySelector('[data-testid="composer-drag-ghost"]')).toBeNull();
    expect(() => ghost.destroy()).not.toThrow();
  });
});
