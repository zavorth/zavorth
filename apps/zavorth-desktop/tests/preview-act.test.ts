import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  previewActRuntime,
  type PreviewActAction,
  type PreviewActHolder,
} from '../src/core/workspace/previewActEngine.js';
import { createPreviewActDriver } from '../src/core/workspace/previewActDriver.js';
import {
  handlePreviewActServerRequest,
  parsePreviewActAction,
} from '../src/core/workspace/previewActGateway.js';
import {
  registerPreviewActTarget,
  resetPreviewActTargets,
} from '../src/core/workspace/previewActTargets.js';

function rect(x: number, y: number, width = 80, height = 32): DOMRect {
  return {
    x,
    y,
    width,
    height,
    top: y,
    left: x,
    right: x + width,
    bottom: y + height,
    toJSON: () => ({}),
  } as DOMRect;
}

function stubRect(element: Element, value: DOMRect): void {
  element.getBoundingClientRect = () => value;
}

function button(id: string, label: string, x = 0, y = 0): HTMLButtonElement {
  const el = document.createElement('button');
  el.id = id;
  el.textContent = label;
  document.body.appendChild(el);
  stubRect(el, rect(x, y));
  return el;
}

afterEach(() => {
  document.body.innerHTML = '';
  resetPreviewActTargets();
});

describe('previewActRuntime', () => {
  it('inventories visible interactables under durable handles', () => {
    button('sign-in', 'Sign in');
    const input = document.createElement('input');
    input.setAttribute('placeholder', 'Email');
    document.body.appendChild(input);
    stubRect(input, rect(0, 40));

    const result = previewActRuntime(document, {}, { verb: 'elements' });

    expect(result.ok).toBe(true);
    expect(result.elements?.map((item) => item.handle)).toEqual([
      'button-sign-in',
      'textbox-email',
    ]);
    expect(result.elements?.[0]?.selector).toBe('#sign-in');
    expect(result.elements?.[1]?.value).toBe('');
  });

  it('answers later surveys with a delta and keeps handles stable across nodes', () => {
    const first = button('save', 'Save');
    const holder: PreviewActHolder = {};
    previewActRuntime(document, holder, { verb: 'elements' });

    first.remove();
    button('publish', 'Publish', 20, 20);
    const result = previewActRuntime(document, holder, { verb: 'elements' });

    expect(result.elements).toBeUndefined();
    expect(result.changes).toEqual([
      { handle: 'button-publish', kind: 'added', label: 'Publish' },
      { handle: 'button-save', kind: 'removed', label: 'Save' },
    ]);
  });

  it('resolves a handle to a screen point and reports stale nodes', () => {
    const save = button('save', 'Save', 12, 24);
    const holder: PreviewActHolder = {};
    previewActRuntime(document, holder, { verb: 'elements' });

    const target = previewActRuntime(document, holder, { verb: 'click', handle: 'button-save' });
    expect(target.target).toEqual({ handle: 'button-save', x: 24, y: 36 });

    save.remove();
    const stale = previewActRuntime(document, holder, { verb: 'click', handle: 'button-save' });
    expect(stale.ok).toBe(false);
    expect(stale.error).toBe('stale-handle');
  });

  it('reports a hidden handle as stale and a hidden selector as not-visible', () => {
    const hidden = button('ghost', 'Ghost');
    hidden.style.display = 'none';
    const holder: PreviewActHolder = {};
    previewActRuntime(document, holder, { verb: 'elements' });

    const byHandle = previewActRuntime(document, holder, { verb: 'click', handle: 'button-ghost' });
    expect(byHandle.ok).toBe(false);
    expect(byHandle.error).toBe('stale-handle');

    const bySelector = previewActRuntime(document, holder, { verb: 'click', selector: '#ghost' });
    expect(bySelector.ok).toBe(false);
    expect(bySelector.error).toBe('not-visible');
  });
});

describe('createPreviewActDriver', () => {
  function driverFor() {
    const holder: PreviewActHolder = {};
    const engine = {
      act: (action: PreviewActAction) => Promise.resolve(previewActRuntime(document, holder, action)),
    };
    const input = {
      mouseMove: vi.fn(),
      mouseClick: vi.fn(),
      insertText: vi.fn(),
      pressKey: vi.fn(),
      goBack: vi.fn(),
      goForward: vi.fn(),
      reload: vi.fn(),
    };
    const driver = createPreviewActDriver({ engine, input, sleep: () => Promise.resolve() });
    return { driver, input };
  }

  it('aims real input at the resolved point and returns the settled delta', async () => {
    button('go', 'Go', 40, 50);
    const { driver, input } = driverFor();

    const result = await driver.run({ verb: 'click', handle: 'button-go' });

    expect(input.mouseMove).toHaveBeenCalledWith(52, 62);
    expect(input.mouseClick).toHaveBeenCalledWith(52, 62);
    expect(result.ok).toBe(true);
    // The blind-retry inventory already named the button, so settling after
    // the click reports no structural change — which is the honest delta.
    expect(result.changes).toEqual([]);
  });

  it('focuses before typing and sends the text through the input port', async () => {
    const inputEl = document.createElement('input');
    inputEl.setAttribute('aria-label', 'Email');
    document.body.appendChild(inputEl);
    stubRect(inputEl, rect(10, 10));
    const { driver, input } = driverFor();

    await driver.run({ verb: 'type', handle: 'textbox-email', text: 'owner@zavorth.dev' });

    expect(input.mouseClick).toHaveBeenCalledWith(22, 22);
    expect(input.insertText).toHaveBeenCalledWith('owner@zavorth.dev');
  });

  it('routes history verbs to the pane and never to the guest page', async () => {
    const { driver, input } = driverFor();
    await driver.run({ verb: 'back' });
    await driver.run({ verb: 'reload' });
    expect(input.goBack).toHaveBeenCalledTimes(1);
    expect(input.reload).toHaveBeenCalledTimes(1);
  });
});

describe('preview.act gateway request', () => {
  it('parses aliases and scroll intent', () => {
    expect(parsePreviewActAction({ action: 'survey' })?.action.verb).toBe('elements');
    expect(parsePreviewActAction({ action: 'scroll', to: 'top' })?.action).toMatchObject({
      verb: 'scroll',
      deltaY: -100_000,
    });
    expect(parsePreviewActAction({ action: 'scroll', to: 'inbox-list', amount: 240 })?.action).toMatchObject({
      verb: 'scroll',
      handle: 'inbox-list',
      deltaY: 240,
    });
    expect(parsePreviewActAction({ action: 'dance' })).toBeNull();
  });

  it('refuses honestly when no preview pane is live', async () => {
    await expect(handlePreviewActServerRequest({ action: 'elements' })).resolves.toEqual({
      ok: false,
      error: 'no-live-preview',
    });
  });

  it('drives the registered pane and reports its result', async () => {
    const run = vi.fn(async () => ({ ok: true, page: { url: 'https://x.test', title: 'X' } }));
    registerPreviewActTarget({ id: 'pane-1', driver: { run } });

    const result = await handlePreviewActServerRequest({ action: 'click', ref: 'button-go' });

    expect(run).toHaveBeenCalledWith({ verb: 'click', handle: 'button-go' });
    expect(result.ok).toBe(true);
  });
});
