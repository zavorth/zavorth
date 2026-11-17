import fs from 'node:fs';
import path from 'node:path';
import type {
  HttpClientPort,
  HttpClientResponse,
  SourceTransportConfig,
  SourceTransportPort,
  TransportFetchOptions,
  TransportFetchResult,
} from '../../../../contracts/capability/source/SourceTransportContract.js';

export class NativeFetchHttpClient implements HttpClientPort {
  public async fetch(
    url: string,
    options: { signal?: AbortSignal; headers?: Readonly<Record<string, string>> }
  ): Promise<HttpClientResponse> {
    const res = await fetch(url, options);
    return {
      ok: res.ok,
      status: res.status,
      statusText: res.statusText,
      arrayBuffer: () => res.arrayBuffer(),
    };
  }
}

export class HttpTransport implements SourceTransportPort {
  public readonly id = 'http';
  public readonly supportedSchemes = ['https', 'http'] as const;

  constructor(private readonly httpClient: HttpClientPort = new NativeFetchHttpClient()) {}

  public canHandle(uri: string, config: SourceTransportConfig): boolean {
    if (!uri.startsWith('http://') && !uri.startsWith('https://')) return false;
    if (config.requireTls && uri.startsWith('http://')) return false;

    const host = this.extractHost(uri);
    if (!host) return false;

    if (config.blockedHosts.includes(host)) return false;
    if (config.allowedHosts.length > 0 && !config.allowedHosts.includes(host)) return false;

    return true;
  }

  public async fetch(uri: string, options: TransportFetchOptions): Promise<TransportFetchResult> {
    const maxBytes = options.config?.maxBytes || 10_000_000;
    const timeoutMs = options.config?.timeoutMs || 30_000;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);

    try {
      const response = await this.httpClient.fetch(uri, {
        signal: controller.signal,
        headers: options.customHeaders,
      });

      if (!response.ok) {
        return {
          ok: false,
          transportId: this.id,
          resolvedPath: options.destinationDir,
          error: `HTTP ${response.status}: ${response.statusText}`,
        };
      }

      const buffer = Buffer.from(await response.arrayBuffer());
      if (buffer.length > maxBytes) {
        return {
          ok: false,
          transportId: this.id,
          resolvedPath: options.destinationDir,
          error: `Payload size (${buffer.length} bytes) exceeds maximum allowed (${maxBytes} bytes).`,
        };
      }

      const fileName = path.basename(new URL(uri).pathname) || 'downloaded-capability.tar.gz';
      const targetFile = path.join(options.destinationDir, fileName);
      fs.mkdirSync(options.destinationDir, { recursive: true });
      fs.writeFileSync(targetFile, buffer);

      return {
        ok: true,
        transportId: this.id,
        resolvedPath: targetFile,
        metadata: {
          publisher: new URL(uri).hostname,
          isLocal: false,
          packageDir: options.destinationDir,
        },
      };
    } catch (error: unknown) {
      const message = error instanceof Error ? error.message : String(error);
      return {
        ok: false,
        transportId: this.id,
        resolvedPath: options.destinationDir,
        error: `HTTP fetch failed: ${message}`,
      };
    } finally {
      clearTimeout(timer);
    }
  }

  private extractHost(uri: string): string | null {
    try {
      return new URL(uri).hostname;
    } catch {
      return null;
    }
  }
}
