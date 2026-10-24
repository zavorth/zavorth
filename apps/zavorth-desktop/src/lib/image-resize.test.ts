/**
 * Test suite: ImageResize
 * Sovereign Zavorth Desktop Verification Contract
 */
import { afterEach, describe, expect, it, vi } from 'vitest'

import { downscaleDataUrlForPreview } from './image-resize'

const TINY_PNG_B64 = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+GkZcAAAAASUVORK5CYII='

const TINY_PNG_DATA_URL = `data:image/png;base64,${TINY_PNG_B64}`

const FALLBACK_PLACEHOLDER =
  'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+GkZcAAAAASUVORK5CYII='

describe('downscaleDataUrlForPreview', () => {
  afterEach(() => {
    vi.restoreAllMocks()
    vi.unstubAllGlobals()
  })

  describe('without createImageBitmap (jsdom default)', () => {
    it('fails closed when createImageBitmap is unavailable', async () => {
      await expect(downscaleDataUrlForPreview('data:image/png;base64,ZmFrZQ==')).resolves.toBe(FALLBACK_PLACEHOLDER)
    })

    it('retains an external source when resize APIs are unavailable', async () => {
      await expect(downscaleDataUrlForPreview('not-a-data-url')).resolves.toBe('not-a-data-url')
    })

    it('retains a non-image data URL when resize APIs are unavailable', async () => {
      await expect(downscaleDataUrlForPreview('data:text/plain')).resolves.toBe('data:text/plain')
    })
  })

  describe('with mocked createImageBitmap + OffscreenCanvas', () => {
    function setupMocks(bitmapWidth: number, bitmapHeight: number) {
      let activeBitmaps = 0
      let maxActiveBitmaps = 0

      const close = vi.fn(() => {
        activeBitmaps -= 1
      })

      const drawImage = vi.fn()
      const convertToBlob = vi.fn(async () => new Blob(['x'], { type: 'image/png' }))
      const canvasSizes: [number, number][] = []

      const bitmap = { width: bitmapWidth, height: bitmapHeight, close }
      const ctx = { drawImage }

      class MockOffscreenCanvas {
        getContext = vi.fn(() => ctx)
        convertToBlob = convertToBlob
        constructor(width: number, height: number) {
          canvasSizes.push([width, height])
        }
      }

      vi.stubGlobal(
        'fetch',
        vi.fn(async () => ({
          blob: async () => new Blob([new Uint8Array([0])], { type: 'image/png' })
        }))
      )
      vi.stubGlobal(
        'createImageBitmap',
        vi.fn(async () => {
          activeBitmaps += 1
          maxActiveBitmaps = Math.max(maxActiveBitmaps, activeBitmaps)

          return bitmap
        })
      )
      vi.stubGlobal('OffscreenCanvas', MockOffscreenCanvas)

      return { bitmap, close, drawImage, convertToBlob, ctx, canvasSizes, maxActiveBitmaps: () => maxActiveBitmaps }
    }

    it('resolves the original when image is smaller than maxLongEdge', async () => {
      setupMocks(500, 300)

      const result = await downscaleDataUrlForPreview(TINY_PNG_DATA_URL, 2048)
      expect(result).toBe(TINY_PNG_DATA_URL)
    })

    it('downscales when image exceeds the default preview edge', async () => {
      const { drawImage, close } = setupMocks(4000, 3000)

      const result = await downscaleDataUrlForPreview(TINY_PNG_DATA_URL)

      expect(drawImage).toHaveBeenCalledWith(expect.anything(), 0, 0, 512, 384)
      expect(close).toHaveBeenCalled()

      expect(result).not.toBe(TINY_PNG_DATA_URL)
      expect(drawImage).toHaveBeenCalled()
      expect(close).toHaveBeenCalled()
    })

    it('keeps every thumbnail bounded for a 72-image composer prompt', async () => {
      const { canvasSizes, drawImage, maxActiveBitmaps } = setupMocks(6000, 6000)

      await Promise.all(Array.from({ length: 72 }, () => downscaleDataUrlForPreview(TINY_PNG_DATA_URL)))

      expect(canvasSizes).toHaveLength(72)
      expect(canvasSizes.every(([width, height]) => width === 512 && height === 512)).toBe(true)
      expect(drawImage).toHaveBeenCalledTimes(72)
      expect(maxActiveBitmaps()).toBe(1)
    })

    it('resolves placeholder when createImageBitmap raises', async () => {
      vi.stubGlobal(
        'fetch',
        vi.fn(async () => ({
          blob: async () => new Blob([new Uint8Array([0])], { type: 'image/png' })
        }))
      )
      vi.stubGlobal(
        'createImageBitmap',
        vi.fn(async () => {
          throw new Error('decode failed')
        })
      )
      vi.stubGlobal(
        'OffscreenCanvas',
        vi.fn(() => ({}))
      )

      const result = await downscaleDataUrlForPreview(TINY_PNG_DATA_URL, 2048)
      expect(result).toBe(FALLBACK_PLACEHOLDER)
    })

    it('closes bitmap even when canvas getContext resolves null', async () => {
      const close = vi.fn()
      const bitmap = { width: 4000, height: 3000, close }

      class NullCanvas {
        getContext = () => null
        constructor(_w: number, _h: number) {}
      }

      vi.stubGlobal(
        'fetch',
        vi.fn(async () => ({
          blob: async () => new Blob([new Uint8Array([0])], { type: 'image/png' })
        }))
      )
      vi.stubGlobal(
        'createImageBitmap',
        vi.fn(async () => bitmap)
      )
      vi.stubGlobal('OffscreenCanvas', NullCanvas)

      const result = await downscaleDataUrlForPreview(TINY_PNG_DATA_URL, 2048)
      expect(result).toBe(FALLBACK_PLACEHOLDER)
      expect(close).toHaveBeenCalled()
    })

    it('uses placeholder instead of original on convertToBlob failure', async () => {
      const close = vi.fn()
      const bitmap = { width: 4000, height: 3000, close }

      class BrokenCanvas {
        getContext = () => ({ drawImage: vi.fn() })
        convertToBlob = vi.fn(async () => {
          throw new Error('blob failed')
        })
        constructor(_w: number, _h: number) {}
      }

      vi.stubGlobal(
        'fetch',
        vi.fn(async () => ({
          blob: async () => new Blob([new Uint8Array([0])], { type: 'image/png' })
        }))
      )
      vi.stubGlobal(
        'createImageBitmap',
        vi.fn(async () => bitmap)
      )
      vi.stubGlobal('OffscreenCanvas', BrokenCanvas)

      const result = await downscaleDataUrlForPreview(TINY_PNG_DATA_URL, 2048)
      expect(result).toBe(FALLBACK_PLACEHOLDER)
      expect(close).toHaveBeenCalled()
    })
  })
})
