const MAXIMUM_ALLOWED_INPUT_BYTES = 16 * 1024 * 1024

function createHtmlImage(blobUrl: string): Promise<HTMLImageElement> {
  const imageElement = new Image()

  return new Promise((resolve, reject) => {
    imageElement.onload = () => resolve(imageElement)
    imageElement.onerror = () => reject(new Error('unreadable image'))
    imageElement.src = blobUrl
  })
}

/**
 * Loads an arbitrary reference image file and downsamples it into a memory-efficient
 * PNG data URL, preventing unbounded memory bloat on large source inputs.
 */
export async function readReferenceImage(
  sourceFile: File,
  maxDimension = 1024,
  byteSizeLimit = MAXIMUM_ALLOWED_INPUT_BYTES
): Promise<string> {
  if (sourceFile.size > byteSizeLimit) {
    throw new Error('reference image too large')
  }

  const ephemeralBlobUrl = URL.createObjectURL(sourceFile)

  try {
    const loadedImage = await createHtmlImage(ephemeralBlobUrl)
    const downscaleFactor = Math.min(1, maxDimension / Math.max(loadedImage.width, loadedImage.height))
    const targetWidth = Math.max(1, Math.round(loadedImage.width * downscaleFactor))
    const targetHeight = Math.max(1, Math.round(loadedImage.height * downscaleFactor))

    const offscreenCanvas = document.createElement('canvas')
    offscreenCanvas.width = targetWidth
    offscreenCanvas.height = targetHeight

    const renderingContext = offscreenCanvas.getContext('2d')
    if (!renderingContext) {
      throw new Error('could not create canvas context')
    }

    renderingContext.drawImage(loadedImage, 0, 0, targetWidth, targetHeight)
    return offscreenCanvas.toDataURL('image/png')
  } finally {
    URL.revokeObjectURL(ephemeralBlobUrl)
  }
}
