/**
 * Credential Broker Server (PLANO-5 L5).
 *
 * Ephemeral loopback reverse proxy (127.0.0.1:{port}) for external agent processes.
 *
 * Guarantees:
 * 1. Long-lived API keys are never placed in the child process environment.
 * 2. External agents receive loopback baseUrl + ephemeral token.
 * 3. Real measured usage (input/output tokens) is extracted from provider responses.
 * 4. Measured cost is debited against the daily ceiling and recorded into SpendLedger.
 * 5. Daily ceiling breach returns HTTP 402 instantly and blocks subsequent requests.
 * 6. Revoked grants immediately reject with HTTP 403.
 * 7. Upstream secrets are never leaked in logs, receipts, or error outputs.
 *
 * Strictly typed (Zero any) and EN-First.
 */

import http from 'node:http';
import https from 'node:https';
import crypto from 'node:crypto';
import { URL } from 'node:url';
import { logger } from '../../../logger.js';
import { providerCatalogRegistry } from '../../../domain/providers/catalog/ProviderCatalogRegistry.js';
import { AgentCredentialGrantService } from '../../../application/external-agents/AgentCredentialGrantService.js';
import {
  type BrokerUsageObservation,
  estimateCostUsd,
} from '../../../domain/ecosystem/domain/external-agents/BrokerUsageObservation.js';
import { SpendLedgerStore } from './SpendLedgerStore.js';
import { UNIVERSAL_PROVIDER_CATALOG } from '../../../domain/providers/catalog/UniversalProviderCatalog.js';
import { PROVIDER_IDS } from '../../../domain/providers/catalog/ProviderIdentifiers.js';

export interface CredentialBrokerServerRuntime {
  readonly grantService: AgentCredentialGrantService;
  readonly spendLedgerStore?: SpendLedgerStore;
  readonly now?: () => Date;
  readonly port?: number;
  readonly host?: string;
  readonly upstreamBaseUrls?: Record<string, string>;
  readonly onObservation?: (obs: BrokerUsageObservation) => void;
}

export interface BrokerServerAddress {
  readonly host: string;
  readonly port: number;
  readonly baseUrl: string;
}

const DEFAULT_HOST = '127.0.0.1';

export class CredentialBrokerServer {
  private readonly grantService: AgentCredentialGrantService;
  private readonly spendLedgerStore: SpendLedgerStore;
  private readonly now: () => Date;
  private readonly configuredPort: number;
  private readonly host: string;
  private readonly upstreamBaseUrls: Record<string, string>;
  private readonly onObservation?: (obs: BrokerUsageObservation) => void;
  private server: http.Server | null = null;
  private activePort = 0;
  private readonly observations: BrokerUsageObservation[] = [];

  constructor(runtime: CredentialBrokerServerRuntime) {
    this.grantService = runtime.grantService;
    this.spendLedgerStore = runtime.spendLedgerStore ?? new SpendLedgerStore();
    this.now = runtime.now ?? (() => new Date());
    this.configuredPort = runtime.port ?? 0;
    this.host = runtime.host ?? DEFAULT_HOST;
    this.upstreamBaseUrls = { ...(runtime.upstreamBaseUrls ?? {}) };
    this.onObservation = runtime.onObservation;
  }

  public async start(): Promise<BrokerServerAddress> {
    if (this.server) {
      return {
        host: this.host,
        port: this.activePort,
        baseUrl: `http://${this.host}:${this.activePort}`,
      };
    }

    return new Promise<BrokerServerAddress>((resolve, reject) => {
      const srv = http.createServer((req, res) => {
        this.handleRequest(req, res).catch((err: unknown) => {
          logger.error('[CredentialBrokerServer] Unhandled request error', err);
          if (!res.headersSent) {
            res.writeHead(500, { 'Content-Type': 'application/json' });
            res.end(
              JSON.stringify({
                error: {
                  message: 'Internal broker proxy error.',
                  type: 'internal_error',
                  code: 500,
                },
              }),
            );
          }
        });
      });

      srv.on('error', (err) => {
        reject(err);
      });

      srv.listen(this.configuredPort, this.host, () => {
        const addr = srv.address();
        if (typeof addr === 'object' && addr !== null) {
          this.activePort = addr.port;
          this.server = srv;
          resolve({
            host: this.host,
            port: this.activePort,
            baseUrl: `http://${this.host}:${this.activePort}`,
          });
        } else {
          reject(new Error('Failed to obtain server address from listen.'));
        }
      });
    });
  }

  public async stop(): Promise<void> {
    if (!this.server) {
      return;
    }
    const currentServer = this.server;
    this.server = null;
    return new Promise<void>((resolve, reject) => {
      currentServer.close((err) => {
        if (err) {
          reject(err);
        } else {
          resolve();
        }
      });
    });
  }

  public getObservations(grantId?: string): BrokerUsageObservation[] {
    if (!grantId) {
      return [...this.observations];
    }
    return this.observations.filter((obs) => obs.grantId === grantId);
  }

  public getSpendLedger(): SpendLedgerStore {
    return this.spendLedgerStore;
  }

  private extractToken(req: http.IncomingMessage): string | null {
    const authHeader = req.headers.authorization;
    if (authHeader && authHeader.startsWith('Bearer ')) {
      return authHeader.slice(7).trim();
    }
    const apiKeyHeader = req.headers['x-api-key'];
    if (typeof apiKeyHeader === 'string' && apiKeyHeader.trim()) {
      return apiKeyHeader.trim();
    }
    const googApiKeyHeader = req.headers['x-goog-api-key'];
    if (typeof googApiKeyHeader === 'string' && googApiKeyHeader.trim()) {
      return googApiKeyHeader.trim();
    }
    return null;
  }

  private resolveUpstreamBase(providerId: string): string {
    const id = providerId.toLowerCase();
    if (this.upstreamBaseUrls[id] || this.upstreamBaseUrls[providerId]) {
      return this.upstreamBaseUrls[id] || this.upstreamBaseUrls[providerId];
    }
    const catalogEntry = providerCatalogRegistry.get(id);
    if (catalogEntry && catalogEntry.baseUrl) {
      return catalogEntry.baseUrl;
    }
    if (catalogEntry && catalogEntry.protocol === 'gemini_native') {
      return 'https://generativelanguage.googleapis.com';
    }
    if (catalogEntry && (catalogEntry.protocol === 'claude_native' || catalogEntry.protocol === PROVIDER_IDS.anthropic)) {
      return 'https://api.anthropic.com/v1';
    }
    return `https://api.${id}.com/v1`;
  }

  private async handleRequest(req: http.IncomingMessage, res: http.ServerResponse): Promise<void> {
    const token = this.extractToken(req);
    if (!token) {
      res.writeHead(401, { 'Content-Type': 'application/json' });
      res.end(
        JSON.stringify({
          error: {
            message: 'Missing or invalid external agent authorization token in request.',
            type: 'unauthorized',
            code: 401,
          },
        }),
      );
      return;
    }

    const grant = this.grantService.getGrantByToken(token);
    if (!grant) {
      res.writeHead(403, { 'Content-Type': 'application/json' });
      res.end(
        JSON.stringify({
          error: {
            message: 'Credential grant not found or invalid token.',
            type: 'permission_denied',
            code: 403,
          },
        }),
      );
      return;
    }

    const ceilingBreached =
      (typeof grant.spendCeilingUsdPerDay === 'number' &&
        typeof grant.spendUsedUsdToday === 'number' &&
        grant.spendUsedUsdToday >= grant.spendCeilingUsdPerDay) ||
      grant.revocationReason === 'Daily spend ceiling exceeded.';

    if (ceilingBreached) {
      res.writeHead(402, { 'Content-Type': 'application/json' });
      res.end(
        JSON.stringify({
          error: {
            message: 'Daily spend ceiling exceeded for external agent grant.',
            type: 'spend_ceiling_exceeded',
            code: 402,
          },
        }),
      );
      return;
    }

    if (grant.status !== 'active') {
      res.writeHead(403, { 'Content-Type': 'application/json' });
      res.end(
        JSON.stringify({
          error: {
            message: 'Credential grant is inactive, expired, or revoked.',
            type: 'permission_denied',
            code: 403,
          },
        }),
      );
      return;
    }

    const rawSecret = this.grantService.getDecryptedSecretForToken(token);
    if (!rawSecret) {
      res.writeHead(500, { 'Content-Type': 'application/json' });
      res.end(
        JSON.stringify({
          error: {
            message: 'Failed to resolve decrypted upstream credentials from vault.',
            type: 'internal_error',
            code: 500,
          },
        }),
      );
      return;
    }

    // Read incoming request body
    const chunks: Buffer[] = [];
    for await (const chunk of req) {
      chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
    }
    const requestBody = Buffer.concat(chunks);

    const upstreamBase = this.resolveUpstreamBase(grant.providerId);
    const targetUrlStr = `${upstreamBase}${req.url ?? '/'}`;
    const targetUrl = new URL(targetUrlStr);

    const outgoingHeaders: http.OutgoingHttpHeaders = {
      ...req.headers,
      host: targetUrl.host,
    };
    delete outgoingHeaders.connection;
    delete outgoingHeaders['content-length'];

    // Inject upstream provider authentication based on protocol capability
    const catalogEntry = providerCatalogRegistry.get(grant.providerId.toLowerCase());
    const protocol = catalogEntry?.protocol;

    if (protocol === 'claude_native' || protocol === PROVIDER_IDS.anthropic) {
      outgoingHeaders['x-api-key'] = rawSecret;
      delete outgoingHeaders.authorization;
    } else if (protocol === 'gemini_native') {
      outgoingHeaders['x-goog-api-key'] = rawSecret;
      outgoingHeaders.authorization = `Bearer ${rawSecret}`;
    } else {
      outgoingHeaders.authorization = `Bearer ${rawSecret}`;
    }

    const isHttps = targetUrl.protocol === 'https:';
    const client = isHttps ? https : http;

    const upstreamReq = client.request(
      targetUrl,
      {
        method: req.method,
        headers: outgoingHeaders,
      },
      (upstreamRes) => {
        const responseChunks: Buffer[] = [];

        upstreamRes.on('data', (c) => {
          responseChunks.push(Buffer.isBuffer(c) ? c : Buffer.from(c));
          res.write(c);
        });

        upstreamRes.on('end', () => {
          res.end();

          const fullResponseBody = Buffer.concat(responseChunks).toString('utf8');
          this.processUsage({
            grantId: grant.id,
            profileId: grant.profileId,
            providerId: grant.providerId,
            statusCode: upstreamRes.statusCode ?? 200,
            responseBody: fullResponseBody,
          });
        });
      },
    );

    upstreamReq.on('error', (err) => {
      logger.error('[CredentialBrokerServer] Upstream network error', err);
      if (!res.headersSent) {
        res.writeHead(502, { 'Content-Type': 'application/json' });
        res.end(
          JSON.stringify({
            error: {
              message: 'Upstream provider connection failure.',
              type: 'bad_gateway',
              code: 502,
            },
          }),
        );
      }
    });

    if (requestBody.length > 0) {
      upstreamReq.write(requestBody);
    }
    upstreamReq.end();
  }

  private processUsage(input: {
    grantId: string;
    profileId: string;
    providerId: string;
    statusCode: number;
    responseBody: string;
  }): void {
    if (input.statusCode >= 400 || !input.responseBody.trim()) {
      return;
    }

    let inputTokens = 0;
    let outputTokens = 0;
    let totalTokens = 0;
    let modelId: string | null = null;

    try {
      const parsed = JSON.parse(input.responseBody) as Record<string, unknown>;
      if (typeof parsed.model === 'string') {
        modelId = parsed.model;
      }

      if (parsed.usage && typeof parsed.usage === 'object') {
        const u = parsed.usage as Record<string, unknown>;
        if (typeof u.prompt_tokens === 'number') {
          inputTokens = u.prompt_tokens;
        } else if (typeof u.input_tokens === 'number') {
          inputTokens = u.input_tokens;
        }

        if (typeof u.completion_tokens === 'number') {
          outputTokens = u.completion_tokens;
        } else if (typeof u.output_tokens === 'number') {
          outputTokens = u.output_tokens;
        }

        if (typeof u.total_tokens === 'number') {
          totalTokens = u.total_tokens;
        } else {
          totalTokens = inputTokens + outputTokens;
        }
      }
    } catch (error) { logger.debug('Body may be non-JSON or stream', error); }

    if (inputTokens === 0 && outputTokens === 0) {
      return;
    }

    const costUsd = estimateCostUsd(inputTokens, outputTokens, modelId);
    const timestamp = this.now().toISOString();

    const observation: BrokerUsageObservation = {
      id: `obs-${Date.now().toString(36)}-${crypto.randomBytes(3).toString('hex')}`,
      grantId: input.grantId,
      profileId: input.profileId,
      providerId: input.providerId,
      modelId,
      inputTokens,
      outputTokens,
      totalTokens,
      costUsd,
      timestamp,
      upstreamStatusCode: input.statusCode,
    };

    this.observations.push(observation);

    // Record spend in grant service
    try {
      this.grantService.recordSpend(input.grantId, costUsd);
    } catch (err: unknown) {
      logger.warn('[CredentialBrokerServer] Failed to record spend against grant', err);
    }

    // Record in SpendLedger
    this.spendLedgerStore.record({
      id: `spend-${Date.now().toString(36)}-${crypto.randomBytes(3).toString('hex')}`,
      actorId: input.profileId,
      amountUsd: costUsd,
      provider: input.providerId,
      model: modelId || 'unknown',
      source: 'owner_key',
      timestamp,
    });

    if (this.onObservation) {
      try {
        this.onObservation(observation);
      } catch (err: unknown) {
        logger.warn('[CredentialBrokerServer] onObservation callback threw', err);
      }
    }
  }
}
