function hasPercentageUnit(value: string | null): boolean {
  return Boolean(value?.trim().endsWith('%'))
}

function extractViewBoxDimensions(rootElement: Element): { height: number; width: number } | null {
  const [, , vbWidth, vbHeight] = (rootElement.getAttribute('viewBox') || '').split(/[\s,]+/).map(Number)
  return vbWidth > 0 && vbHeight > 0 ? { height: vbHeight, width: vbWidth } : null
}

export function normalizeSvgSize(svgSource: string): string {
  const doc = new DOMParser().parseFromString(svgSource, 'image/svg+xml')
  const root = doc.documentElement

  if (root.tagName !== 'svg') {
    return svgSource
  }

  const widthAttr = root.getAttribute('width')
  const heightAttr = root.getAttribute('height')
  const isWidthPercent = hasPercentageUnit(widthAttr)
  const isHeightPercent = hasPercentageUnit(heightAttr)

  if (!isWidthPercent && !isHeightPercent) {
    return svgSource
  }

  const dimensions = extractViewBoxDimensions(root)
  if (!dimensions) {
    return svgSource
  }

  if (isWidthPercent) {
    root.setAttribute('width', String(dimensions.width))
  }

  if (isHeightPercent || (isWidthPercent && !heightAttr)) {
    root.setAttribute('height', String(dimensions.height))
  }

  return new XMLSerializer().serializeToString(root)
}

function parseExplicitSvgLength(rawVal: string | null): number | null {
  if (!rawVal || hasPercentageUnit(rawVal)) {
    return null
  }

  const num = Number.parseFloat(rawVal)
  return Number.isFinite(num) ? num : null
}

export function svgSize(svgSource: string): { height: number; width: number } {
  const root = new DOMParser().parseFromString(svgSource, 'image/svg+xml').documentElement
  const width = parseExplicitSvgLength(root.getAttribute('width'))
  const height = parseExplicitSvgLength(root.getAttribute('height'))

  if (width && height) {
    return { height, width }
  }

  return extractViewBoxDimensions(root) ?? { height: 600, width: 800 }
}

export function svgToPngBlob(svgSource: string, scaleFactor = 2): Promise<Blob> {
  const { height, width } = svgSize(svgSource)

  return new Promise((resolve, reject) => {
    const img = new Image()

    img.onload = () => {
      const canvas = document.createElement('canvas')
      canvas.width = Math.max(1, Math.round(width * scaleFactor))
      canvas.height = Math.max(1, Math.round(height * scaleFactor))

      const context = canvas.getContext('2d')
      if (!context) {
        reject(new Error('failed to acquire 2d rendering context'))
        return
      }

      context.scale(scaleFactor, scaleFactor)
      context.drawImage(img, 0, 0, width, height)
      canvas.toBlob(blob => (blob ? resolve(blob) : reject(new Error('canvas.toBlob returned null'))), 'image/png')
    }

    img.onerror = () => reject(new Error('svg rasterization failed'))
    img.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svgSource)}`
  })
}

export async function copySvgAsPng(svgSource: string): Promise<void> {
  try {
    const pngBlob = await svgToPngBlob(svgSource)
    await navigator.clipboard.write([new ClipboardItem({ 'image/png': pngBlob })])
  } catch {
    await navigator.clipboard.writeText(svgSource)
  }
}
