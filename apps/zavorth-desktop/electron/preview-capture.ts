export interface CaptureRect {
  readonly x: number
  readonly y: number
  readonly width: number
  readonly height: number
}

export interface CaptureViewport {
  readonly width: number
  readonly height: number
}

export interface CaptureImage {
  crop?: (rect: CaptureRect) => CaptureImage
  getSize?: () => CaptureViewport
  isEmpty: () => boolean
  toPNG: () => Buffer
}

export interface CaptureGuest {
  capturePage: (rect?: CaptureRect) => Promise<CaptureImage>
  isDestroyed: () => boolean
}

export class PreviewCaptureCoordinateMapper {
  public static normalizeBounds(targetRect?: CaptureRect): CaptureRect | undefined {
    if (!targetRect) {
      return undefined
    }

    return {
      x: Math.max(0, Math.floor(targetRect.x)),
      y: Math.max(0, Math.floor(targetRect.y)),
      width: Math.max(1, Math.ceil(targetRect.width)),
      height: Math.max(1, Math.ceil(targetRect.height))
    }
  }

  public static projectViewportToBitmap(
    selectionRect: CaptureRect,
    viewportDimension: CaptureViewport,
    sourceBitmapDimension: CaptureViewport
  ): CaptureRect | null {
    const validViewportWidth = Math.max(1, viewportDimension.width)
    const validViewportHeight = Math.max(1, viewportDimension.height)

    const horizontalDprScale = sourceBitmapDimension.width / validViewportWidth
    const verticalDprScale = sourceBitmapDimension.height / validViewportHeight

    const pixelLeft = selectionRect.x * horizontalDprScale
    const pixelTop = selectionRect.y * verticalDprScale
    const pixelRight = (selectionRect.x + selectionRect.width) * horizontalDprScale
    const pixelBottom = (selectionRect.y + selectionRect.height) * verticalDprScale

    const boundedX = Math.max(0, Math.floor(pixelLeft))
    const boundedY = Math.max(0, Math.floor(pixelTop))
    const boundedLimitX = Math.min(sourceBitmapDimension.width, Math.ceil(pixelRight))
    const boundedLimitY = Math.min(sourceBitmapDimension.height, Math.ceil(pixelBottom))

    const calculatedWidth = boundedLimitX - boundedX
    const calculatedHeight = boundedLimitY - boundedY

    if (calculatedWidth < 1 || calculatedHeight < 1) {
      return null
    }

    return {
      x: boundedX,
      y: boundedY,
      width: calculatedWidth,
      height: calculatedHeight
    }
  }
}

export function normalizeCaptureRect(rect?: CaptureRect): CaptureRect | undefined {
  return PreviewCaptureCoordinateMapper.normalizeBounds(rect)
}

export function mapViewportRectToImage(
  rect: CaptureRect,
  viewport: CaptureViewport,
  image: CaptureViewport
): CaptureRect | null {
  return PreviewCaptureCoordinateMapper.projectViewportToBitmap(rect, viewport, image)
}

function serializeToPngDataUrl(image: CaptureImage): string {
  if (!image || image.isEmpty()) {
    throw new Error('preview capture was empty')
  }
  return `data:image/png;base64,${image.toPNG().toString('base64')}`
}

export async function capturePreviewContents(
  guest: CaptureGuest | null | undefined,
  rect?: CaptureRect,
  viewport?: CaptureViewport
): Promise<string> {
  if (!guest || guest.isDestroyed()) {
    throw new Error('preview guest is gone')
  }

  const primaryImage = await guest.capturePage()
  if (!primaryImage || primaryImage.isEmpty()) {
    throw new Error('preview capture was empty')
  }

  const normalizedCrop = normalizeCaptureRect(rect)
  if (!normalizedCrop) {
    return serializeToPngDataUrl(primaryImage)
  }

  const bitmapDimensions = primaryImage.getSize?.()
  const effectiveViewport =
    viewport && viewport.width > 0 && viewport.height > 0 ? viewport : bitmapDimensions

  if (bitmapDimensions && effectiveViewport && typeof primaryImage.crop === 'function') {
    const bitmapCropRegion = mapViewportRectToImage(normalizedCrop, effectiveViewport, bitmapDimensions)

    if (bitmapCropRegion) {
      const croppedImage = primaryImage.crop(bitmapCropRegion)
      if (croppedImage && !croppedImage.isEmpty()) {
        return serializeToPngDataUrl(croppedImage)
      }
    }

    return serializeToPngDataUrl(primaryImage)
  }

  try {
    const directCapture = await guest.capturePage(normalizedCrop)
    return serializeToPngDataUrl(directCapture)
  } catch {
    return serializeToPngDataUrl(primaryImage)
  }
}
