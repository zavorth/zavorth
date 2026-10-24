import { describe, expect, it } from 'vitest'

import { downloadFilename, imageFilename } from './use-image-download'

describe('imageFilename resolution utility', () => {
  it('extracts trailing segment from url path', () => {
    expect(imageFilename('https://v3.fal.media/files/kangaroo/sample-asset.png')).toBe('sample-asset.png')
  })

  it('reverts to default fallback when path has no valid segment', () => {
    expect(imageFilename('https://example.org/')).toBe('image')
    expect(imageFilename(undefined)).toBe('image')
  })
})

describe('downloadFilename extension resolution', () => {
  it('preserves valid image extension present on url', () => {
    expect(downloadFilename('https://example.org/path/picture.jpg', 'image/jpeg')).toBe('picture.jpg')
    expect(downloadFilename('https://example.org/path/picture.webp', '')).toBe('picture.webp')
  })

  it('synthesizes mime-based extension when hash lacks known suffix', () => {
    expect(
      downloadFilename('https://v3.fal.media/files/x/MKZV6h-RrKLVCOKp9bGfE_YuJPemAQ', 'image/jpeg')
    ).toBe('MKZV6h-RrKLVCOKp9bGfE_YuJPemAQ.jpg')
    expect(downloadFilename('https://cdn.example.org/hashed_id_882', 'image/webp')).toBe('hashed_id_882.webp')
  })

  it('strips mime parameters and falls back gracefully on unknown octet stream', () => {
    expect(downloadFilename('https://cdn.example.org/blob_123', 'image/png; charset=binary')).toBe('blob_123.png')
    expect(downloadFilename('https://cdn.example.org/blob_123', 'application/octet-stream')).toBe('blob_123.png')
    expect(downloadFilename('https://cdn.example.org/blob_123', undefined)).toBe('blob_123.png')
  })

  it('does not confuse numeric version tags with image file extensions', () => {
    expect(downloadFilename('https://cdn.example.org/graphic.v2', 'image/png')).toBe('graphic.v2.png')
  })
})
