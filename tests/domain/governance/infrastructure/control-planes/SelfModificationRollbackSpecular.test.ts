import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import { SelfModificationCommandService } from '../../../../../src/domain/governance/infrastructure/control-planes/SelfModificationCommandService.js';
import { SelfModificationPathPolicyService } from '../../../../../src/domain/governance/infrastructure/self-modification/SelfModificationPathPolicyService';

type AnyAsPartial = {
  /** Wraps a structural mock that satisfies a subset of a service contract. */
  <T>(input: unknown): T;
};
const asPartial = ((input: unknown) => input) as AnyAsPartial;

const originalSkillContent = '---\nname: pack-a\n---\n# Pack A\n';
const appliedSkillContent = '---\nname: pack-a\n---\n# Pack A\n\nApplied body.\n';
const appliedReadmeContent = '# Pack A\n\nNew file from multi selfmod.\n';

describe('SelfModification specular rollback', () => {
  let root: string;

  beforeEach(() => {
    root = fs.mkdtempSync(path.join(os.tmpdir(), 'zavorth-selfmod-rollback-'));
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
  });

  afterEach(() => {
    fs.rmSync(root, { recursive: true, force: true });
  });

  function historyDir(): string {
    return path.join(root, 'data', 'runtime', 'selfmod-history');
  }

  function createService() {
    return new SelfModificationCommandService({
      projectRoot: root,
      previewDir: path.join(root, 'tmp', 'selfmod-previews'),
      goalPreviewDir: path.join(root, 'tmp', 'selfmod-goal-previews'),
      historyDir: historyDir(),
      shadowWorkspaceDir: path.join(root, 'tmp', 'selfmod-shadow-workspaces'),
      pathPolicy: new SelfModificationPathPolicyService({ projectRoot: root }),
      safeModificationService: asPartial({
        validateCandidate: () => ({ passes: true, output: 'ok' }),
        safeApply: async (absolutePath: string, content: string) => {
          fs.mkdirSync(path.dirname(absolutePath), { recursive: true });
          fs.writeFileSync(absolutePath, content, 'utf8');
          return { success: true, reason: 'applied' };
        },
      }),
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

  async function applyTwoFileChangeset(service: SelfModificationCommandService) {
    const preview = await service.createMultiFilePreview({
      requestedBy: 'tester',
      summary: 'Specular rollback fixture',
      files: [
        {
          relativePath: 'skills/pack-a/SKILL.md',
          content: appliedSkillContent,
          instruction: 'update skill body',
        },
        {
          relativePath: 'skills/pack-a/README.md',
          content: appliedReadmeContent,
          instruction: 'add pack readme',
        },
      ],
    });
    expect(preview.success).toBe(true);
    const applied = await service.applyPreview(String(preview.previewId), 'tester');
    expect(applied.success).toBe(true);
    expect(applied.changeCount).toBe(2);
    return applied;
  }

  it('skips a file edited after the apply, preserves its content and reports the conflict', async () => {
    const service = createService();
    const applied = await applyTwoFileChangeset(service);

    const driftedPath = path.join(root, 'skills', 'pack-a', 'SKILL.md');
    const operatorEdit = '---\nname: pack-a\n---\n# Pack A\n\nOperator edit after apply.\n';
    fs.writeFileSync(driftedPath, operatorEdit, 'utf8');

    const rollback = await service.rollbackChangeSet(String(applied.changeId), 'tester');

    expect(rollback.success).toBe(true);
    expect(rollback.restoredFiles).toBe(1);
    expect(rollback.skippedConflicts).toEqual([
      expect.objectContaining({
        relativePath: 'skills/pack-a/SKILL.md',
        reason: 'content drifted since apply',
      }),
    ]);
    // The operator edit survives the rollback instead of being reverted blindly.
    expect(fs.readFileSync(driftedPath, 'utf8')).toBe(operatorEdit);
    // The non-drifted file created by the apply is still removed.
    expect(fs.existsSync(path.join(root, 'skills', 'pack-a', 'README.md'))).toBe(false);
    expect(rollback.summary).toContain('content drifted since apply');
    expect(rollback.summary).toContain('skills/pack-a/SKILL.md');
  });

  it('restores pre-apply content and removes created files when nothing drifted', async () => {
    const service = createService();
    const applied = await applyTwoFileChangeset(service);

    const rollback = await service.rollbackChangeSet(String(applied.changeId), 'tester');

    expect(rollback.success).toBe(true);
    expect(rollback.restoredFiles).toBe(2);
    expect(rollback.skippedConflicts || []).toEqual([]);
    expect(fs.readFileSync(path.join(root, 'skills', 'pack-a', 'SKILL.md'), 'utf8')).toBe(originalSkillContent);
    expect(fs.existsSync(path.join(root, 'skills', 'pack-a', 'README.md'))).toBe(false);
    expect(rollback.summary).not.toContain('content drifted since apply');
  });

  it('keeps a drifted file created by the apply and reports it as a conflict', async () => {
    const service = createService();
    const applied = await applyTwoFileChangeset(service);

    const createdPath = path.join(root, 'skills', 'pack-a', 'README.md');
    const operatorEdit = '# Pack A\n\nOperator edit after apply.\n';
    fs.writeFileSync(createdPath, operatorEdit, 'utf8');

    const rollback = await service.rollbackChangeSet(String(applied.changeId), 'tester');

    expect(rollback.success).toBe(true);
    expect(rollback.restoredFiles).toBe(1);
    expect(rollback.skippedConflicts).toEqual([
      expect.objectContaining({
        relativePath: 'skills/pack-a/README.md',
        reason: 'content drifted since apply',
      }),
    ]);
    expect(fs.existsSync(createdPath)).toBe(true);
    expect(fs.readFileSync(createdPath, 'utf8')).toBe(operatorEdit);
    expect(fs.readFileSync(path.join(root, 'skills', 'pack-a', 'SKILL.md'), 'utf8')).toBe(originalSkillContent);
  });

  it('treats a file deleted after the apply as a conflict instead of recreating it', async () => {
    const service = createService();
    const applied = await applyTwoFileChangeset(service);
    fs.rmSync(path.join(root, 'skills', 'pack-a', 'SKILL.md'));

    const rollback = await service.rollbackChangeSet(String(applied.changeId), 'tester');

    expect(rollback.success).toBe(true);
    expect(rollback.restoredFiles).toBe(1);
    expect(rollback.skippedConflicts).toEqual([
      expect.objectContaining({
        relativePath: 'skills/pack-a/SKILL.md',
        missingOnDisk: true,
        reason: 'content drifted since apply',
      }),
    ]);
    expect(fs.existsSync(path.join(root, 'skills', 'pack-a', 'SKILL.md'))).toBe(false);
  });

  it('writes a rollback receipt with kind rollback referencing the applied changeId', async () => {
    const service = createService();
    const applied = await applyTwoFileChangeset(service);

    const driftedPath = path.join(root, 'skills', 'pack-a', 'SKILL.md');
    fs.writeFileSync(driftedPath, '---\nname: pack-a\n---\n# Pack A\n\nOperator edit after apply.\n', 'utf8');

    const rollback = await service.rollbackChangeSet(String(applied.changeId), 'tester');

    const receiptPath = path.join(historyDir(), `rollback-${applied.changeId}.json`);
    expect(rollback.rollbackReceiptPath).toBe(receiptPath);
    expect(fs.existsSync(receiptPath)).toBe(true);

    const receipt = JSON.parse(fs.readFileSync(receiptPath, 'utf8'));
    expect(receipt).toEqual(
      expect.objectContaining({
        kind: 'rollback',
        changeId: applied.changeId,
        requestedBy: 'tester',
        success: true,
        restoredFiles: 1,
      }),
    );
    expect(receipt.rollbackId).toBeTruthy();
    expect(receipt.createdAt).toBeTruthy();
    expect(receipt.traceId).toBeTruthy();
    expect(receipt.skippedConflicts).toEqual([
      expect.objectContaining({ relativePath: 'skills/pack-a/SKILL.md' }),
    ]);
    expect(receipt.changes).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ relativePath: 'skills/pack-a/SKILL.md', action: 'skipped-drift' }),
        expect.objectContaining({ relativePath: 'skills/pack-a/README.md', action: 'deleted' }),
      ]),
    );
    expect(receipt.summary).toContain('content drifted since apply');

    // The original apply receipt keeps its own shape, untouched by the rollback.
    const applyReceipt = JSON.parse(
      fs.readFileSync(path.join(historyDir(), `${applied.changeId}.json`), 'utf8'),
    );
    expect(applyReceipt.changeId).toBe(applied.changeId);
    expect(applyReceipt.kind).toBeUndefined();
    expect(applyReceipt.changes).toHaveLength(2);
  });

  it('restores drifted content when force is explicitly requested by the caller', async () => {
    const service = createService();
    const applied = await applyTwoFileChangeset(service);

    const driftedPath = path.join(root, 'skills', 'pack-a', 'SKILL.md');
    fs.writeFileSync(driftedPath, '---\nname: pack-a\n---\n# Pack A\n\nOperator edit after apply.\n', 'utf8');

    const rollback = await service.rollbackChangeSet(String(applied.changeId), 'tester', { force: true });

    expect(rollback.success).toBe(true);
    expect(rollback.restoredFiles).toBe(2);
    expect(rollback.skippedConflicts || []).toEqual([]);
    expect(fs.readFileSync(driftedPath, 'utf8')).toBe(originalSkillContent);
    expect(fs.existsSync(path.join(root, 'skills', 'pack-a', 'README.md'))).toBe(false);
  });

  it('does not write a rollback receipt when the applied changeId does not exist', async () => {
    const service = createService();
    const rollback = await service.rollbackChangeSet('change-not-there', 'tester');

    expect(rollback.success).toBe(false);
    expect(rollback.rollbackReceiptPath).toBeUndefined();
    expect(fs.readdirSync(historyDir())).toEqual([]);
  });
});
