/**
 * Encrypted-at-rest persistence seam for native OAuth tokens:
 * NativeTokenSet → JSON → encrypted blob → store file, and back on the
 * next launch. Electron-free: the caller injects the OS keychain
 * encrypt/decrypt pair and the store-file read/write.
 *
 * The load-bearing detail is the parser direction: disk holds the
 * normalized camelCase set, so reload goes through parseStoredTokenSet.
 * Crossing the two parsers made decrypted sets throw on every launch,
 * surfacing as "signed out after restart".
 */

import { parseStoredTokenSet, type NativeTokenSet } from './NativeOAuth.js';

/** One encrypted blob as written per gateway base URL. */
export interface StoredTokenSecret {
  encoding?: string;
  value?: string;
}

/**
 * The narrow set of side effects the caller owns. `encrypt` throwing (OS
 * keychain unavailable) must stay loud; a `null` return is the same
 * authoritative failure — persisting it would overwrite good tokens with
 * nothing. `decrypt` returns '' when the blob cannot be read.
 */
export interface NativeTokenStoreIo {
  encrypt: (plaintext: string) => StoredTokenSecret | null;
  decrypt: (secret: unknown) => string;
  readStoreText: () => string;
  writeStoreText: (text: string) => void;
  rememberLog?: (message: string) => void;
}

/**
 * baseUrl → encrypted payload. A missing/unreadable/mangled store reads as
 * empty rather than throwing. Arrays are rejected: assigning a property on
 * an array would be dropped by JSON.stringify on the way back out.
 */
function readStore(io: NativeTokenStoreIo): Record<string, unknown> {
  try {
    const parsed = JSON.parse(io.readStoreText()) as unknown;

    return parsed && typeof parsed === 'object' && !Array.isArray(parsed)
      ? (parsed as Record<string, unknown>)
      : {};
  } catch {
    return {};
  }
}

/**
 * A gateway URL safe to write into a log line: userinfo is dropped (a
 * configured gateway can carry `user:password@`), and an unparseable value
 * never falls back to echoing raw input.
 */
function redactGatewayUrl(baseUrl: string): string {
  try {
    const parsed = new URL(baseUrl);

    parsed.username = '';
    parsed.password = '';

    return `${parsed.protocol}//${parsed.host}${parsed.pathname}`;
  } catch {
    return '<invalid gateway URL>';
  }
}

/** Write (or, with `tokens === null`, drop) one gateway's token set, merging into the store. */
export function persistNativeTokenSet(baseUrl: string, tokens: NativeTokenSet | null, io: NativeTokenStoreIo): void {
  const store = readStore(io);

  if (tokens) {
    // Encrypt the whole set as one blob so the refresh token never lands in
    // plaintext. Deliberately outside any try: an unusable keychain is an
    // authoritative write failure and must surface to the caller.
    const secret = io.encrypt(JSON.stringify(tokens));

    if (!secret) {
      throw new Error('Secure token storage returned no encrypted payload; refusing to overwrite stored native tokens.');
    }

    store[baseUrl] = secret;
  } else {
    delete store[baseUrl];
  }

  try {
    io.writeStoreText(JSON.stringify(store));
  } catch (error) {
    const detail = error instanceof Error ? error.message : String(error);

    io.rememberLog?.(`[native-oauth] failed to persist tokens: ${detail}`);
  }
}

/**
 * Reconstruct a gateway's token set from its stored encrypted payload.
 * Returns null when nothing is stored, cannot be decrypted, or does not
 * parse — never a partially-populated set. An undecryptable entry is kept
 * for retry (a locked keychain must not cost the refresh token).
 */
export function loadNativeTokenSet(baseUrl: string, io: NativeTokenStoreIo): NativeTokenSet | null {
  const secret = readStore(io)[baseUrl];

  if (!secret) {
    return null;
  }

  try {
    const plaintext = io.decrypt(secret);

    if (!plaintext) {
      io.rememberLog?.(
        `[native-oauth] failed to decrypt stored tokens for ${redactGatewayUrl(baseUrl)}; keeping stored entry for retry`,
      );

      return null;
    }

    return parseStoredTokenSet(JSON.parse(plaintext) as unknown);
  } catch (error) {
    const detail = error instanceof Error ? error.message : String(error);

    io.rememberLog?.(`[native-oauth] failed to load stored tokens for ${redactGatewayUrl(baseUrl)}: ${detail}`);

    return null;
  }
}
