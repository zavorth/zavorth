import { deflateSync, inflateSync } from 'fflate'
import { capitalize } from '@/lib/text'

export class BitWriter {
  private bitStream: number[] = []

  bit(value: 0 | 1 | boolean): void {
    this.bitStream.push(value ? 1 : 0)
  }

  uint(numericValue: number, bitWidth: number): void {
    let shifted = numericValue >>> 0
    for (let i = 0; i < bitWidth; i++) {
      this.bitStream.push(shifted & 1)
      shifted >>>= 1
    }
  }

  varint(numericValue: number): void {
    let remainder = Math.max(0, Math.floor(numericValue))
    do {
      const chunk = remainder & 0x7f
      remainder = Math.floor(remainder / 128)
      this.bit(remainder > 0 ? 1 : 0)
      this.uint(chunk, 7)
    } while (remainder > 0)
  }

  str(text: string): void {
    const encoded = new TextEncoder().encode(text)
    this.varint(encoded.length)
    for (const byte of encoded) {
      this.uint(byte, 8)
    }
  }

  bytes(): Uint8Array {
    const totalBytes = Math.ceil(this.bitStream.length / 8)
    const result = new Uint8Array(totalBytes)

    for (let i = 0; i < this.bitStream.length; i++) {
      if (this.bitStream[i]) {
        result[i >> 3]! |= 1 << (i & 7)
      }
    }

    return result
  }
}

export class BitReader {
  private bitCursor = 0

  constructor(private readonly dataBuffer: Uint8Array) {}

  bit(): number {
    if (this.bitCursor >= this.dataBuffer.length * 8) {
      throw new RangeError('loadout truncated')
    }

    const currentBit = this.bitCursor++
    return (this.dataBuffer[currentBit >> 3]! >> (currentBit & 7)) & 1
  }

  uint(bitWidth: number): number {
    let result = 0
    for (let i = 0; i < bitWidth; i++) {
      result |= this.bit() << i
    }
    return result >>> 0
  }

  varint(): number {
    let accumulated = 0
    let bitShift = 0

    for (;;) {
      const hasContinuation = this.bit()
      accumulated += this.uint(7) * 2 ** bitShift
      bitShift += 7
      if (!hasContinuation) {
        return accumulated
      }
    }
  }

  str(): string {
    const stringLength = this.varint()
    const rawBytes = new Uint8Array(stringLength)

    for (let i = 0; i < stringLength; i++) {
      rawBytes[i] = this.uint(8)
    }

    return new TextDecoder().decode(rawBytes)
  }
}

export class Dict {
  private readonly stringToIdMap = new Map<string, number>()
  readonly list: string[] = []

  id(stringEntry: string): number {
    const existingId = this.stringToIdMap.get(stringEntry)
    if (existingId !== undefined) {
      return existingId
    }

    const assignedId = this.list.length
    this.stringToIdMap.set(stringEntry, assignedId)
    this.list.push(stringEntry)

    return assignedId
  }
}

export const idxOf = <TTable extends readonly string[]>(lookupTable: TTable, targetValue: string): number => {
  const matchIndex = lookupTable.indexOf(targetValue as TTable[number])
  return matchIndex < 0 ? 0 : matchIndex
}

export const indexBits = (entryCount: number): number =>
  entryCount <= 1 ? 1 : Math.ceil(Math.log2(entryCount))

function serializeToBase64Url(buffer: Uint8Array): string {
  let asciiString = ''
  for (const byte of buffer) {
    asciiString += String.fromCharCode(byte)
  }
  return btoa(asciiString).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
}

function deserializeFromBase64Url(base64String: string): Uint8Array {
  const normalized = base64String.replace(/-/g, '+').replace(/_/g, '/')
  const paddingLength = (4 - (normalized.length % 4)) % 4
  const decodedBinary = atob(normalized + '='.repeat(paddingLength))
  const byteArray = new Uint8Array(decodedBinary.length)

  for (let idx = 0; idx < decodedBinary.length; idx++) {
    byteArray[idx] = decodedBinary.charCodeAt(idx)
  }

  return byteArray
}

function computeFnv1aChecksum16(buffer: Uint8Array): number {
  let hash = 0x811c9dc5
  for (const byte of buffer) {
    hash ^= byte
    hash = Math.imul(hash, 0x01000193)
  }
  return (hash >>> 0) & 0xffff
}

export class LoadoutError extends Error {}

export interface Loadout<TValue> {
  decode(serializedCode: string): TValue
  encode(domainValue: TValue): string
}

export interface LoadoutSpec<TValue> {
  prefix: string
  version: number
  write: (writer: BitWriter, value: TValue) => void
  read: (reader: BitReader) => TValue
  noun?: string
  error?: new (message: string) => LoadoutError
}

const HEADER_ENCODING_SIZE = 3

export function createLoadout<TValue>(specification: LoadoutSpec<TValue>): Loadout<TValue> {
  const ErrorClass = specification.error ?? LoadoutError
  const termNoun = specification.noun ?? 'code'
  const CapitalizedNoun = capitalize(termNoun)

  const encode = (valueToEncode: TValue): string => {
    const bodyWriter = new BitWriter()
    specification.write(bodyWriter, valueToEncode)
    const compressedPayload = deflateSync(bodyWriter.bytes(), { level: 9 })

    const headerWriter = new BitWriter()
    headerWriter.uint(specification.version, 8)
    headerWriter.uint(computeFnv1aChecksum16(compressedPayload), 16)
    const headerBytes = headerWriter.bytes()

    const fullBuffer = new Uint8Array(headerBytes.length + compressedPayload.length)
    fullBuffer.set(headerBytes, 0)
    fullBuffer.set(compressedPayload, headerBytes.length)

    return specification.prefix + serializeToBase64Url(fullBuffer)
  }

  const decode = (incomingCode: string): TValue => {
    const sanitized = incomingCode.replace(/\s+/g, '')
    const payloadPart = sanitized.startsWith(specification.prefix)
      ? sanitized.slice(specification.prefix.length)
      : sanitized

    if (!payloadPart) {
      throw new ErrorClass(`That doesn't look like a ${termNoun}.`)
    }

    let parsedBytes: Uint8Array
    try {
      parsedBytes = deserializeFromBase64Url(payloadPart)
    } catch {
      throw new ErrorClass(`That doesn't look like a ${termNoun}.`)
    }

    if (parsedBytes.length <= HEADER_ENCODING_SIZE) {
      throw new ErrorClass(`${CapitalizedNoun} is too short to be valid.`)
    }

    const headerReader = new BitReader(parsedBytes.subarray(0, HEADER_ENCODING_SIZE))
    const streamVersion = headerReader.uint(8)
    const expectedChecksum = headerReader.uint(16)

    if (streamVersion !== specification.version) {
      throw new ErrorClass(
        `${CapitalizedNoun} is version ${streamVersion}; this build reads version ${specification.version}.`
      )
    }

    const bodySlice = parsedBytes.subarray(HEADER_ENCODING_SIZE)
    if (computeFnv1aChecksum16(bodySlice) !== expectedChecksum) {
      throw new ErrorClass(`${CapitalizedNoun} looks corrupted (checksum mismatch).`)
    }

    try {
      const decompressed = inflateSync(bodySlice)
      return specification.read(new BitReader(decompressed))
    } catch (err) {
      throw new ErrorClass(
        err instanceof Error
          ? `${CapitalizedNoun} is malformed: ${err.message}`
          : `${CapitalizedNoun} is malformed.`
      )
    }
  }

  return { decode, encode }
}
