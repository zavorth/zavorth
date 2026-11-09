import { mkdtemp, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { describe, expect, it } from 'vitest'
import { buildLocalMediaResponse, mediaMimeFor, parseByteRange } from './media-range'

describe('Local Media HTTP Streaming & Range Negotiation', () => {
  it('parses standard open, bounded, and suffix HTTP byte ranges correctly', () => {
    expect(parseByteRange('bytes=0-99', 1000)).toEqual({ start: 0, end: 99 })
    expect(parseByteRange('bytes=500-', 1000)).toEqual({ start: 500, end: 999 })
    expect(parseByteRange('bytes=-100', 1000)).toEqual({ start: 900, end: 999 })
    expect(parseByteRange('bytes=990-5000', 1000)).toEqual({ start: 990, end: 999 })
  })

  it('rejects multi-range requests cleanly returning null for standard fallback', () => {
    expect(parseByteRange('bytes=0-99,500-599', 1000)).toBeNull()
  })

  it('correctly flags unsatisfiable byte queries when exceeding total file length', () => {
    expect(parseByteRange(null, 1000)).toBeNull()
    expect(parseByteRange('', 1000)).toBeNull()
    expect(parseByteRange('items=0-1', 1000)).toBeNull()
    expect(parseByteRange('bytes=1000-', 1000)).toBe('unsatisfiable')
    expect(parseByteRange('bytes=50-10', 1000)).toBe('unsatisfiable')
    expect(parseByteRange('bytes=0-', 0)).toBe('unsatisfiable')
  })

  it('resolves appropriate MIME content-type headers from file paths', () => {
    expect(mediaMimeFor('/media/video.MP4')).toBe('video/mp4')
    expect(mediaMimeFor('/audio/speech.mp3')).toBe('audio/mpeg')
    expect(mediaMimeFor('/files/binary.bin')).toBe('application/octet-stream')
  })

  it('serves full binary with Accept-Ranges headers when Range header is not provided', async () => {
    const sandboxDir = await mkdtemp(path.join(tmpdir(), 'zavorth-media-'))
    const targetFile = path.join(sandboxDir, 'recording.mp4')
    const fileBytes = Buffer.from(Array.from({ length: 1000 }, (_, i) => i % 256))

    await writeFile(targetFile, fileBytes)

    const response = await buildLocalMediaResponse(targetFile)
    expect(response.status).toBe(200)
    expect(response.headers.get('accept-ranges')).toBe('bytes')
    expect(response.headers.get('content-length')).toBe('1000')
    expect(response.headers.get('content-type')).toBe('video/mp4')

    const responseBuffer = Buffer.from(await response.arrayBuffer())
    expect(responseBuffer.equals(fileBytes)).toBe(true)
  })

  it('serves partial 206 content for valid Range request seeking', async () => {
    const sandboxDir = await mkdtemp(path.join(tmpdir(), 'zavorth-media-seeking-'))
    const targetFile = path.join(sandboxDir, 'sample.mp4')
    const fileBytes = Buffer.from(Array.from({ length: 1000 }, (_, i) => i % 256))

    await writeFile(targetFile, fileBytes)

    const partialResponse = await buildLocalMediaResponse(targetFile, { rangeHeader: 'bytes=100-199' })
    expect(partialResponse.status).toBe(206)
    expect(partialResponse.headers.get('content-range')).toBe('bytes 100-199/1000')
    expect(partialResponse.headers.get('content-length')).toBe('100')

    const sliceBuffer = Buffer.from(await partialResponse.arrayBuffer())
    expect(sliceBuffer.equals(fileBytes.subarray(100, 200))).toBe(true)
  })
})
