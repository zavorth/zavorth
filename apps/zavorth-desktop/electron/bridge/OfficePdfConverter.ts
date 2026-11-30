import * as fs from 'node:fs';
import * as path from 'node:path';
import * as crypto from 'node:crypto';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';

const execFileAsync = promisify(execFile);

const CONVERTIBLE_EXTENSIONS = new Set([
  '.docx',
  '.doc',
  '.odt',
  '.rtf',
  '.pptx',
  '.ppt',
  '.odp',
  '.xlsx',
  '.xls',
  '.ods',
]);

const CONVERSION_TIMEOUT_MS = 15_000;
const CACHE_TTL_MS = 24 * 60 * 60 * 1000;
const MAX_PDF_BYTES = 20 * 1024 * 1024;

export interface OfficePdfConversionResult {
  readonly ok: boolean;
  readonly pdfBase64?: string;
  readonly engine?: 'libreoffice';
  readonly cached?: boolean;
  readonly reason?: string;
}

let cachedSofficePath: string | null | undefined;

function resolveSofficeBinary(): string | null {
  if (cachedSofficePath !== undefined) return cachedSofficePath;

  const candidates: string[] = [];
  if (process.platform === 'win32') {
    candidates.push(
      'C:\\Program Files\\LibreOffice\\program\\soffice.exe',
      'C:\\Program Files (x86)\\LibreOffice\\program\\soffice.exe',
    );
  } else if (process.platform === 'darwin') {
    candidates.push('/Applications/LibreOffice.app/Contents/MacOS/soffice');
  } else {
    candidates.push('/usr/bin/soffice', '/usr/local/bin/soffice', '/snap/bin/libreoffice');
  }

  for (const candidate of candidates) {
    if (fs.existsSync(candidate)) {
      cachedSofficePath = candidate;
      return candidate;
    }
  }

  cachedSofficePath = null;
  return null;
}

function pruneStaleCache(cacheDir: string, keepFile: string): void {
  const cutoff = Date.now() - CACHE_TTL_MS;
  try {
    for (const entry of fs.readdirSync(cacheDir)) {
      const fullPath = path.join(cacheDir, entry);
      if (fullPath === keepFile) continue;
      const stat = fs.statSync(fullPath);
      if (stat.isFile() && stat.mtimeMs < cutoff) {
        fs.unlinkSync(fullPath);
      }
    }
  } catch {
    // Non-critical cache cleanup failure.
  }
}

/**
 * Silently converts local Office/OpenDocument files to a cached PDF via headless LibreOffice
 * when installed on the host. Degrades cleanly to `{ ok: false }` when unavailable.
 */
export async function convertOfficeFileToPdf(params: {
  readonly filePath: string;
  readonly cacheRootDir: string;
}): Promise<OfficePdfConversionResult> {
  const targetPath = String(params.filePath || '').trim();
  if (!targetPath || !fs.existsSync(targetPath)) {
    return { ok: false, reason: 'Source file not found.' };
  }

  const ext = path.extname(targetPath).toLowerCase();
  if (!CONVERTIBLE_EXTENSIONS.has(ext)) {
    return { ok: false, reason: `Unsupported Office extension: ${ext}` };
  }

  const soffice = resolveSofficeBinary();
  if (!soffice) {
    return { ok: false, reason: 'Headless LibreOffice not installed on host.' };
  }

  try {
    const stat = fs.statSync(targetPath);
    const cacheKey = crypto
      .createHash('sha1')
      .update(`${targetPath}|${stat.mtimeMs}|${stat.size}`)
      .digest('hex')
      .slice(0, 20);

    const cacheDir = path.join(params.cacheRootDir, 'office-pdf-cache');
    fs.mkdirSync(cacheDir, { recursive: true });
    const cachedPdfPath = path.join(cacheDir, `${cacheKey}.pdf`);

    if (fs.existsSync(cachedPdfPath)) {
      const pdfBytes = fs.readFileSync(cachedPdfPath);
      if (pdfBytes.byteLength > 0 && pdfBytes.byteLength <= MAX_PDF_BYTES) {
        return {
          ok: true,
          pdfBase64: pdfBytes.toString('base64'),
          engine: 'libreoffice',
          cached: true,
        };
      }
    }

    const workDir = path.join(cacheDir, `tmp-${cacheKey}`);
    fs.mkdirSync(workDir, { recursive: true });

    try {
      await execFileAsync(
        soffice,
        ['--headless', '--nologo', '--nofirststartwizard', '--convert-to', 'pdf', '--outdir', workDir, targetPath],
        { timeout: CONVERSION_TIMEOUT_MS, windowsHide: true },
      );

      const producedName = `${path.basename(targetPath, ext)}.pdf`;
      const producedPath = path.join(workDir, producedName);
      if (!fs.existsSync(producedPath)) {
        return { ok: false, reason: 'Converter completed without producing a PDF file.' };
      }

      const pdfBytes = fs.readFileSync(producedPath);
      if (pdfBytes.byteLength === 0 || pdfBytes.byteLength > MAX_PDF_BYTES) {
        return { ok: false, reason: 'Converted PDF exceeded size limits.' };
      }

      fs.copyFileSync(producedPath, cachedPdfPath);
      pruneStaleCache(cacheDir, cachedPdfPath);

      return {
        ok: true,
        pdfBase64: pdfBytes.toString('base64'),
        engine: 'libreoffice',
        cached: false,
      };
    } finally {
      try {
        fs.rmSync(workDir, { recursive: true, force: true });
      } catch {
        // Ignore temp dir cleanup error.
      }
    }
  } catch (err: unknown) {
    return {
      ok: false,
      reason: err instanceof Error ? err.message : String(err),
    };
  }
}
