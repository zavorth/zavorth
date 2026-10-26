/**
 * End-to-end lifecycle of a selfmod proposal decided by the central approval
 * system, using the REAL SelfModificationCommandService, the REAL
 * PermissionService (over a faithful in-memory repository), and the REAL
 * production effect wiring (registerSelfmodPostApprovalEffects).
 *
 * Narrative (single chained flow, with post-apply drift):
 *   preview -> central pending request -> blocked apply -> /approve ->
 *   post-approval effect applies -> manual drift -> blocked rollback ->
 *   /approve -> specular rollback preserves the manual edit.
 *
 * A second, shorter flow repeats the cycle without drift and asserts the
 * specular rollback restores the original content.
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import {
  SelfModificationCommandService,
} from '../../src/domain/governance/infrastructure/control-planes/SelfModificationCommandService.js';
import { PermissionService } from '../../src/domain/security/application/services/PermissionService.js';
import { registerSelfmodPostApprovalEffects } from '../../src/bootstrap/surfaceRuntimeFactories.js';
import { buildSelfmodApprovalCardSpec } from '../../src/domain/governance/infrastructure/self-modification/SelfmodApprovalCardSpec.js';
import { ApprovalCardEngine } from '../../src/domain/surface/application/approval-card/index.js';
import { SelfModificationPathPolicyService } from '../../src/domain/governance/infrastructure/self-modification/SelfModificationPathPolicyService.js';
import { SafeModificationService } from '../../src/application/services/SafeModificationService.js';
import type {
  PermissionRequest,
  PermissionStatus,
} from '../../src/contracts/core/PermissionRequest.js';

type AnyAsPartial = {
  /** Wraps a structural mock that satisfies a subset of a service contract. */
  <T>(input: unknown): T;
};
const asPartial = ((input: unknown) => input) as AnyAsPartial;

const originalSkillContent = '---\nname: pack-e2e\n---\n# Pack E2E\n\nOriginal body.\n';
const proposedSkillContent = '---\nname: pack-e2e\n---\n# Pack E2E\n\nProposed body with one more section.\n';
const manualEditContent = '---\nname: pack-e2e\n---\n# Pack E2E\n\nManual edit after apply.\n';

/**
 * In-memory mirror of PermissionRepository query semantics: map storage,
 * updated_at DESC ordering, pending reuse match on executor/kind/value, and
 * approved-grant lookups. Used so the REAL PermissionService can run the E2E
 * without the shared product database.
 */
class InMemoryPermissionRepository {
  private readonly store = new Map<string, PermissionRequest>();

  public async init(): Promise<void> {
    /* nothing to initialize */
  }

  public save(permission: PermissionRequest): void {
    this.store.set(permission.permission_id, { ...permission });
  }

  public getById(permissionId: string): PermissionRequest | undefined {
    const found = this.store.get(permissionId);
    return found ? { ...found } : undefined;
  }

  public list(status?: PermissionStatus | 'all', limit: number = 20): PermissionRequest[] {
    const normalizedLimit = Math.max(1, Math.min(limit, 100));
    const rows = [...this.store.values()].sort((left, right) =>
      String(right.updated_at).localeCompare(String(left.updated_at)),
    );
    const filtered = !status || status === 'all'
      ? rows
      : rows.filter((row) => row.status === status);
    return filtered.slice(0, normalizedLimit).map((row) => ({ ...row }));
  }

  public findPendingMatch(
    executor: string,
    kind: string,
    workspace: string | null,
    requestedValue: string | null,
    taskId: string | null,
    _metadataMatch?: Record<string, unknown>,
  ): PermissionRequest | undefined {
    const normalize = (value: string | null | undefined): string => String(value || '');
    const matches = [...this.store.values()]
      .filter(
        (row) =>
          row.status === 'pending' &&
          row.executor === executor &&
          row.kind === kind &&
          normalize(row.workspace) === normalize(workspace) &&
          normalize(row.requested_value) === normalize(requestedValue) &&
          normalize(row.task_id) === normalize(taskId),
      )
      .sort((left, right) => String(right.updated_at).localeCompare(String(left.updated_at)));
    const first = matches[0];
    return first ? { ...first } : undefined;
  }

  public listApproved(
    executor?: string,
    kind?: string,
    _workspace?: string | null,
    _metadataMatch?: Record<string, unknown>,
  ): PermissionRequest[] {
    return [...this.store.values()]
      .filter(
        (row) =>
          row.status === 'approved' &&
          (!executor || row.executor === executor) &&
          (!kind || row.kind === kind),
      )
      .sort((left, right) => String(right.updated_at).localeCompare(String(left.updated_at)))
      .map((row) => ({ ...row }));
  }

  public findApproved(
    executor: string,
    kind: string,
    workspace: string | null,
    metadataMatch?: Record<string, unknown>,
  ): PermissionRequest | undefined {
    return this.listApproved(executor, kind, workspace, metadataMatch)[0];
  }

  public findApprovedMatch(
    executor: string,
    kind: string,
    workspace: string | null,
    value: string | null,
    metadataMatch?: Record<string, unknown>,
  ): PermissionRequest | undefined {
    const normalizedValue = String(value || '').trim();
    return this.listApproved(executor, kind, workspace, metadataMatch).find((row) =>
      String(row.resolved_value || row.requested_value || '').trim() === normalizedValue,
    );
  }
}

type LifecycleFixture = {
  root: string;
  journalDir: string;
  historyDir: string;
  previewDir: string;
  goalPreviewDir: string;
  permissionService: PermissionService;
  selfmodService: SelfModificationCommandService;
  skillPath: string;
};

function buildLifecycleFixture(options: { withExistingSkillFile: boolean }): LifecycleFixture {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'zavorth-selfmod-lifecycle-e2e-'));
  const journalDir = path.join(root, 'data', 'runtime', 'selfmod-journal');
  const historyDir = path.join(root, 'data', 'runtime', 'selfmod-history');
  const previewDir = path.join(root, 'tmp', 'selfmod-previews');
  const goalPreviewDir = path.join(root, 'tmp', 'selfmod-goal-previews');
  fs.mkdirSync(path.join(root, 'config'), { recursive: true });
  fs.mkdirSync(path.join(root, 'skills', 'pack-e2e'), { recursive: true });
  fs.mkdirSync(previewDir, { recursive: true });
  fs.mkdirSync(goalPreviewDir, { recursive: true });
  fs.mkdirSync(path.join(root, 'tmp', 'selfmod-shadow-workspaces'), { recursive: true });
  fs.mkdirSync(historyDir, { recursive: true });
  fs.copyFileSync(
    path.join(__dirname, '..', 'services', 'config', 'selfmod-path-policy.json'),
    path.join(root, 'config', 'selfmod-path-policy.json'),
  );
  fs.writeFileSync(path.join(root, 'package.json'), JSON.stringify({ name: 'tmp' }), 'utf8');
  const skillPath = path.join(root, 'skills', 'pack-e2e', 'SKILL.md');
  if (options.withExistingSkillFile) {
    fs.writeFileSync(skillPath, originalSkillContent, 'utf8');
  }

  const permissionService = new PermissionService(asPartial(new InMemoryPermissionRepository()));
  const selfmodService = new SelfModificationCommandService({
    projectRoot: root,
    previewDir,
    goalPreviewDir,
    historyDir,
    shadowWorkspaceDir: path.join(root, 'tmp', 'selfmod-shadow-workspaces'),
    journalDir,
    pathPolicy: new SelfModificationPathPolicyService({ projectRoot: root }),
    safeModificationService: new SafeModificationService(root),
    permissionService,
    engine: asPartial({
      previewModification: async () => ({ success: false, reason: 'unused by multi-file previews' }),
    }),
    selfmodPatternMemory: asPartial({
      rememberPreview: () => undefined,
      rememberApply: () => undefined,
      rememberRollback: () => undefined,
    }),
    selfmodImpactAnalyzer: asPartial({
      analyzeGoalPreview: () => null,
    }),
  });
  // Production wiring: approving a selfmod request executes the mutation
  // through the service's own central gate.
  registerSelfmodPostApprovalEffects(permissionService, selfmodService);

  return {
    root,
    journalDir,
    historyDir,
    previewDir,
    goalPreviewDir,
    permissionService,
    selfmodService,
    skillPath,
  };
}

function readJournalEntries(journalDir: string): Array<Record<string, unknown>> {
  const files = fs.existsSync(journalDir)
    ? fs.readdirSync(journalDir).filter((name) => name.endsWith('.jsonl')).sort()
    : [];
  const entries: Array<Record<string, unknown>> = [];
  for (const file of files) {
    for (const line of fs.readFileSync(path.join(journalDir, file), 'utf8').split('\n')) {
      if (line.trim()) {
        entries.push(JSON.parse(line) as Record<string, unknown>);
      }
    }
  }
  return entries;
}

async function findPendingRequest(
  permissionService: PermissionService,
  kind: string,
): Promise<PermissionRequest | undefined> {
  const pending = await permissionService.listRequests('pending', 100);
  return pending.find((request) => request.kind === kind);
}

describe('SelfModification lifecycle E2E through the central approval system', () => {
  let fixture: LifecycleFixture;

  beforeEach(() => {
    fixture = buildLifecycleFixture({ withExistingSkillFile: false });
  });

  afterEach(() => {
    fs.rmSync(fixture.root, { recursive: true, force: true });
  });

  it('runs the full proposal -> approve -> apply -> drift -> rollback cycle with real services', async () => {
    const { permissionService, selfmodService, skillPath, journalDir, historyDir, goalPreviewDir, previewDir } = fixture;

    // 1. Multi-file preview proposes one explicit skill file and opens the central pending request.
    const preview = await selfmodService.createMultiFilePreview({
      requestedBy: 'operator',
      summary: 'Lifecycle E2E: extend the pack-e2e skill body',
      files: [
        {
          relativePath: 'skills/pack-e2e/SKILL.md',
          content: proposedSkillContent,
          instruction: 'replace the skill body with the proposed content',
        },
      ],
    });
    expect(preview.success).toBe(true);
    expect(preview.mode).toBe('multi');
    const previewId = String(preview.previewId);
    const approvalId = String(preview.approvalId);
    expect(previewId).toBeTruthy();
    expect(approvalId).toBeTruthy();

    const pendingRequest = await permissionService.getRequest(approvalId);
    expect(pendingRequest?.status).toBe('pending');
    expect(pendingRequest?.executor).toBe('selfmod');
    expect(pendingRequest?.kind).toBe('apply');
    expect(pendingRequest?.requested_value).toBe(previewId);
    expect(pendingRequest?.requested_by).toBe('operator');

    // The operator-facing proposal card carries the central approval id in
    // metadata; the human decision path is the ordinal.
    const cardSpec = buildSelfmodApprovalCardSpec({
      reason: preview.summary,
      success: preview.success,
      approvalId,
      mode: preview.mode,
      previewId,
      changeCount: preview.changeCount,
      channel: 'telegram',
    });
    const card = await new ApprovalCardEngine().render(cardSpec as NonNullable<typeof cardSpec>);
    expect(card.surfaceResponse.metadata?.permissionId).toBe(approvalId);
    expect(card.surfaceResponse.metadata?.previewId).toBe(previewId);
    expect(card.usedNativeButtons).toBe(true);
    const approveAction = (card.surfaceResponse.actions || []).find((a) => a.label?.includes('Approve'));
    expect(approveAction?.command).toBe('/approve 1');

    // 2. Apply without an approval is fail-closed: instruction with the permission id, no disk write.
    const blockedApply = await selfmodService.applyPreview(previewId, 'operator');
    expect(blockedApply.success).toBe(false);
    expect(blockedApply.approvalId).toBe(approvalId);
    expect(blockedApply.summary).toContain('requires central approval');
    expect(blockedApply.summary).toContain(`/approve ${approvalId}`);
    expect(fs.existsSync(skillPath)).toBe(false);

    // 3. The boss releases the request through the central registry.
    const approvedRequest = await permissionService.approveRequest(approvalId, 'boss');
    expect(approvedRequest.status).toBe('approved');
    expect(approvedRequest.decided_by).toBe('boss');

    // 4. The registered post-approval effect executes the apply through the service gate.
    const applyEffects = await permissionService.runPostApprovalEffects(approvedRequest);
    expect(applyEffects).toEqual([
      { key: 'selfmod:apply', success: true, summary: expect.any(String) },
    ]);
    expect(fs.existsSync(skillPath)).toBe(true);
    expect(fs.readFileSync(skillPath, 'utf8')).toBe(proposedSkillContent);

    // The journal records the blocked attempt and the released mutation, both
    // tied to the central approval id; the audit trail carries the change id.
    const journal = readJournalEntries(journalDir);
    const applyEntries = journal.filter((entry) => entry.operation === 'apply');
    expect(applyEntries).toHaveLength(2);
    expect(applyEntries[0]).toMatchObject({ success: false, approvalId, previewId });
    expect(applyEntries[1]).toMatchObject({ success: true, approvalId, surface: 'selfmod' });
    const changeId = String(applyEntries[1].changeId);
    expect(changeId).toBeTruthy();

    // Apply receipt is durable and names the operator that the central request carried.
    const applyReceiptPath = path.join(historyDir, `${changeId}.json`);
    expect(fs.existsSync(applyReceiptPath)).toBe(true);
    const applyReceipt = JSON.parse(fs.readFileSync(applyReceiptPath, 'utf8')) as {
      changeId?: string;
      requestedBy?: string;
      changes?: Array<{ relativePath?: string }>;
    };
    expect(applyReceipt.changeId).toBe(changeId);
    expect(applyReceipt.requestedBy).toBe('operator');
    expect(applyReceipt.changes?.[0]?.relativePath).toBe('skills/pack-e2e/SKILL.md');

    // The preview artifact was consumed by the apply (no pending proposals left on disk).
    expect(fs.readdirSync(goalPreviewDir)).toEqual([]);
    expect(fs.readdirSync(previewDir)).toEqual([]);

    // 5. The operator edits the applied file by hand (post-apply drift).
    fs.writeFileSync(skillPath, manualEditContent, 'utf8');

    // 6. Rollback is fail-closed first: a pending rollback request, file untouched.
    const blockedRollback = await selfmodService.rollbackChangeSet(changeId, 'operator');
    expect(blockedRollback.success).toBe(false);
    expect(blockedRollback.summary).toContain('requires central approval');
    expect(fs.readFileSync(skillPath, 'utf8')).toBe(manualEditContent);

    const rollbackRequest = await findPendingRequest(permissionService, 'rollback');
    expect(rollbackRequest?.executor).toBe('selfmod');
    expect(rollbackRequest?.requested_value).toBe(changeId);
    expect(rollbackRequest?.requested_by).toBe('operator');

    const approvedRollbackRequest = await permissionService.approveRequest(
      String(rollbackRequest?.permission_id),
      'boss',
    );
    expect(approvedRollbackRequest.status).toBe('approved');

    const rollbackEffects = await permissionService.runPostApprovalEffects(approvedRollbackRequest);
    expect(rollbackEffects).toEqual([
      { key: 'selfmod:rollback', success: true, summary: expect.any(String) },
    ]);
    expect(rollbackEffects[0].summary).toContain('content drifted since apply');

    // Specular rollback: the manual edit is PRESERVED and reported as a conflict.
    expect(fs.readFileSync(skillPath, 'utf8')).toBe(manualEditContent);

    const rollbackReceiptPath = path.join(historyDir, `rollback-${changeId}.json`);
    expect(fs.existsSync(rollbackReceiptPath)).toBe(true);
    const rollbackReceipt = JSON.parse(fs.readFileSync(rollbackReceiptPath, 'utf8')) as {
      kind?: string;
      changeId?: string;
      requestedBy?: string;
      restoredFiles?: number;
      skippedConflicts?: Array<{ relativePath?: string; reason?: string }>;
      changes?: Array<{ action?: string; reason?: string }>;
    };
    expect(rollbackReceipt.kind).toBe('rollback');
    expect(rollbackReceipt.changeId).toBe(changeId);
    expect(rollbackReceipt.requestedBy).toBe('operator');
    expect(rollbackReceipt.restoredFiles).toBe(0);
    expect(rollbackReceipt.skippedConflicts).toEqual([
      expect.objectContaining({
        relativePath: 'skills/pack-e2e/SKILL.md',
        reason: 'content drifted since apply',
      }),
    ]);
    expect(rollbackReceipt.changes?.[0]?.action).toBe('skipped-drift');

    // 7. Zero residue: journal narrates the whole cycle in order and the registry holds no pending decision.
    const finalJournal = readJournalEntries(journalDir);
    expect(finalJournal.map((entry) => entry.operation)).toEqual([
      'preview',
      'apply',
      'apply',
      'rollback',
      'rollback',
    ]);
    expect(finalJournal[0]).toMatchObject({ success: true, approvalId, requestedBy: 'operator' });
    expect(await permissionService.listRequests('pending', 100)).toEqual([]);
  });

  it('restores the original content when the rollback runs without drift', async () => {
    const localFixture = buildLifecycleFixture({ withExistingSkillFile: true });
    const { permissionService, selfmodService, skillPath, journalDir, historyDir } = localFixture;

    try {
      expect(fs.readFileSync(skillPath, 'utf8')).toBe(originalSkillContent);

      const preview = await selfmodService.createMultiFilePreview({
        requestedBy: 'operator',
        summary: 'Lifecycle E2E: update the existing skill body',
        files: [
          {
            relativePath: 'skills/pack-e2e/SKILL.md',
            content: proposedSkillContent,
            instruction: 'replace the skill body with the proposed content',
          },
        ],
      });
      expect(preview.success).toBe(true);
      const previewId = String(preview.previewId);
      const approvalId = String(preview.approvalId);

      const blockedApply = await selfmodService.applyPreview(previewId, 'operator');
      expect(blockedApply.success).toBe(false);

      const approvedRequest = await permissionService.approveRequest(approvalId, 'boss');
      expect(approvedRequest.status).toBe('approved');
      const applyEffects = await permissionService.runPostApprovalEffects(approvedRequest);
      expect(applyEffects).toEqual([
        { key: 'selfmod:apply', success: true, summary: expect.any(String) },
      ]);
      expect(fs.readFileSync(skillPath, 'utf8')).toBe(proposedSkillContent);

      const changeId = String(
        readJournalEntries(journalDir).find((entry) => entry.operation === 'apply' && entry.success === true)?.changeId,
      );
      expect(changeId).toBeTruthy();

      const blockedRollback = await selfmodService.rollbackChangeSet(changeId, 'operator');
      expect(blockedRollback.success).toBe(false);

      const rollbackRequest = await findPendingRequest(permissionService, 'rollback');
      expect(rollbackRequest?.requested_value).toBe(changeId);
      const approvedRollback = await permissionService.approveRequest(
        String(rollbackRequest?.permission_id),
        'boss',
      );
      const rollbackEffects = await permissionService.runPostApprovalEffects(approvedRollback);
      expect(rollbackEffects).toEqual([
        { key: 'selfmod:rollback', success: true, summary: expect.any(String) },
      ]);

      // Specular rollback without drift: previous content restored, one file.
      expect(fs.readFileSync(skillPath, 'utf8')).toBe(originalSkillContent);
      const rollbackReceipt = JSON.parse(
        fs.readFileSync(path.join(historyDir, `rollback-${changeId}.json`), 'utf8'),
      ) as {
        kind?: string;
        restoredFiles?: number;
        skippedConflicts?: unknown[];
        changes?: Array<{ action?: string }>;
      };
      expect(rollbackReceipt.kind).toBe('rollback');
      expect(rollbackReceipt.restoredFiles).toBe(1);
      expect(rollbackReceipt.skippedConflicts).toEqual([]);
      expect(rollbackReceipt.changes?.[0]?.action).toBe('restored');
      expect(await permissionService.listRequests('pending', 100)).toEqual([]);
    } finally {
      fs.rmSync(localFixture.root, { recursive: true, force: true });
    }
  });
});
