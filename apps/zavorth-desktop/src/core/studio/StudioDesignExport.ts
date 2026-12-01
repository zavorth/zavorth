import type {
  DesignExportRequest,
  GatewayClient,
} from '@zavorth/gateway-client-core';

/** One format advertised by the Gateway's live export registry. */
export interface StudioDesignExportFormat {
  readonly format: string;
  readonly label: string;
  readonly description: string;
}

export type StudioDesignFormatsResolution =
  | { readonly ok: true; readonly formats: readonly StudioDesignExportFormat[] }
  | { readonly ok: false; readonly error: string };

export interface StudioDesignExportArtifact {
  readonly blob: Blob;
  readonly fileName: string;
  readonly format: string;
  readonly byteLength: number;
}

export type StudioDesignExportResolution =
  | { readonly ok: true; readonly artifact: StudioDesignExportArtifact }
  | { readonly ok: false; readonly error: string };

export type StudioDesignDownloadResolution =
  | { readonly ok: true; readonly fileName: string; readonly byteLength: number }
  | { readonly ok: false; readonly error: string };

const FORMAT_ID_PATTERN = /^[a-z][a-z0-9-]*$/;
const BASE64_PATTERN = /^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/;
const MIME_TYPE_PATTERN = /^[A-Za-z0-9!#$&^_.+-]+\/[A-Za-z0-9!#$&^_.+-]+$/;
const HTML_ENTITY_PATTERN = /&(#(?:x[0-9a-f]+|\d+)|amp|lt|gt|quot|apos|nbsp);/gi;

function decodeHtmlEntity(entity: string): string {
  const token = entity.slice(1, -1);
  const namedEntities: Readonly<Record<string, string>> = {
    amp: '&',
    apos: "'",
    gt: '>',
    lt: '<',
    nbsp: ' ',
    quot: '"',
  };

  if (token.startsWith('#')) {
    const hexadecimal = token[1]?.toLowerCase() === 'x';
    const digits = hexadecimal ? token.slice(2) : token.slice(1);
    const codePoint = Number.parseInt(digits, hexadecimal ? 16 : 10);
    if (!Number.isSafeInteger(codePoint) || codePoint < 0 || codePoint > 0x10ffff) {
      return entity;
    }
    return String.fromCodePoint(codePoint);
  }

  return namedEntities[token.toLowerCase()] ?? entity;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/**
 * Decodes the registry answer without inventing a local format list.
 *
 * Every entry must carry the registry's complete descriptor. A malformed or
 * duplicate entry rejects the whole answer, so the menu cannot show a format
 * that the export chain will later refuse.
 */
export function decodeStudioDesignFormats(payload: unknown): StudioDesignFormatsResolution {
  if (!isRecord(payload)) {
    return { ok: false, error: 'The export format answer is not an object.' };
  }
  if (!Array.isArray(payload.formats)) {
    return { ok: false, error: 'The export format answer carries no formats array.' };
  }
  if (payload.formats.length === 0) {
    return { ok: false, error: 'The export format registry is empty.' };
  }

  const formats: StudioDesignExportFormat[] = [];
  const seen = new Set<string>();
  for (const entry of payload.formats) {
    if (!isRecord(entry)) {
      return { ok: false, error: 'An export format entry is not an object.' };
    }
    const { format, label, description } = entry;
    if (typeof format !== 'string' || !FORMAT_ID_PATTERN.test(format)) {
      return { ok: false, error: 'An export format entry carries an invalid format id.' };
    }
    if (typeof label !== 'string' || label.trim().length === 0) {
      return { ok: false, error: `The export format "${format}" carries no label.` };
    }
    if (typeof description !== 'string' || description.trim().length === 0) {
      return { ok: false, error: `The export format "${format}" carries no description.` };
    }
    if (seen.has(format)) {
      return { ok: false, error: `The export format "${format}" is listed more than once.` };
    }
    seen.add(format);
    formats.push({ format, label, description });
  }

  return { ok: true, formats };
}

function isSafeFileName(fileName: string): boolean {
  return fileName.length > 0
    && fileName.length <= 255
    && fileName === fileName.trim()
    && fileName !== '.'
    && fileName !== '..'
    && !fileName.includes('/')
    && !fileName.includes('\\')
    && ![...fileName].some((character) => character.charCodeAt(0) < 32);
}

function decodeBase64Bytes(base64: string): Uint8Array | null {
  if (base64.length === 0 || !BASE64_PATTERN.test(base64)) {
    return null;
  }
  try {
    const decoded = globalThis.atob(base64);
    const bytes = new Uint8Array(decoded.length);
    for (let index = 0; index < decoded.length; index += 1) {
      bytes[index] = decoded.charCodeAt(index);
    }
    return bytes;
  } catch {
    return null;
  }
}

/**
 * Decodes one export response into bytes, or refuses it by name.
 *
 * The checks are deliberately strict: a rejected export, malformed base64,
 * an empty artifact, or a byte count that disagrees with the payload never
 * reaches the browser download API.
 */
export function decodeStudioDesignExport(
  payload: unknown,
  requestedFormat: string,
): StudioDesignExportResolution {
  if (!isRecord(payload)) {
    return { ok: false, error: 'The export response is not an object.' };
  }
  if (payload.ok === false) {
    return {
      ok: false,
      error: typeof payload.error === 'string' && payload.error.trim().length > 0
        ? payload.error
        : 'The export service rejected the request.',
    };
  }
  if (payload.ok !== true) {
    return { ok: false, error: 'The export response does not report a successful artifact.' };
  }
  if (payload.format !== requestedFormat) {
    return { ok: false, error: 'The export response does not match the requested format.' };
  }
  if (typeof payload.fileName !== 'string' || !isSafeFileName(payload.fileName)) {
    return { ok: false, error: 'The export response carries an invalid file name.' };
  }
  if (typeof payload.mimeType !== 'string' || !MIME_TYPE_PATTERN.test(payload.mimeType)) {
    return { ok: false, error: 'The export response carries an invalid MIME type.' };
  }
  if (!Number.isSafeInteger(payload.byteLength) || (payload.byteLength as number) <= 0) {
    return { ok: false, error: 'The export response carries an invalid byte length.' };
  }
  if (typeof payload.exportedAt !== 'string' || !Number.isFinite(Date.parse(payload.exportedAt))) {
    return { ok: false, error: 'The export response carries an invalid export timestamp.' };
  }
  if (typeof payload.base64 !== 'string') {
    return { ok: false, error: 'The export response carries no base64 artifact.' };
  }

  const bytes = decodeBase64Bytes(payload.base64);
  if (!bytes || bytes.length === 0) {
    return { ok: false, error: 'The export response carries malformed base64 data.' };
  }
  if (bytes.length !== payload.byteLength) {
    return { ok: false, error: 'The export byte length does not match the returned artifact.' };
  }

  const blob = new Blob([bytes.buffer as ArrayBuffer], { type: payload.mimeType });
  return {
    ok: true,
    artifact: {
      blob,
      fileName: payload.fileName,
      format: payload.format,
      byteLength: bytes.length,
    },
  };
}

export interface StudioDesignDownloadEnvironment {
  readonly createObjectURL: (blob: Blob) => string;
  readonly revokeObjectURL: (url: string) => void;
  readonly createAnchor: () => HTMLAnchorElement;
}

const browserDownloadEnvironment: StudioDesignDownloadEnvironment = {
  createObjectURL: (blob) => URL.createObjectURL(blob),
  revokeObjectURL: (url) => URL.revokeObjectURL(url),
  createAnchor: () => {
    const anchor = document.createElement('a');
    anchor.style.display = 'none';
    document.body.appendChild(anchor);
    return anchor;
  },
};

/** Requests a real browser download and always releases its object URL. */
export function downloadStudioDesignArtifact(
  artifact: StudioDesignExportArtifact,
  environment: StudioDesignDownloadEnvironment = browserDownloadEnvironment,
): void {
  const url = environment.createObjectURL(artifact.blob);
  let anchor: HTMLAnchorElement | null = null;
  try {
    anchor = environment.createAnchor();
    anchor.href = url;
    anchor.download = artifact.fileName;
    anchor.click();
  } finally {
    if (anchor?.parentNode) {
      anchor.parentNode.removeChild(anchor);
    }
    environment.revokeObjectURL(url);
  }
}

export type StudioDesignExportClient = Pick<GatewayClient, 'exportDesign'>;

/**
 * Runs the fail-closed export leg.
 *
 * The caller must pass the live registry list it rendered. A format outside
 * that list is refused before the Gateway is called. Every failure path
 * returns before an anchor is created, so callers cannot report success for
 * an unavailable, rejected, malformed, empty, or mismatched artifact.
 */
export async function requestStudioDesignDownload(
  client: StudioDesignExportClient | null,
  request: DesignExportRequest,
  availableFormats: readonly StudioDesignExportFormat[],
  environment: StudioDesignDownloadEnvironment = browserDownloadEnvironment,
): Promise<StudioDesignDownloadResolution> {
  if (!client) {
    return { ok: false, error: 'The Gateway export client is unavailable.' };
  }
  if (!availableFormats.some((entry) => entry.format === request.format)) {
    return { ok: false, error: `The export format "${request.format}" is not available.` };
  }

  try {
    const payload = await client.exportDesign(request);
    const decoded = decodeStudioDesignExport(payload, request.format);
    if (!decoded.ok) {
      return { ok: false, error: decoded.error };
    }
    downloadStudioDesignArtifact(decoded.artifact, environment);
    return {
      ok: true,
      fileName: decoded.artifact.fileName,
      byteLength: decoded.artifact.byteLength,
    };
  } catch (error: unknown) {
    return {
      ok: false,
      error: error instanceof Error ? error.message : String(error),
    };
  }
}

/** Converts the active buffer to the text accepted by the export renderers. */
export function studioBufferToExportText(content: string, language: string): string {
  if (language !== 'html' && language !== 'svg') {
    return content;
  }

  const text = content
    .replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, '')
    .replace(/<style\b[^>]*>[\s\S]*?<\/style>/gi, '')
    .replace(/<\s*br\s*\/?\s*>/gi, '\n')
    .replace(/<\s*\/\s*(p|div|h[1-6]|li|tr|section|article|header|footer)\s*>/gi, '\n')
    .replace(/<[^>]+>/g, '')
    .replace(HTML_ENTITY_PATTERN, decodeHtmlEntity);

  return text
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line.length > 0)
    .join('\n');
}

/** The active file's name, without its extension, is the export title. */
export function studioExportTitle(fileName: string): string {
  return fileName.replace(/\.[^/.]+$/, '') || 'Zavorth Studio';
}
