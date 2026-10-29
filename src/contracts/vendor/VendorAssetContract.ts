/**
 * VendorAssetContract.ts
 *
 * Formal contracts for the Zavorth Local Vendor Asset Cache subsystem (Evolution 2).
 * Governs offline asset caching, SHA-256 integrity verification, and multi-context resolution.
 */

export interface VendorAssetItem {
  readonly package: string;
  readonly version: string;
  readonly relativePath: string;
  readonly sha256: string;
  readonly contentType: string;
  readonly sizeBytes: number;
}

export interface VendorManifest {
  readonly version: 1;
  readonly updatedAt: string;
  readonly assets: Record<string, VendorAssetItem>;
}

export interface IVendorAssetRepository {
  hasAsset(packageName: string, relativePath: string): Promise<boolean>;
  getAssetPath(packageName: string, relativePath: string): Promise<string | null>;
  getAssetContent(packageName: string, relativePath: string): Promise<Buffer | null>;
  verifyIntegrity(packageName: string, relativePath: string): Promise<{ valid: boolean; reason?: string }>;
  seedCoreVisualizers(): Promise<void>;
}

export interface IVendorAssetResolver {
  resolveUrl(vendorToken: string, context: 'http' | 'electron' | 'inline'): Promise<string>;
}
