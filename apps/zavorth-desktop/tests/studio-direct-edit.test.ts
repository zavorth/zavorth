// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { applyStudioDirectEdit } from '../src/core/studio/StudioDirectEdit';

function parse(html: string): Document {
  return new DOMParser().parseFromString(html, 'text/html');
}

describe('applyStudioDirectEdit', () => {
  it('edits the element identified by data-zv-id even when the text appears twice', () => {
    const html = '<!doctype html><html lang="en"><body><p data-zv-id="a">Same</p><p data-zv-id="b">Same</p></body></html>';

    const result = applyStudioDirectEdit(html, {
      elementId: 'b',
      selector: 'body > p:nth-of-type(1)',
      previousText: 'Same',
      newText: 'Changed',
    });

    expect(result.ok).toBe(true);
    if (!result.ok) return;
    const parsed = parse(result.html);
    expect(parsed.querySelector('[data-zv-id="a"]')?.textContent).toBe('Same');
    expect(parsed.querySelector('[data-zv-id="b"]')?.textContent).toBe('Changed');
  });

  it('falls back to the generated selector when no data-zv-id is present', () => {
    const html = '<html lang="en"><body><p>First</p><p>Second</p></body></html>';

    const result = applyStudioDirectEdit(html, {
      elementId: null,
      selector: 'body > p:nth-of-type(2)',
      previousText: 'Second',
      newText: 'Edited',
    });

    expect(result.ok).toBe(true);
    if (!result.ok) return;
    const parsed = parse(result.html);
    expect(parsed.querySelectorAll('p')[0]?.textContent).toBe('First');
    expect(parsed.querySelectorAll('p')[1]?.textContent).toBe('Edited');
  });

  it('refuses a target that no longer carries the text the operator saw', () => {
    const result = applyStudioDirectEdit('<html lang="en"><body><p>Different</p></body></html>', {
      elementId: null,
      selector: 'p',
      previousText: 'Same',
      newText: 'Edited',
    });

    expect(result).toEqual({ ok: false, reason: 'target-stale' });
  });

  it('refuses a missing or invalid target instead of throwing', () => {
    const missing = applyStudioDirectEdit('<html lang="en"><body><p>Text</p></body></html>', {
      elementId: null,
      selector: '.missing',
      previousText: 'Text',
      newText: 'Edited',
    });
    const invalid = applyStudioDirectEdit('<html lang="en"><body><p>Text</p></body></html>', {
      elementId: null,
      selector: '[',
      previousText: 'Text',
      newText: 'Edited',
    });

    expect(missing).toEqual({ ok: false, reason: 'target-missing' });
    expect(invalid).toEqual({ ok: false, reason: 'target-missing' });
  });

  it('preserves the doctype and the untouched document', () => {
    const html = '<!doctype html><html lang="en"><head><title>Saved</title></head><body><h1>Title</h1><p>Body</p></body></html>';

    const result = applyStudioDirectEdit(html, {
      elementId: null,
      selector: 'h1',
      previousText: 'Title',
      newText: 'Edited title',
    });

    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.html.startsWith('<!doctype html>')).toBe(true);
    const parsed = parse(result.html);
    expect(parsed.querySelector('title')?.textContent).toBe('Saved');
    expect(parsed.querySelector('h1')?.textContent).toBe('Edited title');
    expect(parsed.querySelector('p')?.textContent).toBe('Body');
  });
});
