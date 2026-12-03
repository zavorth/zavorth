
import { SidecarExecutionReceiptService } from '../../execution/application/SidecarExecutionReceiptService.js';
import { logger } from '../../../ai-gateway/shared/utils/logger.js';
import { asErrorLike } from '../../../utils/errorLike.js';
import { providerKeys, auditKey, surfaceTokens, toolKeys, connectorCredentials, vaultKey, secrets } from '@zavorth/config/credentials';
import { envString } from '@zavorth/config/runtimeEnv';

export type RuntimeBrowserSidecarAction =
  | 'browser_navigate'
  | 'browser_search'
  | 'inspect_dom_element'
  | 'evaluate_js'
  | 'browser_screenshot'
  | 'browser_click'
  | 'browser_type'
  | 'browser_extract';

export type RuntimeBrowserSidecarRequest = {
  action: RuntimeBrowserSidecarAction;
  args: Record<string, unknown>;
  timeoutMs?: number;
};

export type RuntimeBrowserSidecarResponse = {
  ok: boolean;
  action: RuntimeBrowserSidecarAction;
  payload: unknown;
  runtime: 'browser-sidecar';
  isolated: true;
  ownership: 'external';
  survivesTeardown: true;
  error?: string;
};

const METADATA_HOSTS = new Set([
  '169.254.169.254',
  'metadata',
  'metadata.google.internal',
  'fd00:ec2::254',
  '100.100.100.200',
]);

function isLoopbackSidecarHost(hostname: string): boolean {
  const normalized = hostname.trim().toLowerCase().replace(/^\[|\]$/gu, '');
  return normalized === 'localhost'
    || normalized === '::1'
    || /^127(?:\.\d{1,3}){3}$/u.test(normalized)
    || /^::ffff:127(?:\.\d{1,3}){3}$/u.test(normalized);
}

/**
 * The sidecar is an explicitly external, isolated runtime. Its endpoint may be
 * local or remote, but it must never point at a cloud metadata service and a
 * remote endpoint must use TLS so the bearer token is not exposed in transit.
 */
export function validateBrowserSidecarBaseUrl(rawBaseUrl: string): { baseUrl: string; error: string | null } {
  const trimmed = rawBaseUrl.trim().replace(/\/+$/u, '');
  if (!trimmed) return { baseUrl: '', error: null };

  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return { baseUrl: trimmed, error: 'Browser sidecar URL is invalid.' };
  }
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    return { baseUrl: trimmed, error: 'Browser sidecar URL must use http or https.' };
  }
  if (parsed.username || parsed.password) {
    return { baseUrl: trimmed, error: 'Browser sidecar URL must not embed credentials; use ZAVORTH_BROWSER_SIDECAR_TOKEN.' };
  }
  const hostname = parsed.hostname.trim().toLowerCase().replace(/^\[|\]$/gu, '');
  if (METADATA_HOSTS.has(hostname)) {
    return { baseUrl: trimmed, error: 'Browser sidecar URL must not target a cloud metadata endpoint.' };
  }
  if (hostname === '0.0.0.0' || hostname === '::') {
    return { baseUrl: trimmed, error: 'Browser sidecar URL must target a specific host, not a wildcard bind address.' };
  }
  if (!isLoopbackSidecarHost(hostname) && parsed.protocol !== 'https:') {
    return { baseUrl: trimmed, error: 'Remote browser sidecar URLs must use https so the bearer token is not sent in plaintext.' };
  }
  return { baseUrl: trimmed, error: null };
}

type RuntimeBrowserSidecarFetch = typeof fetch;
type RuntimeBrowserSidecarReceiptRecorder = Pick<
  SidecarExecutionReceiptService,
  'createAuditId' | 'hashSensitiveValue' | 'record'
>;

export class RuntimeBrowserSidecarService {
  public readonly ownership = 'external' as const;
  private readonly baseUrl: string;
  private readonly endpointError: string | null;
  private readonly token: string;
  private readonly fetchImpl: RuntimeBrowserSidecarFetch;
  private readonly receipts: RuntimeBrowserSidecarReceiptRecorder | null;

  constructor(options: {
    baseUrl?: string;
    token?: string;
    fetchImpl?: RuntimeBrowserSidecarFetch;
    receiptService?: RuntimeBrowserSidecarReceiptRecorder | null;
  } = {}) {
    const validation = validateBrowserSidecarBaseUrl(
      String(options.baseUrl || envString('ZAVORTH_BROWSER_SIDECAR_URL') || ''),
    );
    this.baseUrl = validation.baseUrl;
    this.endpointError = validation.error;
    this.token = String(options.token || secrets.get('ZAVORTH_BROWSER_SIDECAR_TOKEN') || '').trim();
    this.fetchImpl = options.fetchImpl || fetch;
    this.receipts = options.receiptService === undefined
      ? new SidecarExecutionReceiptService()
      : options.receiptService;
  }

  public isConfigured(): boolean {
    return this.baseUrl.length > 0;
  }

  /** Ownership contract for status surfaces and tests. */
  public describeOwnership(): {
    ownership: 'external';
    endpoint: string | null;
    isolated: true;
    survivesTeardown: true;
  } {
    return {
      ownership: 'external',
      endpoint: this.isConfigured() ? this.baseUrl : null,
      isolated: true,
      survivesTeardown: true,
    };
  }

  public async execute(request: RuntimeBrowserSidecarRequest): Promise<RuntimeBrowserSidecarResponse> {
    const auditId = this.createAuditId(`${request.action}:${this.hashArgs(request.args)}`);
    const startedAt = Date.now();

    if (!this.isConfigured()) {
      this.recordBrowserReceipt({
        action: request.action,
        args: request.args,
        auditId,
        status: 'blocked',
        durationMs: Date.now() - startedAt,
        summary: 'Remote browser sidecar not configured.',
      });
      throw new Error('Remote browser sidecar not configured. set ZAVORTH_BROWSER_SIDECAR_URL.');
    }

    if (this.endpointError) {
      this.recordBrowserReceipt({
        action: request.action,
        args: request.args,
        auditId,
        status: 'blocked',
        durationMs: Date.now() - startedAt,
        summary: this.endpointError,
      });
      throw new Error(this.endpointError);
    }

    const controller = new AbortController();
    const timeoutMs = Number.isFinite(request.timeoutMs) && Number(request.timeoutMs) > 0
      ? Number(request.timeoutMs)
      : 30_000;
    const timer = setTimeout(() => controller.abort(), timeoutMs);

    try {
      const response = await this.fetchImpl(`${this.baseUrl}/mcp/browser`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(this.token ? { Authorization: `Bearer ${this.token}` } : {}),
        },
        body: JSON.stringify({
          action: request.action,
          args: request.args,
        }),
        signal: controller.signal,
      });
      const rawText = await response.text();
      const parsed = this.parseJson(rawText);
      if (!response.ok) {
        const message = this.extractError(parsed) || rawText || `HTTP ${response.status}`;
        throw new Error(`Browser sidecar rejected ${request.action}: ${message}`);
      }

      const output: RuntimeBrowserSidecarResponse = {
        ok: true,
        action: request.action,
        payload: parsed,
        runtime: 'browser-sidecar',
        isolated: true,
        ownership: 'external',
        survivesTeardown: true,
      };
      this.recordBrowserReceipt({
        action: request.action,
        args: request.args,
        auditId,
        status: 'succeeded',
        durationMs: Date.now() - startedAt,
        summary: `Browser sidecar executou ${request.action}.`,
      });
      return output;
    } catch (error: unknown) {
      const err = asErrorLike(error);
      this.recordBrowserReceipt({
        action: request.action,
        args: request.args,
        auditId,
        status: 'failed',
        durationMs: Date.now() - startedAt,
        summary: error instanceof Error ? err.message : String(error),
      });
      throw error;
    } finally {
      clearTimeout(timer);
    }
  }

  private createAuditId(seed: string): string {
    if (this.receipts) {
      return this.receipts.createAuditId(seed);
    }
    return this.hashArgs(seed);
  }

  private hashArgs(value: unknown): string {
    if (this.receipts) {
      return this.receipts.hashSensitiveValue(value);
    }
    return String(value ?? '').slice(0, 16);
  }

  private recordBrowserReceipt(input: {
    action: RuntimeBrowserSidecarAction;
    args: Record<string, unknown>;
    auditId: string;
    status: 'succeeded' | 'failed' | 'blocked';
    durationMs: number;
    summary: string;
  }): void {
    if (!this.receipts) {
      return;
    }
    try {
      this.receipts.record({
        sidecarId: 'browser-sidecar',
        kind: 'browser',
        action: input.action,
        status: input.status,
        auditId: input.auditId,
        runtime: 'browser-sidecar',
        isolationLevel: 'browser-sidecar',
        durationMs: input.durationMs,
        exitCode: null,
        summary: input.summary,
        metadata: {
          argsHash: this.hashArgs(input.args),
          origin: this.safeOrigin(),
        },
      });
    } catch (error: unknown) {// Receipts cannot bring down or mask a remote sidecar call.
      logger.warn('[Runtime Browser Sidecar] operation failed', error);
    }
  }

  private safeOrigin(): string | null {
    try {
      return new URL(this.baseUrl).origin;
    } catch (error: unknown) {logger.warn('[Runtime Browser Sidecar] operation failed', error); return null; }
  }

  private parseJson(value: string): unknown {
    try {
      return JSON.parse(value);
    } catch (error: unknown) {logger.warn('[Runtime Browser Sidecar] JSON parse failed', error); return value; }
  }

  private extractError(value: unknown): string | null {
    if (value && typeof value === 'object' && !Array.isArray(value)) {
      const record = value as Record<string, unknown>;
      return typeof record.error === 'string' ? record.error : null;
    }
    return null;
  }
}
