import fs from 'node:fs';
import path from 'node:path';
import type {
  SourceTransportConfig,
  SourceTransportPort,
  TransportFetchOptions,
  TransportFetchResult,
} from '../../../../contracts/capability/source/SourceTransportContract.js';

export class LocalFsTransport implements SourceTransportPort {
  public readonly id = 'local-fs';
  public readonly supportedSchemes = ['file', 'path'] as const;

  public canHandle(uri: string, _config: SourceTransportConfig): boolean {
    const cleanUri = this.normalizeUri(uri);
    try {
      return fs.existsSync(cleanUri);
    } catch {
      return false;
    }
  }

  public async fetch(uri: string, options: TransportFetchOptions): Promise<TransportFetchResult> {
    const cleanUri = this.normalizeUri(uri);
    const resolvedPath = path.resolve(cleanUri);

    if (!fs.existsSync(resolvedPath)) {
      return {
        ok: false,
        transportId: this.id,
        resolvedPath,
        error: `Local path does not exist: ${resolvedPath}`,
      };
    }

    const stat = fs.statSync(resolvedPath);
    if (stat.isDirectory()) {
      return {
        ok: true,
        transportId: this.id,
        resolvedPath,
        metadata: { isLocal: true },
      };
    }

    // For local files (e.g. archives), copy to destination directory
    const targetFile = path.join(options.destinationDir, path.basename(resolvedPath));
    fs.mkdirSync(options.destinationDir, { recursive: true });
    fs.copyFileSync(resolvedPath, targetFile);

    return {
      ok: true,
      transportId: this.id,
      resolvedPath: targetFile,
      metadata: { isLocal: true },
    };
  }

  private normalizeUri(uri: string): string {
    if (uri.startsWith('file://')) {
      return uri.slice(7);
    }
    return uri;
  }
}
