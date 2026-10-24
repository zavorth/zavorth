import { deflateSync, inflateSync } from 'fflate'

import { capitalize } from '@/lib/text'

export class BitWriter {
  private bits: number[] = []

  bit(v: 0 | 1 | boolean): void {
    this.bits.push(v ? 1 : 0)
  }

  uint(value: number, width: number): void {
    let current = value >>> 0
    for (let i = 0; i < width; i += 1) {
      this.bits.push(current & 1)
      current >>>= 1
    }
  }

  varint(value: number): void {
    let current = Math.max(0, Math.floor(value))

    do {
      const lowerGroup = current & 0x7f
      current = Math.floor(current / 128)
      this.bit(current > 0 ? 1 : 0)
      this.uint(lowerGroup, 7)
    } while (current > 0)
  }

  str(text: string): void {
    const encoded = new TextEncoder().encode(text)
    this.varint(encoded.length)
    for (const byte of encoded) {
      this.uint(byte, 8)
    }
  }

  bytes(): Uint8Array {
    const totalBytes = Math.ceil(this.bits.length / 8)
    const result = new Uint8Array(totalBytes)

    for (let i = 0; i < this.bits.length; i += 1) {
      if (this.bits[i]) {
        result[i >> 3]! |= 1 << (i & 7)
      }
    }

    return result
  }
}

export class BitReader {
  private cursor = 0

  constructor(private readonly buffer: Uint8Array) {}

  bit(): number {
    if (this.cursor >= this.buffer.length * 8) {
      throw new RangeError('loadout bitstream out of range')
    }

    const pos = this.cursor++
    return (this.buffer[pos >> 3]! >> (pos & 7)) & 1
  }

  uint(width: number): number {
    let result = 0
    for (let i = 0; i < width; i += 1) {
      result |= this.bit() << i
    }
    return result >>> 0
  }

  varint(): number {
    let accumulated = 0
    let bitShift = 0

    while (true) {
      const hasContinuation = this.bit()
      accumulated += this.uint(7) * 2 ** bitShift
      bitShift += 7

      if (!hasContinuation) {
        return accumulated
      }
    }
  }

  str(): string {
    const byteLength = this.varint()
    const rawBytes = new Uint8Array(byteLength)

    for (let i = 0; i < byteLength; i += 1) {
      rawBytes[i] = this.uint(8)
    }

    return new TextDecoder().decode(rawBytes)
  }
}

export class Dict {
  private readonly stringIndex = new Map<string, number>()
  readonly list: string[] = []

  id(text: string): number {
    const cached = this.stringIndex.get(text)
    if (cached !== undefined) {
      return cached
    }

    const assignedIndex = this.list.length
    this.stringIndex.set(text, assignedIndex)
    this.list.push(text)
    return assignedIndex
  }
}

export const idxOf = <T extends readonly string[]>(table: T, value: string): number => {
  const position = table.indexOf(value as T[number])
  return position < 0 ? 0 : position
}

export const indexBits = (count: number): number => (count <= 1 ? 1 : Math.ceil(Math.log2(count)))

function encodeBase64UrlSafe(bytes: Uint8Array): string {
  let asciiString = ''
  for (const b of bytes) {
    asciiString += String.fromCharCode(b)
  }
  return btoa(asciiString).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
}

function decodeBase64UrlSafe(urlSafeString: string): Uint8Array {
  const padded = urlSafeString.replace(/-/g, '+').replace(/_/g, '/')
  const decoded = atob(padded + '='.repeat((4 - (padded.length % 4)) % 4))
  const byteArray = new Uint8Array(decoded.length)

  for (let i = 0; i < decoded.length; i += 1) {
    byteArray[i] = decoded.charCodeAt(i)
  }

  return byteArray
}

function computeFnv1a16(data: Uint8Array): number {
  let hash = 0x811c9dc5
  for (const byte of data) {
    hash ^= byte
    hash = Math.imul(hash, 0x01000193)
  }
  return (hash >>> 0) & 0xffff
}

export class LoadoutError extends Error {}

export interface Loadout<T> {
  decode(code: string): T
  encode(value: T): string
}

export interface LoadoutSpec<T> {
  prefix: string
  version: number
  write: (w: BitWriter, value: T) => void
  read: (r: BitReader) => T
  noun?: string
  error?: new (message: string) => LoadoutError
}

const HEADER_SIZE_BYTES = 3

export function createLoadout<T>(spec: LoadoutSpec<T>): Loadout<T> {
  const CustomErrorClass = spec.error ?? LoadoutError
  const entityNoun = spec.noun ?? 'code'
  const CapitalizedNoun = capitalize(entityNoun)

  const encode = (data: T): string => {
    const bitWriter = new BitWriter()
    spec.write(bitWriter, data)

    const compressedPayload = deflateSync(bitWriter.bytes(), { level: 9 })

    const headerWriter = new BitWriter()
    headerWriter.uint(spec.version, 8)
    headerWriter.uint(computeFnv1a16(compressedPayload), 16)
    const headerBytes = headerWriter.bytes()

    const finalFramedPayload = new Uint8Array(headerBytes.length + compressedPayload.length)
    finalFramedPayload.set(headerBytes, 0)
    finalFramedPayload.set(compressedPayload, headerBytes.length)

    return spec.prefix + encodeBase64UrlSafe(finalFramedPayload)
  }

  const decode = (codeString: string): T => {
    const trimmedInput = codeString.replace(/\s+/g, '')
    const base64Segment = trimmedInput.startsWith(spec.prefix)
      ? trimmedInput.slice(spec.prefix.length)
      : trimmedInput

    if (!base64Segment) {
      throw new CustomErrorClass(`Invalid ${entityNoun} payload.`)
    }

    let payloadBytes: Uint8Array

    try {
      payloadBytes = decodeBase64UrlSafe(base64Segment)
    } catch {
      throw new CustomErrorClass(`Invalid ${entityNoun} encoding.`)
    }

    if (payloadBytes.length <= HEADER_SIZE_BYTES) {
      throw new CustomErrorClass(`${CapitalizedNoun} payload is too short.`)
    }

    const headerReader = new BitReader(payloadBytes.subarray(0, HEADER_SIZE_BYTES))
    const embeddedVersion = headerReader.uint(8)
    const storedChecksum = headerReader.uint(16)

    if (embeddedVersion !== spec.version) {
      throw new CustomErrorClass(
        `${CapitalizedNoun} version mismatch: received ${embeddedVersion}, expected ${spec.version}.`
      )
    }

    const bodySegment = payloadBytes.subarray(HEADER_SIZE_BYTES)

    if (computeFnv1a16(bodySegment) !== storedChecksum) {
      throw new CustomErrorClass(`${CapitalizedNoun} integrity failure: checksum mismatch.`)
    }

    try {
      const decompressedBody = inflateSync(bodySegment)
      return spec.read(new BitReader(decompressedBody))
    } catch (err) {
      const errorMsg = err instanceof Error ? err.message : 'decompression failed'
      throw new CustomErrorClass(`${CapitalizedNoun} malformed data: ${errorMsg}`)
    }
  }

  return { decode, encode }
}
