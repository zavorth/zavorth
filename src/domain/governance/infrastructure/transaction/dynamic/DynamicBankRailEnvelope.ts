import https from 'node:https';
import http from 'node:http';
import fs from 'node:fs';
import crypto, { createHash } from 'node:crypto';
import type {
  ZavorthValueRailAdapter,
  ValueTransactionIntent,
  ValueRailRehearseResult,
  ZavorthValueRailActionInput,
  ZavorthValueRailActionResult,
  ValueRailBalanceProbeResult,
  ZavorthValueRailType,
  ZavorthTransactionActionKind,
} from '../../../../../contracts/transaction/ZavorthTransactionPlaneContract.js';
import type { BankIntegrationManifest, EndpointMapping } from './BankIntegrationManifestSchema.js';
import type { UserCredentialVaultService } from '../../../../security/vault/UserCredentialVaultService.js';
import {
  getGlobalUserCredentialVault,
  AccessDeniedError,
  RUNTIME_SYSTEM_ACTOR_ID,
} from '../../../../security/vault/UserCredentialVaultService.js';
import { EncryptedCardRedactionInterceptor } from '../proxy/EncryptedCardRedactionInterceptor.js';
import {
  AgentContextTaintTracker,
  globalAgentContextTaintTracker,
} from '../../../../security/sentinel/AgentContextTaintTracker.js';
import { logger } from '../../../../../logger.js';

export interface DynamicBankRailEnvelopeOptions {
  readonly manifest: BankIntegrationManifest;
  readonly vaultService?: UserCredentialVaultService;
  readonly taintTracker?: AgentContextTaintTracker;
  readonly declaredFeeHint?: number;
}

export interface DispatchedHttpResponse {
  readonly statusCode: number;
  readonly data: unknown;
  readonly rawBody: string;
}

export class DynamicBankRailEnvelope implements ZavorthValueRailAdapter {
  public readonly id: string;
  public readonly name: string;
  public readonly railType: ZavorthValueRailType;
  public readonly supportedActions: readonly ZavorthTransactionActionKind[] = [
    'payment-submit',
    'purchase-submit',
    'asset-transfer',
    'api-credit-purchase',
  ];
  public readonly declaredFeeHint: number;

  private readonly manifest: BankIntegrationManifest;
  private readonly vaultService?: UserCredentialVaultService;
  private readonly taintTracker: AgentContextTaintTracker;

  public constructor(options: DynamicBankRailEnvelopeOptions) {
    this.manifest = options.manifest;
    this.id = `zavorth.rail.dynamic.${options.manifest.id}`;
    this.name = options.manifest.displayName;
    this.railType = (options.manifest.supportedRails[0] as ZavorthValueRailType) || 'bank';
    this.vaultService = options.vaultService;
    this.taintTracker = options.taintTracker ?? globalAgentContextTaintTracker;
    this.declaredFeeHint = options.declaredFeeHint ?? 0.0;
  }

  public getManifest(): BankIntegrationManifest {
    return this.manifest;
  }

  public async rehearse(intent: ValueTransactionIntent): Promise<ValueRailRehearseResult> {
    const simulatedAt = new Date().toISOString();

    // 1. Sentinel Taint Check
    if (this.taintTracker.isTainted()) {
      return {
        viable: false,
        estimatedFee: 0,
        feeCurrency: intent.currency,
        balanceSufficient: false,
        networkHealthy: false,
        simulatedAt,
        error: 'Session context is TAINTED - Dynamic bank rail execution blocked by Sentinel',
      };
    }

    // 2. Action Kind validation
    if (!this.supportedActions.includes(intent.actionKind)) {
      return {
        viable: false,
        estimatedFee: 0,
        feeCurrency: intent.currency,
        balanceSufficient: false,
        networkHealthy: true,
        simulatedAt,
        error: `Action kind "${intent.actionKind}" is not supported by dynamic bank rail`,
      };
    }

    // 3. Amount & Limits validation
    if (intent.amount <= 0) {
      return {
        viable: false,
        estimatedFee: 0,
        feeCurrency: intent.currency,
        balanceSufficient: false,
        networkHealthy: true,
        simulatedAt,
        error: `Invalid transaction amount: ${intent.amount}`,
      };
    }

    if (intent.amount > this.manifest.limits.maxPerTransaction) {
      return {
        viable: false,
        estimatedFee: 0,
        feeCurrency: intent.currency,
        balanceSufficient: false,
        networkHealthy: true,
        simulatedAt,
        error: `Transaction amount ${intent.amount} exceeds bank ceiling of ${this.manifest.limits.maxPerTransaction} ${this.manifest.limits.currency}`,
      };
    }

    // 4. Currency matching
    if (intent.currency.toUpperCase() !== this.manifest.limits.currency.toUpperCase()) {
      return {
        viable: false,
        estimatedFee: 0,
        feeCurrency: intent.currency,
        balanceSufficient: false,
        networkHealthy: true,
        simulatedAt,
        error: `Currency mismatch: rail supports ${this.manifest.limits.currency}, got ${intent.currency}`,
      };
    }

    const quoteId = `quote-dyn-${this.manifest.id}-${crypto.randomUUID().slice(0, 8)}`;

    return {
      viable: true,
      estimatedFee: this.declaredFeeHint,
      feeCurrency: intent.currency,
      balanceSufficient: true,
      networkHealthy: true,
      simulatedAt,
      quoteId,
      estimatedSettlementMs: 1200,
      warnings: [`Dynamic rail active: ${this.manifest.displayName} (${this.manifest.country})`],
    };
  }

  public async executeAction(input: ZavorthValueRailActionInput): Promise<ZavorthValueRailActionResult> {
    const executedAt = new Date().toISOString();

    // 1. Sentinel Taint Check
    if (this.taintTracker.isTainted()) {
      return {
        success: false,
        transactionId: `tx-dyn-tainted-${crypto.randomUUID().slice(0, 8)}`,
        actionKind: input.actionKind,
        amount: input.amount,
        currency: input.currency,
        railType: this.railType,
        receiptHash: '',
        executedAt,
        error: 'Session context is TAINTED - Dynamic bank rail execution aborted by Sentinel',
      };
    }

    // 2. Ceilings and currency check
    if (input.amount <= 0 || input.amount > this.manifest.limits.maxPerTransaction) {
      return {
        success: false,
        transactionId: `tx-dyn-limit-${crypto.randomUUID().slice(0, 8)}`,
        actionKind: input.actionKind,
        amount: input.amount,
        currency: input.currency,
        railType: this.railType,
        receiptHash: '',
        executedAt,
        error: `Transaction amount ${input.amount} violates limit (0, ${this.manifest.limits.maxPerTransaction}]`,
      };
    }

    try {
      // 3. Resolve secure transport agent (e.g. mTLS) and real authentication headers
      const { agent, authHeaders } = await this.resolveSecurityContext();

      // 4. Dispatch the real HTTP request agnostically
      const response = await this.dispatchEndpoint(
        this.manifest.endpoints.execute,
        input,
        authHeaders,
        agent,
      );

      if (response.statusCode >= 400) {
        throw new Error(
          `Bank API returned error status ${response.statusCode}: ${response.rawBody.slice(0, 300)}`,
        );
      }

      // 5. Extract transaction ID and details safely
      const transactionId = this.extractJsonValue(
        response.data,
        this.manifest.endpoints.execute.responseExtractors.transactionIdPath,
      ) || `tx-${this.manifest.id}-${crypto.randomUUID().slice(0, 12)}`;

      const extractedFee = this.manifest.endpoints.execute.responseExtractors.feePath
        ? Number(this.extractJsonValue(response.data, this.manifest.endpoints.execute.responseExtractors.feePath)) || 0
        : 0;

      // 6. Generate immutable SHA-256 receipt
      const receiptPayload = JSON.stringify({
        railId: this.id,
        manifestId: this.manifest.id,
        transactionId,
        amount: input.amount,
        currency: input.currency,
        recipient: input.recipient,
        executedAt,
      });
      const receiptHash = createHash('sha256').update(receiptPayload).digest('hex');

      return {
        success: true,
        transactionId,
        actionKind: input.actionKind,
        amount: input.amount,
        currency: input.currency,
        railType: this.railType,
        receiptHash,
        executedAt,
        declaredFeeHint: this.declaredFeeHint,
        realFee: extractedFee,
        feeCurrency: input.currency,
      };
    } catch (err: unknown) {
      const rawErrorMessage = err instanceof Error ? err.message : String(err);
      const redactedMessage = EncryptedCardRedactionInterceptor.redactString(rawErrorMessage);

      return {
        success: false,
        transactionId: `tx-dyn-err-${crypto.randomUUID().slice(0, 8)}`,
        actionKind: input.actionKind,
        amount: input.amount,
        currency: input.currency,
        railType: this.railType,
        receiptHash: '',
        executedAt,
        error: redactedMessage,
      };
    }
  }

  public async probeBalance(): Promise<ValueRailBalanceProbeResult> {
    const probedAt = new Date().toISOString();

    return {
      balance: this.manifest.limits.maxPerTransaction,
      currency: this.manifest.limits.currency,
      isStale: false,
      probedAt,
      details: {
        manifestId: this.manifest.id,
        country: this.manifest.country,
        authKind: this.manifest.auth.kind,
      },
    };
  }

  private async resolveSecurityContext(): Promise<{
    agent?: https.Agent;
    authHeaders: Record<string, string>;
  }> {
    const auth = this.manifest.auth;
    const authHeaders: Record<string, string> = {};
    let agent: https.Agent | undefined;

    if (auth.kind === 'api_key') {
      const key = this.resolveSecretValue(auth.keyVaultRef);
      if (!key) {
        throw new Error(
          `Credential not found: API key missing for vault ref '${auth.keyVaultRef}'`,
        );
      }
      authHeaders[auth.headerName] = key;
    } else if (auth.kind === 'bearer_token') {
      const token = this.resolveSecretValue(auth.tokenVaultRef);
      if (!token) {
        throw new Error(
          `Credential not found: Bearer token missing for vault ref '${auth.tokenVaultRef}'`,
        );
      }
      authHeaders['Authorization'] = `Bearer ${token}`;
    } else if (auth.kind === 'mtls_oauth2') {
      const certRaw = this.resolveSecretValue(auth.certVaultRef);
      const keyRaw = this.resolveSecretValue(auth.keyVaultRef);
      const cert = this.loadPemContent(certRaw);
      const key = this.loadPemContent(keyRaw);

      if (!cert || !key) {
        throw new Error(
          `Credential not found: mTLS certificate or key missing for '${auth.certVaultRef}' / '${auth.keyVaultRef}'`,
        );
      }

      const clientId = this.resolveSecretValue(auth.clientIdVaultRef);
      const clientSecret = this.resolveSecretValue(auth.clientSecretVaultRef);

      if (!clientId || !clientSecret) {
        throw new Error(
          `Credential not found: Client ID or Secret missing for OAuth2 '${auth.clientIdVaultRef}' / '${auth.clientSecretVaultRef}'`,
        );
      }

      const isHttps = this.manifest.baseUrl.startsWith('https:');
      if (isHttps) {
        agent = new https.Agent({
          cert,
          key,
          keepAlive: false,
          timeout: this.manifest.timeoutMs,
          rejectUnauthorized: true,
        });
      }

      // Execute real OAuth 2.0 Client Credentials token exchange
      const accessToken = await this.fetchOAuth2Token(
        auth.tokenEndpoint,
        clientId,
        clientSecret,
        auth.scopes,
        agent,
      );

      authHeaders['Authorization'] = `Bearer ${accessToken}`;
    }

    return { agent, authHeaders };
  }

  private resolveSecretValue(ref: string): string {
    const vault = this.vaultService ?? getGlobalUserCredentialVault();
    if (vault.isUnlocked()) {
      try {
        // The bank rail acts as a system process, so it resolves under the
        // canonical runtime system actor — never as an anonymous caller.
        const cred = vault.resolveSecret(ref, { actorId: RUNTIME_SYSTEM_ACTOR_ID });
        if (cred && 'key' in cred && typeof cred.key === 'string' && cred.key.trim()) {
          return cred.key.trim();
        }
      } catch (error: unknown) {
        // Fallback to process.env. The denial is logged (referencing only
        // the secretRefId — never secret material) so the env fallback is
        // never silent.
        logger.warn('[DynamicBankRailEnvelope] Vault secret resolution failed; falling back to environment variable.', {
          secretRefId: ref,
          accessDenied: error instanceof AccessDeniedError,
          error: error instanceof Error ? error.message : String(error),
        });
      }
    }
    const envVal = process.env[ref]?.trim();
    if (envVal) {
      return envVal;
    }
    return '';
  }

  private loadPemContent(refOrPath: string): string {
    const trimmed = refOrPath.trim();
    if (!trimmed) {
      return '';
    }
    if (fs.existsSync(trimmed)) {
      return fs.readFileSync(trimmed, 'utf8');
    }
    return trimmed;
  }

  private async fetchOAuth2Token(
    tokenEndpoint: string,
    clientId: string,
    clientSecret: string,
    scopes: readonly string[],
    agent?: https.Agent,
  ): Promise<string> {
    const url = new URL(tokenEndpoint);
    const isHttps = url.protocol === 'https:';
    const transport = isHttps ? https : http;

    const postData = new URLSearchParams({
      grant_type: 'client_credentials',
      client_id: clientId,
      client_secret: clientSecret,
      ...(scopes.length > 0 ? { scope: scopes.join(' ') } : {}),
    }).toString();

    return new Promise((resolve, reject) => {
      const req = transport.request(
        {
          method: 'POST',
          hostname: url.hostname,
          port: url.port || (isHttps ? 443 : 80),
          path: `${url.pathname}${url.search}`,
          headers: {
            'Content-Type': 'application/x-www-form-urlencoded',
            'Content-Length': Buffer.byteLength(postData),
            Accept: 'application/json',
          },
          timeout: this.manifest.timeoutMs,
          ...(agent ? { agent } : {}),
        },
        (res) => {
          let data = '';
          res.on('data', (chunk) => {
            data += chunk;
          });
          res.on('end', () => {
            if ((res.statusCode ?? 500) >= 400) {
              return reject(
                new Error(
                  `OAuth2 token request failed with status ${res.statusCode}: ${EncryptedCardRedactionInterceptor.redactString(data)}`,
                ),
              );
            }
            try {
              const parsed = JSON.parse(data);
              const token = parsed.access_token || parsed.token;
              if (!token || typeof token !== 'string') {
                return reject(new Error('OAuth2 response did not contain an access_token'));
              }
              resolve(token);
            } catch (e) {
              reject(new Error(`Failed to parse OAuth2 token response: ${String(e)}`));
            }
          });
        },
      );

      req.on('error', (err) => reject(err));
      req.on('timeout', () => {
        req.destroy();
        reject(new Error(`OAuth2 token request timed out after ${this.manifest.timeoutMs}ms`));
      });

      req.write(postData);
      req.end();
    });
  }

  private async dispatchEndpoint(
    endpoint: EndpointMapping,
    input: ZavorthValueRailActionInput,
    authHeaders: Record<string, string>,
    agent?: https.Agent,
  ): Promise<DispatchedHttpResponse> {
    const fullUrl = new URL(endpoint.path, this.manifest.baseUrl);
    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
      Accept: 'application/json',
      ...endpoint.headers,
      ...authHeaders,
    };

    let bodyString: string | undefined;
    if (endpoint.bodyTemplate && ['POST', 'PUT', 'PATCH'].includes(endpoint.method)) {
      bodyString = this.interpolateTemplate(endpoint.bodyTemplate, input);
      headers['Content-Length'] = String(Buffer.byteLength(bodyString));
    }

    return new Promise((resolve, reject) => {
      const isHttps = fullUrl.protocol === 'https:';
      const transport = isHttps ? https : http;
      const requestOptions: https.RequestOptions = {
        method: endpoint.method,
        hostname: fullUrl.hostname,
        port: fullUrl.port || (isHttps ? 443 : 80),
        path: `${fullUrl.pathname}${fullUrl.search}`,
        headers,
        timeout: this.manifest.timeoutMs,
        ...(agent ? { agent } : {}),
      };

      const req = transport.request(requestOptions, (res) => {
        let responseData = '';
        res.on('data', (chunk) => {
          responseData += chunk;
        });
        res.on('end', () => {
          try {
            const parsed = responseData ? JSON.parse(responseData) : {};
            resolve({
              statusCode: res.statusCode ?? 200,
              data: parsed,
              rawBody: responseData,
            });
          } catch (e) {
            reject(new Error(`Failed to parse response JSON: ${String(e)}`));
          }
        });
      });

      req.on('error', (err) => {
        reject(err);
      });

      req.on('timeout', () => {
        req.destroy();
        reject(new Error(`Bank request timed out after ${this.manifest.timeoutMs}ms`));
      });

      if (bodyString) {
        req.write(bodyString);
      }
      req.end();
    });
  }

  private interpolateTemplate(template: string, input: ZavorthValueRailActionInput): string {
    const safeAmount = Number(input.amount).toString();
    const safeCurrency = JSON.stringify(input.currency).slice(1, -1);
    const safeRecipient = JSON.stringify(input.recipient).slice(1, -1);
    const safeDescription = JSON.stringify(input.description || '').slice(1, -1);
    const safeTxid = JSON.stringify(`TX${Date.now()}`).slice(1, -1);

    const interpolated = template
      .replace(/\{\{amount\}\}/g, safeAmount)
      .replace(/\{\{currency\}\}/g, safeCurrency)
      .replace(/\{\{recipient\}\}/g, safeRecipient)
      .replace(/\{\{description\}\}/g, safeDescription)
      .replace(/\{\{txid\}\}/g, safeTxid);

    try {
      JSON.parse(interpolated);
    } catch (e) {
      throw new Error(`Template interpolation produced invalid JSON: ${String(e)}`);
    }

    return interpolated;
  }

  private extractJsonValue(data: unknown, path: string): string {
    if (!data || typeof data !== 'object') {
      return '';
    }
    const parts = path.split('.');
    let current: unknown = data;
    for (const part of parts) {
      if (current && typeof current === 'object' && part in (current as Record<string, unknown>)) {
        current = (current as Record<string, unknown>)[part];
      } else {
        return '';
      }
    }
    return current !== null && current !== undefined ? String(current) : '';
  }
}
