import crypto from 'crypto';
import fs from 'fs';
import * as http from 'http';
import { config } from '../../shared/config/index.js';
import { ApiResponse, ForbiddenError, NotFoundError, UnauthorizedError } from '../../contracts/public/errors.js';
import type { PublicErrorDetail } from '../../contracts/public/errors.js';
import type {
  AuthorizationDecision,
  AuthorizationEffect,
  SecurityAuthorizationPort,
  SecurityContext,
} from '../../contracts/security/SecurityAuthorizationContracts.js';
import { parseAuthorizationRequest } from '../../contracts/security/SecurityAuthorizationContracts.js';
import { isWeakZavorthControlToken } from '../../application/services/ZavorthControlTokenService.js';
import { logger } from '../../logger.js';
import { readPresentedControlSessionSecret } from './controlSessionCredential.js';

export type RequestHandler = (req: http.IncomingMessage, res: http.ServerResponse) => Promise<void>;
export type PublicApiAccess = 'public' | 'authenticated' | 'admin';
export type PublicCapabilityIdentifier = `${string}.${string}`;

export interface PublicCapability {
  readonly id: PublicCapabilityIdentifier;
}

export type PublicApiResourceOwner =
  | 'authenticated-principal'
  | 'tenant'
  | 'runtime-instance'
  | 'public-bootstrap';

export interface PublicApiAuthorizationContract {
  readonly action: string;
  readonly effect: AuthorizationEffect;
  readonly resource: {
    readonly kind: string;
    readonly owner: PublicApiResourceOwner;
  };
}

export type PublicApiRegistrationOptions =
  | {
      readonly access: 'public';
      readonly capability: PublicCapabilityIdentifier;
      readonly authorization: PublicApiAuthorizationContract;
    }
  | {
      readonly access: 'authenticated' | 'admin';
      readonly authorization: PublicApiAuthorizationContract;
    };

export interface PublicApiAuthContext {
  userId: string;
  role: 'admin';
  source: 'bearer' | 'api-token-header' | 'control-session';
}

/**
 * Minimal port the router uses to verify a presented control-session
 * credential. The router never stores the session, never issues one, and never
 * learns a reusable secret: it asks the authority whether the presented
 * credential still belongs to a live principal.
 */
export interface PublicApiControlSessionPort {
  resumePresentedSession(secret: string): { principalId: string };
}

export interface PublicApiAuthorizationRecord {
  readonly decision: AuthorizationDecision;
  readonly authorization: PublicApiAuthorizationContract;
}

export interface EndpointDefinition {
  method: 'GET' | 'POST' | 'PUT' | 'DELETE';
  pathPattern: RegExp;
  handler: RequestHandler;
  access: PublicApiAccess;
  capability?: PublicCapability;
  authorization: PublicApiAuthorizationContract;
}

export type PublicSurfaceInventoryEntry = Readonly<{
  method: EndpointDefinition['method'];
  pathPattern: string;
  pathPatternFlags: string;
  authorization: PublicApiAuthorizationContract;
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

export type PublicApiSecurityContextProvider = (
  auth: PublicApiAuthContext,
  request: http.IncomingMessage,
  endpoint: EndpointDefinition,
) => SecurityContext;

export interface PublicApiRouterOptions {
  authToken?: string | null;
  authTokenProvider?: () => string | null | undefined;
  principalUserId?: string | null;
  principalUserIdProvider?: () => string | null | undefined;
  allowedOrigins?: string[] | '*';
  authorizationPort?: SecurityAuthorizationPort;
  securityContextProvider?: PublicApiSecurityContextProvider;
  controlSessionPort?: PublicApiControlSessionPort;
}

declare module 'http' {
  interface IncomingMessage {
    publicApiAuth?: PublicApiAuthContext;
    publicApiAuthorization?: PublicApiAuthorizationRecord;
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
    if (classification.access !== 'public') {
      this.assertProtectedAuthorityComposition(`${method} ${pathPattern.source}`);
    }

    const endpoint: EndpointDefinition = {
      method,
      pathPattern,
      handler,
      access: classification.access,
      authorization: classification.authorization,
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
      this.validateAuthorizationContract(`${entry.method} ${entry.pathPattern}`, entry.authorization);
      if (entry.access === 'public' && !this.isValidPublicCapability(entry.capability?.id)) {
        throw new Error(`Public API route ${entry.method} ${entry.pathPattern} requires a valid public capability.`);
      }
      if (entry.access !== 'public') {
        this.assertProtectedAuthorityComposition(`${entry.method} ${entry.pathPattern}`);
      }

      const registrationKey = this.registrationKey(entry.method, entry.pathPattern, entry.pathPatternFlags);
      if (registrationKeys.has(registrationKey)) {
        throw new Error(`Duplicate public API route registration: ${entry.method} ${entry.pathPattern}.`);
      }
      registrationKeys.add(registrationKey);
    }
  }

  private assertProtectedAuthorityComposition(route: string): void {
    if (typeof this.options.authorizationPort?.authorize !== 'function') {
      throw new Error(
        `Protected API route ${route} requires a canonical authorization port.`,
      );
    }
    if (typeof this.options.securityContextProvider !== 'function') {
      throw new Error(
        `Protected API route ${route} requires a server-derived security context provider.`,
      );
    }
  }

  /**
   * Validates the authorization contract of a route and returns it unchanged.
   *
   * The contract is the only place where a route declares what it does and
   * which owner its resource belongs to. A route without an explicit, valid
   * contract is rejected instead of being registered with an implicit one.
   */
  private validateAuthorizationContract(
    route: string,
    authorization: PublicApiAuthorizationContract | undefined,
  ): PublicApiAuthorizationContract {
    if (!authorization) {
      throw new Error(`Public API route ${route} requires an explicit action, effect, and typed resource owner.`);
    }

    const action = String(authorization.action || '').trim();
    const effect = authorization.effect;
    const resourceKind = String(authorization.resource?.kind || '').trim();
    const resourceOwner = authorization.resource?.owner;
    const validEffect = effect === 'read' || effect === 'write' || effect === 'execute' || effect === 'delete' || effect === 'send' || effect === 'configure';
    const validOwner = resourceOwner === 'authenticated-principal'
      || resourceOwner === 'tenant'
      || resourceOwner === 'runtime-instance'
      || resourceOwner === 'public-bootstrap';

    if (!action || !validEffect || !resourceKind || !validOwner) {
      throw new Error(`Public API route ${route} requires an explicit action, effect, and typed resource owner.`);
    }

    return authorization;
  }

  private validateRegistrationOptions(options: PublicApiRegistrationOptions): {
    access: PublicApiAccess;
    capability?: PublicCapability;
    authorization: PublicApiAuthorizationContract;
  } {
    if (!options || typeof options !== 'object') {
      throw new TypeError('Public API route registration requires an explicit access classification.');
    }

    const access = (options as { access?: unknown }).access;
    const authorization = (options as { authorization?: PublicApiAuthorizationContract }).authorization;
    if (access === 'public') {
      const capability = (options as { capability?: unknown }).capability;
      if (!this.isValidPublicCapability(capability)) {
        throw new TypeError('Public API public route registration requires an explicit public capability.');
      }
      const validAuthorization = this.validateAuthorizationContract('registration', authorization);
      return {
        access,
        capability: Object.freeze({ id: capability }),
        authorization: Object.freeze({ ...validAuthorization, action: String(validAuthorization.action).trim() }),
      };
    }
    if (access === 'authenticated' || access === 'admin') {
      const validAuthorization = this.validateAuthorizationContract('registration', authorization);
      return {
        access,
        authorization: Object.freeze({ ...validAuthorization, action: String(validAuthorization.action).trim() }),
      };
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
      authorization: endpoint.authorization,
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
            this.authorizeProtectedRequest(endpoint, req, url);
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

  /**
 * Authorizes a protected request through the canonical security authority.
   *
   * Authentication precedes authorization, and every denial — including an
   * uncomposed authority — is raised as a public error before the route handler
   * runs, so no protected effect is reachable without a verified decision.
   */
  private authorizeProtectedRequest(
    endpoint: EndpointDefinition,
    req: http.IncomingMessage,
    url: URL,
  ): void {
    const authorizationPort = this.options.authorizationPort;
    const securityContextProvider = this.options.securityContextProvider;
    if (typeof authorizationPort?.authorize !== 'function' || typeof securityContextProvider !== 'function') {
      throw new ForbiddenError('Protected API authority is not composed.');
    }

    const auth = this.authenticate(req);
    req.publicApiAuth = auth;
    if (endpoint.access === 'admin' && auth.role !== 'admin') {
      throw new ForbiddenError('Public API admin authorization required.');
    }

    // A context that cannot be derived is not an internal accident to surface:
    // an absent, closed, expired, or otherwise unusable control session must
    // deny the request as unauthenticated without leaking the failure detail.
    let context: SecurityContext;
    try {
      context = securityContextProvider(auth, req, endpoint);
    } catch {
      throw new UnauthorizedError('Control session could not be verified.');
    }

    const decision = authorizationPort.authorize(parseAuthorizationRequest({
      surface: 'http',
      context,
      action: endpoint.authorization.action,
      resource: {
        kind: endpoint.authorization.resource.kind,
        id: `${endpoint.method} ${url.pathname}`,
      },
      effect: endpoint.authorization.effect,
    }));

    if (decision.decision !== 'allow') {
      throw this.toAuthorizationError(decision);
    }

    req.publicApiAuthorization = {
      decision,
      authorization: endpoint.authorization,
    };
  }

  private toAuthorizationError(decision: AuthorizationDecision): ForbiddenError {
    const denialMessage = decision.reasonCode === 'INVALID_REQUEST'
      ? 'Public API session is no longer valid.'
      : decision.reasonCode === 'AUTHORITY_UNAVAILABLE'
        ? 'Public API security authority is unavailable.'
        : 'Public API authorization denied.';

    return new ForbiddenError(denialMessage);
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

  /**
   * Authenticates a protected request.
   *
   * Two presentations are accepted, and both are verified against the server:
   * the operator token, and a live control session presented as an HttpOnly
   * cookie or explicit header. A session authority, when composed, is consulted
   * for the session presentation; a request presenting neither credential is
   * denied. The router never mints a session here — the context provider owns
   * that, so authentication cannot be used to create authority.
   */
  private authenticate(req: http.IncomingMessage): PublicApiAuthContext {
    const expectedToken = this.resolveAuthToken();
    const provided = this.extractToken(req);
    if (expectedToken && provided.token && this.safeEquals(provided.token, expectedToken)) {
      return {
        userId: this.resolvePrincipalUserId(),
        role: 'admin',
        source: provided.source,
      };
    }

    const presentedSession = this.resumePresentedControlSession(req);
    if (presentedSession) {
      return {
        userId: presentedSession.principalId,
        role: 'admin',
        source: 'control-session',
      };
    }

    throw new UnauthorizedError('Public API authentication required.');
  }

  /**
   * Returns the principal a presented control session belongs to, or null when
   * no session port is composed or no session is presented. An unusable session
   * is treated exactly like an absent one: no session, no principal, deny.
   */
  private resumePresentedControlSession(req: http.IncomingMessage): { principalId: string } | null {
    const port = this.options.controlSessionPort;
    if (typeof port?.resumePresentedSession !== 'function') {
      return null;
    }

    const secret = readPresentedControlSessionSecret(req);
    if (!secret) {
      return null;
    }

    try {
      const session = port.resumePresentedSession(secret);
      return session && String(session.principalId || '').trim() ? session : null;
    } catch {
      return null;
    }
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
