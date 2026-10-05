import type { Database } from './Database.js';

export type SchedulerGuardrailState = {
  killSwitchActive: boolean;
  killSwitchReason: string | null;
  frozenScopes: string[];
  updatedAt: string | null;
};

const DEFAULT_STATE: SchedulerGuardrailState = {
  killSwitchActive: false,
  killSwitchReason: null,
  frozenScopes: [],
  updatedAt: null,
};

/**
 * Durable engine-level emergency controls: one kill switch for every
 * scheduled dispatch and a reversible per-scope freeze. Persisted beside the
 * tasks they govern so a restart keeps the brakes exactly where the operator
 * left them.
 */
export class SchedulerGuardrailRepository {
  constructor(private db: Database) {}

  public load(): SchedulerGuardrailState {
    const row = this.db.getRawDb()
      .prepare(`SELECT * FROM scheduler_guardrails WHERE id = 1`)
      .get() as
      | {
        kill_switch_active: number;
        kill_switch_reason: string | null;
        frozen_scopes: string;
        updated_at: string | null;
      }
      | undefined;

    if (!row) {
      return { ...DEFAULT_STATE };
    }

    return {
      killSwitchActive: Number(row.kill_switch_active) === 1,
      killSwitchReason: row.kill_switch_reason ?? null,
      frozenScopes: parseScopeList(row.frozen_scopes),
      updatedAt: row.updated_at ?? null,
    };
  }

  public save(state: SchedulerGuardrailState): void {
    this.db.getRawDb()
      .prepare(`
        INSERT INTO scheduler_guardrails (id, kill_switch_active, kill_switch_reason, frozen_scopes, updated_at)
        VALUES (1, ?, ?, ?, ?)
        ON CONFLICT(id) DO UPDATE SET
          kill_switch_active = excluded.kill_switch_active,
          kill_switch_reason = excluded.kill_switch_reason,
          frozen_scopes = excluded.frozen_scopes,
          updated_at = excluded.updated_at
      `)
      .run(
        state.killSwitchActive ? 1 : 0,
        state.killSwitchReason,
        JSON.stringify(state.frozenScopes),
        state.updatedAt,
      );
  }
}

function parseScopeList(raw: string): string[] {
  try {
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) {
      return [];
    }
    return parsed.map(scope => String(scope).trim()).filter(Boolean);
  } catch {
    return [];
  }
}
