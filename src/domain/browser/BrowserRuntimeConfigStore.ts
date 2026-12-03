import fs from 'node:fs';
import path from 'node:path';
import { logger } from '../../logger.js';
import {
  createDefaultBrowserRuntimeConfig,
  type BrowserRuntimeConfig,
  type BrowserRuntimeConfigStorePort,
} from './BrowserRuntimeContract.js';
import { coerceBrowserRuntimeConfig } from './BrowserRuntimeConfigCodec.js';
import { validateBrowserRuntimeConfig } from './BrowserRuntimeResolver.js';

export interface BrowserRuntimeConfigStoreOptions {
  readonly filePath?: string;
  readonly projectRoot?: string;
}

/** File-backed configuration shared by the runtime and the governed subsystem. */
export class BrowserRuntimeConfigStore implements BrowserRuntimeConfigStorePort {
  private readonly filePath: string;
  private readonly defaults: BrowserRuntimeConfig;

  constructor(options?: BrowserRuntimeConfigStoreOptions) {
    const projectRoot = options?.projectRoot ?? process.cwd();
    this.defaults = createDefaultBrowserRuntimeConfig(projectRoot);
    this.filePath = options?.filePath
      ?? path.resolve(projectRoot, 'data', 'operational-memory', 'selfconfig', 'browser.json');
  }

  public load(): BrowserRuntimeConfig {
    if (!fs.existsSync(this.filePath)) return this.defaults;

    try {
      const raw: unknown = JSON.parse(fs.readFileSync(this.filePath, 'utf8'));
      const candidate = coerceBrowserRuntimeConfig(raw, this.defaults);
      const errors = validateBrowserRuntimeConfig(candidate);
      if (errors.length > 0) {
        logger.warn('[BrowserRuntimeConfigStore] Ignoring invalid persisted configuration', {
          filePath: this.filePath,
          errors,
        });
        return this.defaults;
      }
      return candidate;
    } catch (error) {
      logger.warn('[BrowserRuntimeConfigStore] Failed to read persisted configuration', {
        filePath: this.filePath,
        error: error instanceof Error ? error.message : String(error),
      });
      return this.defaults;
    }
  }

  public save(config: BrowserRuntimeConfig): void {
    const errors = validateBrowserRuntimeConfig(config);
    if (errors.length > 0) {
      throw new Error(`Invalid browser runtime configuration: ${errors.join('; ')}`);
    }

    fs.mkdirSync(path.dirname(this.filePath), { recursive: true });
    const temporaryPath = `${this.filePath}.${process.pid}.tmp`;
    fs.writeFileSync(temporaryPath, `${JSON.stringify(config, null, 2)}\n`, 'utf8');
    fs.renameSync(temporaryPath, this.filePath);
  }

  public getPath(): string {
    return this.filePath;
  }
}
