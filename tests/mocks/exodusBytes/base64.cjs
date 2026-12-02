'use strict';

/**
 * CommonJS stand-in for `@exodus/bytes/base64.js`, which is ESM-only. jsdom
 * uses these helpers for data: URL and file reader conversions; Node's Buffer
 * implements the same base64 semantics for the bytes jsdom passes in.
 */

function toBase64(bytes) {
  return Buffer.from(bytes.buffer, bytes.byteOffset, bytes.byteLength).toString('base64');
}

function fromBase64(text) {
  return new Uint8Array(Buffer.from(String(text), 'base64'));
}

module.exports = { toBase64, fromBase64 };
