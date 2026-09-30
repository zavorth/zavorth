import * as http from 'http';

export type ZavorthControlHttpCorsDeps = {
  host: string;
  port: number;
  localBaseUrl: string;
  publicBaseUrl: string | null;
};

export class ZavorthControlHttpBodyError extends Error {
  public readonly statusCode: number;

  constructor(message: string, statusCode = 400) {
    super(message);
    this.name = 'ZavorthControlHttpBodyError';
    this.statusCode = statusCode;
  }
}

export class ZavorthControlHttpSupportService {
  public normalizePath(pathname: string): string {
    if (!pathname || pathname === '/') {
      return '/';
    }
    return pathname.replace(/\/+$/, '');
  }

  public normalizeUrl(value: string | null | undefined): string | null {
    const normalized = String(value || '').trim().replace(/\/+$/, '');
    return normalized.length > 0 ? normalized : null;
  }

  public applyCorsHeaders(
    req: http.IncomingMessage,
    res: http.ServerResponse,
    deps: ZavorthControlHttpCorsDeps,
  ): void {
    const origin = this.normalizeUrl(String(req.headers.origin || ''));
    const allowedOrigins = new Set(
      [
        deps.publicBaseUrl,
        deps.localBaseUrl,
        `http://localhost:${deps.port}`,
        `http://127.0.0.1:${deps.port}`,
        deps.host && !['0.0.0.0', '::', '[::]'].includes(deps.host) ? `http://${deps.host}:${deps.port}`
          : null,
      ].filter(Boolean) as string[],
    );

    if (origin && allowedOrigins.has(origin)) {
      res.setHeader('Access-Control-Allow-Origin', origin);
      res.setHeader('Vary', 'Origin');
    }

    res.setHeader('Access-Control-Allow-Methods', 'GET, POST, DELETE, OPTIONS');
    res.setHeader(
      'Access-Control-Allow-Headers',
      'Content-Type, Authorization, X-Zavorth-Token, X-Zavorth-Identity-Jwt, X-Zavorth-User-Id, X-Zavorth-Profile-Id',
    );
  }

  public handlePreflight(
    req: http.IncomingMessage,
    res: http.ServerResponse,
  ): boolean {
    if (req.method !== 'OPTIONS') {
      return false;
    }

    res.writeHead(200);
    res.end();
    return true;
  }

  public async readJsonBody(req: http.IncomingMessage, byteLimit?: number): Promise<Record<string, unknown>> {
    const body = await this.readRawBody(req, byteLimit);
    if (!body.trim()) {
      return {};
    }
    const parsed: unknown = JSON.parse(body);
    if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) {
      throw new ZavorthControlHttpBodyError('Request body must be an object', 400);
    }
    const checkComplexity = (value: unknown, depth = 1): void => {
      if (depth > 30) {
        throw new ZavorthControlHttpBodyError('Request body structure is too complex', 400);
      }
      if (typeof value === 'object' && value !== null) {
        for (const item of Object.values(value)) {
          checkComplexity(item, depth + 1);
        }
      }
    };
    checkComplexity(parsed);
    return parsed as Record<string, unknown>;
  }

  public readRawBody(req: http.IncomingMessage, byteLimit = 1_048_576): Promise<string> {
    const declaredLength = Number.parseInt(String(req.headers['content-length'] || ''), 10);
    if (Number.isFinite(declaredLength) && declaredLength > byteLimit) {
      return Promise.reject(new ZavorthControlHttpBodyError('Payload too large', 413));
    }

    return new Promise((resolve, reject) => {
      let body = '';
      let totalBytes = 0;
      let rejected = false;

      req.on('data', (chunk: Buffer | string) => {
        if (rejected) return;
        const chunkSize = Buffer.isBuffer(chunk) ? chunk.length : Buffer.byteLength(chunk);
        totalBytes += chunkSize;
        if (totalBytes > byteLimit) {
          rejected = true;
          reject(new ZavorthControlHttpBodyError('Payload too large', 413));
          return;
        }
        body += chunk.toString();
      });

      req.on('end', () => {
        if (!rejected) {
          resolve(body);
        }
      });

      req.on('error', (err) => {
        if (!rejected) {
          reject(err);
        }
      });
    });
  }
}

