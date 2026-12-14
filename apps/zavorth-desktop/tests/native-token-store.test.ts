// @vitest-environment node
import { describe, expect, it, vi } from 'vitest';
import type { NativeTokenSet } from '../electron/bridge/gateway/NativeOAuth.js';
import {
  loadNativeTokenSet,
  persistNativeTokenSet,
  type NativeTokenStoreIo,
} from '../electron/bridge/gateway/NativeTokenStore.js';

const tokens: NativeTokenSet = {
  accessToken: 'at-1',
  refreshToken: 'rt-1',
  expiresAt: 4102444800,
  provider: 'portal',
  userId: 'u-1',
};

function fakeIo(overrides: Partial<NativeTokenStoreIo> = {}): NativeTokenStoreIo & { text: string } {
  const io = {
    text: '{}',
    encrypt: (plaintext: string) => ({ encoding: 'test', value: Buffer.from(plaintext, 'utf8').toString('base64') }),
    decrypt: (secret: { value?: string }) =>
      secret?.value ? Buffer.from(secret.value, 'base64').toString('utf8') : '',
    readStoreText: () => io.text,
    writeStoreText: (text: string) => {
      io.text = text;
    },
    rememberLog: vi.fn(),
    ...overrides,
  };
  return io;
}

describe('persist/load round trip', () => {
  it('stores encrypted camelCase sets per base URL and reloads them', () => {
    const io = fakeIo();
    persistNativeTokenSet('https://gw.example.com', tokens, io);
    expect(io.text).not.toContain('rt-1');
    expect(loadNativeTokenSet('https://gw.example.com', io)).toEqual(tokens);
    expect(loadNativeTokenSet('https://other.example.com', io)).toBeNull();
  });

  it('null encrypt is an authoritative failure and never overwrites good tokens', () => {
    const io = fakeIo();
    persistNativeTokenSet('https://gw.example.com', tokens, io);
    const before = io.text;
    const failing = fakeIo({ encrypt: () => null, readStoreText: () => before });
    expect(() => persistNativeTokenSet('https://gw.example.com', { ...tokens, accessToken: 'at-2' }, failing)).toThrow(
      'refusing to overwrite',
    );
  });

  it('null tokens drop only that gateway entry', () => {
    const io = fakeIo();
    persistNativeTokenSet('https://gw.example.com', tokens, io);
    persistNativeTokenSet('https://gw.example.com', null, io);
    expect(loadNativeTokenSet('https://gw.example.com', io)).toBeNull();
  });

  it('undecryptable entries read as absent but stay stored for retry', () => {
    const io = fakeIo();
    persistNativeTokenSet('https://user:pw@gw.example.com', tokens, io);
    const broken = fakeIo({ decrypt: () => '', readStoreText: () => io.text });
    expect(loadNativeTokenSet('https://user:pw@gw.example.com', broken)).toBeNull();
    const logged = String((broken.rememberLog as ReturnType<typeof vi.fn>).mock.calls[0]?.[0] ?? '');
    expect(logged).not.toContain('pw');
    expect(io.text).toContain('user:pw@gw.example.com');
  });

  it('mangled store files read as empty instead of throwing', () => {
    const io = fakeIo({ readStoreText: () => 'not json{' });
    expect(loadNativeTokenSet('https://gw.example.com', io)).toBeNull();
    const arrayIo = fakeIo({ readStoreText: () => '[]' });
    expect(loadNativeTokenSet('https://gw.example.com', arrayIo)).toBeNull();
  });
});
