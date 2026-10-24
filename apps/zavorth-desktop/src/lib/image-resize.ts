const FALLBACK_TRANSPARENT_PIXEL =
  'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+GkZcAAAAASUVORK5CYII='

const DEFAULT_BOUNDING_BOX_PX = 512

let activeProcessingQueue: Promise<void> = Promise.resolve()

async function processImageResize(sourceUrl: string, maxDimension: number): Promise<string> {
  try {
    const rawBlob = await fetch(sourceUrl).then(res => res.blob())
    const imageBitmap = await createImageBitmap(rawBlob)

    try {
      const { width: origWidth, height: origHeight } = imageBitmap
      const primaryDimension = Math.max(origWidth, origHeight)

      if (primaryDimension <= maxDimension) {
        return sourceUrl
      }

      const reductionFactor = maxDimension / primaryDimension
      const scaledWidth = Math.max(1, Math.round(origWidth * reductionFactor))
      const scaledHeight = Math.max(1, Math.round(origHeight * reductionFactor))

      const offscreen = new OffscreenCanvas(scaledWidth, scaledHeight)
      const renderContext = offscreen.getContext('2d')

      if (!renderContext) {
        return FALLBACK_TRANSPARENT_PIXEL
      }

      renderContext.drawImage(imageBitmap, 0, 0, scaledWidth, scaledHeight)

      const outputBlob = await offscreen.convertToBlob({ type: 'image/png' })
      const fileReader = new FileReader()

      return await new Promise<string>(resolve => {
        fileReader.onloadend = () => {
          resolve(typeof fileReader.result === 'string' ? fileReader.result : FALLBACK_TRANSPARENT_PIXEL)
        }
        fileReader.onabort = () => resolve(FALLBACK_TRANSPARENT_PIXEL)
        fileReader.onerror = () => resolve(FALLBACK_TRANSPARENT_PIXEL)
        fileReader.readAsDataURL(outputBlob)
      })
    } finally {
      imageBitmap.close()
    }
  } catch {
    return FALLBACK_TRANSPARENT_PIXEL
  }
}

export async function downscaleDataUrlForPreview(
  dataUrl: string,
  maxLongEdge = DEFAULT_BOUNDING_BOX_PX
): Promise<string> {
  if (!dataUrl.startsWith('data:image/') || !dataUrl.includes(',')) {
    return dataUrl
  }

  if (typeof createImageBitmap !== 'function' || typeof OffscreenCanvas !== 'function') {
    return FALLBACK_TRANSPARENT_PIXEL
  }

  const executionTask = activeProcessingQueue.then(() => processImageResize(dataUrl, maxLongEdge))

  activeProcessingQueue = executionTask.then(
    () => undefined,
    () => undefined
  )

  return executionTask
}
