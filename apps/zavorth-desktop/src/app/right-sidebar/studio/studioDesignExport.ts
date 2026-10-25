/**
 * studioDesignExport — the pure leg of the Studio pane's export action.
 *
 * The Studio pane renders an editable HTML item; the design export chain (P4,
 * served by the gateway over the `design.export` control-socket method)
 * renders the item into PDF, a branded deck, import-ready bundles or a ZIP.
 * This module owns the pure parts so they are tested without React or a
 * gateway: the item's HTML becomes its text content, the `design.formats`
 * answer becomes the menu's formats, and the socket payload becomes a
 * downloadable file.
 *
 * The format LIST is never hardcoded here - the registry answers it live,
 * the same list the web studio serves. Well-known ids keep their catalog
 * translation keys; a format new to this surface shows its server label.
 * Render itself resolves through the registry server-side: a format id
 * that is not registered there comes back as a named failure, never as an
 * empty download.
 */

export interface StudioDesignExportFormat {
  readonly format: string
  readonly label: string | null
  readonly labelKey: string | null
}

export type StudioDesignExportFormatsResolution =
  | { ok: true; formats: readonly StudioDesignExportFormat[] }
  | { ok: false; issues: string[] }

/**
 * The translation keys the desktop catalogs already carry for the chain's
 * well-known formats. This map only localizes ids the catalogs know - the
 * list itself always comes from the registry, never from here.
 */
const KNOWN_FORMAT_LABEL_KEYS: Record<string, string> = {
  pdf: 'studio.exportFormatPdf',
  pptx: 'studio.exportFormatPptx',
  'google-slides': 'studio.exportFormatGoogleSlides',
  canva: 'studio.exportFormatCanva',
  zip: 'studio.exportFormatZip'
}

/** The `design.formats` answer becomes the menu's formats, or a named failure. */
export function decodeStudioDesignExportFormats(payload: unknown): StudioDesignExportFormatsResolution {
  if (typeof payload !== 'object' || payload === null) {
    return { ok: false, issues: ['The format list answer is not an object.'] }
  }
  const candidate = (payload as Record<string, unknown>).formats
  if (!Array.isArray(candidate)) {
    return { ok: false, issues: ['The format list answer carries no formats array.'] }
  }
  const formats: StudioDesignExportFormat[] = []
  const issues: string[] = []
  for (const entry of candidate) {
    if (typeof entry !== 'object' || entry === null) {
      issues.push('A format entry is not an object.')
      continue
    }
    const record = entry as Record<string, unknown>
    if (typeof record.format !== 'string' || record.format.length === 0) {
      issues.push('A format entry carries no format id.')
      continue
    }
    formats.push({
      format: record.format,
      label: typeof record.label === 'string' && record.label ? record.label : null,
      labelKey: KNOWN_FORMAT_LABEL_KEYS[record.format] ?? null
    })
  }
  if (issues.length > 0) {
    return { ok: false, issues }
  }
  if (formats.length === 0) {
    return { ok: false, issues: ['The format list answer is empty.'] }
  }
  return { ok: true, formats }
}

/** Decodes the common HTML entities. Built by composition because the bare
 * ampersand in entity literals fights with source escaping at write time. */
function decodeEntities(input: string): string {
  const amp = String.fromCharCode(38) // '&'
  const entity = (name: string) => new RegExp(`${amp}${name};`, 'gi')
  return input
    .replace(entity('nbsp'), ' ')
    .replace(entity('amp'), amp)
    .replace(entity('lt'), '<')
    .replace(entity('gt'), '>')
    .replace(entity('quot'), '"')
    .replace(entity('#0?39'), "'")
}

/** The item's HTML as the text the export renders: structure out, lines in. */
export function htmlToExportText(html: string): string {
  const withLineBreaks = html
    .replace(/<\s*br\s*\/?>/gi, '\n')
    .replace(/<\s*\/\s*(p|div|h[1-6]|li|tr|section|article|header|footer)\s*>/gi, '\n')
    .replace(/<[^>]+>/g, '')
  const decoded = decodeEntities(withLineBreaks)
  const lines = decoded
    .split(/\r?\n/)
    .map(line => line.trim())
    .filter(line => line.length > 0)
  return lines.join('\n')
}

export interface StudioDesignExportPayload {
  ok?: unknown
  error?: unknown
  format?: unknown
  fileName?: unknown
  mimeType?: unknown
  byteLength?: unknown
  base64?: unknown
  exportedAt?: unknown
}

export type StudioDesignExportDecoded =
  | { ok: true; blob: Blob; fileName: string }
  | { ok: false; error: string }

/** The socket payload becomes a downloadable file, or a named failure. */
export function decodeDesignExportPayload(payload: StudioDesignExportPayload): StudioDesignExportDecoded {
  if (payload.ok !== true || typeof payload.base64 !== 'string' || payload.base64.length === 0) {
    return { ok: false, error: typeof payload.error === 'string' && payload.error ? payload.error : 'The export returned no artifact.' }
  }
  const byteCharacters = atob(payload.base64)
  const bytes = new Uint8Array(byteCharacters.length)
  for (let index = 0; index < byteCharacters.length; index += 1) {
    bytes[index] = byteCharacters.charCodeAt(index)
  }
  const blob = new Blob([bytes], {
    type: typeof payload.mimeType === 'string' && payload.mimeType ? payload.mimeType : 'application/octet-stream'
  })
  const fileName = typeof payload.fileName === 'string' && payload.fileName ? payload.fileName : 'zavorth-export'
  return { ok: true, blob, fileName }
}

/** Saves the artifact the only way the renderer may: the web download API. */
export function downloadDesignExportBlob(decoded: { blob: Blob; fileName: string }): void {
  const url = URL.createObjectURL(decoded.blob)
  const anchor = document.createElement('a')
  anchor.href = url
  anchor.download = decoded.fileName
  anchor.click()
  URL.revokeObjectURL(url)
}

/**
 * Captures the pane's live preview so the export can carry the item's look,
 * not only its text. Absence is silent and honest: no preview mounted, no
 * snapshot - the export stays content-based.
 */
export async function captureIframePreview(
  frame: HTMLIFrameElement | null,
  capture: (element: HTMLElement) => Promise<HTMLCanvasElement>
): Promise<string | null> {
  const body = frame?.contentDocument?.body
  if (!body) {
    return null
  }
  try {
    const canvas = await capture(body)
    const dataUrl = canvas.toDataURL('image/png')
    return dataUrl.startsWith('data:image/png;base64,') ? dataUrl : null
  } catch {
    return null
  }
}
