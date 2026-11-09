import { describe, it, expect } from 'vitest'
import {
  capturePreviewContents,
  mapViewportRectToImage,
  normalizeCaptureRect,
  PreviewCaptureCoordinateMapper
} from './preview-capture'

describe('Preview Viewport Capture & HiDPI Bitmap Normalization', () => {
  it('floors origin coordinates and ceils dimensions with min bound', () => {
    const normalized = normalizeCaptureRect({ height: 10.2, width: 0.4, x: -3.2, y: 1.8 })
    expect(normalized).toEqual({
      height: 11,
      width: 1,
      x: 0,
      y: 1
    })
  })

  it('projects CSS viewport selection rect onto DPR bitmap coordinates', () => {
    const mapped = mapViewportRectToImage(
      { height: 20, width: 40, x: 10, y: 8 },
      { height: 100, width: 200 },
      { height: 200, width: 400 }
    )
    expect(mapped).toEqual({ height: 40, width: 80, x: 20, y: 16 })

    const outOfBounds = mapViewportRectToImage(
      { height: 20, width: 40, x: 500, y: 8 },
      { height: 100, width: 200 },
      { height: 200, width: 400 }
    )
    expect(outOfBounds).toBeNull()
  })

  it('captures full visible frame and applies in-memory bitmap cropping', async () => {
    const samplePngBinary = Buffer.from([0x89, 0x50, 0x4e, 0x47])

    const dataUrlOutput = await capturePreviewContents(
      {
        capturePage: async rectArgument => {
          expect(rectArgument).toBeUndefined()
          return {
            crop: targetRegion => {
              expect(targetRegion).toEqual({ height: 40, width: 80, x: 4, y: 8 })
              return {
                isEmpty: () => false,
                toPNG: () => samplePngBinary
              }
            },
            getSize: () => ({ height: 200, width: 400 }),
            isEmpty: () => false,
            toPNG: () => {
              throw new Error('Full image serialization should be deferred to cropped result')
            }
          }
        },
        isDestroyed: () => false
      },
      { height: 20, width: 40, x: 2, y: 4 },
      { height: 100, width: 200 }
    )

    expect(dataUrlOutput).toBe(`data:image/png;base64,${samplePngBinary.toString('base64')}`)
  })
})
