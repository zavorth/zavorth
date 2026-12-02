'use strict';

/**
 * CommonJS stand-in for `@exodus/bytes/encoding.js` and
 * `@exodus/bytes/encoding-lite.js`. Those packages are ESM-only, and Jest's
 * CommonJS runtime on Node versions without native `require(esm)` cannot load
 * them. jsdom only needs the WHATWG encoding helpers, which Node already
 * implements, so the shim delegates to the native primitives.
 */

const { TextDecoder, TextEncoder } = require('node:util');

let TextDecoderStream;
let TextEncoderStream;
try {
  ({ TextDecoderStream, TextEncoderStream } = require('node:stream/web'));
} catch {
  TextDecoderStream = undefined;
  TextEncoderStream = undefined;
}

function normalizeEncoding(label) {
  if (typeof label !== 'string') {
    return undefined;
  }
  const normalized = label.trim().toLowerCase();
  if (!normalized) {
    return undefined;
  }
  try {
    return new TextDecoder(normalized).encoding;
  } catch {
    return undefined;
  }
}

function labelToName(label) {
  return normalizeEncoding(label) ?? null;
}

function getBOMEncoding(bytes) {
  if (!bytes || bytes.length < 2) {
    return null;
  }
  if (bytes.length >= 3 && bytes[0] === 0xef && bytes[1] === 0xbb && bytes[2] === 0xbf) {
    return 'UTF-8';
  }
  if (bytes[0] === 0xfe && bytes[1] === 0xff) {
    return 'UTF-16BE';
  }
  if (bytes[0] === 0xff && bytes[1] === 0xfe) {
    return 'UTF-16LE';
  }
  return null;
}

function stripBOM(bytes, encoding) {
  if (!bytes || bytes.length === 0) {
    return bytes;
  }
  if (encoding === 'UTF-8' && bytes.length >= 3) {
    return bytes.subarray(3);
  }
  if ((encoding === 'UTF-16LE' || encoding === 'UTF-16BE') && bytes.length >= 2) {
    return bytes.subarray(2);
  }
  return bytes;
}

function legacyHookDecode(bytes, encoding) {
  const bom = getBOMEncoding(bytes);
  const effective = bom || labelToName(encoding) || 'windows-1252';
  return new TextDecoder(effective).decode(stripBOM(bytes, bom));
}

function isomorphicDecode(bytes) {
  return new TextDecoder().decode(bytes);
}

function isomorphicEncode(text) {
  return new TextEncoder().encode(String(text));
}

module.exports = {
  TextDecoder,
  TextEncoder,
  TextDecoderStream,
  TextEncoderStream,
  normalizeEncoding,
  getBOMEncoding,
  labelToName,
  legacyHookDecode,
  isomorphicDecode,
  isomorphicEncode,
};
