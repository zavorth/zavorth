import { afterEach, describe, expect, it, vi } from 'vitest'
import { downscaleDataUrlForPreview } from './image-resize'

const MOCK_PNG_B64 = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+GkZcAAAAASUVORK5CYII='
const SAMPLE_PNG_DATA_URL = `data:image/png;base64,${MOCK_PNG_B64}`

const FALLBACK_PLACEHOLDER =
  'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+GkZcAAAAASUVORK5CYII='

describe('downscaleDataUrlForPreview Processing Engine', () => {
  afterEach(() => {
    vi.restoreAllMocks()
    vi.unstubAllGlobals()
  })

  describe('when createImageBitmap is unavailable in execution environment', () => {
    it('fails safely closed returning fallback placeholder', async () => {
      await expect(downscaleDataUrlForPreview('data:image/png;base64,ZmFrZQ==')).resolves.toBe(FALLBACK_PLACEHOLDER)
    })

    it('preserves external non-data URL targets', async () => {
      await expect(downscaleDataUrlForPreview('not-a-data-url')).resolves.toBe('not-a-data-url')
    })

    it('leaves non-image mime data urls unmodified', async () => {
      await expect(downscaleDataUrlForPreview('data:text/plain')).resolves.toBe('data:text/plain')
    })
  })

  describe('with synthetic createImageBitmap and OffscreenCanvas implementations', () => {
    function initializeImageMocks(sourceWidth: number, sourceHeight: number) {
      let activeBitmapHandles = 0
      let maxActiveHandles = 0

      const closeSpy = vi.fn(() => {
        activeBitmapHandles -= 1
      })

      const drawImageSpy = vi.fn()
      const convertBlobSpy = vi.fn(async () => new Blob(['x'], { type: 'image/png' }))
      const recordedCanvasDimensions: [number, number][] = []

      const mockBitmap = { width: sourceWidth, height: sourceHeight, close: closeSpy }
      const mockCanvasContext = { drawImage: drawImageSpy }

      class SyntheticCanvas {
        getContext = vi.fn(() => mockCanvasContext)
        convertToBlob = convertBlobSpy
        constructor(width: number, height: number) {
          recordedCanvasDimensions.push([width, height])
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
          activeBitmapHandles += 1
          maxActiveHandles = Math.max(maxActiveHandles, activeBitmapHandles)
          return mockBitmap
        })
      )
      vi.stubGlobal('OffscreenCanvas', SyntheticCanvas)

      return {
        bitmap: mockBitmap,
        close: closeSpy,
        drawImage: drawImageSpy,
        convertToBlob: convertBlobSpy,
        canvasSizes: recordedCanvasDimensions,
        maxActiveBitmaps: () => maxActiveHandles
      }
    }

    it('preserves original data url when input dimensions are within target edge limit', async () => {
      initializeImageMocks(500, 300)

      const result = await downscaleDataUrlForPreview(SAMPLE_PNG_DATA_URL, 2048)
      expect(result).toBe(SAMPLE_PNG_DATA_URL)
    })

    it('downscales and draws proportionally when image exceeds default preview boundary', async () => {
      const { drawImage, close } = initializeImageMocks(4000, 3000)

      const result = await downscaleDataUrlForPreview(SAMPLE_PNG_DATA_URL)

      expect(drawImage).toHaveBeenCalledWith(expect.anything(), 0, 0, 512, 384)
      expect(close).toHaveBeenCalled()
      expect(result).not.toBe(SAMPLE_PNG_DATA_URL)
    })

    it('bounds all thumbnails concurrently in a heavy image prompt batch', async () => {
      const { canvasSizes, drawImage, maxActiveBitmaps } = initializeImageMocks(6000, 6000)

      await Promise.all(Array.from({ length: 72 }, () => downscaleDataUrlForPreview(SAMPLE_PNG_DATA_URL)))

      expect(canvasSizes).toHaveLength(72)
      expect(canvasSizes.every(([width, height]) => width === 512 && height === 512)).toBe(true)
      expect(drawImage).toHaveBeenCalledTimes(72)
      expect(maxActiveBitmaps()).toBe(1)
    })

    it('returns placeholder when createImageBitmap fails with decode exception', async () => {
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
      vi.stubGlobal('OffscreenCanvas', vi.fn(() => ({})))

      const outcome = await downscaleDataUrlForPreview(SAMPLE_PNG_DATA_URL, 2048)
      expect(outcome).toBe(FALLBACK_PLACEHOLDER)
    })

    it('ensures bitmap resource disposal when canvas context is unavailable', async () => {
      const closeSpy = vi.fn()
      const bitmapResource = { width: 4000, height: 3000, close: closeSpy }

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
      vi.stubGlobal('createImageBitmap', vi.fn(async () => bitmapResource))
      vi.stubGlobal('OffscreenCanvas', NullCanvas)

      const outcome = await downscaleDataUrlForPreview(SAMPLE_PNG_DATA_URL, 2048)
      expect(outcome).toBe(FALLBACK_PLACEHOLDER)
      expect(closeSpy).toHaveBeenCalled()
    })

    it('falls back cleanly to placeholder when convertToBlob throws an exception', async () => {
      const closeSpy = vi.fn()
      const bitmapResource = { width: 4000, height: 3000, close: closeSpy }

      class FaultyCanvas {
        getContext = () => ({ drawImage: vi.fn() })
        convertToBlob = vi.fn(async () => {
          throw new Error('blob serialization fault')
        })
        constructor(_w: number, _h: number) {}
      }

      vi.stubGlobal(
        'fetch',
        vi.fn(async () => ({
          blob: async () => new Blob([new Uint8Array([0])], { type: 'image/png' })
        }))
      )
      vi.stubGlobal('createImageBitmap', vi.fn(async () => bitmapResource))
      vi.stubGlobal('OffscreenCanvas', FaultyCanvas)

      const outcome = await downscaleDataUrlForPreview(SAMPLE_PNG_DATA_URL, 2048)
      expect(outcome).toBe(FALLBACK_PLACEHOLDER)
      expect(closeSpy).toHaveBeenCalled()
    })
  })
})
