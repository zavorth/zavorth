import { readFileSync } from 'node:fs';
import path from 'node:path';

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
