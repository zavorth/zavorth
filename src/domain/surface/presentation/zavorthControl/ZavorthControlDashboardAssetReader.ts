import fs from 'fs';
import path from 'path';
import { config } from '../../../../shared/config/index.js';

/**
 * Canonical reader for the shipped ZavorthControl dashboard.
 *
 * The dashboard that operators actually open at /zavorthControl is the built
 * bundle under assets/zavorth-control. The old web-console runtime shell used to
 * be a second, inlined copy of an operator surface; it was never served over
 * HTTP and was removed. These QA gates inspect the dashboard that ships, so
 * there is exactly one definition of what "the web surface" means.
 *
 * Files are discovered from the tree rather than pinned by name: a rebuild that
 * adds or renames a stylesheet must be covered by the same gate without editing
 * this reader.
 */

export type ZavorthControlDashboardAssetKind = 'html' | 'script' | 'styles';

/** Directory (relative to the project root) holding the served dashboard. */
export const ZAVORTH_CONTROL_DASHBOARD_ASSET_DIR = ['assets', 'zavorth-control'] as const;

/** Dashboards bootstrap their own client script; bridge first so session wiring is read early. */
const SCRIPT_FILE_ORDER: Record<string, number> = {
  'runtime-bridge.js': 0,
  'app.js': 1,
  'pages.js': 2,
};

export type ZavorthControlDashboardAssetReaderOptions = {
  projectRoot?: string;
  existsSync?: (targetPath: string) => boolean;
  readFileSync?: (targetPath: string, encoding: BufferEncoding) => string;
  readdirSync?: (targetPath: string) => string[];
};

export class ZavorthControlDashboardAssetReader {
  private readonly assetRoot: string;
  private readonly existsSync: (targetPath: string) => boolean;
  private readonly readFileSync: (targetPath: string, encoding: BufferEncoding) => string;
  private readonly readdirSync: (targetPath: string) => string[];

  public constructor(options: ZavorthControlDashboardAssetReaderOptions = {}) {
    const projectRoot = options.projectRoot || config.projectRoot || process.cwd();
    this.assetRoot = path.resolve(
      projectRoot,
      ...ZAVORTH_CONTROL_DASHBOARD_ASSET_DIR,
    );
    this.existsSync = options.existsSync || ((targetPath) => fs.existsSync(targetPath));
    this.readFileSync = options.readFileSync || ((targetPath, encoding) => fs.readFileSync(targetPath, encoding));
    this.readdirSync = options.readdirSync || ((targetPath) => fs.readdirSync(targetPath));
  }

  /** Absolute path of the served dashboard root. Exposed for diagnostics and gates. */
  public getAssetRoot(): string {
    return this.assetRoot;
  }

  /** True when the dashboard shell is present in this checkout. */
  public hasDashboardShell(): boolean {
    return this.existsSync(path.join(this.assetRoot, 'index.html'));
  }

  /**
   * Reads one dashboard asset as text. An absent shell returns an empty string so
   * gates report a missing marker instead of throwing on a fresh checkout.
   */
  public read(kind: ZavorthControlDashboardAssetKind): string {
    switch (kind) {
      case 'html':
        return this.readEntrypoint('index.html');
      case 'script':
        return this.readScript();
      case 'styles':
        return this.readStyles();
      default:
        return '';
    }
  }

  private readEntrypoint(fileName: string): string {
    const target = path.join(this.assetRoot, fileName);
    return this.readText(target);
  }

  private readScript(): string {
    const files = this.listDirectory(path.join(this.assetRoot, 'scripts'), '.js');
    const ordered = [...files].sort((left, right) => this.scriptOrder(left) - this.scriptOrder(right));
    return this.concat(ordered);
  }

  private readStyles(): string {
    const files = this.listDirectory(path.join(this.assetRoot, 'styles'), '.css');
    return this.concat(files);
  }

  private listDirectory(directory: string, extension: string): string[] {
    if (!this.existsSync(directory)) {
      return [];
    }
    return this.readdirSync(directory)
      .filter((entry) => entry.toLowerCase().endsWith(extension))
      .map((entry) => path.join(directory, entry));
  }

  private scriptOrder(filePath: string): number {
    const name = path.basename(filePath);
    return SCRIPT_FILE_ORDER[name] ?? Number.MAX_SAFE_INTEGER;
  }

  private concat(filePaths: string[]): string {
    return filePaths.map((filePath) => this.readText(filePath)).filter((text) => text.length > 0).join('\n');
  }

  private readText(target: string): string {
    if (!this.existsSync(target)) {
      return '';
    }
    try {
      return this.readFileSync(target, 'utf8');
    } catch {
      return '';
    }
  }
}