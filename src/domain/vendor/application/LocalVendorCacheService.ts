import * as crypto from 'node:crypto';
import * as fs from 'node:fs';
import * as path from 'node:path';
import type {
  IVendorAssetRepository,
  IVendorAssetResolver,
  VendorAssetItem,
  VendorManifest,
} from '../../../contracts/vendor/VendorAssetContract.js';
import { logger } from '../../../logger.js';

export class LocalVendorCacheService implements IVendorAssetRepository, IVendorAssetResolver {
  private readonly vendorDir: string;
  private readonly manifestPath: string;

  public constructor(baseDir?: string) {
    this.vendorDir = baseDir || path.join(process.cwd(), '.zavorth', 'vendor');
    this.manifestPath = path.join(this.vendorDir, 'manifest.json');
  }

  public getVendorDirectory(): string {
    return this.vendorDir;
  }

  public ensureDirectories(): void {
    if (!fs.existsSync(this.vendorDir)) {
      fs.mkdirSync(this.vendorDir, { recursive: true });
    }
  }

  public calculateSha256(content: Buffer | string): string {
    const buffer = typeof content === 'string' ? Buffer.from(content, 'utf8') : content;
    return crypto.createHash('sha256').update(buffer).digest('hex');
  }

  public writeAsset(
    pkg: string,
    relativePath: string,
    version: string,
    contentType: string,
    content: Buffer | string,
  ): VendorAssetItem {
    this.ensureDirectories();
    const pkgDir = path.join(this.vendorDir, pkg);
    if (!fs.existsSync(pkgDir)) {
      fs.mkdirSync(pkgDir, { recursive: true });
    }

    const filePath = path.join(pkgDir, relativePath);
    const parentDir = path.dirname(filePath);
    if (!fs.existsSync(parentDir)) {
      fs.mkdirSync(parentDir, { recursive: true });
    }

    const buffer = typeof content === 'string' ? Buffer.from(content, 'utf8') : content;
    fs.writeFileSync(filePath, buffer);

    const sha256 = this.calculateSha256(buffer);
    const assetItem: VendorAssetItem = {
      package: pkg,
      version,
      relativePath,
      sha256,
      contentType,
      sizeBytes: buffer.byteLength,
    };

    this.recordInManifest(assetItem);
    return assetItem;
  }

  private recordInManifest(asset: VendorAssetItem): void {
    let manifest: VendorManifest = {
      version: 1,
      updatedAt: new Date().toISOString(),
      assets: {},
    };

    if (fs.existsSync(this.manifestPath)) {
      try {
        const raw = fs.readFileSync(this.manifestPath, 'utf8');
        manifest = JSON.parse(raw) as VendorManifest;
      } catch (error) { logger.debug('Fall back to clean manifest structure if corrupt', error); }
    }

    const key = `${asset.package}/${asset.relativePath}`;
    const updatedAssets = { ...manifest.assets, [key]: asset };

    const updatedManifest: VendorManifest = {
      version: 1,
      updatedAt: new Date().toISOString(),
      assets: updatedAssets,
    };

    fs.writeFileSync(this.manifestPath, JSON.stringify(updatedManifest, null, 2), 'utf8');
  }

  public async hasAsset(packageName: string, relativePath: string): Promise<boolean> {
    const filePath = path.join(this.vendorDir, packageName, relativePath);
    return fs.existsSync(filePath);
  }

  public async getAssetPath(packageName: string, relativePath: string): Promise<string | null> {
    const filePath = path.join(this.vendorDir, packageName, relativePath);
    return fs.existsSync(filePath) ? filePath : null;
  }

  public async getAssetContent(packageName: string, relativePath: string): Promise<Buffer | null> {
    const filePath = path.join(this.vendorDir, packageName, relativePath);
    if (!fs.existsSync(filePath)) {
      return null;
    }
    return fs.readFileSync(filePath);
  }

  public async verifyIntegrity(
    packageName: string,
    relativePath: string,
  ): Promise<{ valid: boolean; reason?: string }> {
    const key = `${packageName}/${relativePath}`;
    if (!fs.existsSync(this.manifestPath)) {
      return { valid: false, reason: 'Manifest not found' };
    }

    let manifest: VendorManifest;
    try {
      manifest = JSON.parse(fs.readFileSync(this.manifestPath, 'utf8')) as VendorManifest;
    } catch {
      return { valid: false, reason: 'Manifest is unreadable or malformed' };
    }

    const entry = manifest.assets[key];
    if (!entry) {
      return { valid: false, reason: `Asset not registered in manifest: ${key}` };
    }

    const filePath = path.join(this.vendorDir, packageName, relativePath);
    if (!fs.existsSync(filePath)) {
      return { valid: false, reason: `Physical file missing: ${filePath}` };
    }

    const content = fs.readFileSync(filePath);
    const currentHash = this.calculateSha256(content);

    if (currentHash !== entry.sha256) {
      return {
        valid: false,
        reason: `Checksum mismatch: expected ${entry.sha256}, got ${currentHash}`,
      };
    }

    return { valid: true };
  }

  public async resolveUrl(
    vendorToken: string,
    context: 'http' | 'electron' | 'inline',
  ): Promise<string> {
    const parts = vendorToken.split('/');
    const pkg = parts[0];
    const rel = parts.slice(1).join('/');

    const integrity = await this.verifyIntegrity(pkg, rel);
    if (!integrity.valid) {
      throw new Error(`Vendor asset integrity check failed for ${vendorToken}: ${integrity.reason}`);
    }

    if (context === 'http') {
      return `/api/vendor/${pkg}/${rel}`;
    }
    if (context === 'electron') {
      return `zavorth-vendor://${pkg}/${rel}`;
    }

    const filePath = path.join(this.vendorDir, pkg, rel);
    return fs.readFileSync(filePath, 'utf8');
  }

  public async seedCoreVisualizers(): Promise<void> {
    this.ensureDirectories();

    // Built-in core visualizer fallbacks for offline environments
    const fallbacks: Array<{
      pkg: string;
      rel: string;
      version: string;
      contentType: string;
      code: string;
    }> = [
      {
        pkg: 'chartjs',
        rel: 'chart.umd.js',
        version: '4.4.1',
        contentType: 'application/javascript',
        code: '/* Zavorth Offline Chart.js Engine Shim */ window.Chart = window.Chart || class Chart { constructor(ctx, config) { this.ctx = ctx; this.config = config; } render() {} destroy() {} };',
      },
      {
        pkg: 'mermaid',
        rel: 'mermaid.min.js',
        version: '11.4.0',
        contentType: 'application/javascript',
        code: '/* Zavorth Offline Mermaid Engine Shim */ window.mermaid = window.mermaid || { initialize() {}, render(id, text) { return Promise.resolve({ svg: "<svg><text>" + text + "</text></svg>" }); } };',
      },
      {
        pkg: 'leaflet',
        rel: 'leaflet.js',
        version: '1.9.4',
        contentType: 'application/javascript',
        code: '/* Zavorth Offline Leaflet Engine Shim */ window.L = window.L || { map() { return { setView() { return this; } }; } };',
      },
      {
        pkg: 'katex',
        rel: 'katex.min.js',
        version: '0.16.9',
        contentType: 'application/javascript',
        code: '/* Zavorth Offline KaTeX Engine Shim */ window.katex = window.katex || { renderToString(expr) { return "<span>" + expr + "</span>"; } };',
      },
    ];

    for (const item of fallbacks) {
      const alreadyHas = await this.hasAsset(item.pkg, item.rel);
      if (!alreadyHas) {
        this.writeAsset(item.pkg, item.rel, item.version, item.contentType, item.code);
      }
    }
  }
}
