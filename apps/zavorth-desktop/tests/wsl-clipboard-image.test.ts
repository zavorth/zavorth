// @vitest-environment node
import { describe, expect, it, vi } from 'vitest';
import {
  decodeClipboardImageBase64,
  encodePowerShellCommand,
  isWslEnvironment,
  readWslWindowsClipboardImage,
} from '../electron/services/WslClipboardImage.js';

const PNG_BYTES = Buffer.concat([
  Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
  Buffer.from('fake-png-payload'),
]);

describe('isWslEnvironment', () => {
  it('detects microsoft/wsl kernels on linux only', () => {
    expect(isWslEnvironment('linux', '6.6.87.2-microsoft-standard-WSL2')).toBe(true);
    expect(isWslEnvironment('linux', '6.8.0-generic')).toBe(false);
    expect(isWslEnvironment('win32', '10.0.26200')).toBe(false);
  });
});

describe('decodeClipboardImageBase64', () => {
  it('accepts real PNG payloads and rejects garbage', () => {
    expect(decodeClipboardImageBase64(PNG_BYTES.toString('base64'))?.length).toBe(PNG_BYTES.length);
    expect(decodeClipboardImageBase64(Buffer.from('not a png at all').toString('base64'))).toBeNull();
    expect(decodeClipboardImageBase64('')).toBeNull();
    expect(decodeClipboardImageBase64('!!!not-base64!!!')).toBeNull();
  });
});

describe('encodePowerShellCommand', () => {
  it('round-trips through UTF-16LE base64', () => {
    const encoded = encodePowerShellCommand("$x = 'a;b'");
    expect(Buffer.from(encoded, 'base64').toString('utf16le')).toBe("$x = 'a;b'");
  });
});

describe('readWslWindowsClipboardImage', () => {
  it('returns decoded PNG bytes from the first working candidate', () => {
    const exec = vi.fn(() => PNG_BYTES.toString('base64'));
    const result = readWslWindowsClipboardImage({ exec: exec as never, candidates: ['powershell.exe'] });
    expect(result?.length).toBe(PNG_BYTES.length);
    expect(exec).toHaveBeenCalledWith(
      'powershell.exe',
      expect.arrayContaining(['-STA', '-EncodedCommand']),
      expect.objectContaining({ timeout: 8_000 }),
    );
  });

  it('empty stdout means no image: no fallback candidates are tried', () => {
    const exec = vi.fn(() => '');
    expect(readWslWindowsClipboardImage({ exec: exec as never, candidates: ['powershell.exe', '/mnt/c/ps.exe'] })).toBeNull();
    expect(exec).toHaveBeenCalledTimes(1);
  });

  it('falls through to the next candidate when a binary is missing', () => {
    const exec = vi
      .fn()
      .mockImplementationOnce(() => {
        throw new Error('ENOENT');
      })
      .mockImplementationOnce(() => PNG_BYTES.toString('base64'));
    const result = readWslWindowsClipboardImage({ exec: exec as never, candidates: ['powershell.exe', '/mnt/c/ps.exe'] });
    expect(result?.length).toBe(PNG_BYTES.length);
    expect(exec).toHaveBeenCalledTimes(2);
  });
});
