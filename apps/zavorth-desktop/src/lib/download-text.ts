/**
 * Zavorth Safe Text File Export.
 * Browser blob download trigger for saving markdown, logs, and artifacts to disk.
 */

export function downloadTextFile(filename: string, content: string, mimeType = 'text/plain'): void {
  const blobInstance = new Blob([content], { type: `${mimeType};charset=utf-8` })
  const downloadUrl = URL.createObjectURL(blobInstance)
  const anchor = document.createElement('a')

  anchor.href = downloadUrl
  anchor.download = filename
  anchor.rel = 'noopener noreferrer'
  document.body.appendChild(anchor)
  anchor.click()
  anchor.remove()

  window.setTimeout(() => URL.revokeObjectURL(downloadUrl), 30_000)
}
