/**
 * CommonJS stand-in for `jose` used by the Jest configuration.
 *
 * The ai-gateway app is ESM-only and imports `jose` for HS256 session tokens.
 * Jest resolves it through `moduleNameMapper` to this file, so the mapping needs
 * a real implementation rather than a stub: a test that signs a token and then
 * verifies it must observe the same properties production does — an
 * unrecognised algorithm, a tampered signature, and an elapsed expiry all fail.
 *
 * Only the surface the runtime uses is implemented.
 */

const crypto = require('node:crypto');

function base64UrlEncodeJson(value) {
  return Buffer.from(JSON.stringify(value), 'utf8').toString('base64url');
}

function base64UrlDecodeJson(value) {
  return Buffer.from(String(value), 'base64url').toString('utf8');
}

function toKey(secret) {
  return typeof secret === 'string' ? Buffer.from(secret, 'utf8') : Buffer.from(secret);
}

function signatureFor(data, secret) {
  return crypto.createHmac('sha256', toKey(secret)).update(data).digest('base64url');
}

function signaturesMatch(candidate, expected) {
  const a = Buffer.from(String(candidate), 'utf8');
  const b = Buffer.from(String(expected), 'utf8');
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

function parseExpiration(input) {
  if (typeof input === 'number') return input;
  if (typeof input !== 'string') return null;
  const match = /^(\d+)\s*(s|m|h|d)$/.exec(input.trim());
  if (!match) return null;
  const magnitude = Number(match[1]);
  const unit = match[2];
  const seconds = unit === 's' ? magnitude : unit === 'm' ? magnitude * 60 : unit === 'h' ? magnitude * 3600 : magnitude * 86400;
  return Math.floor(Date.now() / 1000) + seconds;
}

class SignJWT {
  constructor(payload = {}) {
    this.payload = payload;
    this.header = { alg: 'HS256', typ: 'JWT' };
    this.claims = {};
  }

  setProtectedHeader(header) {
    this.header = { ...this.header, ...header };
    return this;
  }

  setIssuedAt() {
    this.claims.iat = Math.floor(Date.now() / 1000);
    return this;
  }

  setSubject(subject) {
    this.claims.sub = subject;
    return this;
  }

  setExpirationTime(input) {
    this.claims.exp = parseExpiration(input);
    return this;
  }

  async sign(secret) {
    const header = base64UrlEncodeJson(this.header);
    const body = base64UrlEncodeJson({ ...this.payload, ...this.claims });
    const data = `${header}.${body}`;
    return `${data}.${signatureFor(data, secret)}`;
  }
}

async function jwtVerify(token, secret, options = {}) {
  const parts = String(token || '').split('.');
  if (parts.length !== 3) {
    throw new Error('Invalid JWT: expected three segments.');
  }

  const [encodedHeader, encodedPayload, presentedSignature] = parts;
  const header = JSON.parse(base64UrlDecodeJson(encodedHeader));
  const allowed = options.algorithms || ['HS256'];
  if (!allowed.includes(header.alg)) {
    throw new Error(`Unsupported JWT algorithm: ${header.alg}`);
  }

  if (!signaturesMatch(presentedSignature, signatureFor(`${encodedHeader}.${encodedPayload}`, secret))) {
    throw new Error('Invalid JWT signature.');
  }

  const payload = JSON.parse(base64UrlDecodeJson(encodedPayload));
  if (typeof payload.exp === 'number' && payload.exp * 1000 <= Date.now()) {
    throw new Error('JWT has expired.');
  }

  return { payload, protectedHeader: header };
}

function decodeJwt(token) {
  const parts = String(token || '').split('.');
  if (parts.length !== 3) {
    throw new Error('Invalid JWT: expected three segments.');
  }
  return JSON.parse(base64UrlDecodeJson(parts[1]));
}

module.exports = { SignJWT, jwtVerify, decodeJwt };