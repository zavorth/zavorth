import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { z } from 'zod';
import { config } from '../../../shared/config/index.js';

export interface GatewayOAuthProviderHandler {
  readonly config: Record<string, unknown>;
  readonly flowType: string;
  readonly callbackPath?: string;
  readonly fixedPort?: number;
  buildAuthUrl?: (...args: unknown[]) => string;
  exchangeToken?: (...args: unknown[]) => Promise<Record<string, unknown>>;
  requestDeviceCode?: (...args: unknown[]) => Promise<Record<string, unknown>>;
  pollToken?: (...args: unknown[]) => Promise<{ ok: boolean; data: Record<string, unknown> }>;
  postExchange?: (...args: unknown[]) => Promise<Record<string, unknown>>;
  mapTokens: (...args: unknown[]) => Record<string, unknown>;
}

export type GatewayOAuthProviderSummary = {
  readonly id: string;
  readonly flowType: string;
  readonly supportsBrowserRedirect: boolean;
  readonly supportsDeviceCode: boolean;
  readonly clientConfigured: boolean;
  readonly connected: boolean;
  readonly email?: string;
  readonly displayName?: string;
  readonly expiresAt?: number;
};

type StoredProviderCredential = {
  providerId: string;
  accessToken: string;
  refreshToken?: string;
  expiresAt?: number;
  email?: string;
  displayName?: string;
  flowType: string;
  updatedAt: number;
};

type PendingProviderOAuthTx = {
  sessionId: string;
  providerId: string;
  flowType: string;
  state: string;
  codeVerifier: string;
  redirectUri: string;
  authorizeUrl: string | null;
  deviceCode: string | null;
  userCode: string | null;
  verificationUri: string | null;
  interval: number;
  status: 'pending' | 'authorized' | 'failed' | 'cancelled' | 'expired';
  error: string | null;
  createdAt: number;
  expiresAt: number;
};

export type GatewayOAuthControlDeps = {
  tokensDir?: string;
  now?: () => number;
  loadProviders?: () => Promise<Record<string, GatewayOAuthProviderHandler>>;
  sendEvent?: (type: string, payload: unknown) => void;
};

const oauthStartSchema = z.object({
  providerId: z.string().trim().min(1),
  redirectUri: z.string().optional(),
  client_redirect_uri: z.string().optional(),
});

const oauthCallbackSchema = z.object({
  sessionId: z.string().trim().min(1),
  code: z.string().optional(),
  state: z.string().optional(),
  error: z.string().optional(),
});

const DEFAULT_OAUTH_TTL_MS = 10 * 60 * 1000;

function toBase64Url(buf: Buffer): string {
  return buf.toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function timingSafeMatch(left: string, right: string): boolean {
  const a = Buffer.from(left, 'utf8');
  const b = Buffer.from(right, 'utf8');
  if (a.length !== b.length || a.length === 0) return false;
  return crypto.timingSafeEqual(a, b);
}

function isLoopbackRedirectUri(raw: string): boolean {
  try {
    const parsed = new URL(raw);
    if (parsed.protocol !== 'http:') return false;
    return parsed.hostname === '127.0.0.1' || parsed.hostname === 'localhost' || parsed.hostname === '[::1]';
  } catch {
    return false;
  }
}

async function defaultLoadProviders(): Promise<Record<string, GatewayOAuthProviderHandler>> {
  const mod = await import('../../../ai-gateway/lib/oauth/providers/index.js');
  return (mod.PROVIDERS || {}) as unknown as Record<string, GatewayOAuthProviderHandler>;
}

export class GatewayOAuthControlHandler {
  private readonly credentialsFile: string;
  private readonly now: () => number;
  private readonly loadProviders: () => Promise<Record<string, GatewayOAuthProviderHandler>>;
  private readonly sendEvent?: (type: string, payload: unknown) => void;
  private readonly transactions = new Map<string, PendingProviderOAuthTx>();

  constructor(deps: GatewayOAuthControlDeps = {}) {
    const cfgObj = config as Record<string, unknown>;
    const defaultHome =
      (typeof cfgObj.zavorthHome === 'string' && cfgObj.zavorthHome) ||
      path.join(os.homedir(), '.zavorth');
    const tokensDir = path.resolve(deps.tokensDir || path.join(defaultHome, 'oauth'));
    this.credentialsFile = path.join(tokensDir, 'provider-oauth-credentials.json');
    this.now = deps.now || (() => Date.now());
    this.loadProviders = deps.loadProviders || defaultLoadProviders;
    this.sendEvent = deps.sendEvent;
  }

  public canHandle(method: string): boolean {
    return method.startsWith('oauth.') || method === 'models.auth.status';
  }

  private readCredentialsMap(): Record<string, StoredProviderCredential> {
    if (!fs.existsSync(this.credentialsFile)) return {};
    try {
      const parsed = JSON.parse(fs.readFileSync(this.credentialsFile, 'utf8')) as unknown;
      return parsed && typeof parsed === 'object' && !Array.isArray(parsed)
        ? (parsed as Record<string, StoredProviderCredential>)
        : {};
    } catch {
      return {};
    }
  }

  private writeCredentialsMap(next: Record<string, StoredProviderCredential>): void {
    fs.mkdirSync(path.dirname(this.credentialsFile), { recursive: true });
    const tmp = `${this.credentialsFile}.tmp`;
    fs.writeFileSync(tmp, `${JSON.stringify(next, null, 2)}\n`, { encoding: 'utf8', mode: 0o600 });
    fs.renameSync(tmp, this.credentialsFile);
  }

  private isClientConfigured(provider: GatewayOAuthProviderHandler): boolean {
    if (provider.config.enabled === false) return false;
    const clientId = String(provider.config.clientId || '').trim();
    const bridgeUrl = String(provider.config.authorizeUrl || provider.config.deviceCodeUrl || '').trim();
    return Boolean(clientId || (bridgeUrl && !('clientId' in provider.config)));
  }

  public async listProviders(): Promise<GatewayOAuthProviderSummary[]> {
    const [providers, creds] = await Promise.all([
      this.loadProviders(),
      Promise.resolve(this.readCredentialsMap()),
    ]);
    return Object.entries(providers).map(([id, provider]) => {
      const stored = creds[id];
      const flowType = String(provider.flowType || 'authorization_code_pkce');
      return {
        id,
        flowType,
        supportsBrowserRedirect: flowType !== 'device_code',
        supportsDeviceCode: flowType === 'device_code',
        clientConfigured: this.isClientConfigured(provider),
        connected: Boolean(stored?.accessToken),
        ...(stored?.email ? { email: stored.email } : {}),
        ...(stored?.displayName ? { displayName: stored.displayName } : {}),
        ...(stored?.expiresAt ? { expiresAt: stored.expiresAt } : {}),
      };
    });
  }

  public async handle(
    method: string,
    params: Record<string, unknown>,
  ): Promise<{ ok: true; result: unknown } | { ok: false; code: string; message: string }> {
    if (method === 'oauth.providers' || method === 'models.auth.status') {
      return { ok: true, result: { providers: await this.listProviders() } };
    }

    if (method === 'oauth.start') {
      return this.handleStart(params);
    }

    if (method === 'oauth.poll') {
      return this.handlePoll(params);
    }

    if (method === 'oauth.callback') {
      return this.handleCallback(params);
    }

    if (method === 'oauth.cancel') {
      const sessionId = String(params.sessionId || '').trim();
      const tx = this.transactions.get(sessionId);
      if (!tx) {
        return { ok: false, code: 'not_found', message: 'OAuth session not found.' };
      }
      tx.status = 'cancelled';
      return { ok: true, result: { ok: true, sessionId, providerId: tx.providerId, status: tx.status } };
    }

    if (method === 'oauth.disconnect') {
      const providerId = String(params.providerId || '').trim();
      if (!providerId) {
        return { ok: false, code: 'invalid_params', message: 'oauth.disconnect requires providerId.' };
      }
      const creds = this.readCredentialsMap();
      if (providerId in creds) {
        delete creds[providerId];
        this.writeCredentialsMap(creds);
        this.sendEvent?.('oauth.changed', { action: 'disconnected', providerId });
      }
      return { ok: true, result: { ok: true, providerId } };
    }

    return { ok: false, code: 'unknown_method', message: `Unsupported OAuth method: ${method}` };
  }

  private async handleStart(
    params: Record<string, unknown>,
  ): Promise<{ ok: true; result: unknown } | { ok: false; code: string; message: string }> {
    const parsed = oauthStartSchema.safeParse(params);
    if (!parsed.success) {
      return { ok: false, code: 'invalid_params', message: parsed.error.issues.map((i) => i.message).join('; ') };
    }
    const providers = await this.loadProviders();
    const provider = providers[parsed.data.providerId];
    if (!provider) {
      return { ok: false, code: 'not_found', message: `Unknown OAuth provider: ${parsed.data.providerId}` };
    }
    if (!this.isClientConfigured(provider)) {
      return {
        ok: false,
        code: 'oauth_credentials_missing',
        message: `Provider "${parsed.data.providerId}" does not have OAuth client credentials configured in this gateway.`,
      };
    }

    const codeVerifier = toBase64Url(crypto.randomBytes(32));
    const codeChallenge = toBase64Url(crypto.createHash('sha256').update(codeVerifier, 'ascii').digest());
    const state = toBase64Url(crypto.randomBytes(24));
    const nowMs = this.now();
    const sessionId = crypto.randomUUID();
    const flowType = String(provider.flowType || 'authorization_code_pkce');

    if (flowType === 'device_code') {
      if (typeof provider.requestDeviceCode !== 'function') {
        return { ok: false, code: 'oauth_unsupported', message: `Provider "${parsed.data.providerId}" lacks device-code handler.` };
      }
      const deviceData = await provider.requestDeviceCode(provider.config, codeChallenge);
      const tx: PendingProviderOAuthTx = {
        sessionId,
        providerId: parsed.data.providerId,
        flowType,
        state,
        codeVerifier,
        redirectUri: '',
        authorizeUrl: null,
        deviceCode: String(deviceData.device_code || ''),
        userCode: String(deviceData.user_code || ''),
        verificationUri: String(deviceData.verification_uri_complete || deviceData.verification_uri || ''),
        interval: Math.max(2, Number(deviceData.interval || 5)),
        status: 'pending',
        error: null,
        createdAt: nowMs,
        expiresAt: nowMs + Math.max(60, Number(deviceData.expires_in || 600)) * 1000,
      };
      this.transactions.set(sessionId, tx);
      return {
        ok: true,
        result: {
          sessionId,
          providerId: tx.providerId,
          flowType,
          userCode: tx.userCode,
          verificationUri: tx.verificationUri,
          interval: tx.interval,
          expiresAt: tx.expiresAt,
        },
      };
    }

    const redirectUri = String(parsed.data.client_redirect_uri || parsed.data.redirectUri || '').trim();
    if (!redirectUri || !isLoopbackRedirectUri(redirectUri)) {
      return {
        ok: false,
        code: 'invalid_redirect_uri',
        message: 'OAuth browser flow requires a loopback redirect URI.',
      };
    }
    if (typeof provider.buildAuthUrl !== 'function') {
      return { ok: false, code: 'oauth_unsupported', message: `Provider "${parsed.data.providerId}" cannot build authorization URL.` };
    }
    const authorizeUrl = flowType === 'authorization_code_pkce'
      ? provider.buildAuthUrl(provider.config, redirectUri, state, codeChallenge)
      : provider.buildAuthUrl(provider.config, redirectUri, state);

    const tx: PendingProviderOAuthTx = {
      sessionId,
      providerId: parsed.data.providerId,
      flowType,
      state,
      codeVerifier,
      redirectUri,
      authorizeUrl,
      deviceCode: null,
      userCode: null,
      verificationUri: null,
      interval: 2,
      status: 'pending',
      error: null,
      createdAt: nowMs,
      expiresAt: nowMs + DEFAULT_OAUTH_TTL_MS,
    };
    this.transactions.set(sessionId, tx);
    return {
      ok: true,
      result: {
        sessionId,
        providerId: tx.providerId,
        flowType,
        authorizeUrl,
        redirectUri,
        state,
        expiresAt: tx.expiresAt,
      },
    };
  }

  private async handlePoll(
    params: Record<string, unknown>,
  ): Promise<{ ok: true; result: unknown } | { ok: false; code: string; message: string }> {
    const sessionId = String(params.sessionId || '').trim();
    const tx = this.transactions.get(sessionId);
    if (!tx) {
      return { ok: false, code: 'not_found', message: 'OAuth session not found.' };
    }
    if (tx.status === 'pending' && this.now() > tx.expiresAt) {
      tx.status = 'expired';
      tx.error = 'OAuth session expired.';
    }
    if (tx.status === 'pending' && tx.flowType === 'device_code' && tx.deviceCode) {
      const providers = await this.loadProviders();
      const provider = providers[tx.providerId];
      if (provider?.pollToken) {
        const polled = await provider.pollToken(provider.config, tx.deviceCode, tx.codeVerifier);
        if (polled.ok && polled.data && typeof polled.data.access_token === 'string') {
          const extra = provider.postExchange ? await provider.postExchange(polled.data) : undefined;
          const mapped = provider.mapTokens(polled.data, extra);
          const stored = this.persistMappedTokens(tx.providerId, tx.flowType, mapped);
          tx.status = 'authorized';
          this.sendEvent?.('oauth.changed', { action: 'authorized', providerId: tx.providerId });
          return {
            ok: true,
            result: {
              sessionId,
              providerId: tx.providerId,
              status: tx.status,
              account: {
                ...(stored.email ? { email: stored.email } : {}),
                ...(stored.displayName ? { displayName: stored.displayName } : {}),
              },
              expiresAt: tx.expiresAt,
            },
          };
        }
        const errCode = String(polled.data?.error || '');
        if (errCode && errCode !== 'authorization_pending' && errCode !== 'slow_down') {
          tx.status = 'failed';
          tx.error = String(polled.data?.error_description || errCode);
        }
      }
    }
    return {
      ok: true,
      result: {
        sessionId: tx.sessionId,
        providerId: tx.providerId,
        status: tx.status,
        error: tx.error,
        expiresAt: tx.expiresAt,
      },
    };
  }

  private async handleCallback(
    params: Record<string, unknown>,
  ): Promise<{ ok: true; result: unknown } | { ok: false; code: string; message: string }> {
    const parsed = oauthCallbackSchema.safeParse(params);
    if (!parsed.success) {
      return { ok: false, code: 'invalid_params', message: 'Invalid OAuth callback payload.' };
    }
    const tx = this.transactions.get(parsed.data.sessionId);
    if (!tx) {
      return { ok: false, code: 'not_found', message: 'OAuth session not found.' };
    }
    if (this.now() > tx.expiresAt) {
      tx.status = 'expired';
      tx.error = 'OAuth session expired.';
      return { ok: false, code: 'oauth_expired', message: tx.error };
    }
    if (tx.flowType !== 'device_code' && (!parsed.data.state || !timingSafeMatch(parsed.data.state, tx.state))) {
      tx.status = 'failed';
      tx.error = 'OAuth state mismatch.';
      return { ok: false, code: 'oauth_state_mismatch', message: tx.error };
    }
    if (parsed.data.error) {
      tx.status = 'failed';
      tx.error = parsed.data.error;
      return { ok: false, code: 'oauth_denied', message: parsed.data.error };
    }
    const code = String(parsed.data.code || '').trim();
    if (!code) {
      return { ok: false, code: 'invalid_params', message: 'Authorization code is required.' };
    }
    const providers = await this.loadProviders();
    const provider = providers[tx.providerId];
    if (!provider || typeof provider.exchangeToken !== 'function') {
      return { ok: false, code: 'oauth_unsupported', message: `Provider "${tx.providerId}" cannot exchange authorization code.` };
    }
    try {
      const tokens = await provider.exchangeToken(
        provider.config,
        code,
        tx.redirectUri,
        tx.codeVerifier,
        tx.state,
      );
      const extra = provider.postExchange ? await provider.postExchange(tokens) : undefined;
      const mapped = provider.mapTokens(tokens, extra);
      const stored = this.persistMappedTokens(tx.providerId, tx.flowType, mapped);
      tx.status = 'authorized';
      tx.error = null;
      this.sendEvent?.('oauth.changed', { action: 'authorized', providerId: tx.providerId });
      return {
        ok: true,
        result: {
          ok: true,
          sessionId: tx.sessionId,
          providerId: tx.providerId,
          status: tx.status,
          account: {
            ...(stored.email ? { email: stored.email } : {}),
            ...(stored.displayName ? { displayName: stored.displayName } : {}),
          },
        },
      };
    } catch (error: unknown) {
      tx.status = 'failed';
      tx.error = error instanceof Error ? error.message : String(error);
      return { ok: false, code: 'oauth_exchange_failed', message: tx.error };
    }
  }

  private persistMappedTokens(
    providerId: string,
    flowType: string,
    mapped: Record<string, unknown>,
  ): StoredProviderCredential {
    const nowMs = this.now();
    const accessToken = String(mapped.accessToken || '');
    if (!accessToken) {
      throw new Error(`Provider "${providerId}" token exchange returned no access token.`);
    }
    const expiresInSec = typeof mapped.expiresIn === 'number' ? mapped.expiresIn : 3600;
    const creds = this.readCredentialsMap();
    const stored: StoredProviderCredential = {
      providerId,
      accessToken,
      ...(typeof mapped.refreshToken === 'string' && mapped.refreshToken ? { refreshToken: mapped.refreshToken } : {}),
      expiresAt: nowMs + Math.max(60, expiresInSec) * 1000,
      ...(typeof mapped.email === 'string' && mapped.email ? { email: mapped.email } : {}),
      ...(typeof mapped.displayName === 'string' && mapped.displayName ? { displayName: mapped.displayName } : {}),
      flowType,
      updatedAt: nowMs,
    };
    creds[providerId] = stored;
    this.writeCredentialsMap(creds);
    return stored;
  }
}
