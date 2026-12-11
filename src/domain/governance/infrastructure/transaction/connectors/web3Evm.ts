import * as crypto from 'node:crypto';

/**
 * Minimal EVM transaction primitives built on node:crypto only.
 *
 * Keccak-256 (Ethereum's pre-standardization SHA-3 variant), secp256k1
 * signing with recovery id, RLP encoding, and EIP-1559 transaction
 * assembly. No wallet library is introduced; keys never leave this module
 * except as signatures over transaction hashes.
 */

// --- Keccak-256 -------------------------------------------------------------

const KECCAK_RC: readonly bigint[] = [
  0x0000000000000001n, 0x0000000000008082n, 0x800000000000808an, 0x8000000080008000n,
  0x000000000000808bn, 0x0000000080000001n, 0x8000000080008081n, 0x8000000000008009n,
  0x000000000000008an, 0x0000000000000088n, 0x0000000080008009n, 0x000000008000000an,
  0x000000008000808bn, 0x800000000000008bn, 0x8000000000008089n, 0x8000000000008003n,
  0x8000000000008002n, 0x8000000000000080n, 0x000000000000800an, 0x800000008000000an,
  0x8000000080008081n, 0x8000000000008080n, 0x0000000080000001n, 0x8000000080008008n,
];

const KECCAK_ROT = [
  1, 3, 6, 10, 15, 21, 28, 36, 45, 55, 2, 14,
  27, 41, 56, 8, 25, 43, 62, 18, 39, 61, 20, 44,
] as const;

const KECCAK_PILN = [
  10, 7, 11, 17, 18, 3, 5, 16, 8, 21, 24, 4,
  15, 23, 19, 13, 12, 2, 20, 14, 22, 9, 6, 1,
] as const;

const MASK_64 = (1n << 64n) - 1n;

function rotateLeft(value: bigint, shift: number): bigint {
  if (shift === 0) {
    return value;
  }
  const s = BigInt(shift);
  return ((value << s) | (value >> (64n - s))) & MASK_64;
}

function keccakF1600(state: bigint[]): void {
  for (let round = 0; round < 24; round += 1) {
    // Theta
    const c: bigint[] = new Array(5);
    for (let x = 0; x < 5; x += 1) {
      c[x] = state[x]! ^ state[x + 5]! ^ state[x + 10]! ^ state[x + 15]! ^ state[x + 20]!;
    }
    for (let x = 0; x < 5; x += 1) {
      const d = c[(x + 4) % 5]! ^ rotateLeft(c[(x + 1) % 5]!, 1);
      for (let y = 0; y < 25; y += 5) {
        state[y + x] = (state[y + x]! ^ d) & MASK_64;
      }
    }
    // Rho + Pi
    let last = state[1]!;
    for (let i = 0; i < 24; i += 1) {
      const j = KECCAK_PILN[i]!;
      const current = state[j]!;
      state[j] = rotateLeft(last, KECCAK_ROT[i]!);
      last = current;
    }
    // Chi (row snapshot required: reads must see pre-update lanes)
    for (let y = 0; y < 25; y += 5) {
      const row = [state[y]!, state[y + 1]!, state[y + 2]!, state[y + 3]!, state[y + 4]!];
      for (let x = 0; x < 5; x += 1) {
        state[y + x] = (row[x]! ^ (~row[(x + 1) % 5]! & row[(x + 2) % 5]!)) & MASK_64;
      }
    }
    // Iota
    state[0] = (state[0]! ^ KECCAK_RC[round]!) & MASK_64;
  }
}

/** Ethereum Keccak-256 (NOT FIPS SHA3-256). */
export function keccak256(data: Buffer): Buffer {
  const rate = 136; // (1600 - 2*256) / 8
  const state: bigint[] = new Array(25).fill(0n);

  // pad10*1 with Keccak delimited suffix 01 (byte 0x01 ... 0x80)
  const paddedLength = data.length + (rate - (data.length % rate));
  const padded = Buffer.alloc(paddedLength);
  data.copy(padded);
  padded[data.length] = 0x01;
  padded[paddedLength - 1] |= 0x80;

  for (let block = 0; block < paddedLength; block += rate) {
    for (let lane = 0; lane < rate / 8; lane += 1) {
      let value = 0n;
      for (let i = 7; i >= 0; i -= 1) {
        value = (value << 8n) | BigInt(padded[block + lane * 8 + i]!);
      }
      state[lane] = (state[lane]! ^ value) & MASK_64;
    }
    keccakF1600(state);
  }

  const out = Buffer.alloc(32);
  for (let lane = 0; lane < 4; lane += 1) {
    let value = state[lane]!;
    for (let i = 0; i < 8; i += 1) {
      out[lane * 8 + i] = Number(value & 0xffn);
      value >>= 8n;
    }
  }
  return out;
}

// --- secp256k1 --------------------------------------------------------------

const FIELD_P = 0xfffffffffffffffffffffffffffffffffffffffffffffffffffffffefffffc2fn;
const ORDER_N = 0xfffffffffffffffffffffffffffffffebaaedce6af48a03bbfd25e8cd0364141n;
const GX = 0x79be667ef9dcbbac55a06295ce870b07029bfcdb2dce28d959f2815b16f81798n;
const GY = 0x483ada7726a3c4655da4fbfc0e1108a8fd17b448a68554199c47d08ffb10d4b8n;

type Point = { readonly x: bigint; readonly y: bigint } | null;

function modPow(base: bigint, exponent: bigint, modulus: bigint): bigint {
  let result = 1n;
  let b = ((base % modulus) + modulus) % modulus;
  let e = exponent;
  while (e > 0n) {
    if (e & 1n) {
      result = (result * b) % modulus;
    }
    b = (b * b) % modulus;
    e >>= 1n;
  }
  return result;
}

function modInv(value: bigint, modulus: bigint): bigint {
  return modPow(value, modulus - 2n, modulus);
}

function pointAdd(a: Point, b: Point): Point {
  if (a === null) {
    return b;
  }
  if (b === null) {
    return a;
  }
  let slope: bigint;
  if (a.x === b.x) {
    if ((a.y + b.y) % FIELD_P === 0n) {
      return null;
    }
    slope = (3n * a.x * a.x * modInv(2n * a.y, FIELD_P)) % FIELD_P;
  } else {
    slope = (((b.y - a.y) % FIELD_P + FIELD_P) % FIELD_P) * modInv((b.x - a.x) % FIELD_P, FIELD_P) % FIELD_P;
  }
  const x = (((slope * slope - a.x - b.x) % FIELD_P) + FIELD_P) % FIELD_P;
  const y = (((slope * (a.x - x) - a.y) % FIELD_P) + FIELD_P) % FIELD_P;
  return { x, y };
}

function pointMul(scalar: bigint, point: Point): Point {
  let result: Point = null;
  let addend = point;
  let k = scalar;
  while (k > 0n) {
    if (k & 1n) {
      result = pointAdd(result, addend);
    }
    addend = pointAdd(addend, addend);
    k >>= 1n;
  }
  return result;
}

function publicKeyPoint(privateKey: Buffer): { x: bigint; y: bigint } {
  const d = BigInt('0x' + privateKey.toString('hex'));
  const point = pointMul(d, { x: GX, y: GY });
  if (point === null) {
    throw new Error('Invalid secp256k1 private key');
  }
  return point;
}

function bigintTo32(value: bigint): Buffer {
  return Buffer.from(value.toString(16).padStart(64, '0'), 'hex');
}

/** EVM address (0x + last 20 bytes of keccak256 of the uncompressed pubkey). */
export function deriveEvmAddress(privateKey: Buffer): string {
  if (privateKey.length !== 32) {
    throw new Error('EVM private key must be 32 bytes');
  }
  const point = publicKeyPoint(privateKey);
  const uncompressed = Buffer.concat([bigintTo32(point.x), bigintTo32(point.y)]);
  const hash = keccak256(uncompressed);
  return '0x' + hash.subarray(12).toString('hex');
}

export interface Eip1559Signature {
  readonly v: bigint;
  readonly r: bigint;
  readonly s: bigint;
}

export function signHash(hash: Buffer, privateKey: Buffer): Eip1559Signature {
  if (hash.length !== 32 || privateKey.length !== 32) {
    throw new Error('signHash requires a 32-byte hash and private key');
  }
  const expectedPublic = publicKeyPoint(privateKey);
  const d = BigInt('0x' + privateKey.toString('hex'));
  const z = BigInt('0x' + hash.toString('hex')) % ORDER_N;

  // Manual ECDSA over the caller-supplied digest. (crypto.sign with a null
  // algorithm hashes the input with SHA-256 for EC keys in Node, which would
  // silently sign a different digest than the transaction hash.)
  let r = 0n;
  let s = 0n;
  let noncePoint: Point = null;
  for (let attempt = 0; attempt < 64; attempt += 1) {
    const k = BigInt('0x' + crypto.randomBytes(32).toString('hex')) % ORDER_N;
    if (k === 0n) {
      continue;
    }
    noncePoint = pointMul(k, { x: GX, y: GY });
    if (noncePoint === null) {
      continue;
    }
    r = noncePoint.x % ORDER_N;
    if (r === 0n) {
      continue;
    }
    s = (modInv(k, ORDER_N) * ((z + r * d) % ORDER_N)) % ORDER_N;
    if (s !== 0n) {
      break;
    }
  }
  if (r === 0n || s === 0n || noncePoint === null) {
    throw new Error('Failed to produce ECDSA signature');
  }

  let flipped = false;
  if (s > ORDER_N / 2n) {
    s = ORDER_N - s;
    flipped = true;
  }

  for (let recId = 0; recId < 4; recId += 1) {
    const x = r + BigInt(recId >> 1) * ORDER_N;
    if (x >= FIELD_P) {
      continue;
    }
    const alpha = (modPow(x, 3n, FIELD_P) + 7n) % FIELD_P;
    let y = modPow(alpha, (FIELD_P + 1n) / 4n, FIELD_P);
    if (Number(y & 1n) !== (recId & 1)) {
      y = FIELD_P - y;
    }
    const rPoint: Point = { x, y };
    const sR = pointMul(s, rPoint);
    const zG = pointMul(z, { x: GX, y: GY });
    const diff = pointAdd(sR, zG === null ? null : { x: zG.x, y: (FIELD_P - zG.y) % FIELD_P });
    const q = pointMul(modInv(r, ORDER_N), diff);
    if (q !== null && q.x === expectedPublic.x && q.y === expectedPublic.y) {
      return { v: BigInt(recId ^ (flipped ? 1 : 0)), r, s };
    }
  }
  throw new Error('Failed to compute ECDSA recovery id');
}

// --- RLP --------------------------------------------------------------------

export type RlpItem = Buffer | bigint | number | readonly RlpItem[];

function encodeUint(value: bigint | number): Buffer {
  const v = BigInt(value);
  if (v < 0n) {
    throw new Error('RLP unsigned integers cannot be negative');
  }
  if (v === 0n) {
    return Buffer.alloc(0);
  }
  let hex = v.toString(16);
  if (hex.length % 2 === 1) {
    hex = '0' + hex;
  }
  return Buffer.from(hex, 'hex');
}

export function rlpEncode(item: RlpItem): Buffer {
  if (Array.isArray(item)) {
    const payload = Buffer.concat(item.map((child) => rlpEncode(child)));
    return concatLengthPrefixed(payload, 0xc0);
  }
  const bytes: Buffer = typeof item === 'number' || typeof item === 'bigint' ? encodeUint(item) : (item as Buffer);
  if (bytes.length === 1 && bytes[0]! < 0x80) {
    return Buffer.from(bytes);
  }
  return concatLengthPrefixed(bytes, 0x80);
}

function concatLengthPrefixed(payload: Buffer, offset: number): Buffer {
  if (payload.length <= 55) {
    return Buffer.concat([Buffer.from([offset + payload.length]), payload]);
  }
  const lengthBytes = encodeUint(BigInt(payload.length));
  return Buffer.concat([Buffer.from([offset + 55 + lengthBytes.length]), lengthBytes, payload]);
}

// --- EIP-1559 transactions ----------------------------------------------------

export interface Eip1559TxFields {
  readonly chainId: bigint;
  readonly nonce: bigint;
  readonly maxPriorityFeePerGas: bigint;
  readonly maxFeePerGas: bigint;
  readonly gasLimit: bigint;
  readonly to: Buffer;
  readonly value: bigint;
  readonly data: Buffer;
}

export function signEip1559Transaction(fields: Eip1559TxFields, privateKey: Buffer): Buffer {
  const unsigned: readonly RlpItem[] = [
    fields.chainId,
    fields.nonce,
    fields.maxPriorityFeePerGas,
    fields.maxFeePerGas,
    fields.gasLimit,
    fields.to,
    fields.value,
    fields.data,
    [],
  ];
  const sighash = keccak256(Buffer.concat([Buffer.from([0x02]), rlpEncode([...unsigned])]));
  const signature = signHash(sighash, privateKey);
  const signed: readonly RlpItem[] = [...unsigned, signature.v, signature.r, signature.s];
  return Buffer.concat([Buffer.from([0x02]), rlpEncode([...signed])]);
}

export function transactionHash(signedTx: Buffer): string {
  return '0x' + keccak256(signedTx).toString('hex');
}

/** ERC-20 transfer(address,uint256) calldata. */
export function erc20TransferData(recipient: string, amountBaseUnits: bigint): Buffer {
  const addressHex = recipient.replace(/^0x/, '').toLowerCase().padStart(64, '0');
  const amountHex = amountBaseUnits.toString(16).padStart(64, '0');
  return Buffer.from('a9059cbb' + addressHex + amountHex, 'hex');
}

/** Decimal amount (e.g. 10.5) to base units (e.g. 10500000n at 6 decimals) without float error. */
export function decimalToBaseUnits(amount: number, decimals: number): bigint {
  if (!Number.isFinite(amount) || amount <= 0) {
    throw new Error('Amount must be a positive finite number');
  }
  const [whole, fraction = ''] = String(amount).split('.');
  const paddedFraction = (fraction + '0'.repeat(decimals)).slice(0, decimals);
  const combined = (whole + paddedFraction).replace(/^0+(?=\d)/, '');
  return BigInt(combined || '0');
}
