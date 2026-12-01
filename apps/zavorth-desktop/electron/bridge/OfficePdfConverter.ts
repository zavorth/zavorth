import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import * as crypto from 'node:crypto';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';

const execFileAsync = promisify(execFile);

const CONVERSION_TIMEOUT_MS = 20_000;
const PROBE_TIMEOUT_MS = 3_000;
const CACHE_TTL_MS = 24 * 60 * 60 * 1000;
const MAX_PDF_BYTES = 20 * 1024 * 1024;

const OOXML_EXTENSIONS = new Set(['.docx', '.doc', '.rtf', '.pptx', '.ppt', '.xlsx', '.xls']);
const OPENDOC_EXTENSIONS = new Set(['.odt', '.odp', '.ods']);
const MARKUP_EXTENSIONS = new Set(['.md', '.markdown', '.rst', '.tex', '.epub', '.html', '.htm']);
const APPLE_IWORK_EXTENSIONS = new Set(['.pages', '.key', '.numbers']);

export interface OfficePdfEngineInfo {
  readonly id: string;
  readonly label: string;
  readonly kind: 'builtin' | 'custom';
  readonly available: boolean;
}

export interface OfficePdfConversionResult {
  readonly ok: boolean;
  readonly pdfBase64?: string;
  readonly engine?: string;
  readonly cached?: boolean;
  readonly availableEngines?: readonly OfficePdfEngineInfo[];
  readonly reason?: string;
}

export interface IOfficePdfEngine {
  readonly id: string;
  readonly label: string;
  readonly kind: 'builtin' | 'custom';
  supportsExtension(ext: string): boolean;
  priorityForExtension(ext: string): number;
  isAvailable(): Promise<boolean>;
  convert(inputPath: string, workDir: string): Promise<string | null>;
}

interface CustomConverterConfigEntry {
  readonly id: string;
  readonly label: string;
  readonly command: string;
  readonly args: readonly string[];
  readonly extensions?: readonly string[];
  readonly priority?: number;
}

const resolvedBinaryCache = new Map<string, string | null>();

async function findBinaryOnPath(names: readonly string[], extraPaths: readonly string[]): Promise<string | null> {
  const cacheKey = `${names.join(',')}|${extraPaths.join(',')}`;
  if (resolvedBinaryCache.has(cacheKey)) {
    return resolvedBinaryCache.get(cacheKey) ?? null;
  }

  const locator = process.platform === 'win32' ? 'where' : 'which';
  for (const name of names) {
    try {
      const { stdout } = await execFileAsync(locator, [name], {
        timeout: PROBE_TIMEOUT_MS,
        windowsHide: true,
      });
      const firstLine = stdout
        .split(/\r?\n/)
        .map((line) => line.trim())
        .find((line) => line.length > 0 && fs.existsSync(line));
      if (firstLine) {
        resolvedBinaryCache.set(cacheKey, firstLine);
        return firstLine;
      }
    } catch {
      // Binary not on PATH; continue checking other names and fallback paths.
    }
  }

  for (const candidate of extraPaths) {
    if (fs.existsSync(candidate)) {
      resolvedBinaryCache.set(cacheKey, candidate);
      return candidate;
    }
  }

  resolvedBinaryCache.set(cacheKey, null);
  return null;
}

function createLibreOfficeEngine(): IOfficePdfEngine {
  const extraPaths =
    process.platform === 'win32'
      ? [
          'C:\\Program Files\\LibreOffice\\program\\soffice.exe',
          'C:\\Program Files (x86)\\LibreOffice\\program\\soffice.exe',
          'C:\\Program Files\\Collabora Office\\program\\soffice.exe',
        ]
      : process.platform === 'darwin'
        ? [
            '/Applications/LibreOffice.app/Contents/MacOS/soffice',
            '/Applications/Collabora Office.app/Contents/MacOS/soffice',
          ]
        : ['/usr/bin/soffice', '/usr/local/bin/soffice', '/snap/bin/libreoffice'];

  return {
    id: 'libreoffice',
    label: 'LibreOffice / Collabora',
    kind: 'builtin',
    supportsExtension(ext: string): boolean {
      return OOXML_EXTENSIONS.has(ext) || OPENDOC_EXTENSIONS.has(ext);
    },
    priorityForExtension(ext: string): number {
      if (OPENDOC_EXTENSIONS.has(ext)) return 100;
      if (OOXML_EXTENSIONS.has(ext)) return 90;
      return 50;
    },
    async isAvailable(): Promise<boolean> {
      const bin = await findBinaryOnPath(['soffice', 'libreoffice'], extraPaths);
      return bin !== null;
    },
    async convert(inputPath: string, workDir: string): Promise<string | null> {
      const bin = await findBinaryOnPath(['soffice', 'libreoffice'], extraPaths);
      if (!bin) return null;
      await execFileAsync(
        bin,
        ['--headless', '--nologo', '--nofirststartwizard', '--convert-to', 'pdf', '--outdir', workDir, inputPath],
        { timeout: CONVERSION_TIMEOUT_MS, windowsHide: true },
      );
      const ext = path.extname(inputPath);
      const producedPath = path.join(workDir, `${path.basename(inputPath, ext)}.pdf`);
      return fs.existsSync(producedPath) ? producedPath : null;
    },
  };
}

function createOnlyOfficeEngine(): IOfficePdfEngine {
  const extraPaths =
    process.platform === 'win32'
      ? [
          'C:\\Program Files\\ONLYOFFICE\\DesktopEditors\\converter\\x2t.exe',
          'C:\\Program Files (x86)\\ONLYOFFICE\\DesktopEditors\\converter\\x2t.exe',
        ]
      : process.platform === 'darwin'
        ? ['/Applications/ONLYOFFICE.app/Contents/MacOS/converter/x2t']
        : ['/opt/onlyoffice/desktopeditors/converter/x2t', '/usr/bin/x2t'];

  return {
    id: 'onlyoffice',
    label: 'ONLYOFFICE Desktop Editors',
    kind: 'builtin',
    supportsExtension(ext: string): boolean {
      return OOXML_EXTENSIONS.has(ext) || OPENDOC_EXTENSIONS.has(ext);
    },
    priorityForExtension(ext: string): number {
      if (OOXML_EXTENSIONS.has(ext)) return 88;
      if (OPENDOC_EXTENSIONS.has(ext)) return 85;
      return 45;
    },
    async isAvailable(): Promise<boolean> {
      const bin = await findBinaryOnPath(['x2t'], extraPaths);
      return bin !== null;
    },
    async convert(inputPath: string, workDir: string): Promise<string | null> {
      const bin = await findBinaryOnPath(['x2t'], extraPaths);
      if (!bin) return null;
      const ext = path.extname(inputPath);
      const outputPath = path.join(workDir, `${path.basename(inputPath, ext)}.pdf`);
      await execFileAsync(bin, [inputPath, outputPath], {
        timeout: CONVERSION_TIMEOUT_MS,
        windowsHide: true,
      });
      return fs.existsSync(outputPath) ? outputPath : null;
    },
  };
}

function createWindowsOfficeComEngine(): IOfficePdfEngine {
  let cachedAvailable: boolean | undefined;

  return {
    id: 'microsoft-office-com',
    label: 'Microsoft Office (Native COM)',
    kind: 'builtin',
    supportsExtension(ext: string): boolean {
      return process.platform === 'win32' && OOXML_EXTENSIONS.has(ext);
    },
    priorityForExtension(ext: string): number {
      return OOXML_EXTENSIONS.has(ext) ? 100 : 0;
    },
    async isAvailable(): Promise<boolean> {
      if (process.platform !== 'win32') return false;
      if (cachedAvailable !== undefined) return cachedAvailable;
      try {
        const probeScript =
          'try { $t = [Type]::GetTypeFromProgID("Word.Application"); if ($t) { Write-Output "OK" } } catch {}';
        const { stdout } = await execFileAsync(
          'powershell.exe',
          ['-NoProfile', '-NonInteractive', '-Command', probeScript],
          { timeout: PROBE_TIMEOUT_MS, windowsHide: true },
        );
        cachedAvailable = stdout.trim() === 'OK';
      } catch {
        cachedAvailable = false;
      }
      return cachedAvailable;
    },
    async convert(inputPath: string, workDir: string): Promise<string | null> {
      if (process.platform !== 'win32') return null;
      const ext = path.extname(inputPath).toLowerCase();
      const outputPath = path.join(workDir, `${path.basename(inputPath, ext)}.pdf`);
      const safeIn = inputPath.replace(/'/g, "''");
      const safeOut = outputPath.replace(/'/g, "''");

      let psScript = '';
      if (ext === '.docx' || ext === '.doc' || ext === '.rtf') {
        psScript = [
          '$app = New-Object -ComObject Word.Application',
          '$app.Visible = $false',
          '$app.DisplayAlerts = 0',
          `try { $doc = $app.Documents.Open('${safeIn}', $false, $true); $doc.SaveAs2('${safeOut}', 17); $doc.Close($false) } finally { $app.Quit() }`,
        ].join('; ');
      } else if (ext === '.pptx' || ext === '.ppt') {
        psScript = [
          '$app = New-Object -ComObject PowerPoint.Application',
          `try { $pres = $app.Presentations.Open('${safeIn}', $true, $false, $false); $pres.SaveAs('${safeOut}', 32); $pres.Close() } finally { $app.Quit() }`,
        ].join('; ');
      } else if (ext === '.xlsx' || ext === '.xls') {
        psScript = [
          '$app = New-Object -ComObject Excel.Application',
          '$app.Visible = $false',
          '$app.DisplayAlerts = $false',
          `try { $wb = $app.Workbooks.Open('${safeIn}', 0, $true); $wb.ExportAsFixedFormat(0, '${safeOut}'); $wb.Close($false) } finally { $app.Quit() }`,
        ].join('; ');
      } else {
        return null;
      }

      await execFileAsync(
        'powershell.exe',
        ['-NoProfile', '-NonInteractive', '-Command', psScript],
        { timeout: CONVERSION_TIMEOUT_MS, windowsHide: true },
      );
      return fs.existsSync(outputPath) ? outputPath : null;
    },
  };
}

function createMacOsIWorkEngine(): IOfficePdfEngine {
  return {
    id: 'macos-iwork',
    label: 'Apple Pages / Keynote / Numbers',
    kind: 'builtin',
    supportsExtension(ext: string): boolean {
      return process.platform === 'darwin' && APPLE_IWORK_EXTENSIONS.has(ext);
    },
    priorityForExtension(ext: string): number {
      return APPLE_IWORK_EXTENSIONS.has(ext) ? 95 : 0;
    },
    async isAvailable(): Promise<boolean> {
      return process.platform === 'darwin' && fs.existsSync('/usr/bin/osascript');
    },
    async convert(inputPath: string, workDir: string): Promise<string | null> {
      if (process.platform !== 'darwin') return null;
      const ext = path.extname(inputPath).toLowerCase();
      const outputPath = path.join(workDir, `${path.basename(inputPath, ext)}.pdf`);
      const appName = ext === '.pages' ? 'Pages' : ext === '.key' ? 'Keynote' : 'Numbers';
      const script = `tell application "${appName}" to set d to open POSIX file "${inputPath}"\ntell application "${appName}" to export d to POSIX file "${outputPath}" as PDF\ntell application "${appName}" to close d saving no`;
      await execFileAsync('/usr/bin/osascript', ['-e', script], {
        timeout: CONVERSION_TIMEOUT_MS,
      });
      return fs.existsSync(outputPath) ? outputPath : null;
    },
  };
}

function createPandocEngine(): IOfficePdfEngine {
  return {
    id: 'pandoc',
    label: 'Pandoc CLI',
    kind: 'builtin',
    supportsExtension(ext: string): boolean {
      return MARKUP_EXTENSIONS.has(ext) || ext === '.docx' || ext === '.odt' || ext === '.rtf';
    },
    priorityForExtension(ext: string): number {
      if (MARKUP_EXTENSIONS.has(ext)) return 95;
      return 60;
    },
    async isAvailable(): Promise<boolean> {
      const bin = await findBinaryOnPath(['pandoc'], []);
      return bin !== null;
    },
    async convert(inputPath: string, workDir: string): Promise<string | null> {
      const bin = await findBinaryOnPath(['pandoc'], []);
      if (!bin) return null;
      const ext = path.extname(inputPath);
      const outputPath = path.join(workDir, `${path.basename(inputPath, ext)}.pdf`);
      await execFileAsync(bin, [inputPath, '-o', outputPath], {
        timeout: CONVERSION_TIMEOUT_MS,
        windowsHide: true,
      });
      return fs.existsSync(outputPath) ? outputPath : null;
    },
  };
}

function loadCustomUserEngines(): IOfficePdfEngine[] {
  const configPath = path.join(os.homedir(), '.zavorth', 'office-converters.json');
  if (!fs.existsSync(configPath)) return [];
  try {
    const raw = fs.readFileSync(configPath, 'utf-8');
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    const engines: IOfficePdfEngine[] = [];
    for (const item of parsed) {
      if (!item || typeof item !== 'object') continue;
      const entry = item as Partial<CustomConverterConfigEntry>;
      if (
        typeof entry.id !== 'string' ||
        typeof entry.label !== 'string' ||
        typeof entry.command !== 'string' ||
        !Array.isArray(entry.args)
      ) {
        continue;
      }
      const allowedExts =
        Array.isArray(entry.extensions) && entry.extensions.length > 0
          ? new Set(entry.extensions.map((e) => String(e).toLowerCase()))
          : null;
      const configuredPriority = typeof entry.priority === 'number' ? entry.priority : 92;
      const command = entry.command;
      const argTemplates = entry.args.map((a) => String(a));

      engines.push({
        id: entry.id,
        label: entry.label,
        kind: 'custom',
        supportsExtension(ext: string): boolean {
          if (!allowedExts || allowedExts.has('*')) return true;
          return allowedExts.has(ext);
        },
        priorityForExtension(): number {
          return configuredPriority;
        },
        async isAvailable(): Promise<boolean> {
          if (fs.existsSync(command)) return true;
          const found = await findBinaryOnPath([command], []);
          return found !== null;
        },
        async convert(inputPath: string, workDir: string): Promise<string | null> {
          const ext = path.extname(inputPath);
          const outputPath = path.join(workDir, `${path.basename(inputPath, ext)}.pdf`);
          const resolvedArgs = argTemplates.map((arg) =>
            arg
              .replace(/\{input\}/g, inputPath)
              .replace(/\{output\}/g, outputPath)
              .replace(/\{outdir\}/g, workDir),
          );
          await execFileAsync(command, resolvedArgs, {
            timeout: CONVERSION_TIMEOUT_MS,
            windowsHide: true,
          });
          return fs.existsSync(outputPath) ? outputPath : null;
        },
      });
    }
    return engines;
  } catch (error: unknown) {
    console.warn('[OfficePdfConverter] Failed to load custom converters config:', error);
    return [];
  }
}

export class OfficePdfEngineRegistry {
  private readonly engines: IOfficePdfEngine[] = [];

  constructor() {
    this.register(createWindowsOfficeComEngine());
    this.register(createLibreOfficeEngine());
    this.register(createOnlyOfficeEngine());
    this.register(createMacOsIWorkEngine());
    this.register(createPandocEngine());
    for (const custom of loadCustomUserEngines()) {
      this.register(custom);
    }
  }

  register(engine: IOfficePdfEngine): void {
    const existingIdx = this.engines.findIndex((e) => e.id === engine.id);
    if (existingIdx >= 0) {
      this.engines[existingIdx] = engine;
    } else {
      this.engines.push(engine);
    }
  }

  async listEngines(): Promise<OfficePdfEngineInfo[]> {
    const results = await Promise.all(
      this.engines.map(async (engine) => ({
        id: engine.id,
        label: engine.label,
        kind: engine.kind,
        available: await engine.isAvailable(),
      })),
    );
    return results;
  }

  async resolveRankedEngines(ext: string, preferredEngineId?: string): Promise<IOfficePdfEngine[]> {
    const candidates = this.engines.filter((engine) => engine.supportsExtension(ext));
    const checked = await Promise.all(
      candidates.map(async (engine) => ({
        engine,
        available: await engine.isAvailable(),
        score: engine.priorityForExtension(ext),
      })),
    );

    const available = checked.filter((item) => item.available);
    available.sort((a, b) => {
      if (preferredEngineId && preferredEngineId !== 'auto') {
        if (a.engine.id === preferredEngineId) return -1;
        if (b.engine.id === preferredEngineId) return 1;
      }
      return b.score - a.score;
    });

    return available.map((item) => item.engine);
  }
}

export const defaultOfficePdfRegistry = new OfficePdfEngineRegistry();

export async function listAvailableOfficePdfEngines(): Promise<OfficePdfEngineInfo[]> {
  return defaultOfficePdfRegistry.listEngines();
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
 * Agnostic Layer-2 Office-to-PDF conversion pipeline.
 * Dynamically discovers installed engines (MS Office COM, LibreOffice/Collabora,
 * ONLYOFFICE, Apple iWork, Pandoc, plus user-configured custom CLI converters),
 * ranks them per file extension with optional user override, and fails over cleanly.
 */
export async function convertOfficeFileToPdf(params: {
  readonly filePath: string;
  readonly cacheRootDir: string;
  readonly preferredEngineId?: string;
}): Promise<OfficePdfConversionResult> {
  const targetPath = String(params.filePath || '').trim();
  if (!targetPath || !fs.existsSync(targetPath)) {
    return { ok: false, reason: 'Source file not found.' };
  }

  const ext = path.extname(targetPath).toLowerCase();
  const availableEngines = await defaultOfficePdfRegistry.listEngines();
  const rankedEngines = await defaultOfficePdfRegistry.resolveRankedEngines(
    ext,
    params.preferredEngineId,
  );

  if (rankedEngines.length === 0) {
    return {
      ok: false,
      availableEngines,
      reason: `No installed Layer-2 PDF engine supports ${ext || 'this file type'}.`,
    };
  }

  try {
    const stat = fs.statSync(targetPath);
    const enginePreferenceKey = params.preferredEngineId || rankedEngines[0]!.id;
    const cacheKey = crypto
      .createHash('sha1')
      .update(`${targetPath}|${stat.mtimeMs}|${stat.size}|${enginePreferenceKey}`)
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
          engine: rankedEngines[0]!.id,
          cached: true,
          availableEngines,
        };
      }
    }

    const errors: string[] = [];
    for (const engine of rankedEngines) {
      const workDir = path.join(cacheDir, `tmp-${cacheKey}-${engine.id}`);
      fs.mkdirSync(workDir, { recursive: true });
      try {
        const producedPath = await engine.convert(targetPath, workDir);
        if (!producedPath || !fs.existsSync(producedPath)) {
          errors.push(`${engine.id}: produced no PDF output`);
          continue;
        }
        const pdfBytes = fs.readFileSync(producedPath);
        if (pdfBytes.byteLength === 0 || pdfBytes.byteLength > MAX_PDF_BYTES) {
          errors.push(`${engine.id}: PDF exceeded size limits`);
          continue;
        }
        fs.copyFileSync(producedPath, cachedPdfPath);
        pruneStaleCache(cacheDir, cachedPdfPath);
        return {
          ok: true,
          pdfBase64: pdfBytes.toString('base64'),
          engine: engine.id,
          cached: false,
          availableEngines,
        };
      } catch (err: unknown) {
        errors.push(`${engine.id}: ${err instanceof Error ? err.message : String(err)}`);
      } finally {
        try {
          fs.rmSync(workDir, { recursive: true, force: true });
        } catch {
          // Ignore temp dir cleanup error.
        }
      }
    }

    return {
      ok: false,
      availableEngines,
      reason: `All Layer-2 engines failed: ${errors.join('; ')}`,
    };
  } catch (error: unknown) {
    return {
      ok: false,
      availableEngines,
      reason: error instanceof Error ? error.message : String(error),
    };
  }
}
