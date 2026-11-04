import fs from 'node:fs';
import {
  ArchitecturalGuardianService,
  type GuardianInspection,
} from '@zavorth/domain/execution/application/ArchitecturalGuardianService.js';
import { GuardianFindingStore } from '@zavorth/domain/execution/application/GuardianFindingStore.js';
import {
  GUARDIAN_DEFAULTS,
  guardianIsInert,
  loadGuardianSettings,
} from '../../../../src/shared/config/guardianGate.js';
import { AgentRunCanonicalContextService } from '@zavorth/domain/execution/infrastructure/agent/AgentRunCanonicalContextService.js';
import type { ArchitectureRefactorScorecardService } from '@zavorth/domain/observability/ArchitectureRefactorScorecardService.js';

const SECRET_CONTENT = 'const key = "sk-abcdefghijklmnopqrstuvwxyz0123456789";';

function inMemoryStore(now: () => Date): GuardianFindingStore {
  const files = new Map<string, string>();
  return new GuardianFindingStore({
    statePath: 'data/guardian-findings.json',
    now,
    fsImpl: {
      existsSync: ((target: string) => files.has(target)) as typeof fs.existsSync,
      readFileSync: ((target: string) => files.get(target) ?? '') as typeof fs.readFileSync,
      writeFileSync: ((target: string, data: string) => { files.set(target, data); }) as typeof fs.writeFileSync,
      mkdirSync: (() => undefined) as unknown as typeof fs.mkdirSync,
      renameSync: ((from: string, to: string) => {
        files.set(to, files.get(from) ?? '');
        files.delete(from);
      }) as typeof fs.renameSync,
      rmSync: ((target: string) => { files.delete(target); }) as typeof fs.rmSync,
    },
  });
}

function runWith(metadata: Record<string, unknown>): { id: string; sessionId: string | null; metadata: Record<string, unknown> } {
  return { id: 'run-1', sessionId: 'session-1', metadata };
}

function guardian(runtime: {
  settings?: Partial<typeof GUARDIAN_DEFAULTS>;
  now?: () => Date;
  store?: GuardianFindingStore;
  scorecardStatus?: 'passed' | 'warning' | 'failed';
  sentinelCalls?: unknown[];
}): ArchitecturalGuardianService {
  const now = runtime.now ?? (() => new Date());
  return new ArchitecturalGuardianService({
    settings: { ...GUARDIAN_DEFAULTS, inspectEnabled: true, ...runtime.settings },
    workspaceRoot: 'C:/workspace',
    now,
    store: runtime.store,
    invariantChecker: {
      check: (input) => {
        const violations = input.writes
          .filter((write) => write.content.includes('sk-'))
          .map((write) => ({
            invariantId: 'no_secrets_in_diff',
            severity: 'critical' as const,
            description: `Secret material detected in ${write.path}`,
            path: write.path,
          }));
        return { passed: violations.length === 0, checkedCount: input.writes.length, violations, summary: 'test' };
      },
    },
    architectureScorecard: {
      buildSnapshot: () => ({
        gate: { status: runtime.scorecardStatus ?? 'passed' },
        summary: { headline: 'headline' },
        hotspots: [],
      }),
    } as unknown as Pick<ArchitectureRefactorScorecardService, 'buildSnapshot'>,
    sentinel: runtime.sentinelCalls
      ? { recordViolation: (violation) => runtime.sentinelCalls!.push(violation) }
      : null,
  });
}

describe('ArchitecturalGuardianService — inert by default', () => {
  it('does not inspect and does not advise while both switches are off', async () => {
    const service = new ArchitecturalGuardianService({
      settings: { ...GUARDIAN_DEFAULTS },
      workspaceRoot: 'C:/workspace',
      store: inMemoryStore(() => new Date()),
    });
    const inspection = await service.inspectRun({
      run: runWith({ effectBoundary: { workspaceWrites: [{ path: 'src/a.ts', content: SECRET_CONTENT }] } }),
    });
    expect(inspection.findings).toHaveLength(0);
    expect(inspection.reason).toContain('disabled');
    expect(service.describePending('session-1')).toBeNull();
  });

  it('reads an explicit opt-in from zavorth.yml', () => {
    const dir = fs.mkdtempSync(`${process.env.TEMP || '/tmp'}/zavorth-guardian-`);
    fs.writeFileSync(
      `${dir}/zavorth.yml`,
      ['guardian:', '  inspectEnabled: true', '  findingTtlHours: 48'].join('\n'),
      'utf8',
    );
    const settings = loadGuardianSettings(dir);
    expect(settings.inspectEnabled).toBe(true);
    expect(settings.findingTtlHours).toBe(48);
    expect(settings.injectEnabled).toBe(false);
    fs.rmSync(dir, { recursive: true, force: true });
  });

  it('ships inert defaults', () => {
    expect(guardianIsInert(loadGuardianSettings())).toBe(true);
  });
});

describe('ArchitecturalGuardianService — detection', () => {
  it('records an invariant violation from the writes a run actually made', async () => {
    const service = guardian({ store: inMemoryStore(() => new Date()) });
    const inspection = await service.inspectRun({
      run: runWith({ effectBoundary: { workspaceWrites: [{ path: 'src/secret.ts', content: SECRET_CONTENT }] } }),
    });
    expect(inspection.inspectedWrites).toBe(1);
    expect(inspection.findings).toHaveLength(1);
    expect(inspection.findings[0].severity).toBe('critical');
    expect(inspection.findings[0].summary).toContain('src/secret.ts');
  });

  it('stays silent when the run wrote nothing suspicious', async () => {
    const service = guardian({ store: inMemoryStore(() => new Date()) });
    const inspection = await service.inspectRun({
      run: runWith({ effectBoundary: { workspaceWrites: [{ path: 'src/ok.ts', content: 'export const a = 1;' }] } }),
    });
    expect(inspection.findings).toHaveLength(0);
    expect(inspection.reason).toContain('nothing to record');
  });

  it('de-duplicates the same finding and counts occurrences', async () => {
    const store = inMemoryStore(() => new Date());
    const service = guardian({ store });
    const payload = { effectBoundary: { workspaceWrites: [{ path: 'src/secret.ts', content: SECRET_CONTENT }] } };
    await service.inspectRun({ run: runWith(payload) });
    const second = await service.inspectRun({ run: runWith(payload) });
    expect(second.findings).toHaveLength(1);
    expect(second.findings[0].occurrences).toBe(2);
  });

  it('runs the scorecard only inside its cooldown window', async () => {
    const store = inMemoryStore(() => new Date());
    const service = guardian({ store, scorecardStatus: 'warning', settings: { scorecardCooldownHours: 6 } });
    const first = await service.inspectRun({ run: runWith({}) });
    const second = await service.inspectRun({ run: runWith({}) });
    expect(first.scorecardRan).toBe(true);
    expect(first.findings.map((f) => f.source)).toContain('architecture-scorecard');
    expect(second.scorecardRan).toBe(false);
    const queuedScorecard = second.findings.find((f) => f.source === 'architecture-scorecard');
    expect(queuedScorecard?.occurrences).toBe(1);
  });

  it('mirrors only critical findings to the Sentinel ledger', async () => {
    const sentinelCalls: unknown[] = [];
    const service = guardian({
      store: inMemoryStore(() => new Date()),
      scorecardStatus: 'warning',
      sentinelCalls,
    });
    await service.inspectRun({
      run: runWith({ effectBoundary: { workspaceWrites: [{ path: 'src/secret.ts', content: SECRET_CONTENT }] } }),
    });
    expect(sentinelCalls).toHaveLength(1);
    await service.inspectRun({ run: runWith({}) });
    expect(sentinelCalls).toHaveLength(1);
  });
});

describe('ArchitecturalGuardianService — next-turn guidance', () => {
  it('says nothing while injection is disabled', async () => {
    const store = inMemoryStore(() => new Date());
    const service = guardian({ store, settings: { injectEnabled: false } });
    await service.inspectRun({
      run: runWith({ effectBoundary: { workspaceWrites: [{ path: 'src/secret.ts', content: SECRET_CONTENT }] } }),
    });
    expect(service.describePending('session-1')).toBeNull();
  });

  it('queues a correction instruction when injection is enabled', async () => {
    const store = inMemoryStore(() => new Date());
    const service = guardian({ store, settings: { injectEnabled: true } });
    await service.inspectRun({
      run: runWith({ effectBoundary: { workspaceWrites: [{ path: 'src/secret.ts', content: SECRET_CONTENT }] } }),
    });
    const guidance = service.describePending('session-1');
    expect(guidance).toContain('Architectural guardian pending corrections');
    expect(guidance).toContain('src/secret.ts');
  });

  it('expires guidance after the TTL', async () => {
    const base = new Date('2026-01-01T00:00:00.000Z');
    let clock = base;
    const store = inMemoryStore(() => clock);
    const service = guardian({ store, now: () => clock, settings: { injectEnabled: true, findingTtlHours: 24 } });
    await service.inspectRun({
      run: runWith({ effectBoundary: { workspaceWrites: [{ path: 'src/secret.ts', content: SECRET_CONTENT }] } }),
    });
    clock = new Date(base.getTime() + 25 * 60 * 60 * 1000);
    expect(service.describePending('session-1')).toBeNull();
  });
});

describe('GuardianFindingStore', () => {
  it('persists and reloads findings', () => {
    const now = () => new Date('2026-01-01T00:00:00.000Z');
    const first = inMemoryStore(now);
    first.record([{
      id: 'guardian:run-1:no_secrets_in_diff:src/a.ts',
      severity: 'critical',
      source: 'workspace-invariant',
      invariantId: 'no_secrets_in_diff',
      summary: 'Secret material detected in src/a.ts',
      paths: ['src/a.ts'],
      runId: 'run-1',
      sessionId: 'session-1',
      firstSeenAt: now().toISOString(),
      lastSeenAt: now().toISOString(),
      occurrences: 1,
    }], 5);
    expect(first.pending(24, 5)).toHaveLength(1);
    expect(first.shouldRunScorecard(6)).toBe(true);
    first.markScorecardRun();
    expect(first.shouldRunScorecard(6)).toBe(false);
  });
});

describe('AgentRunCanonicalContextService — guardian injection', () => {
  it('appends queued guardian guidance to the canonical session prompt', () => {
    const service = new AgentRunCanonicalContextService({
      guardian: { describePending: () => 'Architectural guardian pending corrections:\n1. [critical] fix secrets' },
    });
    const snapshot = service.buildSnapshot({
      text: 'ola',
      metadata: { canonicalSessionPrompt: 'base prompt' },
      userId: 'u',
      channel: 'cli',
    } as never, { traceId: 't', sessionId: 'session-1' });
    expect(snapshot.canonicalSessionPrompt).toContain('base prompt');
    expect(snapshot.canonicalSessionPrompt).toContain('Architectural guardian pending corrections');
  });

  it('leaves the prompt untouched while the guardian is silent', () => {
    const service = new AgentRunCanonicalContextService({
      guardian: { describePending: () => null },
    });
    const snapshot = service.buildSnapshot({
      text: 'ola',
      metadata: { canonicalSessionPrompt: 'base prompt' },
      userId: 'u',
      channel: 'cli',
    } as never, { traceId: 't', sessionId: 'session-1' });
    expect(snapshot.canonicalSessionPrompt).toBe('base prompt');
  });
});
