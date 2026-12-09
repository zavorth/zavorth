import type { HostErrorCatalog } from '../infrastructure/protocols/HostErrorCatalog.js';
import type {
  ProviderCredentialPoolService,
  ProviderCredentialProfile,
} from './ProviderCredentialPoolService.js';

export type ProviderErrorKind =
  | 'rate_limit_429'
  | 'credit_exhausted_402'
  | 'auth_failed_401'
  | 'timeout_504'
  | 'context_overflow'
  | 'server_error_5xx'
  | 'unknown';

export interface ProviderErrorClassification {
  readonly kind: ProviderErrorKind;
  readonly isRetryableOnAlternateProvider: boolean;
  readonly message: string;
  readonly statusCode?: number;
}

export interface ProviderRouteCandidate {
  readonly providerId: string;
  readonly model: string;
  readonly priority: number;
  readonly isLocal?: boolean;
}

export interface ProviderAttemptRecord {
  readonly providerId: string;
  readonly model: string;
  readonly credentialProfileId?: string;
  readonly durationMs: number;
  readonly success: boolean;
  readonly error?: string;
  readonly errorKind?: ProviderErrorKind;
}

export interface FailoverExecutionResult<T> {
  readonly success: boolean;
  readonly result?: T;
  readonly activeProviderId: string;
  readonly activeModel: string;
  readonly activeCredentialProfileId?: string;
  readonly totalAttempts: number;
  readonly attemptHistory: readonly ProviderAttemptRecord[];
  readonly finalError?: string;
}

export interface ProviderMeshFailoverRouterOptions {
  /** Boundary-scoped host rules; a matched rule outranks the generic status table. */
  readonly hostErrorCatalog?: HostErrorCatalog | null;
  /** Optional provider-agnostic credential rotation pool for multi-profile failover. */
  readonly credentialPool?: ProviderCredentialPoolService | null;
}

export class ProviderMeshFailoverRouterService {
  private readonly hostErrorCatalog: HostErrorCatalog | null;
  private readonly credentialPool: ProviderCredentialPoolService | null;

  constructor(options: ProviderMeshFailoverRouterOptions = {}) {
    this.hostErrorCatalog = options.hostErrorCatalog || null;
    this.credentialPool = options.credentialPool || null;
  }

  public classifyError(error: unknown, context?: { providerId?: string }): ProviderErrorClassification {
    const classification = this.classifyByStatus(error);
    if (this.hostErrorCatalog && context?.providerId) {
      const rule = this.hostErrorCatalog.match({
        providerId: context.providerId,
        httpStatus: classification.statusCode,
        errorCode: (error as { code?: string })?.code,
      });
      if (rule) {
        return {
          ...classification,
          isRetryableOnAlternateProvider: rule.retryClass !== 'terminal',
        };
      }
    }
    return classification;
  }

  private classifyByStatus(error: unknown): ProviderErrorClassification {
    const rawMessage = error instanceof Error ? error.message : String(error);
    const lower = rawMessage.toLowerCase();
    const status = (error as { status?: number; statusCode?: number })?.status || (error as { statusCode?: number })?.statusCode;

    if (status === 429 || lower.includes('rate limit') || lower.includes('quota exceeded') || lower.includes('tpm')) {
      return {
        kind: 'rate_limit_429',
        isRetryableOnAlternateProvider: true,
        message: rawMessage,
        statusCode: 429,
      };
    }

    if (status === 402 || lower.includes('insufficient_quota') || lower.includes('credit') || lower.includes('balance')) {
      return {
        kind: 'credit_exhausted_402',
        isRetryableOnAlternateProvider: true,
        message: rawMessage,
        statusCode: 402,
      };
    }

    if (status === 401 || status === 403 || lower.includes('unauthorized') || lower.includes('invalid api key')) {
      return {
        kind: 'auth_failed_401',
        isRetryableOnAlternateProvider: true,
        message: rawMessage,
        statusCode: status ?? 401,
      };
    }

    if (status === 504 || lower.includes('timeout') || lower.includes('etimedout') || lower.includes('timed out')) {
      return {
        kind: 'timeout_504',
        isRetryableOnAlternateProvider: true,
        message: rawMessage,
        statusCode: 504,
      };
    }

    if (lower.includes('maximum context length') || lower.includes('context window') || lower.includes('prompt is too long')) {
      return {
        kind: 'context_overflow',
        isRetryableOnAlternateProvider: false,
        message: rawMessage,
      };
    }

    if (typeof status === 'number' && status >= 500 && status < 600) {
      return {
        kind: 'server_error_5xx',
        isRetryableOnAlternateProvider: true,
        message: rawMessage,
        statusCode: status,
      };
    }

    return {
      kind: 'unknown',
      isRetryableOnAlternateProvider: false,
      message: rawMessage,
      statusCode: status,
    };
  }

  public async executeWithFailover<T>(
    candidates: readonly ProviderRouteCandidate[],
    requestExecutor: (
      candidate: ProviderRouteCandidate,
      credentialProfile?: ProviderCredentialProfile,
    ) => Promise<T>
  ): Promise<FailoverExecutionResult<T>> {
    if (candidates.length === 0) {
      return {
        success: false,
        activeProviderId: '',
        activeModel: '',
        totalAttempts: 0,
        attemptHistory: [],
        finalError: 'No provider candidates configured for routing.',
      };
    }

    const sortedCandidates = [...candidates].sort((a, b) => a.priority - b.priority);
    const history: ProviderAttemptRecord[] = [];

    for (const candidate of sortedCandidates) {
      const registeredProfiles = this.credentialPool?.listProfiles(candidate.providerId) ?? [];
      const triedProfileIds = new Set<string>();
      const useCredentialRotation = this.credentialPool !== null && registeredProfiles.length > 0;

      while (true) {
        const activeProfile = useCredentialRotation
          ? this.credentialPool!.selectProfile(candidate.providerId, triedProfileIds)
          : null;

        if (useCredentialRotation && !activeProfile) {
          break;
        }
        if (activeProfile) {
          triedProfileIds.add(activeProfile.profileId);
        }

        const start = Date.now();
        try {
          const result = await requestExecutor(candidate, activeProfile ?? undefined);
          const durationMs = Date.now() - start;

          if (activeProfile && this.credentialPool) {
            this.credentialPool.recordSuccess(candidate.providerId, activeProfile.profileId);
          }

          history.push({
            providerId: candidate.providerId,
            model: candidate.model,
            credentialProfileId: activeProfile?.profileId,
            durationMs,
            success: true,
          });

          return {
            success: true,
            result,
            activeProviderId: candidate.providerId,
            activeModel: candidate.model,
            activeCredentialProfileId: activeProfile?.profileId,
            totalAttempts: history.length,
            attemptHistory: history,
          };
        } catch (err: unknown) {
          const durationMs = Date.now() - start;
          const classification = this.classifyError(err, { providerId: candidate.providerId });

          if (activeProfile && this.credentialPool) {
            this.credentialPool.recordFailure(candidate.providerId, activeProfile.profileId, {
              reason: classification.message,
              permanent: classification.kind === 'auth_failed_401',
            });
          }

          history.push({
            providerId: candidate.providerId,
            model: candidate.model,
            credentialProfileId: activeProfile?.profileId,
            durationMs,
            success: false,
            error: classification.message,
            errorKind: classification.kind,
          });

          if (!classification.isRetryableOnAlternateProvider) {
            return {
              success: false,
              activeProviderId: candidate.providerId,
              activeModel: candidate.model,
              activeCredentialProfileId: activeProfile?.profileId,
              totalAttempts: history.length,
              attemptHistory: history,
              finalError: `Non-retryable provider error on ${candidate.providerId}: ${classification.message}`,
            };
          }

          if (!useCredentialRotation) {
            break;
          }
        }
      }
    }

    const lastAttempt = history[history.length - 1];
    return {
      success: false,
      activeProviderId: lastAttempt?.providerId || '',
      activeModel: lastAttempt?.model || '',
      totalAttempts: history.length,
      attemptHistory: history,
      finalError: `All ${candidates.length} provider fallback candidates failed. Last error: ${lastAttempt?.error}`,
    };
  }
}
