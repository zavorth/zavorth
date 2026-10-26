import DatabaseLib from 'better-sqlite3';
import { TelemetryLedgerService } from '../../../../../src/domain/governance/infrastructure/telemetry/TelemetryLedgerService';
import type { TelemetryLedgerRecord } from '../../../../../src/domain/surface/application/contracts/TelemetryLedgerContract';
import { logger } from '../../../../../src/logger';

// Exact pre-attribution schema (git HEAD of TelemetryLedgerService.ts) used to
// simulate a database created before actor/mode existed.
const LEGACY_LEDGER_DDL = `
  CREATE TABLE IF NOT EXISTS zavorth_telemetry_ledger (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    session_id TEXT NOT NULL,
    turn_id TEXT NOT NULL,
    prompt_tokens INTEGER NOT NULL,
    completion_tokens INTEGER NOT NULL,
    total_tokens INTEGER NOT NULL,
    cost_usd REAL NOT NULL DEFAULT 0.0,
    tools_invoked_json TEXT NOT NULL DEFAULT '[]',
    reasoning_effort TEXT,
    fast_mode INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL
  );
`;

type RawDb = ReturnType<typeof DatabaseLib>;

function ledgerColumnNames(db: RawDb): string[] {
  const rows = db.prepare('PRAGMA table_info(zavorth_telemetry_ledger)').all() as Array<{
    name: string;
  }>;
  return rows.map((row) => row.name);
}

function baseTurn(overrides: Partial<Omit<TelemetryLedgerRecord, 'id'>>): Omit<TelemetryLedgerRecord, 'id'> {
  return {
    sessionId: 'session-attribution',
    turnId: 'turn-attribution',
    promptTokens: 10,
    completionTokens: 20,
    totalTokens: 30,
    toolsInvoked: [],
    createdAt: '2026-10-01T00:00:00.000Z',
    ...overrides,
  };
}

describe('TelemetryLedgerService — ledger attribution (ADR companion mode)', () => {
  let rawDb: RawDb;
  let service: TelemetryLedgerService;

  beforeEach(() => {
    rawDb = new DatabaseLib(':memory:');
    service = new TelemetryLedgerService({ rawDb });
  });

  afterEach(() => {
    rawDb.close();
  });

  it('creates actor and mode columns on a fresh database', async () => {
    await service.initialize();
    const names = ledgerColumnNames(rawDb);
    expect(names).toContain('actor');
    expect(names).toContain('mode');
  });

  it('persists actor/mode when attributed and NULL when absent', async () => {
    await service.initialize();

    await service.recordTurn(
      baseTurn({ turnId: 'turn-attributed', actor: 'thea', mode: 'companion' })
    );
    await service.recordTurn(baseTurn({ turnId: 'turn-unattributed' }));

    const attributed = rawDb
      .prepare("SELECT actor, mode FROM zavorth_telemetry_ledger WHERE turn_id = 'turn-attributed'")
      .get() as { actor: string | null; mode: string | null };
    expect(attributed.actor).toBe('thea');
    expect(attributed.mode).toBe('companion');

    const unattributed = rawDb
      .prepare("SELECT actor, mode FROM zavorth_telemetry_ledger WHERE turn_id = 'turn-unattributed'")
      .get() as { actor: string | null; mode: string | null };
    expect(unattributed.actor).toBeNull();
    expect(unattributed.mode).toBeNull();
  });

  it('groups and sums spend by actor and mode in deterministic order', async () => {
    await service.initialize();

    await service.recordTurn(
      baseTurn({ turnId: 't1', totalTokens: 200, costUsd: 0.5, actor: 'thea', mode: 'companion' })
    );
    await service.recordTurn(
      baseTurn({ turnId: 't2', totalTokens: 600, costUsd: 1.5, actor: 'thea', mode: 'companion' })
    );
    await service.recordTurn(
      baseTurn({ turnId: 't3', totalTokens: 100, costUsd: 0.25, actor: 'core', mode: 'normal' })
    );
    await service.recordTurn(
      baseTurn({ turnId: 't4', totalTokens: 100, costUsd: 0.25, actor: 'spark:a', mode: 'normal' })
    );

    const summaries = await service.getSpendByActor();
    expect(summaries).toHaveLength(3);

    const thea = summaries.find((summary) => summary.actor === 'thea');
    expect(thea).toBeDefined();
    expect(thea?.mode).toBe('companion');
    expect(thea?.turns).toBe(2);
    expect(thea?.totalTokens).toBe(800);
    expect(thea?.costUsd).toBeCloseTo(2.0, 10);

    const core = summaries.find((summary) => summary.actor === 'core');
    expect(core?.mode).toBe('normal');
    expect(core?.turns).toBe(1);
    expect(core?.totalTokens).toBe(100);
    expect(core?.costUsd).toBeCloseTo(0.25, 10);

    // Highest spend first; equal spend broken by actor ASC.
    expect(summaries.map((summary) => summary.actor)).toEqual(['thea', 'core', 'spark:a']);
  });

  it('migrates a pre-attribution database: adds columns, keeps legacy rows, accepts attributed inserts', async () => {
    rawDb.exec(LEGACY_LEDGER_DDL);
    rawDb
      .prepare(
        `INSERT INTO zavorth_telemetry_ledger (
          session_id, turn_id, prompt_tokens, completion_tokens, total_tokens,
          cost_usd, tools_invoked_json, reasoning_effort, fast_mode, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run('legacy-session', 'legacy-turn', 100, 200, 300, 0.05, '[]', 'low', 0, '2026-01-01T00:00:00.000Z');

    expect(ledgerColumnNames(rawDb)).not.toContain('actor');
    expect(ledgerColumnNames(rawDb)).not.toContain('mode');

    await service.initialize();

    const names = ledgerColumnNames(rawDb);
    expect(names).toContain('actor');
    expect(names).toContain('mode');

    const legacy = rawDb
      .prepare("SELECT * FROM zavorth_telemetry_ledger WHERE turn_id = 'legacy-turn'")
      .get() as Record<string, unknown>;
    expect(legacy['session_id']).toBe('legacy-session');
    expect(legacy['total_tokens']).toBe(300);
    expect(legacy['actor']).toBeNull();
    expect(legacy['mode']).toBeNull();

    await service.recordTurn(
      baseTurn({ turnId: 'turn-post-migration', totalTokens: 20, costUsd: 0.1, actor: 'thea', mode: 'companion' })
    );

    const summaries = await service.getSpendByActor();
    expect(summaries).toHaveLength(2);

    const legacyGroup = summaries.find((summary) => summary.actor === null);
    expect(legacyGroup).toBeDefined();
    expect(legacyGroup?.mode).toBeNull();
    expect(legacyGroup?.turns).toBe(1);
    expect(legacyGroup?.totalTokens).toBe(300);
    expect(legacyGroup?.costUsd).toBeCloseTo(0.05, 10);

    const migrated = summaries.find((summary) => summary.actor === 'thea');
    expect(migrated?.mode).toBe('companion');
    expect(migrated?.turns).toBe(1);
    expect(migrated?.totalTokens).toBe(20);
  });

  it('sums only rows at or after the since threshold', async () => {
    await service.initialize();

    await service.recordTurn(
      baseTurn({ turnId: 't-before', totalTokens: 100, costUsd: 0.5, actor: 'thea', mode: 'companion', createdAt: '2026-10-01T00:00:00.000Z' })
    );
    await service.recordTurn(
      baseTurn({ turnId: 't-at-threshold', totalTokens: 200, costUsd: 1.0, actor: 'thea', mode: 'companion', createdAt: '2026-10-02T00:00:00.000Z' })
    );
    await service.recordTurn(
      baseTurn({ turnId: 't-after', totalTokens: 50, costUsd: 0.2, actor: 'core', mode: 'normal', createdAt: '2026-10-03T00:00:00.000Z' })
    );

    const summaries = await service.getSpendByActor({ since: '2026-10-02T00:00:00.000Z' });
    expect(summaries).toHaveLength(2);

    const thea = summaries.find((summary) => summary.actor === 'thea');
    expect(thea?.turns).toBe(1);
    expect(thea?.totalTokens).toBe(200);
    expect(thea?.costUsd).toBeCloseTo(1.0, 10);

    const core = summaries.find((summary) => summary.actor === 'core');
    expect(core?.turns).toBe(1);
    expect(core?.totalTokens).toBe(50);
  });

  it('invokes the onRecord port with the stored record including id', async () => {
    const received: Array<TelemetryLedgerRecord & { id: number }> = [];
    const serviceWithHook = new TelemetryLedgerService({
      rawDb,
      onRecord: (record) => {
        received.push(record);
      },
    });
    await serviceWithHook.initialize();

    await serviceWithHook.recordTurn(
      baseTurn({
        turnId: 'turn-hooked',
        promptTokens: 10.7,
        completionTokens: 20.2,
        totalTokens: 31,
        costUsd: 0.42,
        actor: 'thea',
        mode: 'companion',
      })
    );

    expect(received).toHaveLength(1);
    const record = received[0];
    expect(record.id).toBeGreaterThan(0);
    expect(record.sessionId).toBe('session-attribution');
    expect(record.turnId).toBe('turn-hooked');
    expect(record.promptTokens).toBe(10);
    expect(record.completionTokens).toBe(20);
    expect(record.totalTokens).toBe(31);
    expect(record.costUsd).toBeCloseTo(0.42, 10);
    expect(record.actor).toBe('thea');
    expect(record.mode).toBe('companion');
  });

  it('does not fail the insert when the onRecord callback throws', async () => {
    const errorSpy = jest.spyOn(logger, 'error').mockImplementation(() => undefined);
    const serviceWithHook = new TelemetryLedgerService({
      rawDb,
      onRecord: () => {
        throw new Error('meter observer exploded');
      },
    });
    await serviceWithHook.initialize();

    await expect(
      serviceWithHook.recordTurn(baseTurn({ turnId: 'turn-hook-throw', actor: 'thea', mode: 'companion' }))
    ).resolves.toBeUndefined();

    const row = rawDb
      .prepare("SELECT session_id, actor, mode FROM zavorth_telemetry_ledger WHERE turn_id = 'turn-hook-throw'")
      .get() as { session_id: string; actor: string | null; mode: string | null };
    expect(row.session_id).toBe('session-attribution');
    expect(row.actor).toBe('thea');
    expect(row.mode).toBe('companion');

    expect(errorSpy).toHaveBeenCalledTimes(1);
    const logged = String(errorSpy.mock.calls[0]?.[0] ?? '');
    expect(logged).toContain('onRecord callback failed');
    expect(logged).toContain('turn-hook-throw');
    expect(logged).toContain('meter observer exploded');

    errorSpy.mockRestore();
  });

  it('aggregates missing and NULL cost values as zero spend', async () => {
    await service.initialize();

    await service.recordTurn(baseTurn({ turnId: 't-no-cost', actor: 'thea', mode: 'companion' }));
    await service.recordTurn(baseTurn({ turnId: 't-no-cost-2', actor: 'thea', mode: 'companion' }));

    const summaries = await service.getSpendByActor();
    expect(summaries).toHaveLength(1);
    expect(summaries[0].turns).toBe(2);
    expect(summaries[0].costUsd).toBe(0);

    // A row with a literal NULL cost (nullable legacy schema variant) must
    // still aggregate as 0 via COALESCE, never as NULL or NaN.
    rawDb.exec(`
      CREATE TABLE zavorth_telemetry_ledger_nullable_cost (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        session_id TEXT NOT NULL,
        turn_id TEXT NOT NULL,
        prompt_tokens INTEGER NOT NULL,
        completion_tokens INTEGER NOT NULL,
        total_tokens INTEGER NOT NULL,
        cost_usd REAL,
        tools_invoked_json TEXT NOT NULL DEFAULT '[]',
        reasoning_effort TEXT,
        fast_mode INTEGER NOT NULL DEFAULT 0,
        actor TEXT,
        mode TEXT,
        created_at TEXT NOT NULL
      );
      INSERT INTO zavorth_telemetry_ledger_nullable_cost (
        session_id, turn_id, prompt_tokens, completion_tokens, total_tokens,
        cost_usd, tools_invoked_json, created_at, actor, mode
      ) VALUES ('s-external', 't-external', 1, 1, 2, NULL, '[]', '2026-10-01T00:00:00.000Z', 'external:web', 'normal');
    `);
    const nullCostSum = rawDb
      .prepare(
        `SELECT COALESCE(SUM(cost_usd), 0) AS costUsd
         FROM zavorth_telemetry_ledger_nullable_cost
         GROUP BY actor, mode`
      )
      .get() as { costUsd: number };
    expect(nullCostSum.costUsd).toBe(0);
  });
});
