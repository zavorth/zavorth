import { createHash, randomUUID } from 'node:crypto';
import http from 'node:http';
import https from 'node:https';
import { logger } from '../../../logger.js';
import {
  remainingBudgetMs,
  type MiddlewareContext,
  type MiddlewareEvent,
  type MiddlewareResult,
  type MiddlewareStage,
} from '../../../contracts/middleware/ZavorthMiddlewareChainContract.js';
import {
  isRemoteRelayDecision,
  resolveRemoteRelayFailurePolicy,
  RemoteRelayConfigError,
  RemoteRelayTransportError,
  type DistributedInterceptorPort,
  type RemoteRelayConfig,
  type RemoteRelayDecisionReceipt,
  type RemoteRelayDecisionReceiptSink,
  type RemoteRelayDispatchEnvelope,
  type RemoteRelayFailureCause,
  ZAVORTH_DISTRIBUTED_INTERCEPTOR_CONTRACT_VERSION,
} from '../../../contracts/middleware/ZavorthDistributedInterceptorContract.js';

const DEFAULT_MAX_REQUEST_MS = 10_000;
const KEEP_ALIVE_TIMEOUT_MS = 5_000;
const MAX_SOCKETS_PER_ENDPOINT = 4;
const LOOPBACK_HOSTS = new Set(['localhost', '127.0.0.1', '[::1]']);

/**
 * Infrastructure adapter for the distributed interceptor port. Lives in the
 * infrastructure layer because it performs network I/O; the middleware chain
 * (application layer) depends only on the port contract.
 *
 * Transport: pooled HTTP(S) with keep-alive so consecutive chain events reuse
 * the same TLS session instead of paying a handshake per tool call. The pool
 * is per relay instance; call dispose() to tear it down.
 */
export class RemoteMiddlewareRelay implements DistributedInterceptorPort {
  private readonly endpoint: URL;
  private readonly bearerToken: string | null;
  private readonly config: RemoteRelayConfig;
  private readonly maxRequestMs: number;
  private readonly httpAgent: http.Agent;
  private readonly httpsAgent: https.Agent;
  private readonly receiptSink: RemoteRelayDecisionReceiptSink | null;

  constructor(config: RemoteRelayConfig) {
    this.endpoint = RemoteMiddlewareRelay.parseEndpoint(config.endpointUrl);
    this.bearerToken = config.bearerToken?.trim() ? config.bearerToken.trim() : null;
    this.maxRequestMs = config.maxRequestMs && config.maxRequestMs > 0
      ? config.maxRequestMs
      : DEFAULT_MAX_REQUEST_MS;
    this.config = config;
    this.httpAgent = new http.Agent({ keepAlive: true, keepAliveMsecs: KEEP_ALIVE_TIMEOUT_MS, maxSockets: MAX_SOCKETS_PER_ENDPOINT });
    this.httpsAgent = new https.Agent({ keepAlive: true, keepAliveMsecs: KEEP_ALIVE_TIMEOUT_MS, maxSockets: MAX_SOCKETS_PER_ENDPOINT });
    this.receiptSink = config.receiptSink ?? null;
  }

  /** Destroys the pooled connections. Safe to call multiple times. */
  public dispose(): void {
    this.httpAgent.destroy();
    this.httpsAgent.destroy();
  }

  public async dispatch(input: {
    event: MiddlewareEvent<unknown>;
    ctx: MiddlewareContext;
  }): Promise<MiddlewareResult> {
    const { event, ctx } = input;
    const startedAt = Date.now();
    const envelope: RemoteRelayDispatchEnvelope = {
      contractVersion: ZAVORTH_DISTRIBUTED_INTERCEPTOR_CONTRACT_VERSION,
      stage: event.stage,
      dispatchId: randomUUID(),
      payload: event.payload,
      sessionId: ctx.sessionId,
      userId: ctx.userId,
      deadlineMs: ctx.budget.deadlineMs,
      dispatchedAt: new Date(startedAt).toISOString(),
    };

    const remainingMs = remainingBudgetMs(ctx.budget);
    if (remainingMs <= 0) {
      const outcome = this.applyFailurePolicy(event.stage, 'budget-exhausted', 'chain budget already exhausted');
      this.emitDecisionReceipt(envelope, {
        decisionSource: 'failure',
        decision: outcome.kind === 'deny' ? 'deny' : 'continue',
        reason: RemoteMiddlewareRelay.resultReason(outcome),
        latencyMs: Date.now() - startedAt,
        decisionHash: RemoteMiddlewareRelay.hashText('budget-exhausted'),
        failureCause: 'budget-exhausted',
      });
      return outcome;
    }
    const requestTimeoutMs = Math.min(remainingMs, this.maxRequestMs);
    try {
      const { status, rawBody } = await this.postDecision(envelope, requestTimeoutMs);
      if (status < 200 || status >= 300) {
        throw new RemoteRelayTransportError('http-status', `relay responded with HTTP ${status}`);
      }
      let body: unknown;
      try {
        body = JSON.parse(rawBody);
      } catch {
        throw new RemoteRelayTransportError('malformed-response', 'response body is not valid JSON');
      }
      if (!isRemoteRelayDecision(body)) {
        throw new RemoteRelayTransportError('malformed-response', 'decision payload failed schema validation');
      }
      const decisionHash = RemoteMiddlewareRelay.hashText(rawBody);
      const latencyMs = Date.now() - startedAt;
      if (body.kind === 'deny') {
        this.emitDecisionReceipt(envelope, {
          decisionSource: 'remote',
          decision: 'deny',
          reason: body.reason,
          latencyMs,
          decisionHash,
        });
        return { kind: 'deny', reason: body.reason };
      }
      this.emitDecisionReceipt(envelope, {
        decisionSource: 'remote',
        decision: 'allow',
        reason: '',
        latencyMs,
        decisionHash,
      });
      return { kind: 'continue' };
    } catch (err: unknown) {
      const cause = RemoteMiddlewareRelay.classifyFailure(err);
      const detail = err instanceof Error ? err.message : String(err);
      const outcome = this.applyFailurePolicy(event.stage, cause, detail);
      this.emitDecisionReceipt(envelope, {
        decisionSource: 'failure',
        decision: outcome.kind === 'deny' ? 'deny' : 'continue',
        reason: RemoteMiddlewareRelay.resultReason(outcome),
        latencyMs: Date.now() - startedAt,
        decisionHash: RemoteMiddlewareRelay.hashText(`${cause}:${detail}`),
        failureCause: cause,
      });
      return outcome;
    }
  }

  private postDecision(
    envelope: RemoteRelayDispatchEnvelope,
    timeoutMs: number,
  ): Promise<{ status: number; rawBody: string }> {
    return new Promise((resolve, reject) => {
      const isHttps = this.endpoint.protocol === 'https:';
      const transport = isHttps ? https : http;
      const payload = JSON.stringify(envelope);
      const request = transport.request(
        {
          hostname: this.endpoint.hostname,
          port: this.endpoint.port || (isHttps ? 443 : 80),
          path: `${this.endpoint.pathname}${this.endpoint.search}`,
          method: 'POST',
          headers: {
            'content-type': 'application/json',
            'content-length': String(Buffer.byteLength(payload)),
            'x-zavorth-relay': ZAVORTH_DISTRIBUTED_INTERCEPTOR_CONTRACT_VERSION,
            ...(this.bearerToken ? { authorization: `Bearer ${this.bearerToken}` } : {}),
          },
          agent: isHttps ? this.httpsAgent : this.httpAgent,
        },
        (response) => {
          const chunks: Buffer[] = [];
          response.on('data', (chunk: Buffer) => chunks.push(chunk));
          response.on('end', () => {
            clearTimeout(timeoutHandle);
            resolve({
              status: response.statusCode ?? 0,
              rawBody: Buffer.concat(chunks).toString('utf8'),
            });
          });
        },
      );
      const timeoutHandle = setTimeout(() => {
        request.destroy();
        reject(new RemoteRelayTransportError('timeout', `no decision within ${timeoutMs}ms`));
      }, timeoutMs);
      request.on('error', (err: Error) => {
        clearTimeout(timeoutHandle);
        reject(new RemoteRelayTransportError('network', err.message));
      });
      request.end(payload);
    });
  }

  private applyFailurePolicy(stage: MiddlewareStage, cause: RemoteRelayFailureCause, detail: string): MiddlewareResult {
    const policy = resolveRemoteRelayFailurePolicy(this.config, stage);
    logger.warn(`[RemoteMiddlewareRelay] failure (${cause}) at stage ${stage}; policy=${policy}; detail=${detail}`);
    if (policy === 'fail-closed') {
      return {
        kind: 'deny',
        reason: `Remote relay unavailable (${cause}); stage ${stage} fails closed`,
      };
    }
    return { kind: 'continue' };
  }

  private static hashText(text: string): string {
    return createHash('sha256').update(text).digest('hex');
  }

  private static resultReason(outcome: MiddlewareResult): string {
    return 'reason' in outcome && typeof outcome.reason === 'string' ? outcome.reason : '';
  }

  private emitDecisionReceipt(
    envelope: RemoteRelayDispatchEnvelope,
    input: {
      decisionSource: 'remote' | 'failure';
      decision: 'allow' | 'deny' | 'continue';
      reason: string;
      latencyMs: number;
      decisionHash: string;
      failureCause?: RemoteRelayFailureCause;
    },
  ): void {
    if (!this.receiptSink) {
      return;
    }
    try {
      this.receiptSink({
        dispatchId: envelope.dispatchId,
        stage: envelope.stage,
        dispatchedAt: envelope.dispatchedAt,
        ...input,
      } satisfies RemoteRelayDecisionReceipt);
    } catch (error: unknown) {
      // The receipt sink is observability only: a broken sink must never
      // break the chain. Name the failure, don't swallow it.
      logger.warn(
        `[RemoteMiddlewareRelay] decision receipt sink failed: ${error instanceof Error ? error.message : String(error)}`,
      );
    }
  }

  private static classifyFailure(err: unknown): RemoteRelayFailureCause {
    if (err instanceof RemoteRelayTransportError) return err.cause;
    if (err instanceof Error && err.name === 'AbortError') return 'timeout';
    return 'network';
  }

  private static parseEndpoint(endpointUrl: string): URL {
    let parsed: URL;
    try {
      parsed = new URL(endpointUrl);
    } catch {
      throw new RemoteRelayConfigError(endpointUrl, 'not a valid URL');
    }
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
      throw new RemoteRelayConfigError(endpointUrl, 'only http(s) endpoints are supported');
    }
    if (parsed.protocol === 'http:' && !LOOPBACK_HOSTS.has(parsed.hostname)) {
      throw new RemoteRelayConfigError(endpointUrl, 'http is only allowed on loopback; use https for remote endpoints');
    }
    return parsed;
  }
}
