import crypto from 'crypto';
import fs from 'fs';
import * as http from 'http';
import { config } from '../../shared/config/index.js';
import { ApiResponse, ForbiddenError, NotFoundError, UnauthorizedError } from '../../contracts/public/errors.js';
import type { PublicErrorDetail } from '../../contracts/public/errors.js';
import { isWeakZavorthControlToken } from '../../application/services/ZavorthControlTokenService.js';
import { logger } from '../../logger.js';

export type RequestHandler = (req: http.IncomingMessage, res: http.ServerResponse) => Promise<void>;
export type PublicApiAccess = 'public' | 'authenticated' | 'admin';
export type PublicCapabilityIdentifier = `${string}.${string}`;

export interface PublicCapability {
  readonly id: PublicCapabilityIdentifier;
}

export type PublicApiRegistrationOptions =
  | {
      readonly access: 'public';
      readonly capability: PublicCapabilityIdentifier;
    }
  | {
      readonly access: 'authenticated' | 'admin';
    };

export interface PublicApiAuthContext {
  userId: string;
  role: 'admin';
  source: 'bearer' | 'api-token-header';
}

export interface EndpointDefinition {
  method: 'GET' | 'POST' | 'PUT' | 'DELETE';
  pathPattern: RegExp;
  handler: RequestHandler;
  access: PublicApiAccess;
  capability?: PublicCapability;
}

export type PublicSurfaceInventoryEntry = Readonly<{
  method: EndpointDefinition['method'];
  pathPattern: string;
  pathPatternFlags: string;
}> & (
  | Readonly<{
      access: 'public';
      capability: PublicCapability;
    }>
  | Readonly<{
      access: 'authenticated' | 'admin';
      capability?: never;
    }>
);

export interface PublicApiRouterOptions {
  authToken?: string | null;
  authTokenProvider?: () => string | null | undefined;
  principalUserId?: string | null;
  principalUserIdProvider?: () => string | null | undefined;
  allowedOrigins?: string[] | '*';
}

declare module 'http' {
  interface IncomingMessage {
    publicApiAuth?: PublicApiAuthContext;
  }
}

export class PublicApiRouter {
  private endpoints: EndpointDefinition[] = [];
  private surfaceInventory: PublicSurfaceInventoryEntry[] = [];

  constructor(private readonly options: PublicApiRouterOptions = {}) {}

  register(
    method: EndpointDefinition['method'],
    pathPattern: RegExp,
    handler: RequestHandler,
    options: PublicApiRegistrationOptions,
  ): void {
    const classification = this.validateRegistrationOptions(options);
    this.assertUniqueRegistration(method, pathPattern);

    const endpoint: EndpointDefinition = {
      method,
      pathPattern,
      handler,
      access: classification.access,
      ...(classification.capability ? { capability: classification.capability } : {}),
    };
    this.endpoints.push(endpoint);
    this.surfaceInventory.push(this.createInventoryEntry(endpoint));
  }

  getPublicSurfaceInventory(): readonly PublicSurfaceInventoryEntry[] {
    return Object.freeze(this.surfaceInventory.slice());
  }

  assertPublicSurfaceIntegrity(): void {
    const inventory = this.getPublicSurfaceInventory();
    const registrationKeys = new Set<string>();

    if (inventory.length !== this.endpoints.length) {
      throw new Error('Public API surface inventory does not match registered endpoints.');
    }

    for (const entry of inventory) {
      if (entry.access !== 'public' && entry.access !== 'authenticated' && entry.access !== 'admin') {
        throw new Error(`Invalid public API access classification for ${entry.method} ${entry.pathPattern}.`);
      }
      if (entry.access === 'public' && !this.isValidPublicCapability(entry.capability?.id)) {
        throw new Error(`Public API route ${entry.method} ${entry.pathPattern} requires a valid public capability.`);
      }

      const registrationKey = this.registrationKey(entry.method, entry.pathPattern, entry.pathPatternFlags);
      if (registrationKeys.has(registrationKey)) {
        throw new Error(`Duplicate public API route registration: ${entry.method} ${entry.pathPattern}.`);
      }
      registrationKeys.add(registrationKey);
    }
  }

  private validateRegistrationOptions(options: PublicApiRegistrationOptions): {
    access: PublicApiAccess;
    capability?: PublicCapability;
  } {
    if (!options || typeof options !== 'object') {
      throw new TypeError('Public API route registration requires an explicit access classification.');
    }

    const access = (options as { access?: unknown }).access;
    if (access === 'public') {
      const capability = (options as { capability?: unknown }).capability;
      if (!this.isValidPublicCapability(capability)) {
        throw new TypeError('Public API public route registration requires an explicit public capability.');
      }
      return {
        access,
        capability: Object.freeze({ id: capability }),
      };
    }
    if (access === 'authenticated' || access === 'admin') {
      return { access };
    }

    throw new TypeError(`Invalid public API access classification: ${String(access)}.`);
  }

  private isValidPublicCapability(value: unknown): value is PublicCapabilityIdentifier {
    return typeof value === 'string' && /^[a-z0-9]+(?:\.[a-z0-9]+)+$/.test(value);
  }

  private assertUniqueRegistration(method: EndpointDefinition['method'], pathPattern: RegExp): void {
    const duplicate = this.endpoints.find((endpoint) => (
      endpoint.method === method
      && endpoint.pathPattern.source === pathPattern.source
      && endpoint.pathPattern.flags === pathPattern.flags
    ));
    if (duplicate) {
      throw new Error(`Duplicate public API route registration: ${method} ${pathPattern.source}.`);
    }
  }

  private createInventoryEntry(endpoint: EndpointDefinition): PublicSurfaceInventoryEntry {
    const base = Object.freeze({
      method: endpoint.method,
      pathPattern: endpoint.pathPattern.source,
      pathPatternFlags: endpoint.pathPattern.flags,
    });

    if (endpoint.access === 'public') {
      if (!endpoint.capability) {
        throw new Error(`Public API route ${endpoint.method} ${endpoint.pathPattern.source} requires a public capability.`);
      }
      return Object.freeze({
        ...base,
        access: endpoint.access,
        capability: endpoint.capability,
      });
    }

    return Object.freeze({
      ...base,
      access: endpoint.access,
    });
  }

  private registrationKey(
    method: EndpointDefinition['method'],
    pathPattern: string,
    pathPatternFlags: string,
  ): string {
    return `${method}\u0000${pathPattern}\u0000${pathPatternFlags}`;
  }

  async route(req: http.IncomingMessage, res: http.ServerResponse): Promise<void> {
    try {
      const url = new URL(req.url || '/', `http://${req.headers.host || 'localhost'}`);
      const method = String(req.method || 'GET').toUpperCase();

      this.applyCors(req, res);
      this.applySecurityHeaders(res);
      res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PUT, DELETE, OPTIONS');
      res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization, X-Zavorth-Api-Token');

      if (method === 'OPTIONS') {
        res.writeHead(204);
        res.end();
        return;
      }

      for (const endpoint of this.endpoints) {
        if (endpoint.method === method && endpoint.pathPattern.test(url.pathname)) {
          if (endpoint.access !== 'public') {
            req.publicApiAuth = this.authenticate(req);
            if (endpoint.access === 'admin' && req.publicApiAuth.role !== 'admin') {
              throw new ForbiddenError('Public API admin authorization required.');
            }
          }
          await endpoint.handler(req, res);
          return;
        }
      }

      throw new NotFoundError(`Route ${method} ${url.pathname} not found`);
    } catch (error: unknown) {
      this.handleError(error, res);
    }
  }

  static requireAuth(req: http.IncomingMessage): PublicApiAuthContext {
    if (!req.publicApiAuth) {
      throw new UnauthorizedError('Public API authentication required.');
    }
    return req.publicApiAuth;
  }

  private applyCors(req: http.IncomingMessage, res: http.ServerResponse): void {
    const origin = String(req.headers.origin || '').trim();
    if (!origin) {
      return;
    }

    const allowedOrigins = this.options.allowedOrigins || [];
    if (allowedOrigins === '*' || allowedOrigins.includes(origin)) {
      res.setHeader('Access-Control-Allow-Origin', origin);
      res.setHeader('Vary', 'Origin');
    }
  }

  private applySecurityHeaders(res: http.ServerResponse): void {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'no-referrer');
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
  }

  private authenticate(req: http.IncomingMessage): PublicApiAuthContext {
    const expectedToken = this.resolveAuthToken();
    const provided = this.extractToken(req);
    if (!expectedToken || !provided.token || !this.safeEquals(provided.token, expectedToken)) {
      throw new UnauthorizedError('Public API authentication required.');
    }

    return {
      userId: this.resolvePrincipalUserId(),
      role: 'admin',
      source: provided.source,
    };
  }

  private extractToken(req: http.IncomingMessage): { token: string; source: PublicApiAuthContext['source'] } {
    const authHeader = String(req.headers.authorization || '').trim();
    const bearer = authHeader.match(/^Bearer\s+(.+)$/i)?.[1]?.trim();
    if (bearer) {
      return { token: bearer, source: 'bearer' };
    }

    return {
      token: String(req.headers['x-zavorth-api-token'] || '').trim(),
      source: 'api-token-header',
    };
  }

  private resolveAuthToken(): string {
    const explicit = String(this.options.authToken || '').trim();
    if (explicit && !isWeakZavorthControlToken(explicit)) {
      return explicit;
    }

    const provided = String(this.options.authTokenProvider?.() || '').trim();
    if (provided && !isWeakZavorthControlToken(provided)) {
      return provided;
    }

    const envToken = String(config.zavorthWebAuthToken || '').trim();
    if (envToken && !isWeakZavorthControlToken(envToken)) {
      return envToken;
    }

    return this.readTokenFile(config.zavorthWebAuthTokenFile);
  }

  private resolvePrincipalUserId(): string {
    return String(
      this.options.principalUserId
      || this.options.principalUserIdProvider?.()
      || 'web-user',
    ).trim() || 'web-user';
  }

  private readTokenFile(filePath: string): string {
    try {
      if (!filePath || !fs.existsSync(filePath)) {
        return '';
      }
      const token = fs.readFileSync(filePath, 'utf8').trim();
      return isWeakZavorthControlToken(token) ? '' : token;
    } catch (error: unknown) {
      return '';
    }
  }

  private safeEquals(left: string, right: string): boolean {
    const leftBuffer = Buffer.from(left, 'utf8');
    const rightBuffer = Buffer.from(right, 'utf8');
    if (leftBuffer.length !== rightBuffer.length) {
      return false;
    }
    return crypto.timingSafeEqual(leftBuffer, rightBuffer);
  }

  private handleError(error: unknown, res: http.ServerResponse): void {
    const responseBody: ApiResponse<null> & {
      ok: false;
      data: null;
      traceId: string;
    } = {
      ok: false,
      data: null,
      error: {
        code: 'INTERNAL_ERROR',
        message: 'Internal server error'
      },
      traceId: `api_${crypto.randomUUID().replaceAll('-', '').slice(0, 16)}`,
    };
    let statusCode = 500;

    const publicError = error as { name?: string; statusCode?: number; code?: string; message?: string; details?: unknown } | null;
    if (publicError?.name === 'ZavorthPublicError') {
      statusCode = publicError.statusCode ?? 500;
      responseBody.error = {
        code: publicError.code ?? 'INTERNAL_ERROR',
        message: publicError.message ?? 'Internal server error',
        details: publicError.details as PublicErrorDetail[] | undefined
      };
    } else {
      logger.error('[PublicApiRouter] Unhandled error:', error);
    }

    if (!res.headersSent) {
      res.writeHead(statusCode, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify(responseBody));
    }
  }

  // Wrapper for JSON responses ensuring they adhere to DTOs
  static sendJson<T>(res: http.ServerResponse, statusCode: number, data: T): void {
    if (!res.headersSent) {
      res.writeHead(statusCode, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify(data));
    }
  }
}
