import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import { SelfModificationCommandService } from '../../../../../src/domain/governance/infrastructure/control-planes/SelfModificationCommandService.js';
import type { SelfModificationService } from '../../../../../src/application/services/SelfModificationService.js';
import type { SafeModificationService } from '../../../../../src/application/services/SafeModificationService.js';
import type { SelfmodValidationSandboxLike } from '../../../../../src/domain/governance/infrastructure/self-modification/SelfModificationPreviewSupport';
import type { SelfmodJournalEntry } from '../../../../../src/domain/governance/infrastructure/self-modification/SelfModificationJournal';

type AnyAsPartial = {
  /** Wraps a structural mock that satisfies a subset of a service contract. */
  <T>(input: unknown): T;
};
const asPartial = ((input: unknown) => input) as AnyAsPartial;

/** Public stand-in for the private runDeepValidation hook (spied in tests). */
type DeepValidationSurface = {
  runDeepValidation: (relativePaths: string[], stagedChanges: unknown[]) => unknown[];
};

function readJournalEntries(journalDir: string): SelfmodJournalEntry[] {
  const files = fs
    .readdirSync(journalDir)
    .filter((name) => /^journal-\d{4}-\d{2}-\d{2}\.jsonl$/.test(name))
    .sort();
  return files
    .flatMap((name) => fs.readFileSync(path.join(journalDir, name), 'utf8').split('\n'))
    .filter((line) => line.trim().length > 0)
    .map((line) => JSON.parse(line) as SelfmodJournalEntry);
}

describe('SelfModificationCommandService journal', () => {
  const projectRoot = path.join(__dirname, 'tmp', 'selfmod-command-journal');
  const previewDir = path.join(projectRoot, 'tmp', 'selfmod-previews');
  const historyDir = path.join(projectRoot, 'data', 'runtime', 'selfmod-history');
  const journalDir = path.join(projectRoot, 'data', 'runtime', 'selfmod-journal');

  afterEach(() => {
    jest.restoreAllMocks();
    try {
      fs.rmSync(projectRoot, { recursive: true, force: true });
    } catch {
      // ignore cleanup errors
    }
  });

  it('journals preview, apply and rollback with previewId/changeId', async () => {
    fs.mkdirSync(path.join(projectRoot, 'src'), { recursive: true });
    fs.writeFileSync(path.join(projectRoot, 'src', 'sample.ts'), 'export const value = 1;\n', 'utf8');

    const previousContent = 'export const value = 1;\n';
    const nextContent = 'export const value = 2;\n';
    const engine = asPartial<SelfModificationService>({
      previewModification: jest.fn().mockResolvedValue({
        success: true,
        absolutePath: path.join(projectRoot, 'src', 'sample.ts'),
        currentContent: previousContent,
        proposedContent: nextContent,
        summary: 'Update the exported value.',
      }),
    });
    const safeModificationService = asPartial<SafeModificationService>({
      validateCandidate: jest.fn().mockReturnValue({ passes: true, output: '' }),
      safeApply: jest.fn().mockImplementation(async (targetPath: string, content: string) => {
        fs.writeFileSync(targetPath, content, 'utf8');
        return { success: true, reason: 'applied' };
      }),
    });
    const validationSandbox = asPartial<SelfmodValidationSandboxLike>({
      validateChanges: jest.fn().mockResolvedValue({ passes: true, results: [] }),
      validateTypeScriptSyntaxInProcess: jest
        .fn()
        .mockReturnValue({ name: 'syntax', passes: true, durationMs: 0 }),
      validatePowerShellScriptSync: jest
        .fn()
        .mockReturnValue({ name: 'powershell', passes: true, durationMs: 0 }),
    });
    const service = new SelfModificationCommandService({
      projectRoot,
      previewDir,
      historyDir,
      journalDir,
      engine,
      safeModificationService,
      validationSandbox,
    });
    jest.spyOn(asPartial<DeepValidationSurface>(service), 'runDeepValidation').mockReturnValue([
      { filePath: 'project:build', passes: true, output: 'build ok' },
    ]);

    const preview = await service.createPreview('src/sample.ts', 'update the value to 2', '42', {
      buildMode: true,
      ownerOrTrusted: true,
    });
    expect(preview.success).toBe(true);
    expect(preview.previewId).toBeTruthy();

    const apply = await service.applyPreview(preview.previewId!, '42');
    expect(apply.success).toBe(true);
    expect(apply.changeId).toBeTruthy();

    const rollback = await service.rollbackChangeSet(apply.changeId!, '42');
    expect(rollback.success).toBe(true);

    const entries = readJournalEntries(journalDir);
    expect(entries).toHaveLength(3);

    const [previewEntry, applyEntry, rollbackEntry] = entries;

    // Preview entry
    expect(previewEntry.operation).toBe('preview');
    expect(previewEntry.success).toBe(true);
    expect(previewEntry.previewId).toBe(preview.previewId);
    expect(previewEntry.changeId).toBeUndefined();
    expect(previewEntry.requestedBy).toBe('42');
    expect(previewEntry.surface).toBe('selfmod');
    expect(previewEntry.traceId).toBe(preview.traceId);
    expect(previewEntry.runId).toBeTruthy();
    expect(previewEntry.relativePaths).toEqual(['src/sample.ts']);
    expect(previewEntry.diffSummaries?.length).toBeGreaterThan(0);
    expect(previewEntry.eventId).toBeTruthy();
    expect(previewEntry.ts).toBeTruthy();

    // Apply entry
    expect(applyEntry.operation).toBe('apply');
    expect(applyEntry.success).toBe(true);
    expect(applyEntry.previewId).toBe(preview.previewId);
    expect(applyEntry.changeId).toBe(apply.changeId);
    expect(applyEntry.relativePaths).toEqual(['src/sample.ts']);
    expect(applyEntry.previousHashes).toEqual([
      crypto.createHash('sha256').update(previousContent, 'utf8').digest('hex'),
    ]);
    expect(applyEntry.nextHashes).toEqual([
      crypto.createHash('sha256').update(nextContent, 'utf8').digest('hex'),
    ]);

    // Rollback entry
    expect(rollbackEntry.operation).toBe('rollback');
    expect(rollbackEntry.success).toBe(true);
    expect(rollbackEntry.changeId).toBe(apply.changeId);
    expect(rollbackEntry.previewId).toBe(preview.previewId);
    expect(rollbackEntry.relativePaths).toEqual(['src/sample.ts']);
  });

  it('journals blocked operations and relays the operation context surface', async () => {
    const engine = asPartial<SelfModificationService>({
      previewModification: jest.fn(),
    });
    const safeModificationService = asPartial<SafeModificationService>({
      validateCandidate: jest.fn(),
      safeApply: jest.fn(),
    });
    const service = new SelfModificationCommandService({
      projectRoot,
      previewDir,
      historyDir,
      journalDir,
      engine,
      safeModificationService,
    });

    // Absolute path is rejected before the engine: still one journal entry.
    const result = await service.createPreview(
      path.join(projectRoot, 'src', 'Foo.ts'),
      'harden the guard',
      '42',
      {},
      { surface: 'web-console', approvalId: 'approval-77' },
    );

    expect(result.success).toBe(false);

    const entries = readJournalEntries(journalDir);
    expect(entries).toHaveLength(1);
    expect(entries[0].operation).toBe('preview');
    expect(entries[0].success).toBe(false);
    expect(entries[0].previewId).toBeUndefined();
    expect(entries[0].relativePaths).toEqual([]);
    expect(entries[0].surface).toBe('web-console');
    expect(entries[0].approvalId).toBe('approval-77');
    expect(entries[0].requestedBy).toBe('42');
    expect(entries[0].traceId).toBeTruthy();
  });
});
