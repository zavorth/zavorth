import {
  ProviderMeshFailoverRouterService,
  type ProviderErrorKind,
} from '../../providers/domain/ProviderMeshFailoverRouterService.js';
import type {
  IApprovalClassifier,
  SemanticDecisionInput,
  SemanticDecisionResult,
} from '../../surface/application/surface-projection/interaction/SemanticApprovalClassifier.js';

export interface AcpBackendTarget {
  readonly backendId: string;
  readonly transport: 'stdio' | 'http' | 'wsl' | 'docker';
  readonly priority: number;
  readonly enabled?: boolean;
}

export interface AcpFailoverAttempt {
  readonly backendId: string;
  readonly transport: AcpBackendTarget['transport'];
  readonly success: boolean;
  readonly durationMs: number;
  readonly errorKind?: ProviderErrorKind;
  readonly error?: string;
}

export interface AcpFailoverOutcome<T> {
  readonly ok: boolean;
  readonly activeBackendId: string;
  readonly result?: T;
  readonly attempts: readonly AcpFailoverAttempt[];
  readonly finalError?: string;
}

/**
 * Coordinates failover across multiple ACP agent backends and routes free-form
 * ACP approval decisions through Zavorth's canonical `IApprovalClassifier`
 * and `ProviderMeshFailoverRouterService` error classification.
 */
export class AcpBackendFailoverRouter {
  private readonly errorClassifier = new ProviderMeshFailoverRouterService();
  private readonly approvalClassifier: IApprovalClassifier | null;

  constructor(options?: { readonly approvalClassifier?: IApprovalClassifier | null }) {
    this.approvalClassifier = options?.approvalClassifier ?? null;
  }

  public async executeWithBackendFailover<T>(
    backends: readonly AcpBackendTarget[],
    runner: (backend: AcpBackendTarget) => Promise<T>,
  ): Promise<AcpFailoverOutcome<T>> {
    const enabled = backends
      .filter((b) => b.enabled !== false)
      .sort((a, b) => a.priority - b.priority);

    if (enabled.length === 0) {
      return {
        ok: false,
        activeBackendId: '',
        attempts: [],
        finalError: 'No enabled ACP backends configured.',
      };
    }

    const attempts: AcpFailoverAttempt[] = [];
    for (const backend of enabled) {
      const start = Date.now();
      try {
        const result = await runner(backend);
        attempts.push({
          backendId: backend.backendId,
          transport: backend.transport,
          success: true,
          durationMs: Date.now() - start,
        });
        return {
          ok: true,
          activeBackendId: backend.backendId,
          result,
          attempts,
        };
      } catch (err: unknown) {
        const classified = this.errorClassifier.classifyError(err, { providerId: backend.backendId });
        attempts.push({
          backendId: backend.backendId,
          transport: backend.transport,
          success: false,
          durationMs: Date.now() - start,
          errorKind: classified.kind,
          error: classified.message,
        });
        if (!classified.isRetryableOnAlternateProvider && classified.kind === 'context_overflow') {
          return {
            ok: false,
            activeBackendId: backend.backendId,
            attempts,
            finalError: classified.message,
          };
        }
      }
    }

    const last = attempts[attempts.length - 1];
    return {
      ok: false,
      activeBackendId: last?.backendId ?? '',
      attempts,
      finalError: last?.error ?? 'All ACP backends failed.',
    };
  }

  public async classifyAcpApprovalDecision(
    input: SemanticDecisionInput,
  ): Promise<SemanticDecisionResult> {
    if (!this.approvalClassifier) {
      return {
        intent: 'UNKNOWN',
        confidence: 0,
        reasoning: 'No semantic approval classifier bound; defaulting fail-closed to UNKNOWN.',
      };
    }
    return this.approvalClassifier.classifyDecision(input);
  }
}
