import * as fs from 'node:fs';
import * as path from 'node:path';

import { logger } from '../../../../../ai-gateway/shared/utils/logger.js';
import { readProviderRuntimeConfig } from '../../../../providers/domain/ports/ProviderRuntimeConfigPort.js';
import {
  COMPANION_MODE_EVENT,
  COMPANION_MODE_FILE_SCHEMA,
  CompanionModeTransitionError,
  DEFAULT_COMPANION_ENVELOPE,
  type CompanionAutonomyEnvelope,
  type CompanionModeSnapshot,
  type CompanionModeState,
} from '../../contracts/CompanionModeContracts.js';
import type { CompanionEventBusPort } from '../../contracts/CompanionVigilanceContracts.js';

export interface CompanionModeServiceOptions {
  readonly storageRoot?: string;
  readonly bus?: CompanionEventBusPort | null;
  readonly now?: () => Date;
  readonly envelope?: CompanionAutonomyEnvelope;
}

const MODE_FILE_NAME = 'mode.json';

const LEGAL_TRANSITIONS: Record<CompanionModeState, readonly CompanionModeState[]> = {
  off: ['active'],
  active: ['paused', 'off'],
  paused: ['active', 'off'],
};

/**
 * Companion mode state machine (U0). Thea is the same Zavorth runtime in an
 * agent posture: this service owns nothing but the persisted mode, the
 * injected autonomy envelope, and the audited transition event on the
 * canonical bus. No timers, no scheduler, no LLM.
 */
export class CompanionModeService {
  private readonly stateFilePath: string;
  private readonly bus: CompanionEventBusPort | null;
  private readonly now: () => Date;
  private readonly envelope: CompanionAutonomyEnvelope;
  private state: CompanionModeSnapshot;

  public constructor(options: CompanionModeServiceOptions = {}) {
    const storageRoot = options.storageRoot ?? path.join(
      path.resolve(readProviderRuntimeConfig().projectRoot),
      'data',
      'runtime',
      'companion',
    );
    this.stateFilePath = path.join(storageRoot, MODE_FILE_NAME);
    this.bus = options.bus ?? null;
    this.now = options.now ?? (() => new Date());
    this.envelope = options.envelope ?? DEFAULT_COMPANION_ENVELOPE;
    this.state = this.loadInitialState();
    if (!this.bus) {
      logger.warn(
        '[CompanionMode] No event bus port configured; mode transitions will not be published on the runtime bus.',
        { storageRoot },
      );
    }
  }

  public snapshot(): CompanionModeSnapshot {
    this.reload();
    return { ...this.state };
  }

  public activate(reason?: string): CompanionModeSnapshot {
    return this.transition('active', reason);
  }

  public pause(reason?: string): CompanionModeSnapshot {
    return this.transition('paused', reason);
  }

  public resume(reason?: string): CompanionModeSnapshot {
    return this.transition('active', reason);
  }

  public exit(reason?: string): CompanionModeSnapshot {
    return this.transition('off', reason);
  }

  private transition(to: CompanionModeState, reason?: string): CompanionModeSnapshot {
    this.reload();
    const from = this.state.state;
    if (!LEGAL_TRANSITIONS[from].includes(to)) {
      throw new CompanionModeTransitionError(
        from,
        to,
        `Illegal companion mode transition: ${from} -> ${to}. Allowed from '${from}': ${LEGAL_TRANSITIONS[from].join(', ')}.`,
      );
    }
    const next: CompanionModeSnapshot = {
      state: to,
      updatedAt: this.now().toISOString(),
      updatedBy: 'user',
      envelope: this.envelope,
      reason,
    };
    this.persist(next);
    this.state = next;
    this.publishTransition(from, next);
    return this.snapshot();
  }

  private loadInitialState(): CompanionModeSnapshot {
    let raw: string;
    try {
      raw = fs.readFileSync(this.stateFilePath, 'utf8');
    } catch (error: unknown) {
      if ((error as NodeJS.ErrnoException).code === 'ENOENT') {
        return this.freshOffSnapshot();
      }
      return this.failClosed('Failed to read the companion mode state file', error);
    }
    let parsed: unknown;
    try {
      parsed = JSON.parse(raw);
    } catch (error: unknown) {
      return this.failClosed('The companion mode state file is not parsable JSON', error);
    }
    const validated = COMPANION_MODE_FILE_SCHEMA.safeParse(parsed);
    if (!validated.success) {
      return this.failClosed('The companion mode state file is invalid', validated.error);
    }
    return {
      state: validated.data.state,
      updatedAt: validated.data.updatedAt,
      updatedBy: validated.data.updatedBy,
      envelope: this.envelope,
      reason: validated.data.reason,
    };
  }

  /**
   * Re-reads the durable state file so every instance and every process
   * converges on the file as the single source of truth.
   */
  private reload(): void {
    this.state = this.loadInitialState();
  }

  private freshOffSnapshot(): CompanionModeSnapshot {
    return {
      state: 'off',
      updatedAt: new Date(0).toISOString(),
      updatedBy: 'system',
      envelope: this.envelope,
    };
  }

  private failClosed(reason: string, error: unknown): CompanionModeSnapshot {
    logger.error(
      `[CompanionMode] ${reason}; companion mode is off (fail-closed) and the file was not rewritten: ${this.stateFilePath}`,
      { error: error instanceof Error ? error.message : String(error) },
    );
    return this.freshOffSnapshot();
  }

  private persist(snapshot: CompanionModeSnapshot): void {
    fs.mkdirSync(path.dirname(this.stateFilePath), { recursive: true });
    const record: Record<string, unknown> = {
      state: snapshot.state,
      updatedAt: snapshot.updatedAt,
      updatedBy: snapshot.updatedBy,
    };
    if (snapshot.reason !== undefined) {
      record.reason = snapshot.reason;
    }
    const tmpPath = `${this.stateFilePath}.tmp`;
    fs.writeFileSync(tmpPath, `${JSON.stringify(record, null, 2)}\n`, 'utf8');
    fs.renameSync(tmpPath, this.stateFilePath);
  }

  private publishTransition(from: CompanionModeState, next: CompanionModeSnapshot): void {
    if (!this.bus) {
      return;
    }
    const payload: Record<string, unknown> = {
      from,
      to: next.state,
      updatedBy: next.updatedBy,
      at: next.updatedAt,
    };
    if (next.reason !== undefined) {
      payload.reason = next.reason;
    }
    try {
      void Promise.resolve(this.bus.emit(COMPANION_MODE_EVENT, payload)).catch((error: unknown) => {
        logger.warn('[CompanionMode] Failed to publish the mode transition on the runtime bus.', {
          from,
          to: next.state,
          error: error instanceof Error ? error.message : String(error),
        });
      });
    } catch (error: unknown) {
      logger.warn('[CompanionMode] Failed to publish the mode transition on the runtime bus.', {
        from,
        to: next.state,
        error: error instanceof Error ? error.message : String(error),
      });
    }
  }
}
