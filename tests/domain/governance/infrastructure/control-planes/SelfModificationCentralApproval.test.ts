import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import {
  SelfModificationCommandService,
  type SelfmodCentralApprovalPort,
  type SelfmodCentralPermissionRequest,
} from '../../../../../src/domain/governance/infrastructure/control-planes/SelfModificationCommandService.js';
import { SelfModificationPathPolicyService } from '../../../../../src/domain/governance/infrastructure/self-modification/SelfModificationPathPolicyService';
import { SafeModificationService } from '../../../../../src/application/services/SafeModificationService.js';

type AnyAsPartial = {
  /** Wraps a structural mock that satisfies a subset of a service contract. */
  <T>(input: unknown): T;
};
const asPartial = ((input: unknown) => input) as AnyAsPartial;

const originalSkillContent = '---\nname: pack-a\n---\n# Pack A\n';
const appliedSkillContent = '---\nname: pack-a\n---\n# Pack A\n\nApplied body.\n';

function createCentralApprovalRegistry() {
  const requests = new Map<string, SelfmodCentralPermissionRequest>();
  const port: SelfmodCentralApprovalPort = {
    createRequest: jest.fn(async (input) => {
      // Mirrors the real PermissionService: an existing pending match is
      // reused instead of duplicated (idempotent creation).
      const pending = [...requests.values()].find(
        (request) =>
          request.status === 'pending' &&
          request.executor === input.executor &&
          request.kind === input.kind &&
          (request.requested_value || null) === (input.requested_value || null),
      );
      if (pending) {
        return pending;
      }
      const request: SelfmodCentralPermissionRequest = {
        permission_id: `perm-${requests.size + 1}`,
        status: 'pending',
        executor: input.executor,
        kind: input.kind,
        requested_value: input.requested_value ?? null,
        requested_by: input.requested_by ?? null,
        reason: input.reason,
      };
      requests.set(request.permission_id, request);
      return request;
    }),
    getRequest: jest.fn(async (permissionId) => requests.get(permissionId)),
    findLatestRequest: jest.fn(async (input) => {
      // Latest decision (any status) for the same target, mirroring a registry
      // lookup that must see an approval decided on another surface.
      const matches = [...requests.values()].filter(
        (request) =>
          request.executor === input.executor &&
          request.kind === input.kind &&
          (request.requested_value || null) === (input.requested_value || null),
      );
      return matches[matches.length - 1];
    }),
    approveRequest: jest.fn(async (permissionId) => {
      const request = requests.get(permissionId);
      if (!request) {
        throw new Error(`Permission request ${permissionId} not found.`);
      }
      request.status = 'approved';
      return request;
    }),
  };
  return { port, requests };
}

function readJournalEntries(journalDir: string): Array<Record<string, unknown>> {
  const files = fs.existsSync(journalDir)
    ? fs.readdirSync(journalDir).filter((name) => name.endsWith('.jsonl'))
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

describe('SelfModification central approval gate', () => {
  let root: string;
  let journalDir: string;
  let registry: ReturnType<typeof createCentralApprovalRegistry>;

  beforeEach(() => {
    root = fs.mkdtempSync(path.join(os.tmpdir(), 'zavorth-selfmod-central-approval-'));
    journalDir = path.join(root, 'data', 'runtime', 'selfmod-journal');
    fs.mkdirSync(path.join(root, 'config'), { recursive: true });
    fs.mkdirSync(path.join(root, 'skills', 'pack-a'), { recursive: true });
    fs.mkdirSync(path.join(root, 'tmp', 'selfmod-previews'), { recursive: true });
    fs.mkdirSync(path.join(root, 'tmp', 'selfmod-goal-previews'), { recursive: true });
    fs.mkdirSync(path.join(root, 'tmp', 'selfmod-shadow-workspaces'), { recursive: true });
    fs.mkdirSync(path.join(root, 'data', 'runtime', 'selfmod-history'), { recursive: true });
    fs.copyFileSync(
      path.join(__dirname, 'config', 'selfmod-path-policy.json'),
      path.join(root, 'config', 'selfmod-path-policy.json'),
    );
    fs.writeFileSync(path.join(root, 'package.json'), JSON.stringify({ name: 'tmp' }), 'utf8');
    fs.writeFileSync(path.join(root, 'skills', 'pack-a', 'SKILL.md'), originalSkillContent, 'utf8');
    registry = createCentralApprovalRegistry();
  });

  afterEach(() => {
    fs.rmSync(root, { recursive: true, force: true });
  });

  function createService(permissionService?: SelfmodCentralApprovalPort | null) {
    return new SelfModificationCommandService({
      projectRoot: root,
      previewDir: path.join(root, 'tmp', 'selfmod-previews'),
      goalPreviewDir: path.join(root, 'tmp', 'selfmod-goal-previews'),
      historyDir: path.join(root, 'data', 'runtime', 'selfmod-history'),
      shadowWorkspaceDir: path.join(root, 'tmp', 'selfmod-shadow-workspaces'),
      journalDir,
      pathPolicy: new SelfModificationPathPolicyService({ projectRoot: root }),
      safeModificationService: new SafeModificationService(root),
      permissionService: permissionService === undefined ? registry.port : permissionService,
      engine: asPartial({
        previewModification: async () => ({ success: false, reason: 'unused' }),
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
  }

  async function createApprovedPreview(service: SelfModificationCommandService) {
    const preview = await service.createMultiFilePreview({
      requestedBy: 'tester',
      summary: 'Central approval fixture',
      files: [
        {
          relativePath: 'skills/pack-a/SKILL.md',
          content: appliedSkillContent,
          instruction: 'update skill body',
        },
      ],
    });
    expect(preview.success).toBe(true);
    expect(preview.previewId).toBeTruthy();
    return preview;
  }

  it('turns a successful preview into a central approval proposal and journals its id', async () => {
    const service = createService();
    const preview = await createApprovedPreview(service);

    expect(preview.approvalId).toBe('perm-1');
    expect(registry.port.createRequest).toHaveBeenCalledWith(
      expect.objectContaining({
        executor: 'selfmod',
        kind: 'apply',
        requested_value: preview.previewId,
        requested_by: 'tester',
      }),
    );

    const previewEntry = readJournalEntries(journalDir).find((entry) => entry.operation === 'preview');
    expect(previewEntry).toEqual(
      expect.objectContaining({
        success: true,
        approvalId: 'perm-1',
        requestedBy: 'tester',
      }),
    );
  });

  it('keeps apply fail-closed without an approved request: no disk change, approval id reported', async () => {
    const service = createService();
    const preview = await createApprovedPreview(service);
    const skillPath = path.join(root, 'skills', 'pack-a', 'SKILL.md');

    const blocked = await service.applyPreview(String(preview.previewId), 'tester');

    expect(blocked.success).toBe(false);
    expect(blocked.summary).toContain('requires central approval');
    expect(blocked.summary).toContain('perm-1');
    expect(blocked.approvalId).toBe('perm-1');
    expect(fs.readFileSync(skillPath, 'utf8')).toBe(originalSkillContent);

    const applyEntry = readJournalEntries(journalDir).find((entry) => entry.operation === 'apply');
    expect(applyEntry).toEqual(
      expect.objectContaining({
        success: false,
        approvalId: 'perm-1',
      }),
    );
  });

  it('reuses the same pending approval across blocked attempts (idempotent) and executes after /approve', async () => {
    const service = createService();
    const preview = await createApprovedPreview(service);
    const skillPath = path.join(root, 'skills', 'pack-a', 'SKILL.md');

    const firstBlocked = await service.applyPreview(String(preview.previewId), 'tester');
    const secondBlocked = await service.applyPreview(String(preview.previewId), 'tester');

    expect(firstBlocked.success).toBe(false);
    expect(secondBlocked.success).toBe(false);
    expect(secondBlocked.approvalId).toBe(firstBlocked.approvalId);
    expect(registry.requests.size).toBe(1);

    await registry.port.approveRequest(String(preview.approvalId), 'operator');
    const applied = await service.applyPreview(String(preview.previewId), 'tester');

    expect(applied.success).toBe(true);
    expect(applied.changeId).toBeTruthy();
    expect(fs.readFileSync(skillPath, 'utf8')).toBe(appliedSkillContent);
  });

  it('resolves the central request and executes in one call when the caller already holds the approve decision', async () => {
    const service = createService();
    const preview = await createApprovedPreview(service);
    const skillPath = path.join(root, 'skills', 'pack-a', 'SKILL.md');

    const applied = await service.applyPreview(String(preview.previewId), 'tester', undefined, {
      approvedBy: 'operator',
    });

    expect(applied.success).toBe(true);
    expect(registry.port.approveRequest).toHaveBeenCalledWith(String(preview.approvalId), 'operator');
    expect(fs.readFileSync(skillPath, 'utf8')).toBe(appliedSkillContent);

    const applyEntry = readJournalEntries(journalDir).find((entry) => entry.operation === 'apply');
    expect(applyEntry).toEqual(
      expect.objectContaining({
        success: true,
        approvalId: 'perm-1',
      }),
    );
  });

  it('keeps rollback fail-closed without approval and releases the specular rollback after /approve', async () => {
    const service = createService();
    const preview = await createApprovedPreview(service);
    const skillPath = path.join(root, 'skills', 'pack-a', 'SKILL.md');

    const applied = await service.applyPreview(String(preview.previewId), 'tester', undefined, {
      approvedBy: 'operator',
    });
    expect(applied.success).toBe(true);
    const changeId = String(applied.changeId);

    const blockedRollback = await service.rollbackChangeSet(changeId, 'tester');
    expect(blockedRollback.success).toBe(false);
    expect(blockedRollback.summary).toContain('requires central approval');
    expect(blockedRollback.restoredFiles).toBe(0);
    expect(fs.readFileSync(skillPath, 'utf8')).toBe(appliedSkillContent);

    const rollbackRequests = [...registry.requests.values()].filter((request) => request.kind === 'rollback');
    expect(rollbackRequests).toHaveLength(1);
    await registry.port.approveRequest(String(rollbackRequests[0].permission_id), 'operator');

    const rolled = await service.rollbackChangeSet(changeId, 'tester');
    expect(rolled.success).toBe(true);
    expect(rolled.restoredFiles).toBe(1);
    expect(fs.readFileSync(skillPath, 'utf8')).toBe(originalSkillContent);
  });

  it('surfaces drifted-file conflicts from an approved rollback with approvedBy in a single call', async () => {
    const service = createService();
    const preview = await createApprovedPreview(service);
    const skillPath = path.join(root, 'skills', 'pack-a', 'SKILL.md');

    const applied = await service.applyPreview(String(preview.previewId), 'tester', undefined, {
      approvedBy: 'operator',
    });
    const operatorEdit = '---\nname: pack-a\n---\n# Pack A\n\nOperator edit after apply.\n';
    fs.writeFileSync(skillPath, operatorEdit, 'utf8');

    const rolled = await service.rollbackChangeSet(String(applied.changeId), 'tester', {}, undefined, {
      approvedBy: 'operator',
    });

    expect(rolled.success).toBe(true);
    expect(rolled.restoredFiles).toBe(0);
    expect(rolled.skippedConflicts).toEqual([
      expect.objectContaining({
        relativePath: 'skills/pack-a/SKILL.md',
        reason: 'content drifted since apply',
      }),
    ]);
    expect(rolled.summary).toContain('content drifted since apply');
    expect(fs.readFileSync(skillPath, 'utf8')).toBe(operatorEdit);
  });

  it('fails closed when the permission registry itself breaks', async () => {
    const brokenRegistry: SelfmodCentralApprovalPort = {
      createRequest: jest.fn(async () => {
        throw new Error('registry offline');
      }),
      getRequest: jest.fn(async () => undefined),
      approveRequest: jest.fn(async () => {
        throw new Error('registry offline');
      }),
    };
    const service = createService(brokenRegistry);
    const preview = await createApprovedPreview(service);
    const skillPath = path.join(root, 'skills', 'pack-a', 'SKILL.md');

    const blocked = await service.applyPreview(String(preview.previewId), 'tester');

    expect(blocked.success).toBe(false);
    expect(blocked.summary).toContain('requires central approval');
    expect(fs.readFileSync(skillPath, 'utf8')).toBe(originalSkillContent);
  });
});
