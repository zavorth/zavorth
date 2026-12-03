import { readFileSync, writeFileSync, renameSync, mkdirSync, existsSync } from 'node:fs';
import path from 'node:path';
import { parseChannelPluginCatalog } from '../../application/plugins/ChannelPluginCatalogContract.js';

/**
 * channelPluginCatalogFile (Phase P8/S0) — the on-disk loader for the
 * declarative channel plugin catalog. IO stays in the infrastructure layer;
 * parsing/policy live in the application contract and the unified registry.
 *
 * Resolution order (all injectable for tests):
 * 1. Explicit path argument.
 * 2. ZAVORTH_CHANNEL_PLUGIN_CATALOG environment variable.
 * 3. The house default: config/channel-plugin-catalog.json (cwd-relative,
 *    matching every other declarative config file in the repository).
 */

export const DEFAULT_CHANNEL_PLUGIN_CATALOG_PATH = 'config/channel-plugin-catalog.json';

export interface ReadChannelPluginCatalogOptions {
  /** Explicit catalog path (absolute or cwd-relative). */
  catalogPath?: string;
  /** Injectable fs reader seam (defaults to readFileSync). */
  readFile?: (filePath: string) => string;
}

/**
 * Read + JSON-parse the catalog document. Throws a single precise Error when
 * the file is missing, unreadable, or not valid JSON — the boot must never
 * guess an activation state.
 */
export function readChannelPluginCatalogRaw(options: ReadChannelPluginCatalogOptions = {}): unknown {
  const explicitPath = options.catalogPath
    || process.env.ZAVORTH_CHANNEL_PLUGIN_CATALOG
    || DEFAULT_CHANNEL_PLUGIN_CATALOG_PATH;
  const filePath = path.isAbsolute(explicitPath) ? explicitPath : path.resolve(process.cwd(), explicitPath);
  const readFile = options.readFile ?? ((candidate: string) => readFileSync(candidate, 'utf8'));

  let contents: string;
  try {
    contents = readFile(filePath);
  } catch (error: unknown) {
    const reason = error instanceof Error ? error.message : String(error);
    throw new Error(
      `Channel plugin catalog is unreadable at "${filePath}": ${reason}. The declarative catalog is the single activation source — provide it (config/channel-plugin-catalog.json) or point ZAVORTH_CHANNEL_PLUGIN_CATALOG at a valid file.`,
    );
  }

  try {
    return JSON.parse(contents) as unknown;
  } catch (error: unknown) {
    const reason = error instanceof Error ? error.message : String(error);
    throw new Error(`Channel plugin catalog at "${filePath}" is not valid JSON: ${reason}`);
  }
}

/**
 * Resolve the primary control-surface channel id from the declarative catalog.
 *
 * The boot layer must never name a channel: the catalog declares which enabled
 * plugin owns the primary surface, and this helper returns that id. Fail-closed
 * when the catalog is invalid or does not declare exactly one enabled primary.
 */
export function resolvePrimaryChannelPluginId(options: ReadChannelPluginCatalogOptions = {}): string {
  const catalogPath = resolveChannelPluginCatalogPath(options);
  const catalog = parseChannelPluginCatalog(readChannelPluginCatalogRaw({ ...options, catalogPath }));
  const primaries = catalog.plugins.filter((entry) => entry.enabled && entry.primary);
  const primary = primaries[0];
  if (primaries.length !== 1 || !primary) {
    throw new Error(
      `Channel plugin catalog at "${catalogPath}" must declare exactly one enabled primary plugin (found ${primaries.length}).`,
    );
  }
  return primary.id;
}

export interface UpdateChannelPluginCatalogOptions extends ReadChannelPluginCatalogOptions {
  /**
   * Pure mutation over the parsed catalog document. Return the SAME document
   * object with the desired changes (enable/disable/primary flips).
   */
  mutate: (document: { version: number; plugins: Array<Record<string, unknown>> }) => void;
  /** Injectable atomic writer seam (defaults to tmp-file + rename). */
  persist?: (filePath: string, contents: string) => void;
}

export function resolveChannelPluginCatalogPath(options: ReadChannelPluginCatalogOptions = {}): string {
  const explicitPath = options.catalogPath
    || process.env.ZAVORTH_CHANNEL_PLUGIN_CATALOG
    || DEFAULT_CHANNEL_PLUGIN_CATALOG_PATH;
  return path.isAbsolute(explicitPath) ? explicitPath : path.resolve(process.cwd(), explicitPath);
}

/**
 * Read → mutate → atomically persist the declarative catalog (P8/S4
 * hot-swap). The file is the single activation source: a runtime toggle
 * lands on disk FIRST (crash-safe: a restart replays the same decision),
 * then the caller reloads it into the registry. Atomic persist = write to a
 * sibling temp file + rename, so a crash mid-write never truncates the
 * catalog. Validation (schema + single-primary) stays in the registry's
 * loadChannelPluginCatalog — the file layer never guesses policy.
 */
export function updateChannelPluginCatalog(options: UpdateChannelPluginCatalogOptions): unknown {
  const filePath = resolveChannelPluginCatalogPath(options);
  const document = readChannelPluginCatalogRaw({ ...options, catalogPath: filePath }) as {
    version: number;
    plugins: Array<Record<string, unknown>>;
  };
  if (!document || !Array.isArray(document.plugins)) {
    throw new Error(`Channel plugin catalog at "${filePath}" has no plugins array; refusing to mutate.`);
  }
  options.mutate(document);

  const contents = `${JSON.stringify(document, null, 2)}\n`;
  const persist = options.persist ?? defaultAtomicPersist;
  try {
    persist(filePath, contents);
  } catch (error: unknown) {
    const reason = error instanceof Error ? error.message : String(error);
    throw new Error(`Channel plugin catalog at "${filePath}" could not be persisted: ${reason}`);
  }
  return document;
}

function defaultAtomicPersist(filePath: string, contents: string): void {
  const tmpPath = `${filePath}.tmp-${process.pid}-${Date.now()}`;
  const dir = path.dirname(filePath);
  if (!existsSync(dir)) {
    mkdirSync(dir, { recursive: true });
  }
  writeFileSync(tmpPath, contents, 'utf8');
  renameSync(tmpPath, filePath);
}
