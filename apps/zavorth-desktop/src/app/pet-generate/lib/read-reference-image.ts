const MAX_IMAGE_FILE_BYTE_LIMIT = 16 * 1024 * 1024

function decodeImageSource(objectUrl: string): Promise<HTMLImageElement> {
  const imageElement = new Image()

  return new Promise((resolve, reject) => {
    imageElement.onload = () => resolve(imageElement)
    imageElement.onerror = () => reject(new Error('unreadable image'))
    imageElement.src = objectUrl
  })
}

export async function readReferenceImage(
  imageFile: File,
  maxDimension = 1024,
  maxInputBytes = MAX_IMAGE_FILE_BYTE_LIMIT
): Promise<string> {
  if (imageFile.size > maxInputBytes) {
    throw new Error('reference image too large')
  }

  const temporaryUrl = URL.createObjectURL(imageFile)

  try {
    const loadedImage = await decodeImageSource(temporaryUrl)
    const scaleRatio = Math.min(1, maxDimension / Math.max(loadedImage.width, loadedImage.height))
    const targetWidth = Math.max(1, Math.round(loadedImage.width * scaleRatio))
    const targetHeight = Math.max(1, Math.round(loadedImage.height * scaleRatio))

    const offscreenCanvas = document.createElement('canvas')
    offscreenCanvas.width = targetWidth
    offscreenCanvas.height = targetHeight

    const context = offscreenCanvas.getContext('2d')
    if (!context) {
      throw new Error('could not create canvas context')
    }

    context.drawImage(loadedImage, 0, 0, targetWidth, targetHeight)
    return offscreenCanvas.toDataURL('image/png')
  } finally {
    URL.revokeObjectURL(temporaryUrl)
  }
}
