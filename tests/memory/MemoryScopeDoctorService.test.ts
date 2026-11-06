import {
  MemoryScopeDoctorService,
} from '../../src/domain/memory/application/doctor/MemoryScopeDoctorService.js';
import type {
  MemoryDoctorDataPort,
  MemoryDoctorEvidencePort,
  MemoryDoctorRow,
  MemoryReceiptPort,
  MemoryReceiptRecord,
  MemoryScopeIndexHealth,
  MnemosScopeCatalogPort,
} from '../../src/domain/memory/application/doctor/MemoryDoctorPorts.js';
import { memoryReceiptId } from '../../src/domain/memory/application/AgentProvenanceMemoryBridge.js';
import { parseScopeId } from '../../src/domain/memory/domain/scope/MemoryScope.js';

const ANCHOR_API = 'project:p1/proj-api@anchor';
const ANCHOR_WEB = 'project:p1/proj-web@anchor';
const PROFILE = 'profile:p1@profile';
const NOW = '2026-02-01T00:00:00.000Z';

const row = (overrides: Partial<MemoryDoctorRow> & { id: number }): MemoryDoctorRow => ({
  userId: 'u1',
  scopeId: ANCHOR_API,
  scopeIdentity: 'project:p1/proj-api',
  scopeLabel: 'proj-api',
  key: 'deploy_window',
  value: 'nightly',
  category: 'general',
  createdAt: '2026-01-01T00:00:00.000Z',
  updatedAt: '2026-01-01T00:00:00.000Z',
  deletedAt: null,
  metadata: {},
  recallCount: 0,
  lastRecalledAt: null,
  ...overrides,
});

class FakeMemoryData implements MemoryDoctorDataPort {
  public rows: MemoryDoctorRow[] = [];
  public shadowed: number[] = [];
  public moved: { id: number; toScopeId: string }[] = [];
  public compositeIndex = true;

  public async listMemories(): Promise<readonly MemoryDoctorRow[]> {
    return this.rows;
  }

  public async shadowMemory(input: { id: number; at: string }): Promise<void> {
    this.shadowed.push(input.id);
    this.rows = this.rows.map((entry) =>
      entry.id === input.id ? { ...entry, deletedAt: input.at } : entry,
    );
  }

  public async moveMemory(input: {
    id: number;
    toScopeId: string;
    toScopeIdentity: string;
    toScopeLabel: string;
    at: string;
  }): Promise<void> {
    this.moved.push({ id: input.id, toScopeId: input.toScopeId });
    this.rows = this.rows.map((entry) =>
      entry.id === input.id ? { ...entry, scopeId: input.toScopeId } : entry,
    );
  }

  public async scopeIndexHealth(): Promise<MemoryScopeIndexHealth> {
    return {
      tableExists: true,
      scopedColumns: true,
      compositeIndex: this.compositeIndex,
      rowsWithoutScope: 0,
      totalRows: this.rows.length,
    };
  }

  public async ensureScopeIndex(): Promise<boolean> {
    this.compositeIndex = true;
    return true;
  }
}

class FakeReceipts implements MemoryReceiptPort {
  public readonly receipts = new Map<string, MemoryReceiptRecord>();
  public readonly written: string[] = [];

  public async findReceipt(input: { memoryId: string }): Promise<MemoryReceiptRecord | null> {
    return this.receipts.get(input.memoryId) ?? null;
  }

  public async writeReceipt(input: {
    memoryId: string;
    userId: string;
    key: string;
    value: string;
    category: string;
    scopeId: string;
    sessionId?: string | null;
    confidence?: number | null;
  }): Promise<void> {
    this.written.push(input.memoryId);
    this.receipts.set(input.memoryId, {
      memoryId: input.memoryId,
      scopeId: input.scopeId,
      sessionId: input.sessionId ?? null,
      confidence: input.confidence ?? null,
      references: [],
    });
  }

  public give(entry: MemoryDoctorRow, sessionId: string | null = null): void {
    this.receipts.set(memoryReceiptId(entry.userId, entry.key, entry.scopeId), {
      memoryId: memoryReceiptId(entry.userId, entry.key, entry.scopeId),
      scopeId: entry.scopeId,
      sessionId,
      confidence: null,
      references: [`scope:${entry.scopeId}`],
    });
  }
}

class FakeVault implements MnemosScopeCatalogPort {
  public constructor(private readonly scopes: readonly string[]) {}

  public async collections(): Promise<readonly { scopeId: string; collection: string; documents: number }[]> {
    return this.scopes.map((scopeId) => ({
      scopeId,
      collection: `mnemos_scope_${scopeId}`,
      documents: 1,
    }));
  }
}

/** The project a scope id names, when it names one. */
const projectOfScope = (scopeId: string): { profileId: string; projectId: string } | null => {
  const parsed = parseScopeId(scopeId);
  if (!parsed || parsed.identity.kind !== 'project') {
    return null;
  }
  return { profileId: parsed.identity.profileId, projectId: parsed.identity.projectId };
};

const evidence = (options: {
  roots?: Record<string, string | null>;
  owners?: Record<string, boolean>;
  unreachable?: boolean;
}): MemoryDoctorEvidencePort => ({
  projectRootFor: async ({ scopeId }) => {
    if (options.unreachable) {
      throw new Error('the gateway is offline');
    }
    return options.roots?.[scopeId] ?? null;
  },
  boundEntitiesFor: async ({ scopeId }) => {
    if (options.unreachable) {
      throw new Error('the gateway is offline');
    }
    return options.owners?.[scopeId] ? [{ id: 'C:\\work\\api\\notes.md', kind: 'structural' }] : [];
  },
  projectsForProfile: async (profileId) => {
    if (options.unreachable) {
      throw new Error('the gateway is offline');
    }
    return Object.entries(options.roots ?? {})
      .map(([scopeId, rootPath]) => ({ project: projectOfScope(scopeId), rootPath }))
      .filter((entry) => entry.project?.profileId === profileId)
      .map((entry) => ({ projectId: entry.project!.projectId, rootPath: entry.rootPath }));
  },
});

const service = (parts: {
  data: FakeMemoryData;
  receipts?: FakeReceipts | null;
  evidence?: MemoryDoctorEvidencePort | null;
  vault?: MnemosScopeCatalogPort | null;
}): MemoryScopeDoctorService =>
  new MemoryScopeDoctorService(
    parts.data,
    parts.receipts === undefined ? new FakeReceipts() : parts.receipts,
    parts.evidence === undefined
      ? evidence({ roots: { [ANCHOR_API]: 'C:\\work\\api', [ANCHOR_WEB]: 'C:\\work\\web' } })
      : parts.evidence,
    parts.vault === undefined ? new FakeVault([ANCHOR_API]) : parts.vault,
    () => new Date(NOW),
  );

const findingOf = (report: { findings: readonly { id: string }[] }, id: string) =>
  report.findings.find((finding) => finding.id === id);

describe('Memory scope doctor (Fase 1.6 — the doctor of the memory plane)', () => {
  it('reports a healthy plane when nothing is wrong', async () => {
    const data = new FakeMemoryData();
    const receipts = new FakeReceipts();
    const entry = row({ id: 1 });
    data.rows = [entry];
    receipts.give(entry);

    const report = await service({ data, receipts }).audit();

    expect(report.findings.every((finding) => finding.status === 'ok')).toBe(true);
    // No write carried a session, so the anchor could not have drifted: the
    // check says so instead of claiming the plane is healthy.
    expect(report.skipped).toEqual(['scope-drift']);
    expect(report.summary.failures).toBe(0);
    expect(report.summary.warnings).toBe(0);
  });

  it('hides the copy in the least specific scope and never erases the fact', async () => {
    const data = new FakeMemoryData();
    const receipts = new FakeReceipts();
    const older = row({ id: 1, scopeId: ANCHOR_API, createdAt: '2026-01-01T00:00:00.000Z' });
    const newer = row({ id: 2, scopeId: ANCHOR_WEB, createdAt: '2026-02-01T00:00:00.000Z' });
    data.rows = [older, newer];
    receipts.give(older);
    receipts.give(newer);

    const report = await service({ data, receipts }).repair();

    const finding = findingOf(report, 'semantic-overlap');
    expect(finding?.status).toBe('warning');
    expect(data.shadowed).toEqual([2]);
    expect(data.rows).toHaveLength(2);
    expect(report.repairs.map((repair) => repair.action)).toContain('shadow-duplicate');
  });

  it('demotes a fact of a project that lives in the personal profile', async () => {
    const data = new FakeMemoryData();
    const receipts = new FakeReceipts();
    const personal = row({ id: 1, scopeId: PROFILE, key: 'deploy_path', value: 'C:\\work\\api\\notes.md' });
    const project = row({ id: 2, key: 'other_fact' });
    data.rows = [personal, project];
    receipts.give(personal);
    receipts.give(project);

    const doctor = service({
      data,
      receipts,
      evidence: evidence({
        roots: { [ANCHOR_API]: 'C:\\work\\api', [ANCHOR_WEB]: 'C:\\work\\web' },
        owners: { [ANCHOR_API]: true },
      }),
    });

    const report = await doctor.repair();

    const finding = findingOf(report, 'profile-project-fact');
    expect(finding?.status).toBe('warning');
    expect(data.moved).toEqual([{ id: 1, toScopeId: ANCHOR_API }]);
    expect(data.rows).toHaveLength(2);
  });

  it('re-homes a fact into a project the plane has never held a fact for', async () => {
    const data = new FakeMemoryData();
    const receipts = new FakeReceipts();
    // The plane holds only the misplaced fact: the project it belongs to is
    // known by the authority over projects, not by the rows.
    const personal = row({ id: 1, scopeId: PROFILE, key: 'deploy_path', value: 'C:\\work\\api\\notes.md' });
    data.rows = [personal];
    receipts.give(personal);

    const doctor = service({
      data,
      receipts,
      evidence: evidence({
        roots: { [ANCHOR_API]: 'C:\\work\\api' },
        owners: { [ANCHOR_API]: true },
      }),
    });

    const report = await doctor.repair();

    const finding = findingOf(report, 'profile-project-fact');
    expect(finding?.status).toBe('warning');
    expect(data.moved).toEqual([{ id: 1, toScopeId: ANCHOR_API }]);
  });

  it('skips the ownership review when the authority over projects cannot be reached', async () => {
    const data = new FakeMemoryData();
    const receipts = new FakeReceipts();
    const personal = row({ id: 1, scopeId: PROFILE, key: 'deploy_path', value: 'C:\\work\\api\\notes.md' });
    data.rows = [personal];
    receipts.give(personal);

    const report = await service({
      data,
      receipts,
      evidence: evidence({ unreachable: true }),
    }).audit();

    expect(report.skipped).toContain('profile-project-fact');
    expect(findingOf(report, 'profile-project-fact')).toBeUndefined();
  });

  it('reclassifies a low-confidence fact by the accumulated evidence', async () => {
    const data = new FakeMemoryData();
    const receipts = new FakeReceipts();
    const unsure = row({
      id: 1,
      scopeId: ANCHOR_WEB,
      key: 'deploy_path',
      value: 'C:\\work\\api\\notes.md',
      metadata: { scopeDecision: { confidence: 0.5, reason: 'safe-default-anchor', level: 'anchor' } },
    });
    const owner = row({ id: 2, scopeId: ANCHOR_API, key: 'other_fact' });
    data.rows = [unsure, owner];
    receipts.give(unsure);
    receipts.give(owner);

    const doctor = service({
      data,
      receipts,
      evidence: evidence({
        roots: { [ANCHOR_API]: 'C:\\work\\api', [ANCHOR_WEB]: 'C:\\work\\web' },
        owners: { [ANCHOR_API]: true },
      }),
    });

    const report = await doctor.repair();

    const finding = findingOf(report, 'low-confidence-classification');
    expect(finding?.status).toBe('warning');
    expect(data.moved).toEqual([{ id: 1, toScopeId: ANCHOR_API }]);
  });

  it('reports a memory without a receipt and writes it on repair', async () => {
    const data = new FakeMemoryData();
    const receipts = new FakeReceipts();
    const entry = row({ id: 7 });
    data.rows = [entry];

    const doctor = service({ data, receipts });
    const audit = await doctor.audit();

    const finding = findingOf(audit, 'missing-provenance');
    expect(finding?.status).toBe('warning');
    expect((finding?.evidence as { withoutReceipt: number[] }).withoutReceipt).toEqual([7]);

    const repaired = await doctor.repair();
    expect(receipts.written).toEqual([memoryReceiptId(entry.userId, entry.key, entry.scopeId)]);
    expect(repaired.repairs.map((repair) => repair.action)).toContain('write-missing-receipt');
  });

  it('reports a session that wrote to more than one scope', async () => {
    const data = new FakeMemoryData();
    const receipts = new FakeReceipts();
    const first = row({ id: 1, key: 'fact_a' });
    const second = row({ id: 2, key: 'fact_b', scopeId: ANCHOR_WEB });
    data.rows = [first, second];
    receipts.give(first, 'session-1');
    receipts.give(second, 'session-1');

    const report = await service({ data, receipts }).audit();

    const finding = findingOf(report, 'scope-drift');
    expect(finding?.status).toBe('error');
  });

  it('skips the checks whose facts are unreachable instead of reporting them healthy', async () => {
    const data = new FakeMemoryData();
    const receipts = new FakeReceipts();
    const entry = row({ id: 1 });
    data.rows = [entry];
    receipts.give(entry);

    const report = await service({
      data,
      receipts,
      evidence: evidence({ unreachable: true }),
    }).audit();

    expect(report.skipped).toContain('orphan-scope');
    expect(findingOf(report, 'orphan-scope')).toBeUndefined();
  });

  it('skips the vault check when the vault cannot be reached', async () => {
    const data = new FakeMemoryData();
    const receipts = new FakeReceipts();
    const entry = row({ id: 1 });
    data.rows = [entry];
    receipts.give(entry);

    const report = await service({
      data,
      receipts,
      vault: {
        collections: async () => {
          throw new Error('the MCP runtime is not wired');
        },
      },
    }).audit();

    expect(report.skipped).toContain('mnemos-scope-collection');
    expect(findingOf(report, 'mnemos-scope-collection')).toBeUndefined();
  });

  it('recreates the scope index when it is missing', async () => {
    const data = new FakeMemoryData();
    data.compositeIndex = false;

    const report = await service({ data }).repair();

    const finding = findingOf(report, 'scope-index-health');
    expect(finding?.status).toBe('error');
    expect(finding?.repaired).toBe(true);
    expect(data.compositeIndex).toBe(true);
  });

  it('reports a scope with memories but without a collection in the vault', async () => {
    const data = new FakeMemoryData();
    const receipts = new FakeReceipts();
    const entry = row({ id: 1 });
    data.rows = [entry];
    receipts.give(entry);

    const report = await service({ data, receipts, vault: new FakeVault([]) }).audit();

    const finding = findingOf(report, 'mnemos-scope-collection');
    expect(finding?.status).toBe('warning');
  });

  it('demotes a personal fact nothing used for ninety days, without erasing it', async () => {
    const data = new FakeMemoryData();
    const receipts = new FakeReceipts();
    // 120 days before the clock of this service: older than the window, and
    // never served.
    const stale = row({
      id: 1,
      scopeId: PROFILE,
      key: 'preference',
      value: 'dark mode',
      createdAt: '2025-10-03T00:00:00.000Z',
      updatedAt: '2025-10-03T00:00:00.000Z',
      recallCount: 0,
      lastRecalledAt: null,
    });
    data.rows = [stale];
    receipts.give(stale);

    const report = await service({ data, receipts }).repair();

    const finding = findingOf(report, 'stale-personal-fact');
    expect(finding?.status).toBe('warning');
    expect(finding?.repaired).toBe(true);
    // The fact was demoted, not deleted: it stays in the table.
    expect(data.shadowed).toEqual([1]);
    expect(data.rows).toHaveLength(1);
    expect(data.rows[0].deletedAt).not.toBeNull();
    expect(report.repairs.map((repair) => repair.action)).toContain('demote-unused-personal-fact');
  });

  it('keeps a personal fact that was used inside the window', async () => {
    const data = new FakeMemoryData();
    const receipts = new FakeReceipts();
    const used = row({
      id: 1,
      scopeId: PROFILE,
      key: 'preference',
      value: 'dark mode',
      createdAt: '2025-09-01T00:00:00.000Z',
      updatedAt: '2025-09-01T00:00:00.000Z',
      lastRecalledAt: '2026-01-20T00:00:00.000Z',
    });
    data.rows = [used];
    receipts.give(used);

    const report = await service({ data, receipts }).audit();

    const finding = findingOf(report, 'stale-personal-fact');
    expect(finding?.status).toBe('ok');
    expect(data.shadowed).toEqual([]);
  });

  it('leaves a fact of a project alone: it belongs to the project, not to the shared scope', async () => {
    const data = new FakeMemoryData();
    const receipts = new FakeReceipts();
    const stale = row({
      id: 1,
      key: 'deploy_window',
      createdAt: '2025-09-01T00:00:00.000Z',
      updatedAt: '2025-09-01T00:00:00.000Z',
      lastRecalledAt: null,
    });
    data.rows = [stale];
    receipts.give(stale);

    const report = await service({ data, receipts }).repair();

    const finding = findingOf(report, 'stale-personal-fact');
    expect(finding?.status).toBe('ok');
    expect(data.shadowed).toEqual([]);
  });
});
