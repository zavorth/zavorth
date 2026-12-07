import * as http from 'http';
import crypto from 'crypto';
import { config } from '../../../shared/config/index.js';
import { ZavorthControlAuthService } from './ZavorthControlAuthService.js';
import { logger } from '../../../ai-gateway/shared/utils/logger.js';
import { envString } from '@zavorth/config/runtimeEnv';

type UpgradeTicket = {
  expiresAt: number;
  consumed: boolean;
};

/**
 * Resolves the principal behind a presented control session.
 *
 * The browser never holds a reusable token: it holds an HttpOnly cookie that
 * the server maps to a live, renewable session. The port keeps credential
 * translation at the composition boundary, so this service decides only whether
 * the presented credential is still authoritative.
 */
export type ControlSessionAuthorizationPort = {
  resolvePresentedPrincipal(req: http.IncomingMessage): { principalId: string } | null;
};

/**
 * Mints a control session for a credential the operator has already proved.
 *
 * The browser pastes the local operator token once; the server validates it and
 * answers with a renewable HttpOnly session cookie. The renderer therefore never
 * keeps the token, never repeats it in a header, and never sees it again. The
 * port owns the response because only the composition knows how the credential
 * is carried, and it declines — the caller then continues unauthenticated —
 * whenever issuance is unavailable.
 */
export type ControlSessionIssuancePort = {
  issueSessionForValidatedToken(res: http.ServerResponse): boolean;
};

export class WebAppSecurityService {
  private readonly upgradeTickets = new Map<string, UpgradeTicket>();

  constructor(
    private readonly auth: ZavorthControlAuthService,
    private readonly controlSessions?: ControlSessionAuthorizationPort,
    private readonly controlSessionIssuance?: ControlSessionIssuancePort,
  ) {}

  public isAuthorized(req: http.IncomingMessage): boolean {
    return this.isPresentedCredentialValid(req);
  }

  public isAuthorizedUpgrade(req: http.IncomingMessage, url: URL): boolean {
    const origin = String(req.headers.origin || '').trim();
    if (origin && !this.resolveAllowedCorsOrigin(origin)) {
      return false;
    }
    const ticket = String(url.searchParams.get('ticket') || '').trim();
    if (ticket && this.consumeUpgradeTicket(ticket)) {
      return true;
    }
    return this.isPresentedCredentialValid(req, url);
  }

  /**
   * Mints a single-use ticket for a websocket upgrade. The window is generous
   * because the browser mints it during page boot: the socket only opens after
   * the module graph and the first render settle, which on a cold disk can
   * take tens of seconds. Single use still bounds replay.
   */
  public issueUpgradeTicket(req: http.IncomingMessage, ttlMs = 60_000): {
    ok: true;
    ticket: string;
    expiresAt: string;
  } | {
    ok: false;
    error: string;
  } {
    if (!this.isPresentedCredentialValid(req)) {
      return {
        ok: false,
        error: 'Unauthorized',
      };
    }

    this.pruneUpgradeTickets();
    const ticket = crypto.randomBytes(24).toString('base64url');
    const expiresAt = Date.now() + Math.max(1_000, Math.min(ttlMs, 30_000));
    this.upgradeTickets.set(ticket, {
      expiresAt,
      consumed: false,
    });

    return {
      ok: true,
      ticket,
      expiresAt: new Date(expiresAt).toISOString(),
    };
  }

  /**
   * Exchanges a validated operator token for a control session cookie.
   *
   * The token is validated first and only a valid one is exchanged, so a forged
   * or expired token can never obtain a session. The result reports whether the
   * server issued one: a decline is a normal answer when this runtime does not
   * offer local session bootstrap, and the caller keeps working without a token.
   */
  public issueControlSessionForValidatedToken(
    token: string,
    res: http.ServerResponse,
  ): boolean {
    const presented = String(token || '').trim();
    if (!presented || !this.auth.validate(presented)) {
      return false;
    }

    const port = this.controlSessionIssuance;
    if (!port || typeof port.issueSessionForValidatedToken !== 'function') {
      return false;
    }

    try {
      return port.issueSessionForValidatedToken(res) === true;
    } catch (error: unknown) {
      // Issuance is an addition to the authenticated answer, never a condition
      // of it: a runtime that cannot issue a session still accepts the token.
      logger.warn('[Web App Security] control session issuance failed', error);
      return false;
    }
  }

  private resolveRequestToken(req: http.IncomingMessage, url?: URL): string {
    const authorization = String(req.headers.authorization || '').trim();
    const bearer = authorization.toLowerCase().startsWith('bearer ')
      ? authorization.slice('bearer '.length).trim()
      : '';
    const headerToken = String(req.headers['x-zavorth-token'] || '').trim();
    const allowQueryToken = String(envString('ZAVORTH_ALLOW_QUERY_AUTH_TOKEN') || '').trim().toLowerCase() === 'true';
    const queryToken = allowQueryToken && url ? String(url.searchParams.get('token') || '').trim() : '';
    return bearer || headerToken || queryToken;
  }

  /**
   * Decides whether the credential a request presents is still authoritative.
   *
   * A presented operator token is validated as-is: an invalid token denies the
   * request instead of falling back to another credential, so a stale or forged
   * token can never be traded for a weaker one. A request that presents no
   * token is authenticated by the control session it carries, which the server
   * verifies for liveness and revocation before trusting it.
   */
  private isPresentedCredentialValid(req: http.IncomingMessage, url?: URL): boolean {
    const token = this.resolveRequestToken(req, url);
    if (token) {
      return this.auth.validate(token);
    }
    return this.hasLiveControlSession(req);
  }

  /**
   * Reports whether the request carries a control session the server still
   * accepts. A missing session authority, an absent cookie, and an expired or
   * revoked session are all the same answer: not authorized.
   */
  private hasLiveControlSession(req: http.IncomingMessage): boolean {
    const port = this.controlSessions;
    if (!port || typeof port.resolvePresentedPrincipal !== 'function') {
      return false;
    }
    try {
      const principal = port.resolvePresentedPrincipal(req);
      return Boolean(principal && String(principal.principalId || '').trim());
    } catch {
      return false;
    }
  }

  private consumeUpgradeTicket(ticket: string): boolean {
    this.pruneUpgradeTickets();
    const entry = this.upgradeTickets.get(ticket);
    if (!entry || entry.consumed || entry.expiresAt < Date.now()) {
      this.upgradeTickets.delete(ticket);
      return false;
    }

    entry.consumed = true;
    this.upgradeTickets.delete(ticket);
    return true;
  }

  private pruneUpgradeTickets(): void {
    const now = Date.now();
    for (const [ticket, entry] of this.upgradeTickets.entries()) {
      if (entry.consumed || entry.expiresAt < now) {
        this.upgradeTickets.delete(ticket);
      }
    }
  }

  public applyCorsHeaders(req: http.IncomingMessage, res: http.ServerResponse): boolean {
    const origin = String(req.headers.origin || '').trim();
    const allowedOrigin = this.resolveAllowedCorsOrigin(origin);
    if (origin && !allowedOrigin) {
      return false;
    }
    this.applySecurityHeaders(res);
    if (allowedOrigin) {
      res.setHeader('Access-Control-Allow-Origin', allowedOrigin);
      res.setHeader('Access-Control-Allow-Credentials', 'true');
      res.setHeader('Vary', 'Origin');
    }
    res.setHeader('Access-Control-Allow-Methods', 'GET,POST,OPTIONS');
    res.setHeader(
      'Access-Control-Allow-Headers',
      'Authorization, Content-Type, X-Zavorth-Identity-Jwt, X-Zavorth-User-Id, X-Zavorth-Profile-Id, bypass-tunnel-reminder',
    );
    res.setHeader('Access-Control-Expose-Headers', 'Content-Type');
    return true;
  }

  public applySecurityHeaders(res: http.ServerResponse): void {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'no-referrer');
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
  }

  public resolveAllowedCorsOrigin(origin: string): string | null {
    const normalizedOrigin = this.normalizeOrigin(origin);
    if (!normalizedOrigin) {
      return origin ? null : null;
    }

    return this.buildAllowedCorsOrigins().includes(normalizedOrigin)
      ? normalizedOrigin
      : null;
  }

  public buildAllowedCorsOrigins(): string[] {
    const origins = new Set<string>();
    const publicOrigin = this.normalizeOrigin(config.zavorthPublicBaseUrl);
    if (publicOrigin) {
      origins.add(publicOrigin);
    }

    const webPort = Number(config.zavorthWebPort || 33333) || 33333;
    origins.add(`http://127.0.0.1:${webPort}`);
    origins.add(`http://localhost:${webPort}`);
    origins.add(`http://[::1]:${webPort}`);

    const configuredHost = String(config.zavorthWebHost || '').trim();
    if (configuredHost && !['0.0.0.0', '::', '[::]'].includes(configuredHost)) {
      origins.add(`http://${configuredHost}:${webPort}`);
    }

    for (const extra of config.zavorthWebCorsOrigins) {
      const normalizedExtra = this.normalizeOrigin(extra);
      if (normalizedExtra) {
        origins.add(normalizedExtra);
      }
    }

    return Array.from(origins);
  }

  public normalizeOrigin(value: string): string | null {
    const normalized = String(value || '').trim();
    if (!normalized) {
      return null;
    }
    try {
      return new URL(normalized).origin;
    } catch (error: unknown) {logger.warn('[Web App Security] network request failed', error); return null; }
  }
}
