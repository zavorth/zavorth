import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

/**
 * The Ed25519 identity the desktop presents to the Gateway.
 *
 * The Gateway binds the scopes it grants to the device that signed the
 * handshake, so the identity is created once and kept for the lifetime of the
 * installation.
 */
export interface DesktopDeviceIdentity {
  readonly deviceId: string;
  readonly publicKeyPem: string;
  readonly privateKeyPem: string;
}

const ED25519_RAW_KEY_LENGTH = 32;
const ED25519_SPKI_PREFIX = Buffer.from('302a300506032b6570032100', 'hex');

function rawPublicKeyFromPem(publicKeyPem: string): Buffer {
  const der = crypto.createPublicKey(publicKeyPem).export({ type: 'spki', format: 'der' });
  if (
    der.length !== ED25519_SPKI_PREFIX.length + ED25519_RAW_KEY_LENGTH ||
    !der.subarray(0, ED25519_SPKI_PREFIX.length).equals(ED25519_SPKI_PREFIX)
  ) {
    throw new Error('device identity holds a non-canonical Ed25519 public key');
  }
  return der.subarray(ED25519_SPKI_PREFIX.length);
}

/** The Gateway derives the device id from the raw public key. */
export function deriveDeviceIdFromPublicKeyPem(publicKeyPem: string): string {
  return crypto.createHash('sha256').update(rawPublicKeyFromPem(publicKeyPem)).digest('hex');
}

/** The Gateway compares the raw public key, base64url encoded. */
export function publicKeyRawBase64UrlFromPem(publicKeyPem: string): string {
  return rawPublicKeyFromPem(publicKeyPem).toString('base64url');
}

/** The Gateway verifies the raw Ed25519 signature, base64url encoded. */
export function signDevicePayload(privateKeyPem: string, payload: string): string {
  const signature = crypto.sign(
    null,
    Buffer.from(payload, 'utf8'),
    crypto.createPrivateKey(privateKeyPem),
  );
  return signature.toString('base64url');
}

function createDeviceIdentity(): DesktopDeviceIdentity {
  const { publicKey, privateKey } = crypto.generateKeyPairSync('ed25519', {
    publicKeyEncoding: { type: 'spki', format: 'pem' },
    privateKeyEncoding: { type: 'pkcs8', format: 'pem' },
  });
  return {
    deviceId: deriveDeviceIdFromPublicKeyPem(publicKey),
    publicKeyPem: publicKey,
    privateKeyPem: privateKey,
  };
}

function isDeviceIdentity(value: unknown): value is DesktopDeviceIdentity {
  if (typeof value !== 'object' || value === null) {
    return false;
  }
  const record = value as Record<string, unknown>;
  return (
    typeof record.deviceId === 'string' &&
    typeof record.publicKeyPem === 'string' &&
    typeof record.privateKeyPem === 'string'
  );
}

/**
 * Loads the installed identity, creating it on first use.
 *
 * The file holds a private key, so it is written for the owner only.
 */
export function loadOrCreateDesktopDeviceIdentity(identityPath: string): DesktopDeviceIdentity {
  try {
    const parsed: unknown = JSON.parse(fs.readFileSync(identityPath, 'utf8'));
    if (isDeviceIdentity(parsed)) {
      return parsed;
    }
    throw new Error('device identity file does not hold a canonical identity');
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== 'ENOENT') {
      throw error;
    }
  }

  const identity = createDeviceIdentity();
  fs.mkdirSync(path.dirname(identityPath), { recursive: true });
  fs.writeFileSync(identityPath, JSON.stringify(identity, null, 2), {
    encoding: 'utf8',
    mode: 0o600,
  });
  return identity;
}
