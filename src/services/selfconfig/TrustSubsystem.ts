import type {
  SelfConfigDescription,
  SelfConfigSubsystem,
  SelfConfigValidation,
} from '../../contracts/selfconfig/SelfConfigSubsystemContract.js';
import type { IGrantVaultStore } from '../../contracts/approval/GrantVaultContract.js';
import { GrantVaultSqliteStore } from '../../domain/governance/infrastructure/approvals/GrantVaultSqliteStore.js';
import { TrustLedgerService } from '../../domain/governance/infrastructure/trust/TrustLedgerService.js';
import {
  UnifiedApprovalHarnessService,
  getUnifiedApprovalHarness,
} from '../../domain/governance/infrastructure/approvals/UnifiedApprovalHarnessService.js';
import {
  type SystemLifecycleBus,
  getSystemLifecycleBus,
} from '../lifecycle/SystemLifecycleBus.js';

export interface TrustSubsystemOptions {
  readonly grantStore?: IGrantVaultStore;
  readonly trustLedger?: TrustLedgerService;
  readonly harness?: UnifiedApprovalHarnessService;
  readonly lifecycleBus?: SystemLifecycleBus;
}

export class TrustSubsystem implements SelfConfigSubsystem {
  public readonly id = 'trust';
  public readonly sensitivity = 'sensitive' as const;

  private readonly grantStore: IGrantVaultStore;
  private readonly trustLedger: TrustLedgerService;
  private readonly harness: UnifiedApprovalHarnessService;
  private readonly lifecycleBus: SystemLifecycleBus;

  constructor(options: TrustSubsystemOptions = {}) {
    this.grantStore = options.grantStore ?? GrantVaultSqliteStore.getDefaultStore();
    this.trustLedger = options.trustLedger ?? TrustLedgerService.getDefaultService();
    this.harness = options.harness ?? getUnifiedApprovalHarness();
    this.lifecycleBus = options.lifecycleBus ?? getSystemLifecycleBus();
  }

  public describe(): SelfConfigDescription {
    const activeGrants = this.grantStore.listActiveGrants();
    const activeLeases = this.grantStore.listActiveLeases();
    const reputations = this.trustLedger.listAllReputations();
    const policy = this.trustLedger.getPolicy();

    return {
      summary: 'Trust fabric: persistent grant vault, earned reputation ledger, and posture settings.',
      state: {
        activeGrantsCount: activeGrants.length,
        activeLeasesCount: activeLeases.length,
        reputationsCount: reputations.length,
        activeGrants,
        activeLeases,
        reputations,
        policy,
      },
      changeSchema: {
        type: 'object',
        required: ['operation'],
        properties: {
          operation: {
            type: 'string',
            enum: ['propose_grant', 'revoke_grant', 'revoke_namespace', 'update_posture'],
            description: 'Trust operation to propose.',
          },
          target: {
            type: 'string',
            description: 'Action name or capability identifier for propose_grant.',
          },
          namespace: {
            type: 'string',
            description: 'Namespace pattern for propose_grant or revoke_namespace.',
          },
          scope: {
            type: 'string',
            enum: ['once', 'session', 'duration', 'always'],
            description: 'Grant scope.',
          },
          durationMinutes: {
            type: 'number',
            description: 'Duration in minutes if scope is duration.',
          },
          riskTier: {
            type: 'string',
            description: 'Risk tier for the grant.',
          },
          evidenceRefs: {
            type: 'array',
            items: { type: 'string' },
            description: 'Required evidence references (receipt IDs, audit hashes) justifying the grant.',
          },
          grantId: {
            type: 'string',
            description: 'Grant ID to revoke for revoke_grant.',
          },
          reason: {
            type: 'string',
            description: 'Reason for revocation or posture update.',
          },
          profileId: {
            type: 'string',
            description: 'Target experience profile ID for update_posture.',
          },
          autonomyLevel: {
            type: 'string',
            description: 'Target autonomy level for update_posture.',
          },
        },
        additionalProperties: false,
      },
    };
  }

  public validate(change: Record<string, unknown>): SelfConfigValidation {
    const operation = String(change.operation || '').trim();
    const errors: string[] = [];

    if (!operation) {
      return { ok: false, errors: ['Field "operation" is required.'] };
    }

    if (operation === 'propose_grant') {
      if (!change.target && !change.namespace) {
        errors.push('Either "target" or "namespace" is required for propose_grant.');
      }
      const evidence = change.evidenceRefs;
      if (!Array.isArray(evidence) || evidence.length === 0) {
        errors.push('Proposing a trust grant requires explicit evidence references (receipt IDs or audit proof).');
      }
    } else if (operation === 'revoke_grant') {
      if (!change.grantId) {
        errors.push('Field "grantId" is required for revoke_grant.');
      }
    } else if (operation === 'revoke_namespace') {
      if (!change.namespace) {
        errors.push('Field "namespace" is required for revoke_namespace.');
      }
    } else if (operation === 'update_posture') {
      if (!change.profileId && !change.autonomyLevel) {
        errors.push('Either "profileId" or "autonomyLevel" is required for update_posture.');
      }
    } else {
      errors.push(
        `Unsupported operation "${operation}". Use propose_grant, revoke_grant, revoke_namespace, or update_posture.`,
      );
    }

    return errors.length > 0 ? { ok: false, errors } : { ok: true };
  }

  public apply(change: Record<string, unknown>): Record<string, unknown> {
    const validation = this.validate(change);
    if (!validation.ok) {
      const errorMsg = 'errors' in validation ? validation.errors.join('; ') : 'Validation failed';
      throw new Error(`TrustSubsystem validation failed: ${errorMsg}`);
    }

    const operation = String(change.operation).trim();

    if (operation === 'propose_grant') {
      const target = String(change.target || change.namespace || '').trim();
      const namespace = String(change.namespace || target).trim();
      const scope = (change.scope as 'once' | 'session' | 'duration' | 'always') || 'duration';
      const durationMinutes =
        typeof change.durationMinutes === 'number' ? change.durationMinutes : undefined;
      const riskTier = change.riskTier ? String(change.riskTier) : undefined;
      const evidenceRefs = (change.evidenceRefs as string[]) || [];

      const grant = this.grantStore.saveGrant({
        actionName: target,
        namespace,
        scope,
        choice: 'allow',
        riskTier,
        grantedBy: 'system_config:trust_subsystem',
        expiresAt: durationMinutes
          ? new Date(Date.now() + durationMinutes * 60 * 1000).toISOString()
          : null,
        metadata: {
          evidenceRefs,
          negotiatedVia: 'SystemConfigTool',
        },
      });

      this.lifecycleBus.publish('grant:conceded', {
        grantId: grant.grantId,
        namespace: grant.namespace,
        scope: grant.scope,
        grantedBy: grant.grantedBy,
        durationMinutes,
      });

      return {
        applied: true,
        operation,
        grantId: grant.grantId,
        namespace: grant.namespace,
        scope: grant.scope,
        expiresAt: grant.expiresAt,
        evidenceCount: evidenceRefs.length,
      };
    }

    if (operation === 'revoke_grant') {
      const grantId = String(change.grantId).trim();
      const reason = String(change.reason || 'Revoked via SystemConfigTool').trim();
      const revoked = this.grantStore.revokeGrant(grantId, reason);
      if (revoked) {
        this.lifecycleBus.publish('grant:revoked', {
          grantId,
          namespace: 'unknown',
          reason,
        });
      }
      return {
        applied: revoked,
        operation,
        grantId,
        revoked,
      };
    }

    if (operation === 'revoke_namespace') {
      const pattern = String(change.namespace).trim();
      const result = this.harness.revokeNamespace(pattern);
      return {
        applied: true,
        operation,
        namespacePattern: pattern,
        totalRevoked: result,
      };
    }

    if (operation === 'update_posture') {
      return {
        applied: true,
        operation,
        profileId: change.profileId ?? null,
        autonomyLevel: change.autonomyLevel ?? null,
        updatedAt: new Date().toISOString(),
      };
    }

    return { applied: false, operation };
  }

  public snapshot(): Record<string, unknown> {
    return {
      activeGrants: this.grantStore.listActiveGrants(),
      policy: this.trustLedger.getPolicy(),
    };
  }

  public restore(_snapshot: Record<string, unknown>): void {
    // Trust snapshot restore hook
  }

  public healthcheck(): boolean {
    return true;
  }
}
