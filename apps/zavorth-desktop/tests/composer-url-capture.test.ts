import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  formatComposerUrlToken,
  insertComposerToken,
  normalizeComposerUrl,
} from '../src/core/composer/composerUrl.js';
import {
  captureScreenAttachment,
  screenCaptureOutcome,
} from '../src/core/composer/captureScreenAttachment.js';
import { IPC_CHANNELS } from '../src/core/contracts/IpcContracts.js';

afterEach(() => {
  delete (window as { zavorthDesktop?: unknown }).zavorthDesktop;
  vi.restoreAllMocks();
});

describe('composer URL reference', () => {
  it('accepts only an absolute http(s) address', () => {
    expect(normalizeComposerUrl('  https://zavorth.dev/docs  ')).toBe('https://zavorth.dev/docs');
    expect(normalizeComposerUrl('HTTP://localhost:3000')).toBe('HTTP://localhost:3000');
    expect(normalizeComposerUrl('zavorth.dev')).toBeNull();
    expect(normalizeComposerUrl('ftp://zavorth.dev')).toBeNull();
    expect(normalizeComposerUrl('https://two words')).toBeNull();
    expect(normalizeComposerUrl('   ')).toBeNull();
  });

  it('inserts the token at the caret and replaces a selection', () => {
    const token = formatComposerUrlToken('https://zavorth.dev');
    expect(
      insertComposerToken({ value: 'read this page', selectionStart: 5, selectionEnd: 5 }, token),
    ).toEqual({ value: `read ${token}this page`, caret: 5 + token.length });

    expect(
      insertComposerToken({ value: 'read this page', selectionStart: 5, selectionEnd: 9 }, token),
    ).toEqual({ value: `read ${token} page`, caret: 5 + token.length });
  });

  it('appends when the caret is unknown and clamps a stale selection', () => {
    const token = '@url:https://zavorth.dev';
    expect(insertComposerToken({ value: 'draft', selectionStart: null, selectionEnd: null }, token)).toEqual({
      value: `draft${token}`,
      caret: 5 + token.length,
    });
    expect(insertComposerToken({ value: 'abc', selectionStart: 99, selectionEnd: 120 }, token)).toEqual({
      value: `abc${token}`,
      caret: 3 + token.length,
    });
  });
});

describe('OS screen capture attachment', () => {
  it('turns a host capture into an ordinary image attachment', () => {
    const outcome = screenCaptureOutcome(
      { ok: true, thumbnailDataUrl: 'data:image/png;base64,AAA', byteSize: 1234 },
      Date.UTC(2026, 11, 14, 12, 0, 0),
    );
    expect(outcome.ok).toBe(true);
    if (!outcome.ok) throw new Error('expected a capture');
    expect(outcome.attachment).toMatchObject({
      kind: 'image',
      mimeType: 'image/png',
      dataUrl: 'data:image/png;base64,AAA',
      url: 'data:image/png;base64,AAA',
      sizeBytes: 1234,
      origin: 'paste',
      name: 'Screenshot 2026-12-14T12-00-00-000Z.png',
    });
  });

  it('reports a disabled or empty capture honestly and collapses unknown errors', () => {
    expect(screenCaptureOutcome({ ok: false, errorCode: 'capture.disabled' })).toEqual({
      ok: false,
      errorKey: 'capture.disabled',
    });
    expect(screenCaptureOutcome({ ok: false, errorCode: 'capture.no_source' })).toEqual({
      ok: false,
      errorKey: 'capture.no_source',
    });
    expect(screenCaptureOutcome({ ok: false, errorCode: 'capture.failed' })).toEqual({
      ok: false,
      errorKey: 'capture.no_handler',
    });
    expect(screenCaptureOutcome({ ok: true })).toEqual({
      ok: false,
      errorKey: 'capture.no_handler',
    });
  });

  it('uses the existing host capture channel when Electron is present', async () => {
    const ipcInvoke = vi.fn().mockResolvedValue({
      ok: true,
      thumbnailDataUrl: 'data:image/png;base64,BBB',
      byteSize: 42,
    });
    (window as { zavorthDesktop?: unknown }).zavorthDesktop = { ipcInvoke };

    const outcome = await captureScreenAttachment(1000);
    expect(outcome.ok).toBe(true);
    expect(ipcInvoke).toHaveBeenCalledWith(IPC_CHANNELS.SYSTEM_CAPTURE_SCREEN, undefined);
  });

  it('fails closed when the host is absent or the channel throws', async () => {
    expect(await captureScreenAttachment()).toEqual({ ok: false, errorKey: 'capture.no_handler' });

    (window as { zavorthDesktop?: unknown }).zavorthDesktop = {
      ipcInvoke: vi.fn().mockRejectedValue(new Error('boom')),
    };
    expect(await captureScreenAttachment()).toEqual({ ok: false, errorKey: 'capture.no_handler' });
  });
});
