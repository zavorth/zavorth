import fs from 'node:fs';
import path from 'node:path';
import type {
  SelfConfigDescription,
  SelfConfigSubsystem,
  SelfConfigValidation,
} from '../../../../../contracts/selfconfig/SelfConfigSubsystemContract.js';
import { logger } from '../../../../../logger.js';

export type GovernancePosture = 'autonomous' | 'balanced' | 'strict';

export interface GovernanceState {
  posture: GovernancePosture;
  maxTokensPerTurn: number;
  sessionLeaseTtlMs: number;
  autoRollbackTimeoutMs: number;
  unattendedExecutionAllowed: boolean;
}

export interface RuntimeGovernanceSubsystemOptions {
  readonly persistencePath?: string;
  readonly initialState?: Partial<GovernanceState>;
}

export class RuntimeGovernanceSubsystem implements SelfConfigSubsystem {
  public readonly id = 'governance';
  public readonly sensitivity = 'critical' as const;

  private readonly persistencePath: string;
  private state: GovernanceState = {
    posture: 'balanced',
    maxTokensPerTurn: 16384,
    sessionLeaseTtlMs: 3600000, // 1 hour
    autoRollbackTimeoutMs: 60000, // 60 seconds
    unattendedExecutionAllowed: false,
  };

  constructor(options?: RuntimeGovernanceSubsystemOptions | Partial<GovernanceState>) {
    const opts: RuntimeGovernanceSubsystemOptions =
      options && 'persistencePath' in options
        ? (options as RuntimeGovernanceSubsystemOptions)
        : { initialState: options as Partial<GovernanceState> | undefined };

    this.persistencePath =
      opts.persistencePath ??
      path.resolve(process.cwd(), 'data', 'operational-memory', 'selfconfig', 'governance.json');

    if (opts.initialState) {
      this.state = { ...this.state, ...opts.initialState };
    }

    this.loadPersistedState();
  }

  public describe(): SelfConfigDescription {
    return {
      summary: 'Configures runtime governance, safety postures (autonomous, balanced, strict), token budgets, and auto-rollback windows.',
      state: { ...this.state },
      changeSchema: {
        type: 'object',
        properties: {
          posture: {
            type: 'string',
            enum: ['autonomous', 'balanced', 'strict'],
            description: 'Core agent approval posture.',
          },
          maxTokensPerTurn: {
            type: 'number',
            description: 'Maximum token limit for single generation turns.',
          },
          sessionLeaseTtlMs: {
            type: 'number',
            description: 'Time-to-live for standing grant leases in milliseconds.',
          },
          autoRollbackTimeoutMs: {
            type: 'number',
            description: 'Canary healthcheck timeout before auto-rolling back self-modifications.',
          },
          unattendedExecutionAllowed: {
            type: 'boolean',
            description: 'Whether long-running tasks can proceed without interactive presence.',
          },
        },
        additionalProperties: false,
      },
    };
  }

  public validate(change: Record<string, unknown>): SelfConfigValidation {
    const errors: string[] = [];

    if (change.posture !== undefined) {
      if (!['autonomous', 'balanced', 'strict'].includes(String(change.posture))) {
        errors.push('Field "posture" must be one of: autonomous, balanced, strict.');
      }
    }

    if (change.maxTokensPerTurn !== undefined) {
      if (typeof change.maxTokensPerTurn !== 'number' || change.maxTokensPerTurn < 512) {
        errors.push('Field "maxTokensPerTurn" must be a number >= 512.');
      }
    }

    if (change.sessionLeaseTtlMs !== undefined) {
      if (typeof change.sessionLeaseTtlMs !== 'number' || change.sessionLeaseTtlMs < 1000) {
        errors.push('Field "sessionLeaseTtlMs" must be a number >= 1000.');
      }
    }

    if (change.autoRollbackTimeoutMs !== undefined) {
      if (typeof change.autoRollbackTimeoutMs !== 'number' || change.autoRollbackTimeoutMs < 5000) {
        errors.push('Field "autoRollbackTimeoutMs" must be a number >= 5000.');
      }
    }

    if (change.unattendedExecutionAllowed !== undefined) {
      if (typeof change.unattendedExecutionAllowed !== 'boolean') {
        errors.push('Field "unattendedExecutionAllowed" must be a boolean.');
      }
    }

    return errors.length > 0 ? { ok: false, errors } : { ok: true };
  }

  public apply(change: Record<string, unknown>): Record<string, unknown> {
    const validation = this.validate(change);
    if (!validation.ok) {
      throw new Error(`Validation failed: ${validation.errors.join('; ')}`);
    }

    if (change.posture) {
      this.state.posture = change.posture as GovernancePosture;
    }

    if (typeof change.maxTokensPerTurn === 'number') {
      this.state.maxTokensPerTurn = change.maxTokensPerTurn;
    }
    if (typeof change.sessionLeaseTtlMs === 'number') {
      this.state.sessionLeaseTtlMs = change.sessionLeaseTtlMs;
    }
    if (typeof change.autoRollbackTimeoutMs === 'number') {
      this.state.autoRollbackTimeoutMs = change.autoRollbackTimeoutMs;
    }
    if (typeof change.unattendedExecutionAllowed === 'boolean') {
      this.state.unattendedExecutionAllowed = change.unattendedExecutionAllowed;
    }

    this.savePersistedState();

    logger.info('[RuntimeGovernanceSubsystem] Updated governance policy', {
      posture: this.state.posture,
      autoRollbackTimeoutMs: this.state.autoRollbackTimeoutMs,
    });

    return { success: true, ...this.state };
  }

  public snapshot(): Record<string, unknown> {
    return { ...this.state };
  }

  public restore(snapshot: Record<string, unknown>): void {
    if (snapshot && typeof snapshot === 'object') {
      this.state = {
        posture: (snapshot.posture as GovernancePosture) || this.state.posture,
        maxTokensPerTurn: typeof snapshot.maxTokensPerTurn === 'number' ? snapshot.maxTokensPerTurn : this.state.maxTokensPerTurn,
        sessionLeaseTtlMs: typeof snapshot.sessionLeaseTtlMs === 'number' ? snapshot.sessionLeaseTtlMs : this.state.sessionLeaseTtlMs,
        autoRollbackTimeoutMs: typeof snapshot.autoRollbackTimeoutMs === 'number' ? snapshot.autoRollbackTimeoutMs : this.state.autoRollbackTimeoutMs,
        unattendedExecutionAllowed: typeof snapshot.unattendedExecutionAllowed === 'boolean' ? snapshot.unattendedExecutionAllowed : this.state.unattendedExecutionAllowed,
      };
      this.savePersistedState();
    }
  }

  public healthcheck(): boolean {
    return Boolean(this.state.posture);
  }

  private loadPersistedState(): void {
    try {
      if (!fs.existsSync(this.persistencePath)) {
        return;
      }
      const raw = fs.readFileSync(this.persistencePath, 'utf8');
      const parsed = JSON.parse(raw) as unknown;
      if (parsed && typeof parsed === 'object') {
        const data = parsed as Partial<GovernanceState>;
        this.state = {
          ...this.state,
          ...data,
        };
      }
    } catch (error: unknown) {
      logger.warn('[RuntimeGovernanceSubsystem] Failed to load persisted state', {
        path: this.persistencePath,
        error: error instanceof Error ? error.message : String(error),
      });
    }
  }

  private savePersistedState(): void {
    try {
      fs.mkdirSync(path.dirname(this.persistencePath), { recursive: true });
      fs.writeFileSync(this.persistencePath, JSON.stringify(this.state, null, 2), 'utf8');
    } catch (error: unknown) {
      logger.warn('[RuntimeGovernanceSubsystem] Failed to save persisted state', {
        path: this.persistencePath,
        error: error instanceof Error ? error.message : String(error),
      });
    }
  }
}
