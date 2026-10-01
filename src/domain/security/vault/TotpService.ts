import crypto from 'node:crypto';

export type TotpAlgorithm = 'sha1' | 'sha256' | 'sha512';

export interface TotpOptions {
  period?: number;
  digits?: number;
  algorithm?: TotpAlgorithm;
}

export interface TotpGenerationResult {
  token: string;
  expiresInSeconds: number;
  period: number;
  timestamp: number;
}

const BASE32_ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';

export function decodeBase32(encoded: string): Buffer {
  const cleaned = String(encoded || '')
    .toUpperCase()
    .replace(/=+$/, '')
    .replace(/[^A-Z2-7]/g, '');

  if (!cleaned) {
    return Buffer.alloc(0);
  }

  let bits = 0;
  let value = 0;
  const output: number[] = [];

  for (let i = 0; i < cleaned.length; i += 1) {
    const char = cleaned[i];
    const index = BASE32_ALPHABET.indexOf(char);
    if (index === -1) {
      continue;
    }

    value = (value << 5) | index;
    bits += 5;

    if (bits >= 8) {
      output.push((value >>> (bits - 8)) & 0xff);
      bits -= 8;
    }
  }

  return Buffer.from(output);
}

export class TotpService {
  private readonly defaultPeriod: number;
  private readonly defaultDigits: number;
  private readonly defaultAlgorithm: TotpAlgorithm;

  constructor(options: TotpOptions = {}) {
    this.defaultPeriod = Math.max(1, options.period ?? 30);
    this.defaultDigits = Math.max(6, Math.min(8, options.digits ?? 6));
    this.defaultAlgorithm = options.algorithm ?? 'sha1';
  }

  public generate(secret: string, timestampMs = Date.now(), options: TotpOptions = {}): TotpGenerationResult {
    const period = Math.max(1, options.period ?? this.defaultPeriod);
    const digits = Math.max(6, Math.min(8, options.digits ?? this.defaultDigits));
    const algorithm = options.algorithm ?? this.defaultAlgorithm;

    const key = decodeBase32(secret);
    if (key.length === 0) {
      throw new Error('Invalid Base32 secret for TOTP generation.');
    }

    const epochSeconds = Math.floor(timestampMs / 1000);
    const counter = Math.floor(epochSeconds / period);
    const expiresInSeconds = period - (epochSeconds % period);

    const token = this.computeToken(key, counter, digits, algorithm);

    return {
      token,
      expiresInSeconds,
      period,
      timestamp: timestampMs,
    };
  }

  public verify(
    secret: string,
    token: string,
    timestampMs = Date.now(),
    options: TotpOptions & { window?: number } = {},
  ): boolean {
    const cleanToken = String(token || '').trim();
    if (!cleanToken) {
      return false;
    }

    const period = Math.max(1, options.period ?? this.defaultPeriod);
    const digits = Math.max(6, Math.min(8, options.digits ?? this.defaultDigits));
    const algorithm = options.algorithm ?? this.defaultAlgorithm;
    const window = Math.max(0, options.window ?? 1);

    const key = decodeBase32(secret);
    if (key.length === 0) {
      return false;
    }

    const epochSeconds = Math.floor(timestampMs / 1000);
    const currentCounter = Math.floor(epochSeconds / period);

    for (let step = -window; step <= window; step += 1) {
      const counter = currentCounter + step;
      const candidate = this.computeToken(key, counter, digits, algorithm);
      if (crypto.timingSafeEqual(Buffer.from(candidate), Buffer.from(cleanToken))) {
        return true;
      }
    }

    return false;
  }

  private computeToken(key: Buffer, counter: number, digits: number, algorithm: TotpAlgorithm): string {
    const counterBuffer = Buffer.alloc(8);
    counterBuffer.writeBigUInt64BE(BigInt(counter), 0);

    const hmac = crypto.createHmac(algorithm, key).update(counterBuffer).digest();

    const offset = hmac[hmac.length - 1] & 0x0f;
    const binary =
      ((hmac[offset] & 0x7f) << 24) |
      ((hmac[offset + 1] & 0xff) << 16) |
      ((hmac[offset + 2] & 0xff) << 8) |
      (hmac[offset + 3] & 0xff);

    const modulus = 10 ** digits;
    const code = binary % modulus;

    return code.toString().padStart(digits, '0');
  }
}
